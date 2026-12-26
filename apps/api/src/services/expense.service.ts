import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { expenses, expenseSplits, groupMembers, users } from '@bhaga/db';
import { ERROR_MESSAGES, SUCCESS_MESSAGES } from '@bhaga/shared/constants';
import {
  basisPointsToPercent,
  fromPaise,
  hundredthsToShares,
  percentToBasisPoints,
  sharesToHundredths,
  toPaise,
} from '@bhaga/shared/money';
import type { CreateExpenseInput, UpdateExpenseInput } from '@bhaga/shared/validators';
import { db } from '../db.js';
import { AppError } from '../errors.js';
import { GroupService } from './group.service.js';

type SplitInput = CreateExpenseInput['splits'][number];
export type SplitUnits = {
  userId: string;
  amountPaise: number;
  percentageBp: number | null;
  sharesHundredths: number | null;
};

const userColumns = { id: true, name: true, email: true, image: true } as const;
const byInsertion = { orderBy: sql`rowid` };

/** Converts a rupee/percent/share number to its integer unit; >2 decimals is a 400, not a 500. */
export function toUnits(convert: (n: number) => number, value: number): number {
  try {
    return convert(value);
  } catch (err) {
    if (err instanceof RangeError) throw new AppError(ERROR_MESSAGES.INVALID_DECIMALS, 400);
    throw err;
  }
}

/** Checks that split amounts add up to the total, in exact integer paise (1 paisa tolerance). */
export function assertSplitsMatch(splitPaise: number[], totalPaise: number) {
  const sum = splitPaise.reduce((acc, p) => acc + p, 0);
  if (Math.abs(sum - totalPaise) > 1) throw new AppError(ERROR_MESSAGES.INVALID_SPLIT, 400);
}

/** Split inputs (rupees/percent/shares) -> DB units, without row ids. */
export function splitUnits(splits: SplitInput[]): SplitUnits[] {
  return splits.map((split) => ({
    userId: split.userId,
    amountPaise: toUnits(toPaise, split.amount),
    percentageBp:
      split.percentage === undefined ? null : toUnits(percentToBasisPoints, split.percentage),
    sharesHundredths: split.shares === undefined ? null : toUnits(sharesToHundredths, split.shares),
  }));
}

/** Equal split in integer paise; the leftover paise go to the first people (like splitEqual). */
export function equalSplitUnits(userIds: string[], totalPaise: number): SplitUnits[] {
  const base = Math.floor(totalPaise / userIds.length);
  const extra = totalPaise - base * userIds.length;
  return userIds.map((userId, i) => ({
    userId,
    amountPaise: base + (i < extra ? 1 : 0),
    percentageBp: null,
    sharesHundredths: null,
  }));
}

/** Attaches fresh row ids and the expense id to split units. */
export function withSplitIds(expenseId: string, units: SplitUnits[]) {
  return units.map((u) => ({ id: crypto.randomUUID(), expenseId, ...u }));
}

function splitRows(expenseId: string, splits: SplitInput[]) {
  return withSplitIds(expenseId, splitUnits(splits));
}

function splitEqualPaise(expenseId: string, userIds: string[], totalPaise: number) {
  return withSplitIds(expenseId, equalSplitUnits(userIds, totalPaise));
}

/** The expense insert plus its split rows (run inside one `db.batch`). */
export function expenseInsertStatements(
  values: typeof expenses.$inferInsert,
  splits: SplitUnits[],
) {
  return [
    db.insert(expenses).values(values),
    db.insert(expenseSplits).values(withSplitIds(values.id as string, splits)),
  ] as const;
}

type SplitRow = {
  id: string;
  expenseId: string;
  userId: string;
  amountPaise: number;
  percentageBp: number | null;
  sharesHundredths: number | null;
  user: { id: string; name: string; email: string; image: string | null };
};

/** Wire shape of a split: explicit (not generic) so `hc` infers every field. */
export interface PresentedSplit {
  id: string;
  expenseId: string;
  userId: string;
  amount: number;
  percentage: number | null;
  shares: number | null;
  user: { id: string; name: string; email: string; image: string | null };
}

/** DB units (paise / bp / hundredths) -> wire numbers (rupees / percent / shares). */
function presentSplit(split: SplitRow): PresentedSplit {
  const { amountPaise, percentageBp, sharesHundredths, ...rest } = split;
  return {
    ...rest,
    amount: fromPaise(amountPaise),
    percentage: percentageBp === null ? null : basisPointsToPercent(percentageBp),
    shares: sharesHundredths === null ? null : hundredthsToShares(sharesHundredths),
  };
}

function presentExpense<T extends { amountPaise: number; splits: SplitRow[] }>(expense: T) {
  const { amountPaise, splits, ...rest } = expense;
  return { ...rest, amount: fromPaise(amountPaise), splits: splits.map(presentSplit) };
}

/**
 * Expense CRUD and split validation on D1 (balances live with the balances service).
 * Amounts are rupee numbers on the wire and integer paise in the DB.
 * Behaviour notes:
 * - an unknown group is 404 (existence before membership), non-members get 403
 * - amounts / percentages / shares with more than 2 decimals are 400
 * - split sum tolerance is 1 paisa in exact integers
 * - `shares` is persisted and `percentage: 0` is kept
 * - a split for an unknown user is 404 and nothing is written
 * - create/update write expense + splits atomically (D1 batch)
 * - update may change `splitType` and `paidBy` (payer must be a member). Changing the amount or
 *   split type needs new `splits` (400 otherwise), except an amount-only edit of an equal split,
 *   which recomputes equal splits. Splits are replaced atomically.
 * Split users need not be members.
 */
export class ExpenseService {
  /** Returns the envelope plus what the route needs for the new-expense email. */
  static async createExpense(paidBy: string, input: CreateExpenseInput) {
    const { groupId, amount, description, category, expenseDate, splitType, splits } = input;
    const { group } = await GroupService.assertAccess(groupId, paidBy);

    const totalPaise = toUnits(toPaise, amount);
    const expenseId = crypto.randomUUID();
    const rows = splitRows(expenseId, splits);
    assertSplitsMatch(
      rows.map((r) => r.amountPaise),
      totalPaise,
    );
    await ExpenseService.assertUsersExist(rows.map((r) => r.userId));

    await db.batch([
      ...expenseInsertStatements(
        {
          id: expenseId,
          groupId,
          paidBy,
          amountPaise: totalPaise,
          description,
          category,
          expenseDate,
          splitType,
          notes: input.notes || null,
          receiptUrl: input.receiptUrl || null,
        },
        rows,
      ),
    ]);

    const [payer, members] = await Promise.all([
      db.query.users.findFirst({ where: eq(users.id, paidBy), columns: { name: true } }),
      db.query.groupMembers.findMany({
        where: eq(groupMembers.groupId, groupId),
        ...byInsertion,
        with: { user: { columns: { id: true, email: true } } },
      }),
    ]);

    return {
      result: {
        success: true as const,
        data: await ExpenseService.getExpenseById(expenseId, paidBy),
        message: SUCCESS_MESSAGES.EXPENSE_ADDED,
      },
      notification: {
        groupName: group.name,
        payerName: payer?.name ?? '',
        amount,
        description,
        recipients: members.filter((m) => m.userId !== paidBy).map((m) => m.user.email),
      },
    };
  }

  static async assertUsersExist(userIds: string[]) {
    const unique = [...new Set(userIds)];
    const found = await db.select({ id: users.id }).from(users).where(inArray(users.id, unique));
    if (found.length !== unique.length) throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, 404);
  }

  /** 404 if missing, then 403 unless `userId` is a member of the expense's group. */
  static async getExpenseById(expenseId: string, userId: string) {
    const expense = await db.query.expenses.findFirst({
      where: eq(expenses.id, expenseId),
      with: {
        payer: { columns: userColumns },
        splits: { ...byInsertion, with: { user: { columns: userColumns } } },
        group: { columns: { id: true, name: true } },
      },
    });
    if (!expense) throw new AppError(ERROR_MESSAGES.EXPENSE_NOT_FOUND, 404);
    await GroupService.assertAccess(expense.groupId, userId);
    return presentExpense(expense);
  }

  static async getGroupExpenses(groupId: string, userId: string, page = 1, limit = 20) {
    await GroupService.assertAccess(groupId, userId);

    const groupExpenses = await db.query.expenses.findMany({
      where: eq(expenses.groupId, groupId),
      with: {
        payer: { columns: userColumns },
        splits: { ...byInsertion, with: { user: { columns: userColumns } } },
      },
      orderBy: [desc(expenses.expenseDate), sql`rowid desc`],
      limit,
      offset: (page - 1) * limit,
    });
    const [{ total }] = await db
      .select({ total: count() })
      .from(expenses)
      .where(eq(expenses.groupId, groupId));

    return {
      success: true as const,
      data: {
        expenses: groupExpenses.map(presentExpense),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  /** Payer or group admin; 404 for an unknown expense comes first. */
  private static async assertCanModify(expenseId: string, userId: string, verb: string) {
    const [expense] = await db
      .select({
        groupId: expenses.groupId,
        paidBy: expenses.paidBy,
        amountPaise: expenses.amountPaise,
        splitType: expenses.splitType,
      })
      .from(expenses)
      .where(eq(expenses.id, expenseId))
      .limit(1);
    if (!expense) throw new AppError(ERROR_MESSAGES.EXPENSE_NOT_FOUND, 404);
    const membership = await GroupService.getMembership(expense.groupId, userId);
    if (expense.paidBy !== userId && membership?.role !== 'admin') {
      throw new AppError(`Only payer or admin can ${verb} this expense`, 403);
    }
    return expense;
  }

  static async updateExpense(expenseId: string, userId: string, input: UpdateExpenseInput) {
    const expense = await ExpenseService.assertCanModify(expenseId, userId, 'update');

    const paidBy = input.paidBy ?? expense.paidBy;
    if (paidBy !== expense.paidBy && !(await GroupService.getMembership(expense.groupId, paidBy))) {
      throw new AppError(ERROR_MESSAGES.PAYER_NOT_MEMBER, 400);
    }

    const amountPaise = input.amount === undefined ? undefined : toUnits(toPaise, input.amount);
    const newTotal = amountPaise ?? expense.amountPaise;
    const splitType = input.splitType ?? expense.splitType;
    const typeChanged = splitType !== expense.splitType;
    const amountChanged = newTotal !== expense.amountPaise;

    let rows = input.splits ? splitRows(expenseId, input.splits) : undefined;
    if (!rows && (typeChanged || amountChanged)) {
      // An amount-only edit of an equal split re-divides among the same people; any other
      // change cannot be derived, so the client must send the new splits.
      if (typeChanged || splitType !== 'equal') {
        throw new AppError(ERROR_MESSAGES.SPLITS_REQUIRED, 400);
      }
      const existing = await db
        .select({ userId: expenseSplits.userId })
        .from(expenseSplits)
        .where(eq(expenseSplits.expenseId, expenseId))
        .orderBy(sql`rowid`);
      if (existing.length === 0) throw new AppError(ERROR_MESSAGES.SPLITS_REQUIRED, 400);
      rows = splitEqualPaise(
        expenseId,
        existing.map((s) => s.userId),
        newTotal,
      );
    }
    if (rows) {
      assertSplitsMatch(
        rows.map((r) => r.amountPaise),
        newTotal,
      );
      await ExpenseService.assertUsersExist(rows.map((r) => r.userId));
    }

    const update = db
      .update(expenses)
      .set({
        ...(amountPaise !== undefined && { amountPaise }),
        ...(input.description && { description: input.description }),
        ...(input.category && { category: input.category }),
        ...(input.expenseDate && { expenseDate: input.expenseDate }),
        ...(input.notes !== undefined && { notes: input.notes }),
        paidBy,
        splitType,
        updatedAt: new Date(),
      })
      .where(eq(expenses.id, expenseId));

    if (rows) {
      await db.batch([
        update,
        db.delete(expenseSplits).where(eq(expenseSplits.expenseId, expenseId)),
        db.insert(expenseSplits).values(rows),
      ]);
    } else {
      await update;
    }

    return {
      success: true as const,
      data: await ExpenseService.getExpenseById(expenseId, userId),
      message: 'Expense updated successfully / ଖର୍ଚ୍ଚ ସଫଳତାର ସହ ଅପଡେଟ୍ ହେଲା',
    };
  }

  static async deleteExpense(expenseId: string, userId: string) {
    await ExpenseService.assertCanModify(expenseId, userId, 'delete');
    await db.delete(expenses).where(and(eq(expenses.id, expenseId)));
    return {
      success: true as const,
      message: 'Expense deleted successfully / ଖର୍ଚ୍ଚ ସଫଳତାର ସହ ବିଲୋପ ହେଲା',
    };
  }
}

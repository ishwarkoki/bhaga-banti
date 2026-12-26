import { and, desc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { groupMembers, groups, recurringExpenses, users } from '@bhaga/db';
import type { RecurringExpense, RecurringSplit } from '@bhaga/db';
import { ERROR_MESSAGES, SUCCESS_MESSAGES } from '@bhaga/shared/constants';
import { basisPointsToPercent, fromPaise, hundredthsToShares, toPaise } from '@bhaga/shared/money';
import {
  MAX_CATCH_UP_OCCURRENCES,
  firstIndexOnOrAfter,
  occurrenceDate,
  todayIn,
  type RecurrenceFrequency,
} from '@bhaga/shared/recurrence';
import type {
  CreateRecurringExpenseInput,
  UpdateRecurringExpenseInput,
} from '@bhaga/shared/validators';
import { db } from '../db.js';
import { sendEmail } from '../email.js';
import { emailTemplates } from '../email-templates.js';
import type { Bindings } from '../env.js';
import { AppError } from '../errors.js';
import {
  ExpenseService,
  assertSplitsMatch,
  equalSplitUnits,
  expenseInsertStatements,
  splitUnits,
  toUnits,
} from './expense.service.js';
import { GroupService } from './group.service.js';

type UserView = { id: string; name: string; email: string; image: string | null };

const userColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  image: users.image,
};

/** Wire shape of a recurring template: explicit so `hc` infers every field. */
export interface RecurringExpenseView {
  id: string;
  groupId: string;
  paidBy: string;
  createdBy: string;
  payer: UserView;
  amount: number;
  description: string;
  category: string;
  notes: string | null;
  splitType: 'equal' | 'exact' | 'percentage' | 'shares';
  splits: {
    userId: string;
    amount: number;
    percentage: number | null;
    shares: number | null;
    user: UserView | null;
  }[];
  frequency: RecurrenceFrequency;
  startDate: string;
  endDate: string | null;
  nextRunDate: string | null;
  lastRunDate: string | null;
  paused: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type RunOptions = {
  env: Bindings;
  waitUntil: (promise: Promise<unknown>) => void;
};

export type RunSummary = { created: number; skipped: number; paused: number };

/** The IST midnight instant of a calendar date: what `expenseDate` stores for an occurrence. */
function occurrenceInstant(date: string): Date {
  return new Date(`${date}T00:00:00+05:30`);
}

/** Next run date for an index, or null once past the end date. */
function runDateFor(
  t: { startDate: string; frequency: RecurrenceFrequency; endDate: string | null },
  index: number,
): string | null {
  const date = occurrenceDate(t.startDate, t.frequency, index);
  return t.endDate && date > t.endDate ? null : date;
}

function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 5; depth += 1) {
    if (e instanceof Error && /UNIQUE constraint failed/i.test(e.message)) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Recurring expense templates and their materialisation. Money is integer paise in the
 * template JSON and the DB; rupees only on the wire. Occurrence dates come from
 * @bhaga/shared/recurrence (anchored on startDate, IST calendar dates). Materialisation is
 * idempotent: the unique (recurring_expense_id, occurrence_date) index rejects a duplicate and
 * each occurrence is one atomic batch together with the template advance.
 */
export class RecurringExpenseService {
  private static async present(rows: RecurringExpense[]): Promise<RecurringExpenseView[]> {
    if (rows.length === 0) return [];
    const ids = [
      ...new Set(rows.flatMap((r) => [r.paidBy, ...r.splits.map((s: RecurringSplit) => s.userId)])),
    ];
    const found = await db.select(userColumns).from(users).where(inArray(users.id, ids));
    const byId = new Map<string, UserView>(found.map((u) => [u.id, u]));
    return rows.map((r) => {
      const { amountPaise, splits, ...rest } = r;
      return {
        id: rest.id,
        groupId: rest.groupId,
        paidBy: rest.paidBy,
        createdBy: rest.createdBy,
        payer: byId.get(rest.paidBy) ?? { id: rest.paidBy, name: '', email: '', image: null },
        amount: fromPaise(amountPaise),
        description: rest.description,
        category: rest.category,
        notes: rest.notes,
        splitType: rest.splitType,
        splits: splits.map((s: RecurringSplit) => ({
          userId: s.userId,
          amount: fromPaise(s.amountPaise),
          percentage: s.percentageBp === null ? null : basisPointsToPercent(s.percentageBp),
          shares: s.sharesHundredths === null ? null : hundredthsToShares(s.sharesHundredths),
          user: byId.get(s.userId) ?? null,
        })),
        frequency: rest.frequency,
        startDate: rest.startDate,
        endDate: rest.endDate,
        nextRunDate: rest.nextRunDate,
        lastRunDate: rest.lastRunDate,
        paused: rest.paused,
        createdAt: rest.createdAt,
        updatedAt: rest.updatedAt,
      };
    });
  }

  private static async getRow(id: string) {
    const [row] = await db.select().from(recurringExpenses).where(eq(recurringExpenses.id, id));
    return row;
  }

  static async create(
    groupId: string,
    userId: string,
    input: CreateRecurringExpenseInput,
    opts?: RunOptions,
  ) {
    await GroupService.assertAccess(groupId, userId);

    const totalPaise = toUnits(toPaise, input.amount);
    const splits = splitUnits(input.splits);
    assertSplitsMatch(
      splits.map((s) => s.amountPaise),
      totalPaise,
    );
    await ExpenseService.assertUsersExist(splits.map((s) => s.userId));

    const today = todayIn();
    const nextIndex = firstIndexOnOrAfter(
      input.startDate,
      input.frequency,
      today,
      input.skipStart ? 1 : 0,
    );
    const endDate = input.endDate ?? null;
    const id = crypto.randomUUID();
    await db.insert(recurringExpenses).values({
      id,
      groupId,
      paidBy: userId,
      createdBy: userId,
      amountPaise: totalPaise,
      description: input.description,
      category: input.category,
      notes: input.notes || null,
      splitType: input.splitType,
      splits,
      frequency: input.frequency,
      startDate: input.startDate,
      endDate,
      nextIndex,
      nextRunDate: runDateFor({ ...input, endDate }, nextIndex),
    });

    let row = (await RecurringExpenseService.getRow(id))!;
    if (row.nextRunDate === today) {
      await RecurringExpenseService.processTemplate(row, today, opts);
      row = (await RecurringExpenseService.getRow(id))!;
    }
    return {
      success: true as const,
      data: (await RecurringExpenseService.present([row]))[0],
      message: SUCCESS_MESSAGES.RECURRING_CREATED,
    };
  }

  static async list(groupId: string, userId: string) {
    await GroupService.assertAccess(groupId, userId);
    const rows = await db
      .select()
      .from(recurringExpenses)
      .where(eq(recurringExpenses.groupId, groupId))
      .orderBy(desc(recurringExpenses.createdAt), sql`rowid desc`);
    return {
      success: true as const,
      data: { recurring: await RecurringExpenseService.present(rows) },
    };
  }

  /** 404 group, 403 non-member, 404 template (also for another group's), 403 unless creator/admin. */
  private static async assertCanChange(groupId: string, id: string, userId: string) {
    const { membership } = await GroupService.assertAccess(groupId, userId);
    const row = await RecurringExpenseService.getRow(id);
    if (!row || row.groupId !== groupId) {
      throw new AppError(ERROR_MESSAGES.RECURRING_NOT_FOUND, 404);
    }
    if (row.createdBy !== userId && membership.role !== 'admin') {
      throw new AppError(ERROR_MESSAGES.RECURRING_FORBIDDEN, 403);
    }
    return row;
  }

  static async update(
    groupId: string,
    id: string,
    userId: string,
    input: UpdateRecurringExpenseInput,
  ) {
    const row = await RecurringExpenseService.assertCanChange(groupId, id, userId);

    const amountPaise =
      input.amount === undefined ? row.amountPaise : toUnits(toPaise, input.amount);
    const splitType = input.splitType ?? row.splitType;
    const typeChanged = splitType !== row.splitType;
    const amountChanged = amountPaise !== row.amountPaise;

    let splits = input.splits ? splitUnits(input.splits) : undefined;
    if (!splits && (typeChanged || amountChanged)) {
      // Same rule as expenses: only an amount-only edit of an equal split can be re-derived.
      if (typeChanged || splitType !== 'equal') {
        throw new AppError(ERROR_MESSAGES.SPLITS_REQUIRED, 400);
      }
      splits = equalSplitUnits(
        row.splits.map((s: RecurringSplit) => s.userId),
        amountPaise,
      );
    }
    if (splits) {
      assertSplitsMatch(
        splits.map((s) => s.amountPaise),
        amountPaise,
      );
      await ExpenseService.assertUsersExist(splits.map((s) => s.userId));
    }

    const schedule: Partial<typeof recurringExpenses.$inferInsert> = {};
    if (input.endDate !== undefined) {
      if (input.endDate !== null && input.endDate < row.startDate) {
        throw new AppError(ERROR_MESSAGES.INVALID_END_DATE, 400);
      }
      let nextIndex = row.nextIndex;
      // A finished schedule whose end date is extended resumes from today, never backfilling.
      if (row.nextRunDate === null) {
        nextIndex = firstIndexOnOrAfter(row.startDate, row.frequency, todayIn(), nextIndex);
      }
      schedule.endDate = input.endDate;
      schedule.nextIndex = nextIndex;
      schedule.nextRunDate = runDateFor({ ...row, endDate: input.endDate }, nextIndex);
    }

    await db
      .update(recurringExpenses)
      .set({
        amountPaise,
        splitType,
        ...(splits && { splits }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.category !== undefined && { category: input.category }),
        ...(input.notes !== undefined && { notes: input.notes }),
        ...schedule,
        updatedAt: new Date(),
      })
      .where(eq(recurringExpenses.id, id));

    return {
      success: true as const,
      data: (
        await RecurringExpenseService.present([(await RecurringExpenseService.getRow(id))!])
      )[0],
      message: SUCCESS_MESSAGES.RECURRING_UPDATED,
    };
  }

  static async setPaused(groupId: string, id: string, userId: string, paused: boolean) {
    const row = await RecurringExpenseService.assertCanChange(groupId, id, userId);
    const set: Partial<typeof recurringExpenses.$inferInsert> = { paused, updatedAt: new Date() };
    if (!paused) {
      // Resuming skips the paused period: no backfill of occurrences missed meanwhile.
      const nextIndex = firstIndexOnOrAfter(row.startDate, row.frequency, todayIn(), row.nextIndex);
      set.nextIndex = nextIndex;
      set.nextRunDate = runDateFor(row, nextIndex);
    }
    await db.update(recurringExpenses).set(set).where(eq(recurringExpenses.id, id));
    return {
      success: true as const,
      data: (
        await RecurringExpenseService.present([(await RecurringExpenseService.getRow(id))!])
      )[0],
      message: paused ? SUCCESS_MESSAGES.RECURRING_PAUSED : SUCCESS_MESSAGES.RECURRING_RESUMED,
    };
  }

  /** Generated expenses stay (their recurring_expense_id becomes null via the FK). */
  static async delete(groupId: string, id: string, userId: string) {
    await RecurringExpenseService.assertCanChange(groupId, id, userId);
    await db.delete(recurringExpenses).where(eq(recurringExpenses.id, id));
    return { success: true as const, message: SUCCESS_MESSAGES.RECURRING_DELETED };
  }

  // -------------------------------------------------------------------------
  // Scheduler
  // -------------------------------------------------------------------------

  /** Materialises every due occurrence (see class docs). Safe to run any number of times. */
  static async runDue(now: Date, opts: RunOptions): Promise<RunSummary> {
    const today = todayIn(now);
    const due = await db
      .select()
      .from(recurringExpenses)
      .where(
        and(
          eq(recurringExpenses.paused, false),
          isNotNull(recurringExpenses.nextRunDate),
          lte(recurringExpenses.nextRunDate, today),
        ),
      );
    const summary: RunSummary = { created: 0, skipped: 0, paused: 0 };
    for (const template of due) {
      try {
        const r = await RecurringExpenseService.processTemplate(template, today, opts);
        summary.created += r.created;
        summary.skipped += r.skipped;
        summary.paused += r.paused;
      } catch (err) {
        // One failing template must not stop the others; it stays due for the next run.
        console.error(
          JSON.stringify({
            level: 'error',
            msg: 'Recurring run failed',
            recurringExpenseId: template.id,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    }
    return summary;
  }

  /** Pauses a template whose group/payer/split users can no longer take expenses. */
  private static async invalidReason(t: RecurringExpense): Promise<string | null> {
    const [group] = await db
      .select({ isArchived: groups.isArchived })
      .from(groups)
      .where(eq(groups.id, t.groupId));
    if (!group) return 'group missing';
    if (group.isArchived === 'true') return 'group archived';
    const [payer] = await db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, t.groupId), eq(groupMembers.userId, t.paidBy)));
    if (!payer) return 'payer is no longer a member';
    const splitUsers = [...new Set(t.splits.map((s: RecurringSplit) => s.userId))];
    const found = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, splitUsers));
    if (found.length !== splitUsers.length) return 'a split user no longer exists';
    return null;
  }

  private static async processTemplate(
    t: RecurringExpense,
    today: string,
    opts?: RunOptions,
  ): Promise<RunSummary> {
    const summary: RunSummary = { created: 0, skipped: 0, paused: 0 };

    const reason = await RecurringExpenseService.invalidReason(t);
    if (reason) {
      await db
        .update(recurringExpenses)
        .set({ paused: true, updatedAt: new Date() })
        .where(eq(recurringExpenses.id, t.id));
      console.warn(
        JSON.stringify({
          level: 'warn',
          msg: 'Recurring expense paused',
          recurringExpenseId: t.id,
          groupId: t.groupId,
          paidBy: t.paidBy,
          reason,
        }),
      );
      summary.paused = 1;
      return summary;
    }

    let index = t.nextIndex;
    for (let n = 0; n < MAX_CATCH_UP_OCCURRENCES; n += 1) {
      const date = occurrenceDate(t.startDate, t.frequency, index);
      if (date > today || (t.endDate && date > t.endDate)) break;

      const nextIndex = index + 1;
      const advance = db
        .update(recurringExpenses)
        .set({
          nextIndex,
          nextRunDate: runDateFor(t, nextIndex),
          lastRunDate: date,
          updatedAt: new Date(),
        })
        // Optimistic: only advance from the index we read.
        .where(and(eq(recurringExpenses.id, t.id), eq(recurringExpenses.nextIndex, index)));

      try {
        await db.batch([
          ...expenseInsertStatements(
            {
              id: crypto.randomUUID(),
              groupId: t.groupId,
              paidBy: t.paidBy,
              amountPaise: t.amountPaise,
              description: t.description,
              category: t.category,
              expenseDate: occurrenceInstant(date),
              splitType: t.splitType,
              notes: t.notes,
              isRecurring: 'true',
              recurringExpenseId: t.id,
              occurrenceDate: date,
            },
            t.splits,
          ),
          advance,
        ]);
        summary.created += 1;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        // Already materialised (concurrent or repeated run): just move the template on.
        await advance;
        summary.skipped += 1;
      }
      index = nextIndex;
    }

    if (summary.created > 0 && opts) {
      RecurringExpenseService.notify(t, summary.created, opts);
    }
    return summary;
  }

  /** Best-effort new-expense emails to the other members, one per created occurrence. */
  private static notify(t: RecurringExpense, count: number, opts: RunOptions) {
    const send = async () => {
      const [group] = await db
        .select({ name: groups.name })
        .from(groups)
        .where(eq(groups.id, t.groupId));
      const [payer] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, t.paidBy));
      const members = await db.query.groupMembers.findMany({
        where: eq(groupMembers.groupId, t.groupId),
        with: { user: { columns: { id: true, email: true } } },
      });
      const amount = fromPaise(t.amountPaise).toFixed(2);
      const recipients = members.filter((m) => m.userId !== t.paidBy).map((m) => m.user.email);
      await Promise.all(
        recipients.flatMap((to) =>
          Array.from({ length: count }, () =>
            sendEmail(
              opts.env,
              emailTemplates.newExpense(
                to,
                group?.name ?? '',
                payer?.name ?? '',
                amount,
                t.description,
              ),
            ),
          ),
        ),
      );
    };
    opts.waitUntil(send().catch((err) => console.warn('Recurring notification failed', err)));
  }
}

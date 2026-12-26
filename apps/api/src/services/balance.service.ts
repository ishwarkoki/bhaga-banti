import { eq, inArray, sql } from 'drizzle-orm';
import { expenses, groupMembers, groups, settlements, users } from '@bhaga/db/sqlite';
import { simplifyDebtsPaise } from '@bhaga/shared/calculations';
import { fromPaise } from '@bhaga/shared/money';
import { db } from '../db.js';
import { GroupService } from './group.service.js';

interface PaiseBalance {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  paid: number;
  owes: number;
  net: number;
}

const toWire = ({ paid, owes, net, ...who }: PaiseBalance) => ({
  ...who,
  paid: fromPaise(paid),
  owes: fromPaise(owes),
  net: fromPaise(net),
});

/**
 * Port of src/services/balance.service.ts + ExpenseService.calculateGroupBalances onto D1.
 * All arithmetic is integer paise; only the final response is converted to rupees.
 * Deliberate fixes vs Express (see tests/http/balances.test.ts `FIXED in Hono`):
 * - `paid`/`owes` are exact (no float artefacts like 0.30000000000000004)
 * - a settlement involving a user with no expense activity adds that user to the list
 *   and is applied to both sides, so nets always sum to exactly 0
 * - an unknown group is 404 (existence before membership); non-members still get 403
 */
export class BalanceService {
  /** Per-user balances in paise, expenses first, then settlements; sorted by net desc. */
  private static async computeBalances(groupId: string): Promise<PaiseBalance[]> {
    const groupExpenses = await db.query.expenses.findMany({
      where: eq(expenses.groupId, groupId),
      orderBy: sql`rowid`,
      with: { splits: { orderBy: sql`rowid` } },
    });
    const groupSettlements = await db
      .select()
      .from(settlements)
      .where(eq(settlements.groupId, groupId))
      .orderBy(sql`rowid`);

    // Accumulate in first-seen order (stable tie-breaking for the net sort).
    const totals = new Map<string, { paid: number; owes: number }>();
    const entry = (id: string) => {
      let t = totals.get(id);
      if (!t) totals.set(id, (t = { paid: 0, owes: 0 }));
      return t;
    };
    for (const e of groupExpenses) {
      entry(e.paidBy).paid += e.amountPaise;
      for (const s of e.splits) entry(s.userId).owes += s.amountPaise;
    }
    for (const s of groupSettlements) {
      entry(s.fromUserId).paid += s.amountPaise;
      entry(s.toUserId).owes += s.amountPaise;
    }

    const ids = [...totals.keys()];
    if (ids.length === 0) return [];
    const people = await db
      .select({ id: users.id, name: users.name, email: users.email, image: users.image })
      .from(users)
      .where(inArray(users.id, ids));
    const byId = new Map(people.map((p) => [p.id, p]));

    const balances: PaiseBalance[] = [];
    for (const [userId, t] of totals) {
      const person = byId.get(userId);
      if (!person) continue;
      balances.push({
        userId,
        name: person.name,
        email: person.email,
        image: person.image ?? null,
        paid: t.paid,
        owes: t.owes,
        net: t.paid - t.owes,
      });
    }
    return balances.sort((a, b) => b.net - a.net);
  }

  static async getGroupBalances(groupId: string, userId: string) {
    const { group } = await GroupService.assertAccess(groupId, userId);
    const [full] = await db
      .select({ id: groups.id, name: groups.name, currency: groups.currency })
      .from(groups)
      .where(eq(groups.id, group.id))
      .limit(1);
    const balances = await BalanceService.computeBalances(groupId);
    return {
      success: true as const,
      data: { group: full, balances: balances.map(toWire) },
    };
  }

  private static async upiIds(userIds: string[]) {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return new Map<string, string | null>();
    const rows = await db
      .select({ id: users.id, upiId: users.upiId })
      .from(users)
      .where(inArray(users.id, ids));
    return new Map(rows.map((r) => [r.id, r.upiId]));
  }

  static async getSimplifiedDebts(groupId: string, userId: string) {
    const { data } = await BalanceService.getGroupBalances(groupId, userId);
    const paiseBalances = await BalanceService.computeBalances(groupId);
    const simplified = simplifyDebtsPaise(
      paiseBalances.map((b) => ({
        userId: b.userId,
        userName: b.name,
        userEmail: b.email,
        userImage: b.image,
        amountPaise: b.net,
      })),
    );
    // FIXED in Hono: payers/payees carry `upiId` (nullable) for the "Pay with UPI" link.
    const upiById = await BalanceService.upiIds(
      simplified.flatMap((t) => [t.from.userId, t.to.userId]),
    );
    const withUpi = <P extends { userId: string }>(p: P) => ({
      ...p,
      upiId: upiById.get(p.userId) ?? null,
    });
    const debts = simplified.map(({ amountPaise, from, to }) => ({
      from: withUpi(from),
      to: withUpi(to),
      amount: fromPaise(amountPaise),
    }));
    return {
      success: true as const,
      data: {
        group: data.group,
        originalBalances: data.balances,
        simplifiedDebts: debts,
        totalTransactions: debts.length,
      },
    };
  }

  static async getUserTotalBalance(userId: string) {
    const memberships = await db
      .select({ groupId: groupMembers.groupId, groupName: groups.name })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(eq(groupMembers.userId, userId))
      .orderBy(sql`group_member.rowid`);

    let totalOwed = 0;
    let totalOwes = 0;
    const groupBalances: { groupId: string; groupName: string; balance: number }[] = [];
    for (const m of memberships) {
      const mine = (await BalanceService.computeBalances(m.groupId)).find(
        (b) => b.userId === userId,
      );
      if (!mine) continue;
      groupBalances.push({ groupId: m.groupId, groupName: m.groupName, balance: mine.net });
      if (mine.net > 0) totalOwed += mine.net;
      else totalOwes += -mine.net;
    }
    groupBalances.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));

    return {
      success: true as const,
      data: {
        totalOwed: fromPaise(totalOwed),
        totalOwes: fromPaise(totalOwes),
        netBalance: fromPaise(totalOwed - totalOwes),
        groupBalances: groupBalances.map((g) => ({ ...g, balance: fromPaise(g.balance) })),
      },
    };
  }
}

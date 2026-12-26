import { eq, inArray } from 'drizzle-orm';
import { expenses, groupMembers, groups, settlements } from '@bhaga/db';
import { fromPaise } from '@bhaga/shared/money';
import { db } from '../db.js';

const userColumns = { id: true, name: true, email: true, image: true } as const;
const groupColumns = { id: true, name: true } as const;

const time = (date: Date) => date.toISOString();

/**
 * Activity feed derived from existing expenses and settlements across the groups the user
 * belongs to (archived groups included, so their history stays readable). No event table:
 * edits and deletes show up immediately because the feed reads the current rows.
 */
export class ActivityService {
  static async getUserActivity(userId: string, page = 1, limit = 20) {
    const memberships = await db
      .select({ id: groups.id })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(eq(groupMembers.userId, userId));
    const groupIds = memberships.map((membership) => membership.id);

    if (groupIds.length === 0) {
      return {
        success: true as const,
        data: {
          activities: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        },
      };
    }

    const [expenseRows, settlementRows] = await Promise.all([
      db.query.expenses.findMany({
        where: inArray(expenses.groupId, groupIds),
        with: {
          payer: { columns: userColumns },
          group: { columns: groupColumns },
        },
      }),
      db.query.settlements.findMany({
        where: inArray(settlements.groupId, groupIds),
        with: {
          fromUser: { columns: userColumns },
          toUser: { columns: userColumns },
          group: { columns: groupColumns },
        },
      }),
    ]);

    const activities = [
      ...expenseRows.map((expense) => ({
        id: expense.id,
        type: 'expense' as const,
        group: expense.group,
        actor: expense.payer,
        amount: fromPaise(expense.amountPaise),
        description: expense.description,
        category: expense.category,
        splitType: expense.splitType,
        occurredAt: time(expense.expenseDate),
        createdAt: time(expense.createdAt),
      })),
      ...settlementRows.map((settlement) => ({
        id: settlement.id,
        type: 'settlement' as const,
        group: settlement.group,
        actor: settlement.fromUser,
        toUser: settlement.toUser,
        amount: fromPaise(settlement.amountPaise),
        method: settlement.method,
        notes: settlement.notes,
        occurredAt: time(settlement.settledAt),
        createdAt: time(settlement.createdAt),
      })),
    ].sort((a, b) => {
      const occurred = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
      if (occurred !== 0) return occurred;
      const created = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (created !== 0) return created;
      return b.id.localeCompare(a.id);
    });

    const total = activities.length;
    const offset = (page - 1) * limit;

    return {
      success: true as const,
      data: {
        activities: activities.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }
}

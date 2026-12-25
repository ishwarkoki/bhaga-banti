import { count, desc, eq, or, sql } from 'drizzle-orm';
import { settlements } from '@bhaga/db/sqlite';
import { ERROR_MESSAGES, SUCCESS_MESSAGES } from '@bhaga/shared/constants';
import { fromPaise, toPaise } from '@bhaga/shared/money';
import type { CreateSettlementInput } from '@bhaga/shared/validators';
import { db } from '../db.js';
import { AppError } from '../errors.js';
import { GroupService } from './group.service.js';

const userColumns = { id: true, name: true, email: true, image: true } as const;

/** Rupee JSON shape: DB `amountPaise` becomes `amount` (rupees). */
const toWire = <T extends { amountPaise: number }>({ amountPaise, ...rest }: T) => ({
  ...rest,
  amount: fromPaise(amountPaise),
});

/**
 * Port of src/services/settlement.service.ts onto D1. Deliberate fixes vs Express
 * (see tests/http/settlements.test.ts `FIXED in Hono`): Express's relational reads
 * threw (no `relations()` for settlements), so create answered 500 after inserting,
 * lists always 500'd and delete never worked. Here they all work, an unknown
 * settlement is 404, an unknown group is 404 (existence before membership) and an
 * amount with more than 2 decimals is 400.
 */
export class SettlementService {
  static async createSettlement(fromUserId: string, input: CreateSettlementInput) {
    const { groupId, toUserId, amount, method, notes } = input;

    if (fromUserId === toUserId) {
      throw new AppError(ERROR_MESSAGES.CANNOT_SETTLE_SELF, 400);
    }

    let amountPaise: number;
    try {
      amountPaise = toPaise(amount);
    } catch {
      throw new AppError(ERROR_MESSAGES.INVALID_SETTLEMENT, 400);
    }

    await GroupService.assertGroupExists(groupId);
    const [fromMember, toMember] = await Promise.all([
      GroupService.getMembership(groupId, fromUserId),
      GroupService.getMembership(groupId, toUserId),
    ]);
    if (!fromMember || !toMember) {
      throw new AppError(ERROR_MESSAGES.GROUP_ACCESS_DENIED, 403);
    }

    const id = crypto.randomUUID();
    await db.insert(settlements).values({
      id,
      groupId,
      fromUserId,
      toUserId,
      amountPaise,
      method,
      notes: notes || null,
      settledAt: new Date(),
    });

    const settlement = await SettlementService.getSettlementById(id);
    return {
      success: true as const,
      data: settlement,
      message: SUCCESS_MESSAGES.SETTLEMENT_RECORDED,
    };
  }

  static async getSettlementById(settlementId: string) {
    const settlement = await db.query.settlements.findFirst({
      where: eq(settlements.id, settlementId),
      with: {
        fromUser: { columns: userColumns },
        toUser: { columns: userColumns },
        group: { columns: { id: true, name: true } },
      },
    });
    if (!settlement) throw new AppError('Settlement not found', 404);
    return toWire(settlement);
  }

  static async getGroupSettlements(groupId: string, userId: string, page = 1, limit = 20) {
    await GroupService.assertAccess(groupId, userId);

    const rows = await db.query.settlements.findMany({
      where: eq(settlements.groupId, groupId),
      with: { fromUser: { columns: userColumns }, toUser: { columns: userColumns } },
      orderBy: [desc(settlements.settledAt), sql`rowid desc`],
      limit,
      offset: (page - 1) * limit,
    });
    const [{ total }] = await db
      .select({ total: count() })
      .from(settlements)
      .where(eq(settlements.groupId, groupId));

    return {
      success: true as const,
      data: {
        settlements: rows.map(toWire),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  static async getUserSettlements(userId: string, page = 1, limit = 20) {
    const involved = or(eq(settlements.fromUserId, userId), eq(settlements.toUserId, userId));

    const rows = await db.query.settlements.findMany({
      where: involved,
      with: {
        fromUser: { columns: userColumns },
        toUser: { columns: userColumns },
        group: { columns: { id: true, name: true } },
      },
      orderBy: [desc(settlements.settledAt), sql`rowid desc`],
      limit,
      offset: (page - 1) * limit,
    });
    const [{ total }] = await db.select({ total: count() }).from(settlements).where(involved);

    return {
      success: true as const,
      data: {
        settlements: rows.map((s) => {
          const isPayer = s.fromUserId === userId;
          return {
            ...toWire(s),
            type: isPayer ? ('paid' as const) : ('received' as const),
            otherUser: isPayer ? s.toUser : s.fromUser,
          };
        }),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  static async deleteSettlement(settlementId: string, userId: string) {
    const settlement = await SettlementService.getSettlementById(settlementId);
    const membership = await GroupService.getMembership(settlement.group.id, userId);

    const canDelete =
      settlement.fromUser.id === userId ||
      settlement.toUser.id === userId ||
      membership?.role === 'admin';
    if (!canDelete) {
      throw new AppError('Not authorized to delete this settlement', 403);
    }

    await db.delete(settlements).where(eq(settlements.id, settlementId));
    return { success: true as const, message: SUCCESS_MESSAGES.SETTLEMENT_DELETED };
  }
}

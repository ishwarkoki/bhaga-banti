import { and, count, eq, sql } from 'drizzle-orm';
import { groupMembers, groups, users } from '@bhaga/db/sqlite';
import { ERROR_MESSAGES, SUCCESS_MESSAGES } from '@bhaga/shared/constants';
import type { CreateGroupInput, UpdateGroupInput } from '@bhaga/shared/validators';
import { db } from '../db.js';
import { AppError } from '../errors.js';

const userColumns = { id: true, name: true, email: true, image: true } as const;

/**
 * Insertion order for membership lists. Without it SQLite walks whichever index it
 * picks (e.g. the (group_id, user_id) unique index -> random uuid order); Express on
 * Postgres returned heap (insertion) order.
 */
const byInsertion = { orderBy: sql`rowid` };

/**
 * Port of src/services/group.service.ts onto D1. Same envelopes and messages, with
 * these deliberate fixes (see tests/http/groups.test.ts `FIXED in Hono`):
 * - an unknown group is 404 (existence is checked before membership); existing
 *   groups still answer 403 to non-members
 * - addMember: unknown user -> 404, duplicate -> 409 (unique index backs it up)
 * - removeMember: a user who is not a member -> 404
 */
export class GroupService {
  /** 404 unless the group exists. */
  static async assertGroupExists(groupId: string) {
    const [group] = await db
      .select({ id: groups.id, name: groups.name })
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1);
    if (!group) throw new AppError(ERROR_MESSAGES.GROUP_NOT_FOUND, 404);
    return group;
  }

  static async getMembership(groupId: string, userId: string) {
    return db.query.groupMembers.findFirst({
      where: and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)),
    });
  }

  /** 404 for an unknown group, then 403 unless `userId` is a member (an admin when `admin`). */
  static async assertAccess(
    groupId: string,
    userId: string,
    { admin = false, message = ERROR_MESSAGES.GROUP_ACCESS_DENIED } = {},
  ) {
    const group = await GroupService.assertGroupExists(groupId);
    const membership = await GroupService.getMembership(groupId, userId);
    if (!membership || (admin && membership.role !== 'admin')) {
      throw new AppError(message, 403);
    }
    return { group, membership };
  }

  static async createGroup(userId: string, input: CreateGroupInput) {
    const groupId = crypto.randomUUID();
    const [group] = await db
      .insert(groups)
      .values({
        id: groupId,
        name: input.name,
        description: input.description || null,
        createdBy: userId,
      })
      .returning();
    await db
      .insert(groupMembers)
      .values({ id: crypto.randomUUID(), groupId, userId, role: 'admin' });

    return { success: true as const, data: group, message: SUCCESS_MESSAGES.GROUP_CREATED };
  }

  static async getGroupById(groupId: string, userId: string) {
    await GroupService.assertAccess(groupId, userId);
    const group = await db.query.groups.findFirst({
      where: eq(groups.id, groupId),
      with: {
        // FIXED in Hono: members carry `upiId` (nullable) so the web can build "Pay with UPI".
        members: {
          ...byInsertion,
          with: { user: { columns: { ...userColumns, upiId: true } } },
        },
        creator: { columns: userColumns },
      },
    });
    if (!group) throw new AppError(ERROR_MESSAGES.GROUP_NOT_FOUND, 404);
    return { success: true as const, data: group };
  }

  static async getUserGroups(userId: string, page = 1, limit = 20) {
    const userGroups = await db.query.groupMembers.findMany({
      where: eq(groupMembers.userId, userId),
      ...byInsertion,
      with: {
        group: {
          with: {
            members: { ...byInsertion, with: { user: { columns: userColumns } } },
            creator: { columns: { id: true, name: true, email: true } },
          },
        },
      },
      limit,
      offset: (page - 1) * limit,
    });
    const [{ total }] = await db
      .select({ total: count() })
      .from(groupMembers)
      .where(eq(groupMembers.userId, userId));

    return {
      success: true as const,
      data: {
        groups: userGroups.map((membership) => membership.group),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  static async updateGroup(groupId: string, userId: string, input: UpdateGroupInput) {
    await GroupService.assertAccess(groupId, userId, { admin: true });
    const [updatedGroup] = await db
      .update(groups)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(groups.id, groupId))
      .returning();
    return {
      success: true as const,
      data: updatedGroup,
      message: 'Group updated successfully / ଗ୍ରୁପ୍ ସଫଳତାର ସହ ଅପଡେଟ୍ ହେଲା',
    };
  }

  static async deleteGroup(groupId: string, userId: string) {
    await GroupService.assertAccess(groupId, userId, { admin: true });
    await db.delete(groups).where(eq(groups.id, groupId));
    return {
      success: true as const,
      message: 'Group deleted successfully / ଗ୍ରୁପ୍ ସଫଳତାର ସହ ବିଲୋପ ହେଲା',
    };
  }

  /** Returns the envelope plus what the route needs for the added-to-group email. */
  static async addMember(groupId: string, actorId: string, newUserId: string) {
    const { group } = await GroupService.assertAccess(groupId, actorId, { admin: true });

    const user = await db.query.users.findFirst({
      where: eq(users.id, newUserId),
      columns: { id: true, email: true, name: true },
    });
    if (!user) throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, 404);

    if (await GroupService.getMembership(groupId, newUserId)) {
      throw new AppError(ERROR_MESSAGES.ALREADY_MEMBER, 409);
    }

    let member;
    try {
      [member] = await db
        .insert(groupMembers)
        .values({ id: crypto.randomUUID(), groupId, userId: newUserId, role: 'member' })
        .returning();
    } catch (err) {
      // Concurrent add lost the race against group_member_group_user_unique.
      if (String((err as Error)?.cause ?? err).includes('UNIQUE constraint failed')) {
        throw new AppError(ERROR_MESSAGES.ALREADY_MEMBER, 409);
      }
      throw err;
    }

    return {
      result: {
        success: true as const,
        data: member,
        message: 'Member added successfully / ସଦସ୍ୟ ସଫଳତାର ସହ ଯୋଡ଼ାଗଲେ',
      },
      group,
      user,
    };
  }

  static async removeMember(groupId: string, actorId: string, memberId: string) {
    await GroupService.assertAccess(groupId, actorId, { admin: true });
    if (memberId === actorId) {
      throw new AppError('Cannot remove yourself / ନିଜକୁ ବାହାର କରିପାରିବେ ନାହିଁ', 400);
    }
    const removed = await db
      .delete(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, memberId)))
      .returning({ id: groupMembers.id });
    if (removed.length === 0) throw new AppError(ERROR_MESSAGES.NOT_A_MEMBER, 404);
    return {
      success: true as const,
      message: 'Member removed successfully / ସଦସ୍ୟ ସଫଳତାର ସହ ବାହାର କରାଗଲେ',
    };
  }

  static async isGroupMember(groupId: string, userId: string): Promise<boolean> {
    return Boolean(await GroupService.getMembership(groupId, userId));
  }

  static async getGroupMembers(groupId: string) {
    const members = await db.query.groupMembers.findMany({
      where: eq(groupMembers.groupId, groupId),
      ...byInsertion,
      with: { user: { columns: { ...userColumns, phone: true } } },
    });
    return members.map((m) => ({ ...m.user, role: m.role, joinedAt: m.joinedAt }));
  }
}

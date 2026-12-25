import { and, desc, eq, sql } from 'drizzle-orm';
import { groupMembers, groups, invitations, users } from '@bhaga/db/sqlite';
import { ERROR_MESSAGES, INVITE_EXPIRY_DAYS, SUCCESS_MESSAGES } from '@bhaga/shared/constants';
import { db } from '../db.js';
import { AppError } from '../errors.js';
import { GroupService } from './group.service.js';

const DAY_MS = 86_400_000;

/** 32 crypto-secure random bytes as 64 lowercase hex chars. */
function generateToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Port of src/services/invite.service.ts onto D1. Deliberate fixes (see
 * tests/http/invites.test.ts `FIXED in Hono`):
 * - validate / accept / list-for-group work (Express always 500s: no relations on invitations)
 * - an unknown group is 404 for create/list (existence is checked before admin rights)
 * - accept claims the invite with a conditional UPDATE so it cannot be used twice
 * The invite email is sent by the route via waitUntil, not here.
 */
export class InviteService {
  static inviteLink(frontendUrl: string, token: string) {
    return `${frontendUrl}/invite/${token}`;
  }

  static async createInvite(
    groupId: string,
    invitedBy: string,
    frontendUrl: string,
    email?: string,
  ) {
    const { group } = await GroupService.assertAccess(groupId, invitedBy, { admin: true });
    const [inviter] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, invitedBy))
      .limit(1);
    if (!inviter) throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, 404);

    const token = generateToken();
    const [invite] = await db
      .insert(invitations)
      .values({
        id: crypto.randomUUID(),
        groupId,
        invitedBy,
        token,
        email: email || null,
        status: 'pending',
        expiresAt: new Date(Date.now() + INVITE_EXPIRY_DAYS * DAY_MS),
      })
      .returning();

    const inviteLink = InviteService.inviteLink(frontendUrl, token);
    return {
      result: {
        success: true as const,
        data: {
          invite: { ...invite, inviteLink },
          message: SUCCESS_MESSAGES.INVITE_SENT,
        },
      },
      group,
      inviter,
      inviteLink,
    };
  }

  static async validateInvite(token: string) {
    const [row] = await db
      .select({
        invite: invitations,
        group: { id: groups.id, name: groups.name, description: groups.description },
        invitedBy: { id: users.id, name: users.name, email: users.email, image: users.image },
      })
      .from(invitations)
      .innerJoin(groups, eq(groups.id, invitations.groupId))
      .innerJoin(users, eq(users.id, invitations.invitedBy))
      .where(eq(invitations.token, token))
      .limit(1);

    if (!row) throw new AppError(ERROR_MESSAGES.INVITE_INVALID, 404);
    const { invite } = row;
    if (invite.status === 'accepted') throw new AppError(ERROR_MESSAGES.INVITE_ALREADY_USED, 400);
    if (invite.status === 'revoked') throw new AppError(ERROR_MESSAGES.INVITE_REVOKED, 400);
    if (invite.status === 'expired' || new Date() > invite.expiresAt) {
      throw new AppError(ERROR_MESSAGES.INVITE_EXPIRED, 400);
    }

    return {
      success: true as const,
      data: {
        invite: {
          id: invite.id,
          token: invite.token,
          status: invite.status,
          expiresAt: invite.expiresAt,
        },
        group: row.group,
        invitedBy: row.invitedBy,
      },
      groupId: invite.groupId,
    };
  }

  static async acceptInvite(token: string, userId: string) {
    const { groupId, data } = await InviteService.validateInvite(token);

    if (await GroupService.getMembership(groupId, userId)) {
      throw new AppError(ERROR_MESSAGES.ALREADY_MEMBER, 400);
    }

    // Claim the invite first: only one concurrent accept can flip pending -> accepted.
    const claimed = await db
      .update(invitations)
      .set({ status: 'accepted', acceptedAt: new Date(), acceptedBy: userId })
      .where(and(eq(invitations.id, data.invite.id), eq(invitations.status, 'pending')))
      .returning({ id: invitations.id });
    if (claimed.length === 0) throw new AppError(ERROR_MESSAGES.INVITE_ALREADY_USED, 400);

    await db
      .insert(groupMembers)
      .values({ id: crypto.randomUUID(), groupId, userId, role: 'member' });

    return {
      success: true as const,
      data: { group: { id: data.group.id, name: data.group.name } },
      message: SUCCESS_MESSAGES.JOINED_GROUP,
    };
  }

  static async getGroupInvites(groupId: string, userId: string, frontendUrl: string) {
    await GroupService.assertAccess(groupId, userId, { admin: true });

    const rows = await db
      .select({
        invite: invitations,
        invitedBy: { id: users.id, name: users.name, email: users.email },
      })
      .from(invitations)
      .innerJoin(users, eq(users.id, invitations.invitedBy))
      .where(and(eq(invitations.groupId, groupId), eq(invitations.status, 'pending')))
      .orderBy(desc(invitations.createdAt), sql`${invitations}.rowid desc`);

    return {
      success: true as const,
      data: rows.map(({ invite, invitedBy }) => ({
        ...invite,
        invitedBy,
        inviteLink: InviteService.inviteLink(frontendUrl, invite.token),
      })),
    };
  }

  static async revokeInvite(inviteId: string, userId: string) {
    const [invite] = await db
      .select({ groupId: invitations.groupId })
      .from(invitations)
      .where(eq(invitations.id, inviteId))
      .limit(1);
    if (!invite) throw new AppError(ERROR_MESSAGES.INVITE_NOT_FOUND, 404);

    await GroupService.assertAccess(invite.groupId, userId, { admin: true });
    await db.update(invitations).set({ status: 'revoked' }).where(eq(invitations.id, inviteId));

    return { success: true as const, message: SUCCESS_MESSAGES.INVITE_REVOKED };
  }
}

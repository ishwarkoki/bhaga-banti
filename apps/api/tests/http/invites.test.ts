/**
 * IMPORTANT (characterization): like settlements, InviteService uses the relational query API
 * with `with: { group, invitedBy }` on `invitations`, which has no Drizzle `relations()`
 * (packages/db/src/schema/invitations.ts). Therefore validate / accept / list-for-group throw
 * "Cannot read properties of undefined (reading 'referencedTable')" -> HTTP 500, always:
 *   - GET  /api/invites/:token                 500 (even for unknown tokens, never 404)
 *   - POST /api/invites/:token/accept          500 (user is NOT added to the group)
 *   - GET  .../groups/:groupId/invites         500 for admins
 * Create and revoke do not use relations and work. We assert only status + `success:false`
 * for the 500s, not the internal error text.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  UNKNOWN_UUID,
  createClient,
  seedGroup,
  createUser,
  emailFailure,
  emails,
  getDb,
  isHono,
  label,
  settle,
  snap,
  verbs,
  type Client,
  type TestUser,
  schema,
} from './harness.js';

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser; // admin
let bob: TestUser; // member
let dave: TestUser; // outsider
let groupId: string;

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

beforeEach(async () => {
  alice = await createUser({ name: 'Alice' });
  bob = await createUser({ name: 'Bob' });
  dave = await createUser({ name: 'Dave' });
  groupId = await seedGroup(alice.id, [bob.id]);
});

const expect500 = (res: { status: number; body: { success?: boolean } }) => {
  expect(res.status).toBe(500);
  expect(res.body.success).toBe(false);
};

// FIXED in Hono: validate/accept/list work via explicit joins instead of the missing relations.

async function createInvite(email?: string) {
  const res = await http.post(`/api/groups/${groupId}/invites`, alice.id, email ? { email } : {});
  expect(res.status).toBe(201);
  label(res.body.data.invite.id, 'invite:one');
  return res.body.data.invite as { id: string; token: string; inviteLink: string };
}

describe('authentication', () => {
  it.each([
    ['POST', `/api/groups/${UNKNOWN_UUID}/invites`],
    ['GET', `/api/groups/${UNKNOWN_UUID}/invites`],
    ['POST', `/api/invites/groups/${UNKNOWN_UUID}/invites`],
    ['GET', `/api/invites/groups/${UNKNOWN_UUID}/invites`],
    ['POST', '/api/invites/sometoken/accept'],
    ['DELETE', `/api/invites/${UNKNOWN_UUID}`],
  ] as const)('%s %s without a session -> 401', async (method, path) => {
    const res = await api.request({ method, path, body: {} });
    expect(res.status).toBe(401);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('POST /api/groups/:groupId/invites', () => {
  it('admin creates an open invite (no email): 201, 64-hex token, 7-day expiry, no email sent', async () => {
    const res = await http.post(`/api/groups/${groupId}/invites`, alice.id, {});
    expect(res.status).toBe(201);
    const { invite } = res.body.data;
    expect(invite.token).toMatch(/^[0-9a-f]{64}$/);
    expect(invite.status).toBe('pending');
    expect(invite.email).toBeNull();
    expect(invite.inviteLink).toBe(`http://frontend.test/invite/${invite.token}`);
    const days =
      (new Date(invite.expiresAt).getTime() - new Date(invite.createdAt).getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(7);
    expect(snap(res)).toMatchSnapshot();
    await settle();
    expect(emails).toHaveLength(0);
  });

  it('with an email: stored and the invite email is captured', async () => {
    const res = await http.post(`/api/groups/${groupId}/invites`, alice.id, {
      email: 'friend@example.com',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.invite.email).toBe('friend@example.com');
    expect(emails).toHaveLength(1); // awaited by the service, so no polling needed
    expect(emails[0].to).toBe('friend@example.com');
    expect(emails[0].subject).toMatchSnapshot();
    expect(emails[0].html).toContain(res.body.data.invite.inviteLink);
    expect(emails[0].html).toContain('Trip');
    expect(emails[0].html).toContain('Alice');
  });

  it('email delivery failure is swallowed: still 201', async () => {
    emailFailure.enabled = true;
    const res = await http.post(`/api/groups/${groupId}/invites`, alice.id, {
      email: 'friend@example.com',
    });
    expect(res.status).toBe(201);
    expect(emails).toHaveLength(0);
  });

  it('tokens are unique per invite', async () => {
    const a = await createInvite();
    const b = await createInvite();
    expect(a.token).not.toBe(b.token);
  });

  // CHARACTERIZATION (suspected bug): the invite routes are registered twice:
  // /api/groups/:groupId/invites (group-invites.routes.ts) and
  // /api/invites/groups/:groupId/invites (invites.routes.ts). Both work and are equivalent.
  it('the duplicate route /api/invites/groups/:groupId/invites behaves identically', async () => {
    const res = await http.post(`/api/invites/groups/${groupId}/invites`, alice.id, {
      email: 'dup@example.com',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.invite.inviteLink).toContain('http://frontend.test/invite/');
    const forbidden = await http.post(`/api/invites/groups/${groupId}/invites`, bob.id, {});
    expect(forbidden.status).toBe(403);
  });

  it('403 for a regular member', async () => {
    const res = await http.post(`/api/groups/${groupId}/invites`, bob.id, {});
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    expect((await http.post(`/api/groups/${groupId}/invites`, dave.id, {})).status).toBe(403);
  });

  // FIXED in Hono: 404 (existence is checked before admin rights).
  it('unknown group -> 403 on Express, 404 on Hono', async () => {
    const res = await http.post(`/api/groups/${UNKNOWN_UUID}/invites`, alice.id, {});
    expect(res.status).toBe(isHono() ? 404 : 403);
  });

  it.each([
    ['invalid email', `/api/groups/GID/invites`, { email: 'not-an-email' }],
    ['non-string email', `/api/groups/GID/invites`, { email: 42 }],
    ['malformed group id', `/api/groups/nope/invites`, {}],
  ])('400 on %s', async (_title, path, body) => {
    const res = await http.post(path.replace('GID', groupId), alice.id, body);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/groups/:groupId/invites', () => {
  it('403 for a regular member', async () => {
    const res = await http.get(`/api/groups/${groupId}/invites`, bob.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    expect((await http.get(`/api/groups/${groupId}/invites`, dave.id)).status).toBe(403);
  });

  it('400 for a malformed group id', async () => {
    expect((await http.get('/api/groups/nope/invites', alice.id)).status).toBe(400);
  });

  // CHARACTERIZATION (suspected bug): see file header; admins always get 500.
  it('admin gets 500 (missing relations), with or without invites', async () => {
    if (isHono()) return; // covered by the Hono-only test below
    expect500(await http.get(`/api/groups/${groupId}/invites`, alice.id));
    await createInvite();
    expect500(await http.get(`/api/groups/${groupId}/invites`, alice.id));
    expect500(await http.get(`/api/invites/groups/${groupId}/invites`, alice.id));
  });
});

describe.skipIf(!isHono())('GET /api/groups/:groupId/invites (admin, FIXED in Hono)', () => {
  it('lists only pending invites, newest first, with inviteLink and invitedBy', async () => {
    expect((await http.get(`/api/groups/${groupId}/invites`, alice.id)).body.data).toEqual([]);
    const a = await createInvite();
    const b = await createInvite();
    await http.del(`/api/invites/${a.id}`, alice.id);
    const c = await createInvite();
    for (const path of [
      `/api/groups/${groupId}/invites`,
      `/api/invites/groups/${groupId}/invites`,
    ]) {
      const res = await http.get(path, alice.id);
      expect(res.status).toBe(200);
      expect(res.body.data.map((i: { id: string }) => i.id)).toEqual([c.id, b.id]);
      expect(res.body.data[0].inviteLink).toBe(`http://frontend.test/invite/${c.token}`);
      expect(res.body.data[0].invitedBy).toMatchObject({ id: alice.id, name: 'Alice' });
    }
  });

  it('unknown group is 404', async () => {
    expect((await http.get(`/api/groups/${UNKNOWN_UUID}/invites`, alice.id)).status).toBe(404);
  });
});

describe('GET /api/invites/:token (public validate)', () => {
  // CHARACTERIZATION (suspected bug): see file header. Public route, no auth needed, but it
  // always 500s; an unknown token never reaches the intended 404.
  it('existing token -> 500 on Express, 200 on Hono; no auth required', async () => {
    const invite = await createInvite();
    const res = await http.get(`/api/invites/${invite.token}`);
    if (!isHono()) return expect500(res);
    expect(res.status).toBe(200);
    expect(res.body.data.invite).toMatchObject({ id: invite.id, status: 'pending' });
    expect(res.body.data.group.name).toBe('Trip');
    expect(res.body.data.invitedBy).toMatchObject({ id: alice.id, name: 'Alice' });
  });

  it('unknown token -> 500 on Express, intended 404 on Hono', async () => {
    const res = await http.get('/api/invites/does-not-exist');
    if (!isHono()) return expect500(res);
    expect(res.status).toBe(404);
  });

  it.skipIf(!isHono())('revoked / expired invites are 400 (FIXED in Hono)', async () => {
    const revoked = await createInvite();
    await http.del(`/api/invites/${revoked.id}`, alice.id);
    expect((await http.get(`/api/invites/${revoked.token}`)).status).toBe(400);
    const expired = await createInvite();
    await getDb()
      .update(schema.invitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.invitations.id, expired.id));
    expect((await http.get(`/api/invites/${expired.token}`)).status).toBe(400);
  });

  // Route-order check: `/api/invites/groups/:groupId/invites` (3 segments) is not captured by
  // `/:token` (1 segment), and `GET /api/invites/groups` alone is captured as token "groups".
  it('GET /api/invites/groups is treated as token "groups"', async () => {
    const res = await http.get('/api/invites/groups');
    // FIXED in Hono: a (404) unknown invite instead of a 500.
    if (isHono()) expect(res.status).toBe(404);
    else expect500(res);
  });
});

describe('POST /api/invites/:token/accept', () => {
  // CHARACTERIZATION (suspected bug): accept calls validateInvite first, which 500s, so nobody
  // can join via an invite and the invite stays pending.
  it('500 on Express (user NOT added, invite stays pending)', async () => {
    if (isHono()) return;
    const invite = await createInvite();
    expect500(await http.post(`/api/invites/${invite.token}/accept`, dave.id));
    const members = await getDb()
      .select()
      .from(schema.groupMembers)
      .where(eq(schema.groupMembers.userId, dave.id));
    expect(members).toHaveLength(0);
    const [row] = await getDb()
      .select()
      .from(schema.invitations)
      .where(eq(schema.invitations.id, invite.id));
    expect(row.status).toBe('pending');
  });

  it('unknown token -> 500 on Express, 404 on Hono', async () => {
    const res = await http.post('/api/invites/does-not-exist/accept', dave.id);
    if (isHono()) expect(res.status).toBe(404);
    else expect500(res);
  });

  describe.skipIf(!isHono())('FIXED in Hono: accept works', () => {
    it('adds the user as a member, marks the invite accepted, single use', async () => {
      const invite = await createInvite();
      const res = await http.post(`/api/invites/${invite.token}/accept`, dave.id);
      expect(res.status).toBe(200);
      expect(res.body.data.group.name).toBe('Trip');
      const [member] = await getDb()
        .select()
        .from(schema.groupMembers)
        .where(eq(schema.groupMembers.userId, dave.id));
      expect(member.role).toBe('member');
      const [row] = await getDb()
        .select()
        .from(schema.invitations)
        .where(eq(schema.invitations.id, invite.id));
      expect(row.status).toBe('accepted');
      expect(row.acceptedBy).toBe(dave.id);
      // used link: 400 for anyone, including a fresh user
      expect((await http.post(`/api/invites/${invite.token}/accept`, bob.id)).status).toBe(400);
      const erin = await createUser({ name: 'Erin' });
      expect((await http.post(`/api/invites/${invite.token}/accept`, erin.id)).status).toBe(400);
    });

    it('an existing member gets 400 and the invite stays pending', async () => {
      const invite = await createInvite();
      expect((await http.post(`/api/invites/${invite.token}/accept`, bob.id)).status).toBe(400);
      const [row] = await getDb()
        .select()
        .from(schema.invitations)
        .where(eq(schema.invitations.id, invite.id));
      expect(row.status).toBe('pending');
    });
  });
});

describe('DELETE /api/invites/:id', () => {
  it('admin revokes an invite', async () => {
    const invite = await createInvite();
    const res = await http.del(`/api/invites/${invite.id}`, alice.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
    const [row] = await getDb()
      .select()
      .from(schema.invitations)
      .where(eq(schema.invitations.id, invite.id));
    expect(row.status).toBe('revoked');
  });

  it('revoking twice is idempotent (200)', async () => {
    const invite = await createInvite();
    await http.del(`/api/invites/${invite.id}`, alice.id);
    expect((await http.del(`/api/invites/${invite.id}`, alice.id)).status).toBe(200);
  });

  it('403 for a regular member', async () => {
    const invite = await createInvite();
    const res = await http.del(`/api/invites/${invite.id}`, bob.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    const invite = await createInvite();
    expect((await http.del(`/api/invites/${invite.id}`, dave.id)).status).toBe(403);
  });

  it('404 for an unknown invite id', async () => {
    const res = await http.del(`/api/invites/${UNKNOWN_UUID}`, alice.id);
    expect(res.status).toBe(404);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 for a malformed id', async () => {
    const res = await http.del('/api/invites/nope', alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

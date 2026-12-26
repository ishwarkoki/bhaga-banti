import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  UNKNOWN_UUID,
  createClient,
  createUser,
  seedGroup,
  verbs,
  type Client,
  type TestUser,
} from './harness.js';

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser; // group admin
let bob: TestUser; // member
let carol: TestUser; // not in the group
let groupId: string;

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

beforeEach(async () => {
  alice = await createUser({ name: 'Alice' });
  bob = await createUser({ name: 'Bob' });
  carol = await createUser({ name: 'Carol' });
  groupId = await seedGroup(alice.id, [bob.id], 'Puri Trip');
});

describe('group archive', () => {
  it('401 without a session on both endpoints', async () => {
    const archive = await http.post(`/api/groups/${groupId}/archive`);
    expect(archive.status).toBe(401);
    expect(archive.body).toMatchObject({ success: false });

    const restore = await http.del(`/api/groups/${groupId}/archive`);
    expect(restore.status).toBe(401);
    expect(restore.body).toMatchObject({ success: false });
  });

  it('an admin archives a group; it leaves the active list and appears under archived', async () => {
    const res = await http.post(`/api/groups/${groupId}/archive`, alice.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: { id: groupId, name: 'Puri Trip', isArchived: 'true' },
      message: 'Group archived successfully / ଗୋଷ୍ଠୀ ସଫଳତାର ସହ ଅଭିଲେଖିତ ହେଲା',
    });

    const active = await http.get('/api/groups', bob.id);
    expect(active.status).toBe(200);
    expect(active.body.data.groups).toEqual([]);
    expect(active.body.data.pagination).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });

    const archived = await http.get('/api/groups?archived=true', bob.id);
    expect(archived.status).toBe(200);
    expect(archived.body.data.groups.map((g: { id: string }) => g.id)).toEqual([groupId]);
    expect(archived.body.data.groups[0].isArchived).toBe('true');
    expect(archived.body.data.pagination).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
  });

  it('a regular member and a non-member get 403', async () => {
    const member = await http.post(`/api/groups/${groupId}/archive`, bob.id);
    expect(member.status).toBe(403);
    expect(member.body).toMatchObject({ success: false });

    const outsider = await http.post(`/api/groups/${groupId}/archive`, carol.id);
    expect(outsider.status).toBe(403);
    expect(outsider.body).toMatchObject({ success: false });
  });

  it('404 for an unknown group and 400 for a malformed id', async () => {
    const unknown = await http.post(`/api/groups/${UNKNOWN_UUID}/archive`, alice.id);
    expect(unknown.status).toBe(404);
    expect(unknown.body).toMatchObject({ success: false });

    const malformed = await http.del('/api/groups/not-a-uuid/archive', alice.id);
    expect(malformed.status).toBe(400);
    expect(malformed.body).toMatchObject({ success: false, error: 'Validation Error' });
  });

  it('an admin restores an archived group; it returns to the active list', async () => {
    await http.post(`/api/groups/${groupId}/archive`, alice.id);

    const denied = await http.del(`/api/groups/${groupId}/archive`, bob.id);
    expect(denied.status).toBe(403);

    const res = await http.del(`/api/groups/${groupId}/archive`, alice.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: { id: groupId, isArchived: 'false' },
      message: 'Group restored successfully / ଗୋଷ୍ଠୀ ସଫଳତାର ସହ ପୁନଃସ୍ଥାପିତ ହେଲା',
    });

    const active = await http.get('/api/groups', bob.id);
    expect(active.body.data.groups.map((g: { id: string }) => g.id)).toEqual([groupId]);
    const archived = await http.get('/api/groups?archived=true', bob.id);
    expect(archived.body.data.groups).toEqual([]);
  });

  it('filters before paginating', async () => {
    const second = await seedGroup(alice.id, [], 'Second', 'second');
    const third = await seedGroup(alice.id, [], 'Archived one', 'archived-one');
    await http.post(`/api/groups/${groupId}/archive`, alice.id);
    await http.post(`/api/groups/${third}/archive`, alice.id);

    const page = await http.get('/api/groups?page=1&limit=1', alice.id);
    expect(page.status).toBe(200);
    expect(page.body.data.groups.map((g: { id: string }) => g.id)).toEqual([second]);
    expect(page.body.data.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });

    const archived = await http.get('/api/groups?archived=true&limit=1', alice.id);
    expect(archived.body.data.groups.map((g: { id: string }) => g.id)).toEqual([groupId]);
    expect(archived.body.data.pagination).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });
  });

  it('400 on an invalid archived filter', async () => {
    const res = await http.get('/api/groups?archived=maybe', alice.id);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, error: 'Validation Error' });
  });
});

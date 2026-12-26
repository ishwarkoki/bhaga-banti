import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createClient,
  createExpense,
  createUser,
  seedGroup,
  seedSettlement,
  verbs,
  type Client,
  type ClientResponse,
  type TestUser,
} from './harness.js';

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let dave: TestUser;
let groupId: string;

const user = (u: TestUser) => ({ id: u.id, name: u.name, email: u.email, image: u.image ?? null });
const emptyPage = (page = 1, limit = 20) => ({
  activities: [],
  pagination: { page, limit, total: 0, totalPages: 0 },
});
const activitiesOf = (res: ClientResponse) =>
  res.body.data.activities as {
    id: string;
    type: string;
    group: { id: string; name: string };
    actor: { id: string; name: string; email: string; image: string | null };
    toUser?: { id: string; name: string; email: string; image: string | null };
    amount: number;
    description?: string;
    category?: string | null;
    splitType?: string;
    method?: string;
    notes?: string | null;
    occurredAt: string;
    createdAt: string;
  }[];

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

beforeEach(async () => {
  alice = await createUser({ name: 'Alice' });
  bob = await createUser({ name: 'Bob' });
  carol = await createUser({ name: 'Carol' });
  dave = await createUser({ name: 'Dave' });
  groupId = await seedGroup(alice.id, [bob.id, carol.id], 'Puri Trip', 'puri');
});

describe('authentication and validation', () => {
  it('401 without a session', async () => {
    const res = await http.get('/api/activity');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false });
  });

  it.each(['?page=0', '?limit=0', '?limit=101', '?page=nope'])('400 for %s', async (query) => {
    const res = await http.get(`/api/activity${query}`, alice.id);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, error: 'Validation Error' });
  });
});

describe('GET /api/activity', () => {
  it('is an empty page when the user has no groups or no activity', async () => {
    const member = await http.get('/api/activity', alice.id);
    expect(member.status).toBe(200);
    expect(member.body.data).toEqual(emptyPage());

    const noGroups = await http.get('/api/activity', dave.id);
    expect(noGroups.status).toBe(200);
    expect(noGroups.body.data).toEqual(emptyPage());
  });

  it('merges expenses and settlements newest first with rupee amounts', async () => {
    const dinner = await createExpense(
      api,
      alice.id,
      {
        groupId,
        amount: 900,
        description: 'Dinner at Dalma',
        category: 'food',
        expenseDate: '2026-02-03T10:00:00.000Z',
        splits: [
          { userId: alice.id, amount: 300 },
          { userId: bob.id, amount: 300 },
          { userId: carol.id, amount: 300 },
        ],
      },
      'dinner',
    );
    const taxi = await createExpense(
      api,
      bob.id,
      {
        groupId,
        amount: 450,
        description: 'Taxi to station',
        expenseDate: '2026-02-01T10:00:00.000Z',
        splits: [
          { userId: bob.id, amount: 150 },
          { userId: alice.id, amount: 150 },
          { userId: carol.id, amount: 150 },
        ],
      },
      'taxi',
    );
    const payment = await seedSettlement({
      groupId,
      fromUserId: bob.id,
      toUserId: alice.id,
      amount: '150.50',
      method: 'upi',
      notes: 'GPay',
      settledAt: new Date('2026-02-02T12:00:00.000Z'),
      createdAt: new Date('2026-02-02T12:00:00.000Z'),
    });

    const res = await http.get('/api/activity', alice.id);
    expect(res.status).toBe(200);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
    const activities = activitiesOf(res);
    expect(activities.map((a) => [a.type, a.id])).toEqual([
      ['expense', dinner.body.data.id],
      ['settlement', payment.id],
      ['expense', taxi.body.data.id],
    ]);
    expect(activities[0]).toMatchObject({
      id: dinner.body.data.id,
      type: 'expense',
      group: { id: groupId, name: 'Puri Trip' },
      actor: user(alice),
      amount: 900,
      description: 'Dinner at Dalma',
      category: 'food',
      splitType: 'equal',
      occurredAt: '2026-02-03T10:00:00.000Z',
    });
    expect(activities[0]!.createdAt).toEqual(expect.any(String));
    expect(activities[1]).toMatchObject({
      id: payment.id,
      type: 'settlement',
      group: { id: groupId, name: 'Puri Trip' },
      actor: user(bob),
      toUser: user(alice),
      amount: 150.5,
      method: 'upi',
      notes: 'GPay',
      occurredAt: '2026-02-02T12:00:00.000Z',
    });

    // The other members see the same shared group timeline.
    const asBob = await http.get('/api/activity', bob.id);
    expect(activitiesOf(asBob).map((a) => a.id)).toEqual([
      dinner.body.data.id,
      payment.id,
      taxi.body.data.id,
    ]);
  });

  it('only includes groups the user belongs to, and keeps archived groups readable', async () => {
    const officeId = await seedGroup(dave.id, [], 'Office', 'office');
    await createExpense(
      api,
      dave.id,
      {
        groupId: officeId,
        amount: 200,
        description: 'Printer paper',
        splits: [{ userId: dave.id, amount: 200 }],
      },
      'office-expense',
    );
    await createExpense(
      api,
      alice.id,
      {
        groupId,
        amount: 100,
        description: 'Auto',
        splits: [
          { userId: alice.id, amount: 50 },
          { userId: bob.id, amount: 50 },
        ],
      },
      'auto',
    );

    expect(
      activitiesOf(await http.get('/api/activity', alice.id)).map((a) => a.description),
    ).toEqual(['Auto']);
    expect(
      activitiesOf(await http.get('/api/activity', dave.id)).map((a) => a.description),
    ).toEqual(['Printer paper']);

    await http.post(`/api/groups/${groupId}/archive`, alice.id);
    expect(activitiesOf(await http.get('/api/activity', bob.id)).map((a) => a.description)).toEqual(
      ['Auto'],
    );

    // Removing a member hides that group's history from them.
    await http.del(`/api/groups/${groupId}/members/${bob.id}`, alice.id);
    expect((await http.get('/api/activity', bob.id)).body.data).toEqual(emptyPage());
  });

  it('filters by membership before paginating newest first', async () => {
    const outsiderGroup = await seedGroup(dave.id, [], 'Other', 'other');
    await createExpense(api, dave.id, {
      groupId: outsiderGroup,
      amount: 10,
      description: 'Not mine',
      expenseDate: '2026-01-06T10:00:00.000Z',
      splits: [{ userId: dave.id, amount: 10 }],
    });
    const days = [3, 1, 5, 2, 4];
    for (const day of days) {
      await createExpense(
        api,
        alice.id,
        {
          groupId,
          amount: 10,
          description: `Item ${day}`,
          expenseDate: `2026-01-0${day}T10:00:00.000Z`,
          splits: [{ userId: alice.id, amount: 10 }],
        },
        `item-${day}`,
      );
    }

    const first = await http.get('/api/activity?page=1&limit=2', alice.id);
    expect(activitiesOf(first).map((a) => a.description)).toEqual(['Item 5', 'Item 4']);
    expect(first.body.data.pagination).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });

    const last = await http.get('/api/activity?page=3&limit=2', alice.id);
    expect(activitiesOf(last).map((a) => a.description)).toEqual(['Item 1']);

    const pastEnd = await http.get('/api/activity?page=4&limit=2', alice.id);
    expect(activitiesOf(pastEnd)).toEqual([]);
    expect(pastEnd.body.data.pagination).toEqual({
      page: 4,
      limit: 2,
      total: 5,
      totalPages: 3,
    });
  });

  it('reflects edits and deletes because the feed reads the current rows', async () => {
    const created = await createExpense(
      api,
      alice.id,
      {
        groupId,
        amount: 100,
        description: 'Groceries',
        splits: [
          { userId: alice.id, amount: 50 },
          { userId: bob.id, amount: 50 },
        ],
      },
      'groceries',
    );
    const expenseId = created.body.data.id;

    await http.put(`/api/expenses/${expenseId}`, alice.id, {
      amount: 120,
      description: 'Groceries and milk',
      splits: [
        { userId: alice.id, amount: 60 },
        { userId: bob.id, amount: 60 },
      ],
    });
    const afterEdit = await http.get('/api/activity', alice.id);
    expect(activitiesOf(afterEdit)[0]).toMatchObject({
      id: expenseId,
      amount: 120,
      description: 'Groceries and milk',
    });

    await http.del(`/api/expenses/${expenseId}`, alice.id);
    const afterDelete = await http.get('/api/activity', alice.id);
    expect(afterDelete.body.data).toEqual(emptyPage());
  });
});

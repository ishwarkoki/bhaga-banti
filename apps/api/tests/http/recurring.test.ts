import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { occurrenceDate, todayIn } from '@bhaga/shared/recurrence';
import {
  UNKNOWN_UUID,
  createClient,
  createUser,
  getDb,
  schema,
  seedGroup,
  verbs,
  type Client,
  type TestUser,
} from './harness.js';

const ALNUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/** Better Auth style id: 32 alphanumeric characters, never a UUID. */
export function authId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => ALNUM[b % ALNUM.length]).join('');
}

// Noon IST on a fixed day; only Date is faked so D1/workerd timers keep working.
const NOW = new Date('2026-03-10T06:30:00.000Z');
const TODAY = '2026-03-10';
const day = (n: number) => occurrenceDate(TODAY, 'daily', n);

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser; // admin
let bob: TestUser; // member
let carol: TestUser; // member
let dave: TestUser; // outsider
let groupId: string;

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  alice = await createUser({ id: authId(), name: 'Alice' });
  bob = await createUser({ id: authId(), name: 'Bob' });
  carol = await createUser({ id: authId(), name: 'Carol' });
  dave = await createUser({ id: authId(), name: 'Dave' });
  groupId = await seedGroup(alice.id, [bob.id, carol.id], 'Flat');
});

afterEach(() => {
  vi.useRealTimers();
});

const body = (over: Record<string, unknown> = {}) => ({
  amount: 100,
  description: 'Rent',
  frequency: 'monthly',
  startDate: day(5),
  splits: [
    { userId: alice.id, amount: 50 },
    { userId: bob.id, amount: 50 },
  ],
  ...over,
});

const create = (over: Record<string, unknown> = {}, userId = () => alice.id) =>
  http.post(`/api/groups/${groupId}/recurring`, userId(), body(over));

async function groupExpenses() {
  return getDb().select().from(schema.expenses);
}

describe('POST /api/groups/:groupId/recurring', () => {
  it('401 without a session', async () => {
    expect((await http.post(`/api/groups/${groupId}/recurring`, undefined, body())).status).toBe(
      401,
    );
  });

  it('creates a template for a future start: rupees on the wire, nextRunDate = start', async () => {
    const res = await create({
      amount: 199.99,
      splits: [
        { userId: alice.id, amount: 100 },
        { userId: bob.id, amount: 99.99 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      groupId,
      paidBy: alice.id,
      createdBy: alice.id,
      amount: 199.99,
      frequency: 'monthly',
      startDate: day(5),
      endDate: null,
      nextRunDate: day(5),
      lastRunDate: null,
      paused: false,
      payer: { id: alice.id, name: 'Alice' },
    });
    expect(res.body.data.splits).toHaveLength(2);
    expect(res.body.data.splits[1]).toMatchObject({
      userId: bob.id,
      amount: 99.99,
      percentage: null,
    });
    expect(res.body.data.splits[1].user.name).toBe('Bob');
    expect(await groupExpenses()).toHaveLength(0);
  });

  it('skipStart marks the start occurrence as recorded', async () => {
    const res = await create({ skipStart: true });
    expect(res.body.data.nextRunDate).toBe(occurrenceDate(day(5), 'monthly', 1));
  });

  it("a start date today creates today's expense immediately and advances", async () => {
    const res = await create({ startDate: TODAY });
    expect(res.status).toBe(201);
    expect(res.body.data.lastRunDate).toBe(TODAY);
    expect(res.body.data.nextRunDate).toBe('2026-04-10');
    const list = await groupExpenses();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      recurringExpenseId: res.body.data.id,
      occurrenceDate: TODAY,
      isRecurring: 'true',
      amountPaise: 10000,
      paidBy: alice.id,
    });
    expect(list[0].expenseDate.toISOString()).toBe('2026-03-09T18:30:00.000Z');
    const bal = await http.get(`/api/groups/${groupId}/balances`, bob.id);
    const bobBal = bal.body.data.balances.find((b: { userId: string }) => b.userId === bob.id);
    expect(bobBal.net).toBe(-50);
  });

  it('skipStart with a start date today does not create an expense', async () => {
    const res = await create({ startDate: TODAY, skipStart: true });
    expect(res.body.data.nextRunDate).toBe('2026-04-10');
    expect(await groupExpenses()).toHaveLength(0);
  });

  it('a past start date rolls forward without backfilling', async () => {
    const res = await create({ startDate: '2026-01-05' });
    expect(res.body.data.nextRunDate).toBe('2026-04-05');
    expect(await groupExpenses()).toHaveLength(0);
  });

  it('nextRunDate is null when the schedule already ended', async () => {
    const res = await create({ startDate: '2026-01-05', endDate: '2026-02-05' });
    expect(res.status).toBe(201);
    expect(res.body.data.nextRunDate).toBeNull();
  });

  it('validation: bad date, end before start, decimals, split sum', async () => {
    expect((await create({ startDate: '2026-02-30' })).status).toBe(400);
    expect((await create({ startDate: 'tomorrow' })).status).toBe(400);
    const endBefore = await create({ startDate: day(5), endDate: day(1) });
    expect(endBefore.status).toBe(400);
    expect((await create({ frequency: 'hourly' })).status).toBe(400);
    const decimals = await create({
      amount: 10.123,
      splits: [{ userId: alice.id, amount: 10.123 }],
    });
    expect(decimals.status).toBe(400);
    const sum = await create({ amount: 100, splits: [{ userId: alice.id, amount: 90 }] });
    expect(sum.status).toBe(400);
    expect(sum.body.error).toMatch(/split/i);
  });

  it('404 for an unknown split user, unknown group; 403 for a non-member', async () => {
    const unknownUser = await create({ splits: [{ userId: authId(), amount: 100 }] });
    expect(unknownUser.status).toBe(404);
    const noGroup = await http.post(`/api/groups/${UNKNOWN_UUID}/recurring`, alice.id, body());
    expect(noGroup.status).toBe(404);
    expect((await create({}, () => dave.id)).status).toBe(403);
  });
});

describe('GET /api/groups/:groupId/recurring', () => {
  it('lists templates newest first for members only', async () => {
    const a = await create({ description: 'Rent' });
    const b = await create({ description: 'Maid' }, () => bob.id);
    const res = await http.get(`/api/groups/${groupId}/recurring`, carol.id);
    expect(res.status).toBe(200);
    expect(res.body.data.recurring.map((r: { id: string }) => r.id)).toEqual([
      b.body.data.id,
      a.body.data.id,
    ]);
    expect((await http.get(`/api/groups/${groupId}/recurring`, dave.id)).status).toBe(403);
    expect((await http.get(`/api/groups/${UNKNOWN_UUID}/recurring`, dave.id)).status).toBe(404);
  });
});

describe('PUT /api/groups/:groupId/recurring/:id', () => {
  const put = (id: string, userId: string, data: unknown, g = groupId) =>
    http.put(`/api/groups/${g}/recurring/${id}`, userId, data);

  it('creator and admin may edit; another member gets 403', async () => {
    const t = (await create({}, () => bob.id)).body.data.id;
    expect((await put(t, bob.id, { description: 'Rent 2' })).body.data.description).toBe('Rent 2');
    expect((await put(t, alice.id, { notes: 'by admin' })).body.data.notes).toBe('by admin');
    const denied = await put(t, carol.id, { description: 'x' });
    expect(denied.status).toBe(403);
    expect(denied.body.error).toMatch(/creator or an admin/);
  });

  it('404 for an unknown template or one from another group', async () => {
    const t = (await create()).body.data.id;
    expect((await put(UNKNOWN_UUID, alice.id, { description: 'x' })).status).toBe(404);
    const other = await seedGroup(alice.id, [], 'Other');
    expect((await put(t, alice.id, { description: 'x' }, other)).status).toBe(404);
  });

  it('empty update is 400', async () => {
    const t = (await create()).body.data.id;
    expect((await put(t, alice.id, {})).status).toBe(400);
  });

  it('amount change needs splits unless it is an equal split, which re-divides', async () => {
    const t = (await create({ splitType: 'exact' })).body.data.id;
    const need = await put(t, alice.id, { amount: 120 });
    expect(need.status).toBe(400);
    expect(need.body.error).toMatch(/Splits are required/);

    const eq = (
      await create({
        splitType: 'equal',
        amount: 100,
        splits: [
          { userId: alice.id, amount: 33.34 },
          { userId: bob.id, amount: 33.33 },
          { userId: carol.id, amount: 33.33 },
        ],
      })
    ).body.data.id;
    const res = await put(eq, alice.id, { amount: 100.01 });
    expect(res.status).toBe(200);
    expect(res.body.data.amount).toBe(100.01);
    expect(res.body.data.splits.map((s: { amount: number }) => s.amount)).toEqual([
      33.34, 33.34, 33.33,
    ]);
  });

  it('explicit splits must add up', async () => {
    const t = (await create()).body.data.id;
    const bad = await put(t, alice.id, { amount: 80, splits: [{ userId: alice.id, amount: 70 }] });
    expect(bad.status).toBe(400);
    const ok = await put(t, alice.id, {
      amount: 80,
      splitType: 'exact',
      splits: [{ userId: alice.id, amount: 80 }],
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.splitType).toBe('exact');
  });

  it('endDate recomputes nextRunDate; null clears it', async () => {
    const t = (await create({ startDate: day(5) })).body.data.id;
    const ended = await put(t, alice.id, { endDate: day(2) });
    expect(ended.status).toBe(400); // before start
    const before = await put(t, alice.id, { endDate: day(5) });
    expect(before.body.data).toMatchObject({ endDate: day(5), nextRunDate: day(5) });
    const cleared = await put(t, alice.id, { endDate: null });
    expect(cleared.body.data).toMatchObject({ endDate: null, nextRunDate: day(5) });
  });
});

describe('pause / resume', () => {
  it('pause then resume skips the paused period without backfill', async () => {
    const t = (await create({ frequency: 'daily', startDate: TODAY })).body.data.id;
    const base = `/api/groups/${groupId}/recurring/${t}/pause`;
    expect((await http.post(base, carol.id)).status).toBe(403);
    const paused = await http.post(base, alice.id);
    expect(paused.status).toBe(200);
    expect(paused.body.data.paused).toBe(true);
    expect(paused.body.data.nextRunDate).toBe(day(1));

    vi.setSystemTime(new Date('2026-03-20T06:30:00.000Z'));
    const resumed = await http.del(base, alice.id);
    expect(resumed.body.data).toMatchObject({ paused: false, nextRunDate: '2026-03-20' });
    expect(await groupExpenses()).toHaveLength(1); // only the day-one expense
  });
});

describe('DELETE /api/groups/:groupId/recurring/:id', () => {
  it('removes the template but keeps generated expenses', async () => {
    const t = (await create({ startDate: TODAY })).body.data.id;
    expect((await http.del(`/api/groups/${groupId}/recurring/${t}`, carol.id)).status).toBe(403);
    const res = await http.del(`/api/groups/${groupId}/recurring/${t}`, alice.id);
    expect(res.status).toBe(200);
    const list = await groupExpenses();
    expect(list).toHaveLength(1);
    expect(list[0].recurringExpenseId).toBeNull();
    expect(
      (await http.get(`/api/groups/${groupId}/recurring`, alice.id)).body.data.recurring,
    ).toEqual([]);
    expect((await http.del(`/api/groups/${groupId}/recurring/${t}`, alice.id)).status).toBe(404);
  });
});

// Keeps `todayIn` honest about the fixed clock the tests rely on.
it('the fixed clock is the intended IST date', () => {
  expect(todayIn(NOW)).toBe(TODAY);
});

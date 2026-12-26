import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  FIXED_DATE,
  FIXED_DATE_2,
  UNKNOWN_UUID,
  createClient,
  createExpense,
  createUser,
  seedGroup,
  verbs,
  type Client,
  type TestUser,
} from './harness.js';

const HEADER =
  '"Date","Description","Category","Amount (INR)","Paid by","Split type","Splits","Notes"';

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser; // group admin
let bob: TestUser; // member
let carol: TestUser; // member
let dave: TestUser; // not in the group
let groupId: string;

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

beforeEach(async () => {
  alice = await createUser({ name: 'Alice' });
  bob = await createUser({ name: 'Bob' });
  carol = await createUser({ name: 'Carol' });
  dave = await createUser({ name: 'Dave' });
  groupId = await seedGroup(alice.id, [bob.id, carol.id], 'Puri Trip');
});

describe('GET /api/groups/:groupId/export', () => {
  it('401 without a session', async () => {
    const res = await http.get(`/api/groups/${groupId}/export`);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: 'Unauthorized / ଅନାଧିକୃତ' });
  });

  it('404 for an unknown group and 403 for a non-member', async () => {
    const unknown = await http.get(`/api/groups/${UNKNOWN_UUID}/export`, alice.id);
    expect(unknown.status).toBe(404);
    expect(unknown.body).toMatchObject({ success: false });

    const forbidden = await http.get(`/api/groups/${groupId}/export`, dave.id);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toMatchObject({ success: false });
  });

  it('400 for a malformed group id', async () => {
    const res = await http.get('/api/groups/nope/export', alice.id);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, error: 'Validation Error' });
  });

  it('empty group -> header-only CSV attachment', async () => {
    const res = await http.get(`/api/groups/${groupId}/export`, carol.id);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="puri-trip-expenses.csv"',
    );
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.body.text).toBe(`${HEADER}\r\n`);
  });

  it('exports every expense newest first with amounts, payers, split detail, notes and escaping', async () => {
    await createExpense(api, alice.id, {
      groupId,
      amount: 100,
      description: 'Dinner, "Dalma"',
      category: 'food',
      splitType: 'exact',
      expenseDate: FIXED_DATE,
      notes: 'Line1\nLine2',
      splits: [
        { userId: alice.id, amount: 70 },
        { userId: bob.id, amount: 30 },
      ],
    });
    await createExpense(api, bob.id, {
      groupId,
      amount: 60,
      description: 'Cab',
      category: 'transportation',
      splitType: 'percentage',
      expenseDate: FIXED_DATE_2,
      splits: [
        { userId: bob.id, amount: 36, percentage: 60 },
        { userId: carol.id, amount: 24, percentage: 40 },
      ],
    });
    await createExpense(api, carol.id, {
      groupId,
      amount: 30,
      description: 'Snacks',
      category: 'food',
      splitType: 'shares',
      expenseDate: '2025-01-17T00:00:00.000Z',
      splits: [
        { userId: alice.id, amount: 10, shares: 1 },
        { userId: bob.id, amount: 20, shares: 2 },
      ],
    });

    const res = await http.get(`/api/groups/${groupId}/export`, bob.id);
    expect(res.status).toBe(200);
    expect(res.body.text).toBe(
      [
        HEADER,
        '"2025-01-17","Snacks","food","30.00","Carol","shares","Alice: 10.00 (1 share); Bob: 20.00 (2 shares)",""',
        '"2025-01-16","Cab","transportation","60.00","Bob","percentage","Bob: 36.00 (60%); Carol: 24.00 (40%)",""',
        '"2025-01-15","Dinner, ""Dalma""","food","100.00","Alice","exact","Alice: 70.00; Bob: 30.00","Line1\nLine2"',
      ].join('\r\n') + '\r\n',
    );
  });

  it('neutralises spreadsheet formulas and builds a safe filename', async () => {
    const mallory = await createUser({ name: '@Mallory' });
    const badGroup = await seedGroup(mallory.id, [alice.id], '=Bad Group');
    await createExpense(api, mallory.id, {
      groupId: badGroup,
      amount: 10,
      description: '=SUM(A1:A2)',
      category: 'other',
      splitType: 'equal',
      expenseDate: FIXED_DATE,
      notes: '+cmd',
      splits: [{ userId: mallory.id, amount: 10 }],
    });

    const res = await http.get(`/api/groups/${badGroup}/export`, alice.id);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="bad-group-expenses.csv"',
    );
    expect(res.body.text).toBe(
      `${[
        HEADER,
        '"2025-01-15","\'=SUM(A1:A2)","other","10.00","\'@Mallory","equal","\'@Mallory: 10.00","\'+cmd"',
      ].join('\r\n')}\r\n`,
    );
  });

  it('falls back to group-expenses.csv when the name has no ASCII letters or digits', async () => {
    const odiaGroup = await seedGroup(alice.id, [bob.id], 'ପୁରୀ ଯାତ୍ରା');
    const res = await http.get(`/api/groups/${odiaGroup}/export`, alice.id);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="group-expenses.csv"',
    );
  });
});

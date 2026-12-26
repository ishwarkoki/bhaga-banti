/**
 * HTTP characterization test harness.
 *
 * Everything here is transport-agnostic on purpose: test files talk to a `Client`
 * (method/path/userId/body in, status/body out). The target (Express on PGlite, or
 * the Hono worker on D1) is chosen by the vitest project, whose setup file
 * registers a `Driver` (driver.express.ts / driver.hono.ts). This file must not
 * import Node-only or Express-only modules: it also runs inside workerd.
 */
import { randomUUID } from 'node:crypto';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as pgSchema from '@bhaga/db';
import { toPaise } from '@bhaga/shared/money';
import { PORTED_DOMAINS, type Domain } from './ported.js';

// ---------------------------------------------------------------------------
// Client abstraction
// ---------------------------------------------------------------------------

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type RequestOptions = {
  method: HttpMethod;
  path: string;
  /** Authenticates as this user (sent as the `x-test-user-id` header). Omit for anonymous. */
  userId?: string;
  body?: unknown;
};

export type ClientResponse = { status: number; body: any };

export type Client = {
  request(opts: RequestOptions): Promise<ClientResponse>;
};

export const TEST_USER_HEADER = 'x-test-user-id';

/** Remember that a request kicked off fire-and-forget work (see `resetDb`). */
export function noteResponse(method: HttpMethod, path: string, status: number) {
  if (method === 'POST' && path === '/api/expenses' && status === 201) backgroundWork = true;
}

/**
 * Client over a fetch-style handler (the Hono worker). Produces the same
 * `{ status, body }` shape as the supertest-backed Express client.
 */
export function honoClient(fetch: (request: Request) => Promise<Response>): Client {
  return {
    async request({ method, path, userId, body: rawBody }) {
      // fetch forbids GET bodies; Express ignores them anyway.
      const body = method === 'GET' ? undefined : rawBody;
      const headers: Record<string, string> = {};
      if (userId) headers[TEST_USER_HEADER] = userId;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const res = await fetch(
        new Request(`http://api.test${path}`, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      noteResponse(method, path, res.status);
      const text = await res.text();
      let parsed: unknown;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { text };
      }
      return { status: res.status, body: parsed };
    },
  };
}

// ---------------------------------------------------------------------------
// Target driver
// ---------------------------------------------------------------------------

export type Target = 'express' | 'hono';

/**
 * Typed as the PGlite/pg flavour so test code stays simple; under the hono target
 * the runtime values are the D1 Drizzle instance and the `@bhaga/db/sqlite` tables
 * (same table/column names, so `select().from(schema.x)` works on both).
 */
export type TestDb = PgliteDatabase<typeof pgSchema>;
export type TestSchema = typeof pgSchema;

export type Driver = {
  target: Target;
  init(): Promise<TestDb>;
  schema: TestSchema;
  createClient(): Promise<Client>;
  /** Delete every row from TABLES. */
  truncate(db: TestDb): Promise<void>;
  close(): Promise<void>;
};

let driver: Driver | undefined;

/** Called once by the project's setup file. */
export function registerDriver(d: Driver) {
  driver = d;
}

function current(): Driver {
  if (!driver) throw new Error('No test driver registered (setup file missing?)');
  return driver;
}

export function target(): Target {
  return current().target;
}

export const isHono = () => target() === 'hono';

/**
 * True when every listed domain runs on the current target. Use for tests that
 * need endpoints of another domain: `it.skipIf(!ported('expenses'))(...)`.
 * Under express everything is "ported".
 */
export function ported(...domains: Domain[]): boolean {
  return !isHono() || domains.every((d) => PORTED_DOMAINS.includes(d));
}

/** Target-appropriate table objects for direct DB assertions. */
export const schema: TestSchema = new Proxy({} as TestSchema, {
  get: (_t, prop) => Reflect.get(current().schema, prop),
});

/** The single place tests get their client from. */
export function createClient(): Promise<Client> {
  return current().createClient();
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

let backgroundWork = false;
let testDb: TestDb | undefined;
let dbReady: Promise<TestDb> | undefined;

export function initDb(): Promise<TestDb> {
  dbReady ??= current()
    .init()
    .then((db) => (testDb = db));
  return dbReady;
}

export function getDb(): TestDb {
  if (!testDb) throw new Error('Test DB not initialised; call initDb() first');
  return testDb;
}

/** Child tables first so plain DELETEs satisfy foreign keys (D1 has no TRUNCATE). */
export const TABLES = [
  'expense_split',
  'expense',
  'settlements',
  'invitations',
  'group_member',
  'group',
  'session',
  'account',
  'verification',
  'users',
];

export async function resetDb(): Promise<void> {
  const db = await initDb();
  if (backgroundWork) {
    // Expense notifications are fire-and-forget; let them finish so a late email cannot leak
    // into the next test (their DB reads + sendEmail take a few ms).
    backgroundWork = false;
    await settle(60);
  }
  await current().truncate(db);
  emails.length = 0;
  emailFailure.enabled = false;
  labels.clear();
}

export async function closeDb(): Promise<void> {
  await driver?.close();
  testDb = undefined;
  dbReady = undefined;
}

// ---------------------------------------------------------------------------
// Auth mock
// ---------------------------------------------------------------------------

/**
 * Replacement for `auth.api.getSession`: reads `x-test-user-id` from the headers,
 * loads that user from the DB and returns a Better Auth-shaped session, else null.
 */
export async function getSessionMock({ headers }: { headers: Headers }) {
  const userId = headers.get(TEST_USER_HEADER);
  if (!userId) return null;
  const db = getDb();
  const user = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, userId) });
  if (!user) return null;
  return {
    user,
    session: {
      id: `session-${user.id}`,
      token: `token-${user.id}`,
      userId: user.id,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    },
  };
}

export type TestUser = typeof schema.users.$inferSelect;

export async function createUser(overrides: Partial<typeof schema.users.$inferInsert> = {}) {
  const db = getDb();
  const id = overrides.id ?? randomUUID();
  const name = overrides.name ?? `User ${id.slice(0, 4)}`;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const [user] = await db
    .insert(schema.users)
    .values({ id, name, email: `${slug}@example.com`, ...overrides })
    .returning();
  label(user.id, `user:${slug}`);
  return user as TestUser;
}

// ---------------------------------------------------------------------------
// Email capture
// ---------------------------------------------------------------------------

export type SentEmail = { to: string | string[]; subject: string; text?: string; html?: string };

export const emails: SentEmail[] = [];
export const emailFailure = { enabled: false };

/** Mock for `sendEmail` in src/config/email.ts. */
export async function sendEmailMock(options: SentEmail): Promise<void> {
  if (emailFailure.enabled) throw new Error('SMTP down');
  emails.push(options);
}

/** Notification emails are fire-and-forget; poll until `count` have arrived (or time out). */
export async function waitForEmails(count: number, timeoutMs = 2000): Promise<SentEmail[]> {
  const start = Date.now();
  while (emails.length < count && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 10));
  }
  return [...emails];
}

/** Give un-awaited background work a chance to run so "no email sent" assertions are meaningful. */
export async function settle(ms = 150): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// Response normalisation (parity-contract snapshots)
// ---------------------------------------------------------------------------

/** Timestamps tests send in requests; they are echoed verbatim so serialisation stays visible. */
export const FIXED_DATE = '2025-01-15T10:00:00.000Z';
export const FIXED_DATE_2 = '2025-01-16T10:00:00.000Z';

const labels = new Map<string, string>();

/** Name an ID so snapshots show `<group:trip>` instead of an order-dependent number. */
export function label(id: string, name: string): string {
  labels.set(id, name);
  return id;
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TOKEN_RE = /\b[0-9a-f]{64}\b/gi;
const ISO_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/g;

/**
 * Deterministically rewrites volatile values:
 *  - labelled IDs -> `<label>`; other UUIDs -> `<uuid:N>` (N by first occurrence)
 *  - 64-hex invite tokens -> `<token>`
 *  - ISO timestamps -> `<timestamp>` except FIXED_DATE / FIXED_DATE_2
 * Applies to string values and object keys (keys can contain IDs).
 */
export function normalize<T>(value: T): unknown {
  const seen = new Map<string, string>();
  const uuid = (id: string) => {
    const known = labels.get(id) ?? labels.get(id.toLowerCase());
    if (known) return `<${known}>`;
    if (!seen.has(id)) seen.set(id, `<uuid:${seen.size + 1}>`);
    return seen.get(id)!;
  };
  const str = (s: string) =>
    s
      .replace(TOKEN_RE, '<token>')
      .replace(UUID_RE, uuid)
      .replace(ISO_RE, (m) => (m === FIXED_DATE || m === FIXED_DATE_2 ? m : '<timestamp>'));
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return str(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, val]) => [str(k), walk(val)]));
    }
    return v;
  };
  return walk(value);
}

/** What tests pass to `toMatchSnapshot()`. */
export function snap(res: ClientResponse) {
  return { status: res.status, body: normalize(res.body) };
}

/**
 * FIXED in Hono: create/get/update responses carry split `amount`/`percentage` as JSON numbers
 * (Express leaked Postgres numeric strings there). On Hono this asserts they are numbers and
 * stringifies them so the Express-recorded snapshot still guards everything else.
 */
export function snapLegacySplitStrings(res: ClientResponse) {
  if (isHono()) {
    for (const split of res.body?.data?.splits ?? []) {
      if (typeof split.amount !== 'number') throw new Error('Hono split amount must be a number');
      split.amount = String(split.amount);
      if (split.percentage !== null) {
        if (typeof split.percentage !== 'number') throw new Error('percentage must be a number');
        split.percentage = String(split.percentage);
      }
    }
  }
  return snap(res);
}

// ---------------------------------------------------------------------------
// Scenario helpers (all go through the public HTTP API)
// ---------------------------------------------------------------------------

export async function createGroup(
  api: Client,
  adminId: string,
  name = 'Trip',
  memberIds: string[] = [],
  tag = name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
): Promise<string> {
  const res = await api.request({
    method: 'POST',
    path: '/api/groups',
    userId: adminId,
    body: { name },
  });
  if (res.status !== 201) throw new Error(`createGroup failed: ${JSON.stringify(res.body)}`);
  const groupId: string = res.body.data.id;
  label(groupId, `group:${tag}`);
  for (const memberId of memberIds) {
    const added = await api.request({
      method: 'POST',
      path: `/api/groups/${groupId}/members`,
      userId: adminId,
      body: { userId: memberId },
    });
    // FIXED in Hono: addMember answers 201 (Express: 200).
    if (added.status !== (isHono() ? 201 : 200))
      throw new Error(`addMember failed: ${JSON.stringify(added.body)}`);
  }
  return groupId;
}

export type SplitInput = { userId: string; amount: number; percentage?: number; shares?: number };

export async function createExpense(
  api: Client,
  userId: string,
  input: {
    groupId: string;
    amount: number;
    splits: SplitInput[];
    description?: string;
    splitType?: string;
    expenseDate?: string;
    [k: string]: unknown;
  },
  tag?: string,
) {
  const res = await api.request({
    method: 'POST',
    path: '/api/expenses',
    userId,
    body: { description: 'Dinner', expenseDate: FIXED_DATE, ...input },
  });
  if (res.status !== 201) throw new Error(`createExpense failed: ${JSON.stringify(res.body)}`);
  if (tag) label(res.body.data.id, `expense:${tag}`);
  return res;
}

/** Short verb helpers: `const http = verbs(api); await http.get('/api/groups', userId)`. */
export function verbs(api: Client) {
  return {
    get: (path: string, userId?: string) => api.request({ method: 'GET', path, userId }),
    post: (path: string, userId?: string, body?: unknown) =>
      api.request({ method: 'POST', path, userId, body }),
    put: (path: string, userId?: string, body?: unknown) =>
      api.request({ method: 'PUT', path, userId, body }),
    del: (path: string, userId?: string) => api.request({ method: 'DELETE', path, userId }),
  };
}

/** Inserts a settlement row directly (the HTTP create endpoint currently 500s after inserting). */
export async function seedSettlement(input: {
  groupId: string;
  fromUserId: string;
  toUserId: string;
  amount: string;
  method?: 'cash' | 'upi' | 'bank_transfer' | 'other';
}) {
  const { amount, ...rest } = input;
  // Hono/D1 stores integer paise; Express stores numeric(12,2) strings.
  const money = isHono() ? { amountPaise: toPaise(amount) } : { amount };
  const [row] = await (getDb() as any)
    .insert(schema.settlements)
    .values({ id: randomUUID(), ...rest, ...money })
    .returning();
  return row;
}

export const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999';

/**
 * Direct-DB group seeding for test setup (fast). Use `createGroup` (HTTP) when the group
 * endpoints themselves are under test.
 */
export async function seedGroup(
  adminId: string,
  memberIds: string[] = [],
  name = 'Trip',
  tag = name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
): Promise<string> {
  const db = getDb();
  const groupId = randomUUID();
  await db.insert(schema.groups).values({ id: groupId, name, createdBy: adminId });
  await db.insert(schema.groupMembers).values([
    { id: randomUUID(), groupId, userId: adminId, role: 'admin' as const },
    ...memberIds.map((userId) => ({
      id: randomUUID(),
      groupId,
      userId,
      role: 'member' as const,
    })),
  ]);
  label(groupId, `group:${tag}`);
  return groupId;
}

/**
 * FIXED in Hono: group members and simplified-debt parties carry a nullable `upiId`
 * (Express omits it). On Hono this asserts the key is present, then drops it so the
 * Express-recorded snapshot still guards everything else.
 */
export function snapWithoutUpi(res: ClientResponse) {
  if (isHono()) {
    const data = res.body?.data;
    const parties: Record<string, unknown>[] = [
      ...(data?.members ?? []).map((m: { user: Record<string, unknown> }) => m.user),
      ...(data?.simplifiedDebts ?? []).flatMap((d: { from: object; to: object }) => [d.from, d.to]),
    ];
    for (const party of parties) {
      if (!('upiId' in party)) throw new Error('Hono party must carry upiId');
      delete party.upiId;
    }
  }
  return snap(res);
}

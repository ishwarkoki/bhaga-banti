import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecurringSplit } from '@bhaga/db';
import { MAX_CATCH_UP_OCCURRENCES } from '@bhaga/shared/recurrence';
import worker from '../../src/index.js';
import { runWithDb } from '../../src/db.js';
import { RecurringExpenseService, type RunOptions } from '../../src/services/recurring.service.js';
import {
  createClient,
  createUser,
  emails,
  getDb,
  schema,
  seedGroup,
  settle,
  verbs,
  type TestUser,
} from './harness.js';

const ALNUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const authId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => ALNUM[b % ALNUM.length]).join('');

/** Noon IST on a calendar date. */
const at = (date: string) => new Date(`${date}T06:30:00.000Z`);
const noop: RunOptions = { env: env as never, waitUntil: () => {} };

let alice: TestUser;
let bob: TestUser;
let groupId: string;

beforeEach(async () => {
  alice = await createUser({ id: authId(), name: 'Alice' });
  bob = await createUser({ id: authId(), name: 'Bob' });
  groupId = await seedGroup(alice.id, [bob.id], 'Flat');
});

const run = (now: Date, opts = noop) =>
  runWithDb(getDb(), () => RecurringExpenseService.runDue(now, opts));

async function seedTemplate(over: Partial<typeof schema.recurringExpenses.$inferInsert> = {}) {
  const splits: RecurringSplit[] = [
    { userId: alice.id, amountPaise: 5000, percentageBp: null, sharesHundredths: null },
    { userId: bob.id, amountPaise: 5000, percentageBp: null, sharesHundredths: null },
  ];
  const frequency = over.frequency ?? 'monthly';
  const startDate = over.startDate ?? '2026-01-31';
  const [row] = await getDb()
    .insert(schema.recurringExpenses)
    .values({
      id: crypto.randomUUID(),
      groupId,
      paidBy: alice.id,
      createdBy: alice.id,
      amountPaise: 10000,
      description: 'Rent',
      splits,
      frequency,
      startDate,
      nextIndex: 0,
      nextRunDate: startDate,
      ...over,
    })
    .returning();
  return row;
}

const dates = async () =>
  (await getDb().select().from(schema.expenses)).map((e) => e.occurrenceDate).sort();
const reload = async (id: string) =>
  (
    await getDb().select().from(schema.recurringExpenses).where(eq(schema.recurringExpenses.id, id))
  )[0];

describe('RecurringExpenseService.runDue', () => {
  it('monthly from Jan 31 creates Jan 31, Feb 28 and Mar 31 across runs', async () => {
    const t = await seedTemplate();
    expect(await run(at('2026-01-30'))).toEqual({ created: 0, skipped: 0, paused: 0 });
    expect((await run(at('2026-01-31'))).created).toBe(1);
    expect((await run(at('2026-02-27'))).created).toBe(0);
    expect((await run(at('2026-02-28'))).created).toBe(1);
    expect((await run(at('2026-03-31'))).created).toBe(1);
    expect(await dates()).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(await reload(t.id)).toMatchObject({
      nextRunDate: '2026-04-30',
      lastRunDate: '2026-03-31',
    });
  });

  it('is idempotent when run twice on the same day', async () => {
    await seedTemplate();
    expect((await run(at('2026-01-31'))).created).toBe(1);
    expect(await run(at('2026-01-31'))).toEqual({ created: 0, skipped: 0, paused: 0 });
    expect(await dates()).toHaveLength(1);
  });

  it('materialised expenses carry the template data and show up in balances', async () => {
    await seedTemplate();
    await run(at('2026-01-31'));
    const [expense] = await getDb().select().from(schema.expenses);
    expect(expense.expenseDate.toISOString()).toBe('2026-01-30T18:30:00.000Z');
    expect(expense).toMatchObject({ isRecurring: 'true', amountPaise: 10000, paidBy: alice.id });
    const splits = await getDb().select().from(schema.expenseSplits);
    expect(splits.map((s) => s.amountPaise).sort()).toEqual([5000, 5000]);
    const http = verbs(await createClient());
    const res = await http.get(`/api/groups/${groupId}/balances`, bob.id);
    const mine = res.body.data.balances.find((b: { userId: string }) => b.userId === bob.id);
    expect(mine).toMatchObject({ owes: 50, net: -50 });
  });

  it('catches up at most MAX_CATCH_UP_OCCURRENCES per template per run', async () => {
    const t = await seedTemplate({ frequency: 'daily', startDate: '2026-01-01' });
    expect((await run(at('2026-03-01'))).created).toBe(MAX_CATCH_UP_OCCURRENCES);
    expect((await reload(t.id)).nextRunDate).toBe('2026-01-13');
    expect((await run(at('2026-03-01'))).created).toBe(MAX_CATCH_UP_OCCURRENCES);
    expect(await dates()).toHaveLength(MAX_CATCH_UP_OCCURRENCES * 2);
  });

  it('stops at the end date', async () => {
    const t = await seedTemplate({
      frequency: 'daily',
      startDate: '2026-03-01',
      endDate: '2026-03-03',
    });
    expect((await run(at('2026-03-10'))).created).toBe(3);
    expect((await reload(t.id)).nextRunDate).toBeNull();
    expect((await run(at('2026-03-11'))).created).toBe(0);
  });

  it('skips paused templates', async () => {
    await seedTemplate({ paused: true });
    expect((await run(at('2026-02-01'))).created).toBe(0);
  });

  it('pauses a template whose payer left the group', async () => {
    const t = await seedTemplate({ paidBy: bob.id });
    await getDb().delete(schema.groupMembers).where(eq(schema.groupMembers.userId, bob.id));
    expect(await run(at('2026-02-01'))).toEqual({ created: 0, skipped: 0, paused: 1 });
    expect((await reload(t.id)).paused).toBe(true);
    expect(await dates()).toHaveLength(0);
  });

  it('pauses a template in an archived group', async () => {
    const t = await seedTemplate();
    await getDb()
      .update(schema.groups)
      .set({ isArchived: 'true' })
      .where(eq(schema.groups.id, groupId));
    expect((await run(at('2026-02-01'))).paused).toBe(1);
    expect((await reload(t.id)).paused).toBe(true);
  });

  it('one failing template does not stop the others', async () => {
    // A split user that no longer exists pauses (not fails) that template; the other still runs.
    const splits: RecurringSplit[] = [
      { userId: bob.id, amountPaise: 10000, percentageBp: null, sharesHundredths: null },
    ];
    const bad = await seedTemplate({ splits, description: 'Bad' });
    await seedTemplate({ description: 'Good' });
    await getDb()
      .update(schema.recurringExpenses)
      .set({
        splits: [
          { userId: authId(), amountPaise: 10000, percentageBp: null, sharesHundredths: null },
        ],
      })
      .where(eq(schema.recurringExpenses.id, bad.id));
    const summary = await run(at('2026-01-31'));
    expect(summary).toMatchObject({ created: 1, paused: 1 });
  });

  it('treats an existing occurrence as done and still advances the template', async () => {
    const t = await seedTemplate({ startDate: '2026-03-05' });
    await getDb()
      .insert(schema.expenses)
      .values({
        id: crypto.randomUUID(),
        groupId,
        paidBy: alice.id,
        amountPaise: 10000,
        description: 'Rent',
        expenseDate: at('2026-03-05'),
        recurringExpenseId: t.id,
        occurrenceDate: '2026-03-05',
      });
    expect(await run(at('2026-03-05'))).toEqual({ created: 0, skipped: 1, paused: 1 - 1 });
    expect(await dates()).toEqual(['2026-03-05']);
    expect(await reload(t.id)).toMatchObject({ nextIndex: 1, nextRunDate: '2026-04-05' });
  });

  it('emails the other members', async () => {
    await seedTemplate();
    const pending: Promise<unknown>[] = [];
    await run(at('2026-01-31'), { env: env as never, waitUntil: (p) => void pending.push(p) });
    await Promise.all(pending);
    expect(emails.map((e) => e.to)).toEqual([bob.email]);
  });
});

describe('scheduled handler', () => {
  it('runs due templates from the default export', async () => {
    await seedTemplate();
    const ctx = createExecutionContext();
    await worker.scheduled(
      { scheduledTime: at('2026-01-31').getTime(), cron: '15 * * * *', noRetry() {} } as never,
      env as never,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    await settle(20);
    expect(await dates()).toEqual(['2026-01-31']);
  });
});

// Units (SQLite/D1 schema):
// - amountPaise: integer paise (1 INR = 100 paise).
// - percentageBp: integer basis points (12.34% = 1234, 100% = 10000).
// - sharesHundredths: integer hundredths of a share (1.5 shares = 150).
import { sql, relations } from 'drizzle-orm';
import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { users } from './users.js';
import { groups } from './groups.js';

export const splitTypes = ['equal', 'exact', 'percentage', 'shares'] as const;
export const expenseCategories = [
  'food',
  'transportation',
  'housing',
  'utilities',
  'entertainment',
  'shopping',
  'health',
  'travel',
  'education',
  'personal',
  'other',
] as const;
export const recurrenceFrequencies = ['daily', 'weekly', 'monthly', 'yearly'] as const;

const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

export const expenses = sqliteTable(
  'expense',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    paidBy: text('paid_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountPaise: integer('amount_paise').notNull(),
    description: text('description').notNull(),
    category: text('category', { enum: expenseCategories }).default('other'),
    expenseDate: integer('expense_date', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date()),
    splitType: text('split_type', { enum: splitTypes }).notNull().default('equal'),
    notes: text('notes'),
    receiptUrl: text('receipt_url'),
    // 'true' / 'false' string (not a boolean) for parity with existing services.
    isRecurring: text('is_recurring').default('false'),
    // Set when the expense was materialised from a recurring template. The unique index on
    // (recurring_expense_id, occurrence_date) makes the scheduler idempotent.
    recurringExpenseId: text('recurring_expense_id').references(() => recurringExpenses.id, {
      onDelete: 'set null',
    }),
    /** Calendar date (YYYY-MM-DD) of the schedule occurrence this expense was created for. */
    occurrenceDate: text('occurrence_date'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date())
      .$onUpdateFn(() => new Date()),
  },
  (t) => [
    index('expense_group_id_idx').on(t.groupId),
    uniqueIndex('expense_recurring_occurrence_idx').on(t.recurringExpenseId, t.occurrenceDate),
  ],
);

/** A template split in DB units (same units as `expense_split`). */
export type RecurringSplit = {
  userId: string;
  amountPaise: number;
  percentageBp: number | null;
  sharesHundredths: number | null;
};

/**
 * Recurring expense template. Occurrence n is computed from `startDate` (the schedule anchor)
 * by @bhaga/shared/recurrence, so month-end anchors never drift (Jan 31 -> Feb 28 -> Mar 31).
 * `nextIndex` is the next occurrence to materialise and `nextRunDate` caches its date
 * (null once the schedule is past `endDate`). Dates are calendar dates (YYYY-MM-DD, IST).
 */
export const recurringExpenses = sqliteTable(
  'recurring_expense',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    paidBy: text('paid_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountPaise: integer('amount_paise').notNull(),
    description: text('description').notNull(),
    category: text('category', { enum: expenseCategories }).notNull().default('other'),
    notes: text('notes'),
    splitType: text('split_type', { enum: splitTypes }).notNull().default('equal'),
    splits: text('splits', { mode: 'json' }).$type<RecurringSplit[]>().notNull(),
    frequency: text('frequency', { enum: recurrenceFrequencies }).notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date'),
    nextIndex: integer('next_index').notNull().default(0),
    nextRunDate: text('next_run_date'),
    lastRunDate: text('last_run_date'),
    paused: integer('paused', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date())
      .$onUpdateFn(() => new Date()),
  },
  (t) => [
    index('recurring_expense_group_id_idx').on(t.groupId),
    index('recurring_expense_due_idx').on(t.paused, t.nextRunDate),
  ],
);

export const expenseSplits = sqliteTable(
  'expense_split',
  {
    id: text('id').primaryKey(),
    expenseId: text('expense_id')
      .notNull()
      .references(() => expenses.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountPaise: integer('amount_paise').notNull(),
    percentageBp: integer('percentage_bp'),
    sharesHundredths: integer('shares_hundredths'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date()),
  },
  (t) => [index('expense_split_expense_id_idx').on(t.expenseId)],
);

export const expensesRelations = relations(expenses, ({ one, many }) => ({
  group: one(groups, {
    fields: [expenses.groupId],
    references: [groups.id],
  }),
  payer: one(users, {
    fields: [expenses.paidBy],
    references: [users.id],
  }),
  splits: many(expenseSplits),
  recurringExpense: one(recurringExpenses, {
    fields: [expenses.recurringExpenseId],
    references: [recurringExpenses.id],
  }),
}));

export const recurringExpensesRelations = relations(recurringExpenses, ({ one, many }) => ({
  group: one(groups, { fields: [recurringExpenses.groupId], references: [groups.id] }),
  payer: one(users, { fields: [recurringExpenses.paidBy], references: [users.id] }),
  creator: one(users, { fields: [recurringExpenses.createdBy], references: [users.id] }),
  expenses: many(expenses),
}));

export const expenseSplitsRelations = relations(expenseSplits, ({ one }) => ({
  expense: one(expenses, {
    fields: [expenseSplits.expenseId],
    references: [expenses.id],
  }),
  user: one(users, {
    fields: [expenseSplits.userId],
    references: [users.id],
  }),
}));

export type Expense = typeof expenses.$inferSelect;
export type NewExpense = typeof expenses.$inferInsert;
export type ExpenseSplit = typeof expenseSplits.$inferSelect;
export type NewExpenseSplit = typeof expenseSplits.$inferInsert;
export type RecurringExpense = typeof recurringExpenses.$inferSelect;
export type NewRecurringExpense = typeof recurringExpenses.$inferInsert;

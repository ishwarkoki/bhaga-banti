// Units (SQLite/D1 schema):
// - amountPaise: integer paise (1 INR = 100 paise).
// - percentageBp: integer basis points (12.34% = 1234, 100% = 10000).
// - sharesHundredths: integer hundredths of a share (1.5 shares = 150).
import { sql, relations } from 'drizzle-orm';
import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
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
  (t) => [index('expense_group_id_idx').on(t.groupId)],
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

import { sql, relations } from 'drizzle-orm';
import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { users } from './users.js';
import { groups } from './groups.js';

export const settlementMethods = ['cash', 'upi', 'bank_transfer', 'other'] as const;

const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

export const settlements = sqliteTable(
  'settlements',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    fromUserId: text('from_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toUserId: text('to_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountPaise: integer('amount_paise').notNull(),
    method: text('method', { enum: settlementMethods }).notNull().default('cash'),
    notes: text('notes'),
    settledAt: integer('settled_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date()),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date()),
  },
  (t) => [index('settlements_group_id_idx').on(t.groupId)],
);

export const settlementsRelations = relations(settlements, ({ one }) => ({
  group: one(groups, { fields: [settlements.groupId], references: [groups.id] }),
  fromUser: one(users, { fields: [settlements.fromUserId], references: [users.id] }),
  toUser: one(users, { fields: [settlements.toUserId], references: [users.id] }),
}));

export type Settlement = typeof settlements.$inferSelect;
export type NewSettlement = typeof settlements.$inferInsert;

import { sql, relations } from 'drizzle-orm';
import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { users } from './users.js';

export const memberRoles = ['admin', 'member'] as const;

const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

export const groups = sqliteTable('group', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  defaultSplitType: text('default_split_type').default('equal'),
  currency: text('currency').default('INR'),
  // 'true' / 'false' string (not a boolean) for parity with existing services.
  isArchived: text('is_archived').default('false'),
  avatar: text('avatar'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(nowMs)
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(nowMs)
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date()),
});

export const groupMembers = sqliteTable(
  'group_member',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: memberRoles }).notNull().default('member'),
    joinedAt: integer('joined_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('group_member_group_id_idx').on(t.groupId),
    index('group_member_user_id_idx').on(t.userId),
    // One membership per (group, user); duplicate adds answer 409.
    uniqueIndex('group_member_group_user_unique').on(t.groupId, t.userId),
  ],
);

export const groupsRelations = relations(groups, ({ many, one }) => ({
  members: many(groupMembers),
  creator: one(users, {
    fields: [groups.createdBy],
    references: [users.id],
  }),
}));

export const groupMembersRelations = relations(groupMembers, ({ one }) => ({
  group: one(groups, {
    fields: [groupMembers.groupId],
    references: [groups.id],
  }),
  user: one(users, {
    fields: [groupMembers.userId],
    references: [users.id],
  }),
}));

export type Group = typeof groups.$inferSelect;
export type NewGroup = typeof groups.$inferInsert;
export type GroupMember = typeof groupMembers.$inferSelect;
export type NewGroupMember = typeof groupMembers.$inferInsert;

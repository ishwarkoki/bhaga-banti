import { z } from 'zod';
import { ERROR_MESSAGES } from './constants.js';

// UUID validation
export const uuidSchema = z.string().uuid();
/**
 * User ids come from Better Auth, which generates 32-character alphanumeric strings,
 * not UUIDs. Never validate a user id with `uuidSchema`.
 */
export const userIdSchema = z.string().trim().min(1).max(255);
export const idParamSchema = z.object({
  id: uuidSchema,
});
export const groupIdParamSchema = z.object({
  groupId: uuidSchema,
});
export const tokenParamSchema = z.object({
  token: z.string().min(1),
});
export const groupMemberParamSchema = z.object({
  id: uuidSchema,
  userId: userIdSchema,
});

// Pagination schema
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** `GET /api/groups`: active groups by default, or archived ones with `?archived=true`. */
export const groupListQuerySchema = paginationSchema.extend({
  archived: z.enum(['true', 'false']).optional(),
});

// Group schemas
export const createGroupSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
});

export const updateGroupSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional(),
  defaultSplitType: z.enum(['equal', 'exact', 'percentage', 'shares']).optional(),
});

// Member schemas
export const addMemberSchema = z.object({
  email: z.string().email(),
});

/** Body of POST /api/groups/:id/members (Hono). */
export const addMemberByIdSchema = z.object({
  userId: userIdSchema,
});

// Expense schemas
export const expenseSplitSchema = z.object({
  userId: userIdSchema,
  amount: z.coerce.number().positive(),
  percentage: z.coerce.number().min(0).max(100).optional(),
  shares: z.coerce.number().positive().optional(),
});

export const createExpenseSchema = z.object({
  groupId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  description: z.string().min(1).max(500),
  category: z
    .enum([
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
    ])
    .default('other'),
  expenseDate: z.coerce.date(),
  splitType: z.enum(['equal', 'exact', 'percentage', 'shares']).default('equal'),
  splits: z.array(expenseSplitSchema).min(1),
  notes: z.string().max(1000).optional(),
  receiptUrl: z.string().url().max(500).optional(),
});

export const updateExpenseSchema = z.object({
  amount: z.coerce.number().positive().optional(),
  description: z.string().min(1).max(500).optional(),
  category: z
    .enum([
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
    ])
    .optional(),
  expenseDate: z.coerce.date().optional(),
  /** Changing it requires `splits`. */
  splitType: z.enum(['equal', 'exact', 'percentage', 'shares']).optional(),
  /** Must be a member of the expense's group. */
  paidBy: userIdSchema.optional(),
  splits: z.array(expenseSplitSchema).min(1).optional(),
  notes: z.string().max(1000).optional(),
});

// Settlement schema
export const createSettlementSchema = z.object({
  groupId: z.string().uuid(),
  toUserId: userIdSchema,
  amount: z.coerce.number().positive(),
  method: z.enum(['cash', 'upi', 'bank_transfer', 'other']).default('cash'),
  notes: z.string().max(1000).optional(),
});

// Invite schema
export const createInviteSchema = z.object({
  email: z.string().email().optional(),
});

// Types
export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupSchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
export type AddMemberByIdInput = z.infer<typeof addMemberByIdSchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export type CreateSettlementInput = z.infer<typeof createSettlementSchema>;
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

// Profile (PATCH /api/me)
export const UPI_ID_PATTERN = /^[\w.-]{2,}@[a-zA-Z][\w.-]{1,}$/;
export const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{5,18}[0-9]$/;

export function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    phone: z.string().trim().regex(PHONE_PATTERN, ERROR_MESSAGES.INVALID_PHONE).nullable(),
    preferredLanguage: z.enum(['en', 'or']),
    timezone: z.string().refine(isValidTimezone, ERROR_MESSAGES.INVALID_TIMEZONE),
    upiId: z.string().trim().regex(UPI_ID_PATTERN, ERROR_MESSAGES.INVALID_UPI_ID).nullable(),
  })
  .partial()
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: ERROR_MESSAGES.EMPTY_PROFILE_UPDATE,
  });

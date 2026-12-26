import { Hono } from 'hono';
import {
  createExpenseSchema,
  groupIdParamSchema,
  idParamSchema,
  paginationSchema,
  updateExpenseSchema,
} from '@bhaga/shared/validators';
import { sendEmail } from '../email.js';
import { emailTemplates } from '../email-templates.js';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { ExpenseService } from '../services/expense.service.js';
import { validate } from '../validation.js';

/**
 * /api/expenses. Port of src/routes/expenses.routes.ts + src/controllers/expenses.controller.ts.
 * `/group/:groupId` is two segments, so it never collides with `/:id`; a bare
 * `/group` is captured by `/:id` and fails uuid validation, as on Express.
 */
export const expenseRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .post('/', validate('json', createExpenseSchema), async (c) => {
    const { result, notification } = await ExpenseService.createExpense(
      c.var.user.id,
      c.req.valid('json'),
    );
    // Best-effort and non-blocking: the response does not wait for the emails.
    c.executionCtx.waitUntil(
      Promise.all(
        notification.recipients.map((to) =>
          sendEmail(
            c.env,
            emailTemplates.newExpense(
              to,
              notification.groupName,
              notification.payerName,
              notification.amount.toFixed(2),
              notification.description,
            ),
          ),
        ),
      ),
    );
    return c.json(result, 201);
  })
  .get(
    '/group/:groupId',
    validate('param', groupIdParamSchema),
    validate('query', paginationSchema),
    async (c) => {
      const { page, limit } = c.req.valid('query');
      return c.json(
        await ExpenseService.getGroupExpenses(
          c.req.valid('param').groupId,
          c.var.user.id,
          page,
          limit,
        ),
      );
    },
  )
  .get('/:id', validate('param', idParamSchema), async (c) => {
    const data = await ExpenseService.getExpenseById(c.req.valid('param').id, c.var.user.id);
    return c.json({ success: true as const, data });
  })
  .put(
    '/:id',
    validate('param', idParamSchema),
    validate('json', updateExpenseSchema),
    async (c) => {
      return c.json(
        await ExpenseService.updateExpense(
          c.req.valid('param').id,
          c.var.user.id,
          c.req.valid('json'),
        ),
      );
    },
  )
  .delete('/:id', validate('param', idParamSchema), async (c) => {
    return c.json(await ExpenseService.deleteExpense(c.req.valid('param').id, c.var.user.id));
  });

import { Hono } from 'hono';
import {
  createSettlementSchema,
  groupIdParamSchema,
  idParamSchema,
  paginationSchema,
} from '@bhaga/shared/validators';
import { users } from '@bhaga/db/sqlite';
import { eq } from 'drizzle-orm';
import { db } from '../db.js';
import { sendEmail } from '../email.js';
import { emailTemplates } from '../email-templates.js';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { SettlementService } from '../services/settlement.service.js';
import { validate } from '../validation.js';

/**
 * /api/settlements. Port of src/routes/settlements.routes.ts + controller.
 * Hono routes by method + specific path, so `/user` and `/group/:groupId` can never be
 * captured by `/:id` (DELETE-only anyway).
 */
export const settlementRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .post('/', validate('json', createSettlementSchema), async (c) => {
    const result = await SettlementService.createSettlement(c.var.user.id, c.req.valid('json'));
    const { toUser, fromUser, amount } = result.data;
    // Best-effort and non-blocking: the response does not wait for the email.
    c.executionCtx.waitUntil(
      (async () => {
        const [recipient] = await db
          .select({ email: users.email })
          .from(users)
          .where(eq(users.id, toUser.id))
          .limit(1);
        if (!recipient) return;
        await sendEmail(
          c.env,
          emailTemplates.settlementRecorded(recipient.email, fromUser.name, amount.toFixed(2)),
        );
      })().catch(() => undefined),
    );
    return c.json(result, 201);
  })
  .get('/user', validate('query', paginationSchema), async (c) => {
    const { page, limit } = c.req.valid('query');
    return c.json(await SettlementService.getUserSettlements(c.var.user.id, page, limit));
  })
  .get(
    '/group/:groupId',
    validate('param', groupIdParamSchema),
    validate('query', paginationSchema),
    async (c) => {
      const { page, limit } = c.req.valid('query');
      return c.json(
        await SettlementService.getGroupSettlements(
          c.req.valid('param').groupId,
          c.var.user.id,
          page,
          limit,
        ),
      );
    },
  )
  .delete('/:id', validate('param', idParamSchema), async (c) => {
    return c.json(await SettlementService.deleteSettlement(c.req.valid('param').id, c.var.user.id));
  });

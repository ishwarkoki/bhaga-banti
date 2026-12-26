import { Hono, type Context } from 'hono';
import {
  createInviteSchema,
  groupIdParamSchema,
  idParamSchema,
  tokenParamSchema,
} from '@bhaga/shared/validators';
import { sendEmail } from '../email.js';
import { emailTemplates } from '../email-templates.js';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { InviteService } from '../services/invite.service.js';
import { validate } from '../validation.js';

async function createInviteHandler(c: Context<AppEnv>, groupId: string, email: string | undefined) {
  const { result, group, inviter, inviteLink } = await InviteService.createInvite(
    groupId,
    c.var.user.id,
    c.env.FRONTEND_URL,
    email,
  );
  if (email) {
    // Best-effort and non-blocking: the response does not wait for the email.
    c.executionCtx.waitUntil(
      sendEmail(c.env, emailTemplates.groupInvite(email, group.name, inviter.name, inviteLink)),
    );
  }
  return c.json(result, 201);
}

/**
 * /api/groups/:groupId/invites. Port of src/routes/group-invites.routes.ts; mounted
 * under /api/groups after groupRoutes (its `/:id` routes never match these paths).
 */
export const groupInviteRoutes = new Hono<AppEnv>()
  .post(
    '/:groupId/invites',
    requireAuth,
    validate('param', groupIdParamSchema),
    validate('json', createInviteSchema),
    (c) => createInviteHandler(c, c.req.valid('param').groupId, c.req.valid('json').email),
  )
  .get('/:groupId/invites', requireAuth, validate('param', groupIdParamSchema), async (c) =>
    c.json(
      await InviteService.getGroupInvites(
        c.req.valid('param').groupId,
        c.var.user.id,
        c.env.FRONTEND_URL,
      ),
    ),
  );

/**
 * /api/invites. Port of src/routes/invites.routes.ts. Route-order hazard: Express
 * registered `/:token` before `/groups/...`; the segment counts differ so there is no
 * clash, but `GET /api/invites/groups` is still the token "groups" (a 404 invite).
 * Validate is public; everything else needs a session.
 */
export const inviteRoutes = new Hono<AppEnv>()
  .get('/:token', validate('param', tokenParamSchema), async (c) => {
    const { groupId: _groupId, ...body } = await InviteService.validateInvite(
      c.req.valid('param').token,
    );
    return c.json(body);
  })
  .post('/:token/accept', requireAuth, validate('param', tokenParamSchema), async (c) =>
    c.json(await InviteService.acceptInvite(c.req.valid('param').token, c.var.user.id)),
  )
  // Duplicate of the /api/groups/:groupId/invites pair, kept for parity with Express.
  .post(
    '/groups/:groupId/invites',
    requireAuth,
    validate('param', groupIdParamSchema),
    validate('json', createInviteSchema),
    (c) => createInviteHandler(c, c.req.valid('param').groupId, c.req.valid('json').email),
  )
  .get('/groups/:groupId/invites', requireAuth, validate('param', groupIdParamSchema), async (c) =>
    c.json(
      await InviteService.getGroupInvites(
        c.req.valid('param').groupId,
        c.var.user.id,
        c.env.FRONTEND_URL,
      ),
    ),
  )
  .delete('/:id', requireAuth, validate('param', idParamSchema), async (c) =>
    c.json(await InviteService.revokeInvite(c.req.valid('param').id, c.var.user.id)),
  );

import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { users } from '@bhaga/db/sqlite';
import { ERROR_MESSAGES } from '@bhaga/shared/constants';
import { updateProfileSchema } from '@bhaga/shared/validators';
import { db } from '../db.js';
import type { AppEnv } from '../env.js';
import { AppError } from '../errors.js';
import { requireAuth } from '../middleware.js';
import { validate } from '../validation.js';

const profileColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  emailVerified: users.emailVerified,
  image: users.image,
  phone: users.phone,
  preferredLanguage: users.preferredLanguage,
  timezone: users.timezone,
  upiId: users.upiId,
  createdAt: users.createdAt,
};

async function readUser(id: string) {
  // Reads through the request-scoped `db` proxy.
  const [user] = await db.select(profileColumns).from(users).where(eq(users.id, id)).limit(1);
  if (!user) throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, 404);
  return user;
}

/** /api/me: the signed-in user's profile. */
export const userRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .get('/', async (c) =>
    c.json({ success: true as const, data: { user: await readUser(c.var.user.id) } }),
  )
  .patch('/', validate('json', updateProfileSchema), async (c) => {
    const changes = c.req.valid('json');
    await db
      .update(users)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(users.id, c.var.user.id));
    return c.json({ success: true as const, data: { user: await readUser(c.var.user.id) } });
  });

import { AsyncLocalStorage } from 'node:async_hooks';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from '@bhaga/db/sqlite';

export type Database = DrizzleD1Database<typeof schema>;

export function createDb(d1: D1Database): Database {
  return drizzle(d1, { schema });
}

const storage = new AsyncLocalStorage<Database>();

/** Run `fn` with `db` bound to this request's D1 database. */
export function runWithDb<T>(database: Database, fn: () => T): T {
  return storage.run(database, fn);
}

export function getDb(): Database {
  const database = storage.getStore();
  if (!database) {
    throw new Error('db accessed outside a request scope (runWithDb was not called)');
  }
  return database;
}

/**
 * Request-scoped `db`, so services can keep `import { db } from ...` and call
 * `db.select()...` unchanged. Every property access resolves the current
 * request's Drizzle instance from AsyncLocalStorage (requires nodejs_compat).
 */
export const db = new Proxy({} as Database, {
  get(_target, prop) {
    const database = getDb();
    const value = Reflect.get(database, prop, database);
    return typeof value === 'function' ? value.bind(database) : value;
  },
});

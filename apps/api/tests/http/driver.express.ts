/**
 * Express target: the real Express app over supertest, data in PGlite (in-process
 * Postgres). Registered by tests/http/setup.ts.
 */
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import request from 'supertest';
import * as schema from '@bhaga/db';
import { TABLES, TEST_USER_HEADER, noteResponse, type Client, type Driver } from './harness.js';

/**
 * supertest-backed client for the Express app. A single ephemeral HTTP server is shared by all
 * requests (supertest would otherwise listen/close once per request, which is slow).
 */
export function expressClient(app: RequestListener): Client {
  let server: Server | undefined;
  let baseUrl: Promise<string> | undefined;
  const start = () =>
    (baseUrl ??= new Promise<string>((resolve) => {
      server = createServer(app).listen(0, '127.0.0.1', () => {
        server!.unref();
        resolve(`http://127.0.0.1:${(server!.address() as AddressInfo).port}`);
      });
    }));
  return {
    async request({ method, path, userId, body }) {
      let req = request(await start())[method.toLowerCase() as 'get'](path);
      if (userId) req = req.set(TEST_USER_HEADER, userId);
      if (body !== undefined) req = req.send(body as object);
      const res = await req;
      noteResponse(method, path, res.status);
      return { status: res.status, body: res.body };
    },
  };
}

let client: PGlite | undefined;

export const expressDriver: Driver = {
  target: 'express',
  schema,

  /**
   * Boots a fresh in-memory Postgres and applies the @bhaga/db schema to it.
   * SQL is generated in-process by drizzle-kit (`generateMigration` from an empty
   * snapshot to the current schema), so there are no checked-in fixtures to drift.
   */
  async init() {
    client = new PGlite();
    await client.waitReady;
    const db = drizzle(client, { schema });
    const statements = await generateMigration(
      generateDrizzleJson({}),
      generateDrizzleJson(schema),
    );
    await client.exec(statements.join('\n'));
    return db;
  },

  async createClient() {
    const { createApp } = await import('../../src/server.js');
    return expressClient(createApp());
  },

  async truncate(db) {
    await db.execute(
      sql.raw(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`),
    );
  },

  async close() {
    await client?.close();
    client = undefined;
  },
};

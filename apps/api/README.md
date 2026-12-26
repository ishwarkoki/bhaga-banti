# @bhaga/api

The Bhaga-Banti API: a Hono app on Cloudflare Workers with D1 (SQLite via Drizzle) and Better Auth.
Entry point `src/index.ts`; OpenAPI docs (Scalar) at `/api-docs`.

## Layout

- `src/index.ts`: app wiring; chains every domain router (`.route('/api/<domain>', x)`) and exports
  `AppType` (the web app's typed `hc<AppType>` client imports it).
- `src/routes/<domain>.ts`: HTTP layer. `src/services/<domain>.service.ts`: business rules and DB access.
- `src/openapi.ts`, `src/middleware.ts`, `src/validation.ts`, `src/errors.ts`, `src/email*.ts`,
  `src/auth.ts`.
- Schema: `@bhaga/db` (`packages/db/src/sqlite`); migrations in `migrations/`.

## Conventions

1. **Services** use `import { db } from '../db.js'` and `@bhaga/db` tables. Envelopes are
   `{ success: true as const, data, message? }`; messages are bilingual (`@bhaga/shared/constants`).
   Throw `AppError` from `../errors.js`. Use `crypto.randomUUID()` for ids and `count()` for counts.
   Use `GroupService.assertAccess(groupId, userId, { admin })`: 404 for an unknown group, then 403.
   Lists need an explicit order (`orderBy: sql\`rowid\`` for insertion order); SQLite has no heap order.
2. **Money**: the DB holds `amountPaise`/`percentageBp`/`sharesHundredths`; the API speaks rupee
   numbers with at most 2 decimals. Convert at the service boundary only with `@bhaga/shared/money`;
   compute in integer paise.
3. **Routes**: `new Hono<AppEnv>()` with chained calls (separate statements drop routes from
   `AppType`), `.use('*', requireAuth)` for authenticated routers, `validate(target, schema)` from
   `../validation.js` (param first, then json/query) with schemas from `@bhaga/shared/validators`.
4. **Emails** are never awaited in a handler: `c.executionCtx.waitUntil(sendEmail(c.env, template))`,
   templates in `email-templates.ts` (escape user text with `escapeHtml`).
5. **Schema changes**: edit `packages/db/src/sqlite/*`, then
   `pnpm --filter @bhaga/db db:generate --name <x>` (new file in `migrations/`; never edit an applied
   migration).

## Tests

- `tests/http`: HTTP tests through `app.fetch` inside workerd on a local D1. Sessions come from the
  `x-test-user-id` header and emails are captured (`tests/http/setup.ts`); use `getDb()`/`schema`
  from `./harness.js` for direct DB access. Snapshots live in `tests/http/__snapshots__`.
- `tests/worker`: Better Auth, OpenAPI, security headers, rate limits, RPC typing.

## Commands (from `apps/api`)

- `pnpm dev`: `wrangler dev` on :8787 (secrets from `.dev.vars`, see `.dev.vars.example`)
- `pnpm db:migrate:local`: apply migrations to the local D1
- `pnpm test`, `pnpm test:http` (alias `test:hono`), `pnpm test:worker`
- `pnpm build`: bundle check (`wrangler deploy --dry-run`); `pnpm run deploy`: `wrangler deploy`

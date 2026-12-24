# Porting a domain from Express to Hono (D1)

Reference implementation: groups (`services/group.service.ts`, `routes/groups.ts`). Copy its shape.

1. **Service** `src/worker/services/<domain>.service.ts`: port `src/services/<domain>.service.ts` onto
   `@bhaga/db/sqlite` via `import { db } from '../db.js'`. Keep method names, envelopes
   (`success: true as const`) and bilingual messages (`@bhaga/shared/constants`; add new ones there).
   Throw `AppError` from `../errors.js`. Use `crypto.randomUUID()` for ids and `count()` not `::int`.
   Reuse `GroupService.assertAccess(groupId, userId, { admin })`: 404 for unknown group, then 403.
   Lists need an explicit order (`orderBy: sql\`rowid\`` for insertion order); SQLite has no heap order.
2. **Money**: the DB holds `amountPaise`/`percentageBp`/`sharesHundredths`; the API speaks rupee numbers
   (AGENTS.md "Amounts on the wire"). Convert at the service boundary only, using `toPaise`/`fromPaise`
   etc. from `@bhaga/shared/money`; compute in integer paise.
3. **Routes** `src/worker/routes/<domain>.ts`: `new Hono<AppEnv>()` chained (never separate statements,
   or `AppType` loses routes), `.use('*', requireAuth)` if Express used `router.use(requireAuth)`. Validate
   with `validate(target, schema)` from `../validation.js` (param first, then json/query), using
   schemas from `@bhaga/shared/validators`. Mount in `index.ts` by chaining `.route('/api/<domain>', x)`.
4. **Emails**: never await them in the handler. `c.executionCtx.waitUntil(sendEmail(c.env, template))`,
   templates in `email-templates.ts` (escape user text with its `escapeHtml`).
5. **Tests**: add the domain to `PORTED_DOMAINS` in `tests/http/ported.ts`. That runs its files under
   the `http-hono` project. Do NOT copy or fork test files. Every assertion must pass on both targets:
   - Same behaviour: leave the test untouched (snapshots are shared with Express).
   - Deliberate fix or contract change (e.g. amounts): branch on `isHono()` from `./harness.js`, with a
     `// FIXED in Hono: <what>` comment; Express keeps asserting the old value. When a snapshot only differs
     in status, assert the status per target and snapshot `{ ...snap(res), status: <express status> }`;
     otherwise snapshot only under Express (`if (!isHono())`) and assert the Hono body inline.
   - Tests that need another unported domain: `it.skipIf(!ported('balances'))(...)`.
   - Direct DB access: `getDb()` and `schema` from `./harness.js` (never `@bhaga/db`). Seed helpers that
     write money columns (e.g. `seedSettlement`) must branch on `isHono()` to write paise.
   - Never run `vitest -u` against `http-hono` (setup throws); update snapshots via `--project http-express`.
6. **Schema changes**: edit `packages/db/src/sqlite/*`, then `pnpm --filter @bhaga/db db:generate:d1 --name <x>`
   (new file in `apps/api/migrations`; never edit an applied one).
7. **Commands** (from `apps/api`): `pnpm test:hono` (fast loop), `pnpm test:http`, `pnpm test`;
   from root `pnpm format` then `pnpm check` (0 lint errors) before committing one commit per domain.

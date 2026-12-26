# AGENTS.md

Guide for coding agents and contributors working in `Bhaga-Banti`, a Splitwise-style expense sharing app for India (rupees, UPI settle-up, English + Odia).

## Monorepo map

pnpm 12 workspace (`pnpm@12.28.0`, Node >= 22). Internal packages have no build step; their `exports` point at `.ts` source.

- `apps/api` (`@bhaga/api`): Hono API on Cloudflare Workers, D1 (SQLite) via Drizzle, Better Auth for sessions.
  - `src/index.ts` is the Worker entry and exports `AppType` (used by the web client).
  - `src/routes/*` (groups, expenses, balances, settlements, invites, users), `src/services/*` (business logic and DB access), `src/middleware.ts` (`requireAuth`, `rateLimit`), `src/errors.ts` (`AppError`, `onError`), `src/auth.ts`, `src/email.ts`, `src/openapi.ts`, `src/env.ts` (bindings).
  - `migrations/` holds the Drizzle-generated D1 SQL. `wrangler.jsonc` declares vars, the D1 binding, and rate limiters.
  - `tests/` has the HTTP tests (`tests/http`) and the Worker tests (`tests/worker`), both run inside workerd.
- `apps/web` (`@bhaga/web`): Vite + React SPA (TanStack Router and Query, Tailwind v4, Radix, PWA). Served by its own Worker (`worker.ts`) as static assets; `/api/*` is forwarded over the `API` service binding to the API Worker, so the browser sees one origin (no CORS, first-party cookies). Design notes in `apps/web/DESIGN.md`.
- `packages/db` (`@bhaga/db`): the Drizzle D1 schema and drizzle-kit config.
- `packages/shared` (`@bhaga/shared`): runtime-agnostic Zod validators, constants, calculations, `money`, and the feature registry (`features`). Import via `@bhaga/shared/validators` etc. No `node:` imports or `process.env`.
- `packages/config` (`@bhaga/config`): `tsconfig.base.json` and `eslint.base.mjs`.

Paths below that start with `src/` are relative to `apps/api` unless stated.

## Commands

From the repo root:

- `pnpm install` (use pnpm 12.28.0; see `packageManager`)
- `pnpm dev`: API Worker on `:8787` (`wrangler dev`). `pnpm dev:web`: Vite on `:5173`, proxying `/api` to `:8787` (override with `API_ORIGIN`).
- `pnpm check`: typecheck, lint, prettier check, tests, build. Run it before reporting work done; CI runs the same.
- `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm format`
- `pnpm e2e`: Playwright against `vite preview` (build the web app first).
- D1 migrations:
  - local: `pnpm --filter @bhaga/api db:migrate:local`
  - remote: `pnpm --filter @bhaga/api exec wrangler d1 migrations apply DB --remote`
  - generate from the schema: `pnpm --filter @bhaga/db db:generate` (writes SQL into `apps/api/migrations`); commit the result.
- API tests: `pnpm --filter @bhaga/api test` runs every vitest project. Narrower: `test:worker` (Worker pool: Better Auth, D1, rate limit, OpenAPI, feature drift) and the HTTP project(s) (`test:http`/`test:hono`). The `worker` and HTTP projects run in workerd with a local D1 and the migrations applied.
- Web unit tests: `pnpm --filter @bhaga/web test`.

Local secrets live in `apps/api/.dev.vars` (gitignored; copy `.dev.vars.example`). The web Worker needs no variables.

## Conventions

### Response envelopes

- Success: `{ "success": true, "data": {}, "message": "optional" }`.
- Pagination: `data: { <items_key>: [], pagination: { page, limit, total, totalPages } }`.
- Errors: `{ "success": false, "error": "...", "message": "..." }`, produced centrally by `onError` in `src/errors.ts`. Zod errors become 400 "Validation Error".

### Errors and messages

- Throw `AppError(message, statusCode)` from `src/errors.ts`; never build error responses by hand.
- User-facing messages are bilingual: English then Odia (e.g. `Something went wrong / କିଛି ଭୁଲ ହୋଇଗଲା`). Reuse `ERROR_MESSAGES` from `@bhaga/shared/constants` where one exists.

### Auth and authorization

- Better Auth is the source of truth for sessions and is mounted under `/api/auth/*`. `requireAuth` (in `src/middleware.ts`) resolves the session and sets `user`/`session` on the Hono context. Mount it at route level.
- Group access goes through `GroupService.assertAccess(groupId, userId, { admin?, message? })`: it throws 404 if the group does not exist, then 403 if the user is not a member (or not an admin when `admin: true`). Keep that order so existence is checked before membership.
- Expense edit/delete is payer-or-admin.

### Validation

- Zod schemas live in `@bhaga/shared/validators` and are shared by API and web. Use `@hono/zod-validator` (or `schema.parse`) at the route.

### Services and routes

- Routes stay thin: parse, authorize, call a service, return the envelope. Services own business logic and DB access.
- Emails are best-effort and never awaited in the handler: `c.executionCtx.waitUntil(sendEmail(c.env, template))`. `sendEmail` (`apps/api/src/email.ts`) uses the Cloudflare Email Service binding `EMAIL` (needs `EMAIL_FROM`), falls back to Resend if `RESEND_API_KEY` is set, and otherwise only logs.
- Rate limiting uses Workers Rate Limiting bindings (`RATE_LIMIT_GENERAL`, `_AUTH`, `_INVITE`); they are optional so tests run without them.

### Amounts on the wire (whole API)

- Amounts are JSON **numbers in rupees with at most 2 decimals** (e.g. `199.99`), in requests and responses. Never strings, never paise.
- The D1 schema stores integer paise (`amountPaise`), basis points (`percentageBp`) and hundredths of a share (`sharesHundredths`). Convert **only at the service boundary** with `@bhaga/shared/money`: `toPaise`/`fromPaise`, `percentToBasisPoints`/`basisPointsToPercent`, `sharesToHundredths`/`hundredthsToShares` (exact integer math; they throw `RangeError` on more than 2 decimals).
- Percentages are numbers like `33.33`; shares are numbers like `1.5`.
- Do all arithmetic (splits, balances, rounding) in integer paise.
- Balance-critical code: `ExpenseService`, `BalanceService` (`getGroupBalances`, `getSimplifiedDebts`), `SettlementService`, and `@bhaga/shared/calculations`. Re-check rounding and settlement adjustments after any change.

### Feature registry

`packages/shared/src/features.ts` lists every feature with a status (`live`, `beta`, `planned`) and its `apiRoutes`. The web roadmap page and nav render from it (planned items show "Coming soon", never dead links). A worker test (`tests/worker/feature-registry.test.ts`) fails if a live/beta feature's routes are not registered, or if a registered route belongs to no feature.

## Add a feature end to end

1. **Schema**: edit the Drizzle D1 schema in `packages/db/src`. Money columns are integer paise.
2. **Migration**: `pnpm --filter @bhaga/db db:generate`, review the SQL in `apps/api/migrations`, apply locally with `pnpm --filter @bhaga/api db:migrate:local`, commit it.
3. **Shared validator/contract**: add Zod schemas to `packages/shared/src/validators.ts` (and constants/calculations if needed).
4. **API**: add the route in `apps/api/src/routes/<domain>.ts` and logic in `src/services/<domain>.service.ts`; wire it in `src/index.ts` if it is a new router. Follow the conventions above. Add an entry to `OPS` in `src/openapi.ts` (summary, tag, request schemas, `returns`) so `/api-docs` is accurate; routes are listed automatically, but without metadata they get a generic summary.
5. **Web**: add the screen under `apps/web/src/routes` and call the API through the typed client `api` (`hc<AppType>` in `apps/web/src/lib/api.ts`); put queries/mutations in `src/lib/queries.ts`/`mutations.ts`. Follow the UI design rule below.
6. **Registry**: add or update the entry in `packages/shared/src/features.ts` (status and `apiRoutes`).
7. **Tests**: HTTP tests in `apps/api/tests/http`, Worker/drift tests in `apps/api/tests/worker` (the feature-registry and OpenAPI tests will catch missing registrations), web unit tests next to the code (vitest + Testing Library), and a Playwright spec in `apps/web/e2e` for user-visible flows.
8. Run `pnpm check` (and `pnpm e2e` for UI flows). Update `README.md` if setup, env vars, or the deploy process changed.

## Environment

API Worker bindings (declared in `src/env.ts`, `wrangler.jsonc`):

- vars: `ENVIRONMENT`, `BETTER_AUTH_URL`, `FRONTEND_URL`
- secrets: `BETTER_AUTH_SECRET`; optional `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` (both or neither), `EMAIL_FROM` (sender on a Cloudflare Email Service domain), `RESEND_API_KEY` (fallback); binding: `EMAIL` (`send_email`)
- bindings: `DB` (D1), `RATE_LIMIT_GENERAL`, `RATE_LIMIT_AUTH`, `RATE_LIMIT_INVITE`

Local values go in `apps/api/.dev.vars`; deployed secrets are set with `wrangler secret put`. See README for deploy.

## Working rules

- Keep response envelopes consistent; preserve auth and role checks unless the task explicitly changes authorization.
- Keep controllers/routes thin and services business-oriented.
- Keep `/api-docs` (OpenAPI via Scalar) in sync by updating `src/openapi.ts` with any API change.
- Do not add `node:` imports or `process.env` to `packages/shared`. The API Worker uses `nodejs_compat` only for Better Auth and `AsyncLocalStorage`.
- Preserve non-blocking email behaviour unless a task requires stronger delivery guarantees.

## Model routing for agents

- The orchestrator session should run on Opus. The user selects it with `/model opus`; it cannot be forced from repo files.
- The orchestrator plans, splits work into small slices, and delegates by difficulty:
  - simple or mechanical work -> `simple-worker` (Haiku)
  - bounded work needing reasoning -> `reasoning-worker` (Sonnet)
  - complex, multi-step, or architectural work -> `complex-architect` (Opus)
- The orchestrator itself reviews results and runs `pnpm check` after every slice.
- Subagent definitions live in `.claude/agents/`.
- Model aliases (`haiku`, `sonnet`, `opus`) resolve to the newest model of that tier.

## UI design rule

Any UI work in `apps/web` must follow the project skill `.claude/skills/frontend-design/SKILL.md`: write a compact token plan (palette, type, layout, principles), review it against the brief for generic defaults, then build and self-critique. Avoid the AI-template tells it lists.

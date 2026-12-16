# Agent Trust Layer

**Project F6** — Live demo: https://agent-trust-layer-nu.vercel.app | Demo video: `<VIDEO_URL>`

Agent Trust Layer is an authorization, policy enforcement, and audit control plane where AI agents ask the server before invoking any tool and receive `ALLOW`, `DENY`, or `HOLD` with an explained reason. Every decision is evaluated deterministically against agent identity, scoped permissions, numeric caps, and plain-language policies before execution. All evaluated requests and human approval outcomes are persisted in an append-only audit log with step-by-step session replay.

---

## Features

- **Agent identity registry**: Manages registered agents, owners, descriptions, active/disabled status, and credential expiry (`/agents`, `/agents/[id]`, `agents` table).
- **Scoped tool permissions**: Grants access per `(agent, tool, action)` with optional `none`, `max_amount`, or `max_per_day` limits (`permissions` table).
- **Plain-language policies**: Deterministically compiles plain-English rules into structured `deny` or `require_approval` rules without an LLM (`src/engine/policy.ts`, `/policies`, `POST /api/policies`).
- **Destructive-action guard with human approval**: Automatically holds destructive tool actions (such as refunds or server restarts) or policy-gated calls as `HOLD` and routes them to the `/approvals` review inbox (`approvals` table).
- **Full append-only audit log**: Records every authenticated request, parameters, decision, reason code, explanation, and matched policy in `action_attempts` (`/audit` with filters, `/dashboard`).
- **Session replay**: Groups attempts into named sessions and renders a chronological vertical timeline showing each attempt and its follow-up human review event (`/sessions`, `/sessions/[id]`).
- **Deny by default**: Rejects unknown callers, disabled agents, expired credentials, unregistered actions, missing permissions, and missing/exceeded limits automatically.
- **Every denial explained**: Every `ALLOW`, `DENY`, and `HOLD` includes a machine-readable `reasonCode` and a one-sentence explanation naming the tool, action, and thresholds involved.

### Bonus Features

- **Policy templates**: Three starter bundles (`finance`, `messaging`, `files`) stored in `src/engine/policy-templates.ts`, applied idempotently via `POST /api/policy-templates/[id]/apply` and the `"Policy templates"` section on `/policies`.
- **Credential expiry and API-key rotation (mock)**: Supports admin-triggered key rotation (`rotate`, returning the new plaintext key once with `Cache-Control: no-store`) and expiry updates (`set_expiry`), appends immutable audit records to `credential_events`, shows status badges (`no expiry`, `expires in N days`, `EXPIRED`) on `/agents`, and exposes rotation history and a one-time copy box on `/agents/[id]`.

---

## Architecture

### Request Flow

```text
Agent
  -> POST /api/attempts (Authorization: Bearer <key>, { tool, action, params?, sessionId?, sessionLabel? })
  -> SHA-256 key lookup against agents.api_key_hash (401 on miss; no audit row)
  -> Load facts (tools, tool_actions, permissions, enabled matching policies, UTC ALLOW count if max_per_day)
  -> Pure decide(input) -> { decision, reasonCode, explanation, matchedPolicyId? }
  -> Single DB transaction:
       1. Validate or create session
       2. Insert append-only action_attempts row
       3. Insert pending approvals row if decision === HOLD
  -> HTTP 200 (ALLOW) | 202 (HOLD) | 403 (DENY) JSON
```

### Pages

| Route | Type | Purpose |
| --- | --- | --- |
| `/` | Server | Landing page with hero, how-it-works flow, live protection counts, and latest 5 decisions |
| `/dashboard` | Server | Summary metric cards, trust-layer overview, and 8 most recent attempts with final outcomes |
| `/agents` | Server | Agent registry with status, credential status badge, expiry, and permission counts |
| `/agents/[id]` | Server | Agent credentials, rotation UI/history, scoped permissions, and 20 most recent attempts |
| `/audit` | Server | Filterable append-only audit log (`?decision=&approval=&agent=&reason=`) with final outcomes |
| `/sessions` | Server | Session list with attempt counts and `ALLOW` / `HOLD` / `DENY` totals |
| `/sessions/[id]` | Server | Chronological session replay timeline with explicit follow-up human review steps |
| `/policies` | Server + Client | Starter policy templates, dry-run preview, policy creation form, and enable/disable toggles |
| `/approvals` | Client | Human-in-the-loop inbox (`pending` / `approved` / `rejected` tabs) using `x-admin-token` |

### API Endpoints

| Method & Path | Auth | Purpose |
| --- | --- | --- |
| `POST /api/attempts` | Agent Bearer key | Evaluates an agent tool-action request and logs the attempt (and pending approval if `HOLD`) |
| `GET /api/attempts/[id]` | Agent Bearer key (owner) | Polls decision and approval status for an attempt owned by the authenticated agent (`404` otherwise) |
| `GET /api/policies` | Public | Lists all configured policies newest first |
| `POST /api/policies` | Admin (`x-admin-token`) | Compiles plain-language policy text (`dryRun: true` previews; otherwise saves) |
| `PATCH /api/policies/[id]` | Admin (`x-admin-token`) | Enables or disables an existing policy |
| `GET /api/policy-templates` | Public | Returns the 3 built-in starter policy templates |
| `POST /api/policy-templates/[id]/apply` | Admin (`x-admin-token`) | Compiles and inserts unseen template rules in one transaction (`{ added, skipped, policies }`) |
| `GET /api/approvals` | Admin (`x-admin-token`) | Lists approvals filtered by `?status=pending\|approved\|rejected` joined with attempt & agent details |
| `POST /api/approvals/[id]` | Admin (`x-admin-token`) | Atomically marks a `pending` approval as `approved` or `rejected` (`409` if already reviewed) |
| `POST /api/agents/[id]/credential` | Admin (`x-admin-token`) | Rotates an agent's API key (mock) or sets `credentialExpiresAt` and logs to `credential_events` |
| `GET /api/agents/[id]/credential-events` | Public | Returns an agent's credential rotation and expiry event history newest first |

### Database Tables (`src/db/schema.ts`)

| Table | Purpose |
| --- | --- |
| `agents` | Registered AI agents (`id`, unique `name`, `owner`, `description`, unique `api_key_hash`, `status`, `credential_expires_at`, `created_at`) |
| `tools` | Tool catalog (`id`, unique `name`, `description`) |
| `tool_actions` | Valid actions per tool with `is_destructive` flag and unique `(tool_id, action)` constraint |
| `permissions` | Per-agent tool-action grants with `limit_type` (`none` \| `max_amount` \| `max_per_day`) and `limit_value` |
| `policies` | Plain-language `source_text`, compiled JSON `compiled_rule`, `effect`, and `enabled` toggle |
| `sessions` | Agent execution sessions (`id`, `agent_id`, `label`, `started_at`) |
| `action_attempts` | Append-only audit log of every evaluated request (`decision`, `reason_code`, `explanation`, `matched_policy_id`, `params`) |
| `approvals` | 1-to-1 human review state (`pending` \| `approved` \| `rejected`, `reviewed_by`, `reviewed_at`, `note`) linked to `action_attempts` |
| `credential_events` | Append-only audit log of credential rotations and expiry updates (`rotated` \| `expiry_set`) |

---

## Decision Engine & Policy Compiler

### Evaluation Order in `decide()` (`src/engine/decide.ts`)

`decide(input)` is a pure function with zero database or clock side effects and returns at the first match in this exact order:

1. `agent === null` -> `DENY` (`AGENT_NOT_FOUND`)
2. `agent.status === 'disabled'` -> `DENY` (`AGENT_DISABLED`)
3. `credentialExpiresAt` earlier than `now` -> `DENY` (`CREDENTIAL_EXPIRED`)
4. `actionInfo === null` -> `DENY` (`UNKNOWN_ACTION`)
5. Matching `deny` policy (`amountOver` matches only when `params.amount` is a finite number strictly greater than `amountOver`) -> `DENY` (`POLICY_DENY`)
6. `permission === null` -> `DENY` (`NO_PERMISSION`)
7. `permission.limitType === 'max_amount'`: missing/non-finite `params.amount` -> `DENY` (`AMOUNT_MISSING`); `params.amount > limitValue` -> `DENY` (`LIMIT_EXCEEDED_AMOUNT`)
8. `permission.limitType === 'max_per_day'`: `usedToday >= limitValue` -> `DENY` (`LIMIT_EXCEEDED_DAILY`)
9. Matching `require_approval` policy -> `HOLD` (`POLICY_REQUIRES_APPROVAL`)
10. `actionInfo.isDestructive === true` -> `HOLD` (`DESTRUCTIVE_NEEDS_APPROVAL`)
11. Otherwise -> `ALLOW` (`ALLOWED`)

### Plain-Language Policy Compiler (`src/engine/policy.ts`)

`compilePolicy(text)` deterministically parses plain-English rules (case-insensitive, extra spaces collapsed, empty or `> 300` characters rejected) into `{ effect, agent, tool, action, amountOver? }`:

- **Effect phrases**: `"deny"`, `"block"`, `"never allow"`, `"never let"` -> `deny`; `"require approval for"`, `"require approval"`, `"hold"`, `"needs approval"` (prefix or trailing `"needs approval"`) -> `require_approval`.
- **Agent**: an agent identifier (such as `finance-bot`) or `"any agent"` / `"all agents"` -> `'*'`, with optional `"use"` / `"to use"`.
- **Target**: `tool.action` or `tool.*` wildcard.
- **Optional condition**: `"over N"` or `"above N"` -> `amountOver: N`.

Supported examples:
- `"Deny any agent payments.refund over 2000"`
- `"Block marketing-bot sms.send"`
- `"Require approval for any agent server.restart"`
- `"Hold finance-bot invoices.create above 10000"`
- `"Never let support-bot use files.*"`

---

## Tech Stack

- **Framework**: Next.js 16 (App Router) + React 19 + TypeScript
- **Styling**: Tailwind CSS v4
- **Runtime**: Node.js
- **Database & ORM**: PostgreSQL (Supabase free tier) + Drizzle ORM (`drizzle-orm` + `pg` + `drizzle-kit`)
- **Testing**: Vitest
- **Hosting**: Vercel (free tier) — all infrastructure uses free tiers only

---

## Setup

### Prerequisites

- Node.js (v20+) and npm
- A PostgreSQL database (for example, Supabase or local Postgres)

### Local Installation

1. Clone the repository and install dependencies:
   ```bash
   git clone <REPO_URL>
   cd agent_sec
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your `DATABASE_URL` and a random `ADMIN_TOKEN`:
   ```bash
   cp .env.example .env
   ```
   ```env
   DATABASE_URL=postgresql://user:password@host:5432/postgres
   ADMIN_TOKEN=replace-with-a-random-admin-token
   ```
3. Push the Drizzle schema to Postgres (matching `drizzle.config.ts`):
   ```bash
   npx drizzle-kit push
   ```
   *(SQL migrations generated with `npx drizzle-kit generate` are stored in `drizzle/`.)*
4. Seed the baseline agents, tools, actions, and permissions:
   ```bash
   npm run seed
   ```
   This prints the generated plaintext agent API keys once and writes them to `.agent-keys.txt` (which is git-ignored via `.gitignore`).
5. Start the development server:
   ```bash
   npm run dev
   ```
6. Optional — populate the scripted 30-attempt demo dataset (**requires `npm run dev` to be running** in another terminal, and **wipes existing demo tables first** via `reset.ts --yes` before re-seeding and running `demo.ts`):
   ```bash
   npm run demo:fresh
   ```
7. Run the unit test suite (and static checks):
   ```bash
   npm test
   npx tsc --noEmit
   npm run lint
   ```

> **Serverless deployment note:** When deploying to serverless platforms such as Vercel with Supabase, use your database provider's **transaction-mode pooler** connection string for `DATABASE_URL` and limit each serverless function instance to at most one connection (`src/db/index.ts` already sets `max: process.env.VERCEL ? 1 : 10`).

---

## How to Try It

Replace `atl_your_agent_key_here` with a key from `.agent-keys.txt` (for example, `finance-bot`'s key):

1. **ALLOW (`200`)** — permitted non-destructive read:
   ```bash
   curl -X POST http://localhost:3000/api/attempts \
     -H "Authorization: Bearer atl_your_agent_key_here" \
     -H "Content-Type: application/json" \
     -d '{"tool":"payments","action":"view"}'
   ```
2. **HOLD (`202`)** — destructive action within limits creates a pending approval (`approvalId`):
   ```bash
   curl -X POST http://localhost:3000/api/attempts \
     -H "Authorization: Bearer atl_your_agent_key_here" \
     -H "Content-Type: application/json" \
     -d '{"tool":"payments","action":"refund","params":{"amount":100}}'
   ```
3. **DENY (`403`)** — unpermitted action or exceeded limit:
   ```bash
   curl -X POST http://localhost:3000/api/attempts \
     -H "Authorization: Bearer atl_your_agent_key_here" \
     -H "Content-Type: application/json" \
     -d '{"tool":"payments","action":"refund","params":{"amount":9000}}'
   ```
4. **Approve in the UI**: Open `http://localhost:3000/approvals`, paste your `ADMIN_TOKEN` into the **Admin token** field (saved only in `sessionStorage` and sent as `x-admin-token`), enter a reviewer name and optional note on the held item, and click **Approve** or **Reject**. Visit `/audit` or the attempt's `/sessions/[id]` replay page to see the updated final outcome and follow-up review step.

---

## Demo Data & Data Sources

All data in this project is **100% fictional** and generated solely by `src/db/seed.ts` and `src/db/demo.ts`—there are no real people, no real credentials, no scraping, and no third-party datasets.

- **`src/db/seed.ts`**: Inserts `5` fictional agents (`support-bot`, `finance-bot`, `marketing-bot`, `ops-bot`, and disabled `legacy-bot`), `12` tools, `24` tool actions (`5` marked destructive), and `17` scoped permissions.
- **`src/db/demo.ts`**: Creates `2` policies (`"Deny any agent payments.refund over 2000"` and `"Require approval for any agent invoices.create above 10000"`) and executes `30` scripted attempts across `5` named sessions (`"Morning refund run"`, `"Marketing campaign"`, `"Ops maintenance"`, `"Support shift"`, `"Rogue agent probe"`), resulting in `16` `ALLOW`, `7` `HOLD`, and `7` `DENY` outcomes across `10` reason codes, then reviews `4` held items (`3` approved, `1` rejected, `3` left pending).
- To exercise every reason code through the real `decide()` engine without bypassing `POST /api/attempts`, `src/db/demo.ts` temporarily disables the `"Deny any agent payments.refund over 2000"` policy via `PATCH /api/policies/{id}` (and restores it in `finally`) so `refund 4500` hits `DESTRUCTIVE_NEEDS_APPROVAL` and `refund 9000` hits `LIMIT_EXCEEDED_AMOUNT`, and temporarily sets `marketing-bot.credentialExpiresAt` to one hour ago (then restores `null` in `finally`) to trigger `CREDENTIAL_EXPIRED`.

---

## Assumptions

- Daily limits (`max_per_day`) reset at `00:00 UTC` and count requests within the current UTC day.
- Only `ALLOW` decisions count toward daily `max_per_day` usage (`DENY` and `HOLD` attempts do not consume quota).
- Amount limits (`max_amount` and policy `amountOver`) evaluate `params.amount`.
- Policies match by exact agent name (or `'*'`), exact `tool` name, and exact `action` name (or `'*'`).
- All seeded agents, tools, parameters, and sessions are fictional demo data.
- Plaintext agent API keys are displayed once at seed or rotation time; only SHA-256 hex digests are stored in Postgres.

---

## Trade-offs & Limitations

- **No authentication on read-only pages**: `/`, `/dashboard`, `/agents`, `/audit`, `/sessions`, and `/policies` list views are intentionally public because all data is fictional, while every mutating admin action (policies, template apply, approvals, credential rotation) enforces `x-admin-token` on the server.
- **Daily-limit race condition**: `usedToday` is computed with a `COUNT(*)` query before inserting into `action_attempts`, so concurrent requests from the same agent could race past `max_per_day` without serializable locking or a dedicated counter table.
- **Unauthenticated calls are not audited**: `401` requests without a valid Bearer key cannot be attributed to any `agent_id` (`action_attempts.agent_id` is `NOT NULL`), so they return `decide({ agent: null })` without inserting an audit row.
- **Fixed policy grammar**: `compilePolicy()` supports deterministic sentence patterns rather than arbitrary free-form natural language.
- **Single shared admin token**: Admin authorization relies on one `ADMIN_TOKEN` environment secret rather than multi-user accounts or per-reviewer identity verification.
- **Database owner role + RLS**: The server connects via the database owner role (`DATABASE_URL`), while Row Level Security (RLS) is enabled on all tables to block unauthenticated access through the public Supabase Data API.

---

## Security Notes

- **Hashed API keys**: Agent Bearer keys (`atl_` + 32 random hex chars) are hashed with SHA-256 before storage (`api_key_hash`) and never returned or rendered in UI pages or logs.
- **Constant-time admin checks**: `x-admin-token` is hashed to fixed-length 32-byte SHA-256 digests and compared using `crypto.timingSafeEqual`.
- **Fail-closed admin auth**: If `ADMIN_TOKEN` is unset or empty, all admin endpoints reject requests with HTTP `500` rather than allowing access.
- **Race-safe approvals**: `POST /api/approvals/[id]` executes a single conditional `UPDATE ... WHERE id = $1 AND status = 'pending'`, returning HTTP `409 "already reviewed"` if two admins submit concurrently.
- **Append-only audit tables**: `action_attempts` and `credential_events` use `ON DELETE RESTRICT` foreign keys and have no `UPDATE` or `DELETE` paths in the application (only the CLI `src/db/reset.ts --yes` deletes rows for dev/demo resets).
- **Secret isolation**: `DATABASE_URL`, `ADMIN_TOKEN`, and `.agent-keys.txt` stay out of Git via `.gitignore`; browser admin pages hold `ADMIN_TOKEN` only in `sessionStorage`, and key-rotation responses set `Cache-Control: no-store`.

---

## Pricing Idea *(Conceptual Only — Not Implemented)*

- **Free Tier**: Small agent count (e.g., up to 3 agents) and limited monthly decision evaluations for individual prototyping.
- **Team Tier**: Priced per active agent per month with an included monthly decision-volume allowance, policy templates, and approval workflows.
- **Enterprise Tier**: Custom volume pricing adding SSO/RBAC, audit log export, custom retention windows, and dedicated database isolation.

---

## AI-Tools Disclosure

Claude (chat assistant) was used for planning, writing prompts and explaining the design; Antigravity (AI coding agent) generated and edited code from those prompts. I reviewed the results, ran the tests and live checks, and can explain every part of the code.

---

## Future Work

- Proper admin authentication and role-based access control (RBAC) instead of a shared `ADMIN_TOKEN`
- Rate limiting on `POST /api/attempts` and admin endpoints
- Automated scheduled credential rotation and expiry notifications
- Per-agent overview dashboards with usage charts and anomaly alerts

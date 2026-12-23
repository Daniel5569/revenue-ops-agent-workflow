# CRM Revenue Ops Agent Workflow: details

Full technical text. The short version is in the [README](../README.md).

[![CI](https://github.com/Daniel5569/revenue-ops-agent-workflow/actions/workflows/ci.yml/badge.svg)](https://github.com/Daniel5569/revenue-ops-agent-workflow/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](../LICENSE) [![Node.js ≥20](https://img.shields.io/badge/node-%E2%89%A520-brightgreen)](https://nodejs.org/) [![Python 3.12](https://img.shields.io/badge/python-3.12-blue)](https://python.org/) [![15 tests passing](https://img.shields.io/badge/tests-15%20passing-brightgreen)](../.github/workflows/ci.yml)

B2B SaaS revenue teams lose pipeline to two failure modes: **slow reaction to high-intent signals** and **accidental destructive CRM writes** — overwritten owners, premature stage moves, duplicate leads — that corrupt forecasts and break rep trust. This demo treats CRM automation as a control problem: every proposed action is scored, classified by risk, and labelled as safe, waiting for a person, or blocked.

> **What runs today:** a Next.js app that keeps everything in memory, plus a separate Python module with the same policy rules and its own score formula, covered by unit tests. **No AI model, no CRM connection, and no action is ever executed.** Redis and PostgreSQL start with Docker Compose, but no code reads or writes them yet. Data is lost on restart.

A Next.js API gateway accepts CRM-style webhooks, fixed rules score each record and classify the action by risk tier, and every proposal that touches ownership, stage, or forecast is marked as waiting for approval.

- **Idempotency at intake**: SHA-256 content hashing on the canonical event body means duplicate CRM webhooks are safe to replay — no double-processing, no silent data corruption
- **Three-tier policy enforcement**: `auto_safe`, `requires_approval`, and `blocked` are evaluated on the server when the proposal is created. The approve endpoint checks the tier again: a `blocked` proposal can be rejected but never approved (`409 Conflict`)
- **Audit list**: every state transition (event accepted, proposal created, approved, rejected) is added to an in-memory list before the response returns

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Daniel5569/revenue-ops-agent-workflow&root-directory=apps/web) &nbsp; **[Live Demo →](https://revenue-ops-agent-workflow-web.vercel.app)**

![Dashboard, earlier version: proposal queue, detail panel, and audit trail](screenshot.png)

The screenshot shows an earlier version, where the audit trail was labelled "Live". Today the label is "Sample data". The page shows fixed sample data: its buttons do nothing, and events sent to the API do not appear on it.

## Business Problem

CRM data corruption from accidental writes — overwritten owners, premature stage moves, duplicate lead merges — costs revenue teams hours of cleanup per week and breaks forecast integrity at the worst possible time (pipeline reviews, renewal cycles, board prep).

At the same time, high-intent signals (VP-level contact from a target account, multi-product engagement spike) sit unacted on for hours because no automation is trusted to take action autonomously on the CRM.

This demo shows the control step for both: rules propose, a person approves or rejects, and each step is recorded. Executing the approved action in a CRM is not implemented.

**Where a model would go:** the scorer is a pure function in `services/engine/revops_engine/scorer.py`. It could be replaced by a model call; that has not been built or tested here.

---

## Quick Start

### Prerequisites

- Node.js 20+
- Python 3.12+
- Docker (for the full local stack with Postgres and Redis)

### Setup

```bash
git clone https://github.com/Daniel5569/revenue-ops-agent-workflow.git
cd revenue-ops-agent-workflow
npm install
cp .env.example .env
npm run dev
```

The dashboard is available at `http://localhost:3000`.

To start the containers (Postgres and Redis run but are not used by the code yet; the Python container processes one sample event and exits):

```bash
docker compose up
```

Run all checks (lint, tests, security scan, build, Compose validation) in one command:

```bash
npm run check
```

### Expected output

```
▲ Next.js 16.3.0-canary.49 (webpack)
✓ Ready on http://localhost:3000
```

A valid event submission returns `202 Accepted`:

```json
{
  "id": "c7e2a1f0-3b44-4d9e-8c12-ff2091a3d84e",
  "idempotencyKey": "7f4a2c9d1e83b05a...",
  "jobId": "job_1",
  "proposalId": "proposal_7f4a2c9d1e83"
}
```

---

## Target architecture

This is the design the demo points to, not what runs today. Today the web app does validation, scoring, policy and storage by itself, in memory.

```
CRM webhook event
            │
            ▼
 ┌──────────────────────┐
 │   Next.js gateway    │  validate → idempotency check → enqueue
 │   (apps/web)         │
 └──────┬───────────────┘
        │                 ┌─────────────────────┐
        ├────────────────▶│    PostgreSQL        │
        │                 │  events, proposals,  │
        │                 │  audit log           │
        │                 └─────────────────────┘
        ▼
 ┌──────────────────────┐
 │    Redis Stream      │  async queue boundary
 └──────┬───────────────┘
        │
        ▼
 ┌──────────────────────┐
 │   Python worker      │
 │   ┌────────────────┐ │
 │   │ Scorer         │ │  segment, seniority, signals, staleness
 │   │ Policy engine  │ │  auto_safe / requires_approval / blocked
 │   │ Proposal gen   │ │  confidence score, reason code, target
 │   └────────────────┘ │
 └──────┬───────────────┘
        │
        ▼
 ┌──────────────────────┐        ┌──────────────────┐
 │   Approval queue     │───────▶│  Reviewer        │
 │   (pending proposals)│        │  approve/reject  │
 └──────────────────────┘        └────────┬─────────┘
                                           │
                                           ▼
                                    Audit event written
```

**Implementation note:** The Node.js layer uses in-memory storage (`store.mjs`, `queue.mjs`) so the repo runs without external services after `npm install`. The `infra/db/init.sql` schema and Docker Compose file describe the intended topology. The code that would connect the app to PostgreSQL and Redis Streams is not written.

### Stack

| Layer | Technology |
|---|---|
| API gateway + dashboard | Next.js 16, React 19, TypeScript |
| Worker + policy engine | Python 3.12 (stdlib only, no external deps) |
| Storage | In memory (PostgreSQL 16 schema included, not connected) |
| Queue | In memory (Redis 7 in Compose, not connected) |
| Shared contracts | JSON Schema |
| Local stack | Docker Compose |
| CI | GitHub Actions |

---

## Key Features

**Content-addressed idempotency**
The idempotency key is a SHA-256 hash of the canonical event body — `source`, `externalRef`, `eventType`, and `payload` with object keys sorted. Repeated CRM webhooks for the same event produce the exact same key, so duplicates are caught while the process is running. The key does not include the event time.

**Three-tier policy engine**
Actions are classified as `auto_safe` (create internal task, add note), `requires_approval` (reassign owner, move opportunity stage, change forecast amount, merge contact), or `blocked` (send external email, delete CRM record, overwrite a closed status). The same rules exist in Node.js (used by the app) and in Python (used by its tests).

**Dead-letter routing**
Events that fail validation or trigger an enqueue error are added to an in-memory dead-letter list with a reason, rather than dropped silently.

**Stale pending recovery**
A Python function selects jobs that exceed an idle threshold. It is unit-tested but not connected to a queue.

**Approval endpoints with audit entry**
Proposals awaiting human review expose `POST /approve` and `POST /reject` endpoints. Each decision is added to the in-memory audit list before the updated proposal is returned. The endpoints have no login: the reviewer name is whatever the request says.

**Deterministic scoring without external services**
Lead scoring applies explicit rule weights: target segment match, buyer seniority tier, intent signals (pricing page, product docs), and opportunity staleness. No LLM calls, no third-party enrichment APIs, no rate limits. Every score is reproducible from the event payload alone, which makes tests fast and CI cheap.

---

## Project Structure

```
.
├── apps/web/                    # Next.js dashboard and API routes
│   ├── src/app/api/
│   │   ├── crm/events/          # POST: validate, deduplicate, enqueue
│   │   └── proposals/[id]/      # GET: fetch proposal
│   │       ├── approve/         # POST: approve with reviewer + reason
│   │       └── reject/          # POST: reject with reviewer + reason
│   ├── src/lib/                 # idempotency, validation, policy, proposals, store, queue, sample-data
│   └── tests/                   # Node test runner (7 tests)
├── services/engine/             # Python RevOps engine
│   ├── revops_engine/
│   │   ├── scorer.py            # Rule-based lead scoring
│   │   ├── policy.py            # Action classification (auto/approval/blocked)
│   │   └── worker.py            # Event processing, proposal gen, dead-letter
│   └── tests/                   # unittest suite (8 tests)
├── packages/shared/
│   └── contracts/               # JSON Schema for CRM events and proposed actions
├── infra/db/
│   └── init.sql                 # PostgreSQL schema: events, proposals, audit log
├── tools/                       # lint-repo, security-check, compose-check, python runner
├── docs/
│   └── screenshot.png
├── .github/workflows/ci.yml     # CI: lint → test → security → build
├── docker-compose.yml           # Postgres 16, Redis 7, web, Python engine
├── LICENSE                      # MIT
└── .env.example                 # Environment variable reference
```

---

## API / Usage

### Submit a CRM event

```bash
curl -X POST http://localhost:3000/api/crm/events \
  -H "Content-Type: application/json" \
  -d '{
    "source": "hubspot-demo",
    "externalRef": "lead_4471",
    "eventType": "lead.created",
    "occurredAt": "2025-11-03T14:22:00Z",
    "payload": {
      "accountName": "Meridian Cloud",
      "domain": "meridiancloud.io",
      "segment": "b2b_saas",
      "employeeCount": 240,
      "seniority": "vp",
      "signals": ["pricing_page", "product_docs"],
      "consentStatus": "opted_in"
    }
  }'
```

**Response — `202 Accepted`:**

```json
{
  "id": "c7e2a1f0-3b44-4d9e-8c12-ff2091a3d84e",
  "idempotencyKey": "7f4a2c9d1e83b05a...",
  "jobId": "job_3",
  "proposalId": "proposal_7f4a2c9d1e83"
}
```

Submitting the same payload a second time returns `202` with `"duplicate": true` — no second proposal is created, no CRM state changes.

---

### Approve a proposal

```bash
curl -X POST http://localhost:3000/api/proposals/proposal_7f4a2c9d1e83/approve \
  -H "Content-Type: application/json" \
  -d '{
    "reviewer": "ops-lead@company.internal",
    "reason": "Confirmed VP-level inbound from target segment — assign to AE immediately"
  }'
```

**Response — `200 OK`:**

```json
{
  "id": "proposal_7f4a2c9d1e83",
  "actionType": "reassign_owner",
  "targetType": "lead",
  "targetId": "meridiancloud.io",
  "reasonCode": "HOT_INBOUND_SLA",
  "confidence": 0.98,
  "status": "approved",
  "policyDecision": "requires_approval",
  "payload": {
    "accountName": "Meridian Cloud",
    "evidence": ["Segment: b2b_saas", "Buyer seniority: vp", "Signals: pricing_page, product_docs"],
    "policyReasonCode": "HUMAN_APPROVAL_REQUIRED"
  }
}
```

---

## Configuration

| Variable | Description | Example | Required |
|---|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@localhost:5432/revops` | Not read yet |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` | Not read yet |
| `CRM_EVENT_STREAM` | Redis stream key for incoming events | `crm.events` | Not read yet |
| `CRM_EVENT_DLQ_STREAM` | Redis stream key for dead-letter events | `crm.events.dead_letter` | Not read yet |
| `APPROVAL_REVIEWER` | Default reviewer identity (the code uses a fixed `demo.reviewer@example.com` instead) | `ops@company.internal` | Not read yet |
| `NEXT_PUBLIC_APP_NAME` | Dashboard title rendered in the browser | `CRM Revenue Ops Agent Workflow` | No |

`DATABASE_URL`, `REDIS_URL`, `CRM_EVENT_STREAM`, and `CRM_EVENT_DLQ_STREAM` are placeholders for the target architecture: no code reads them today.

Copy `.env.example` to `.env` for local development. The `.env` file is gitignored and must never be committed.

---

## What this demonstrates

- **Idempotent intake**: a SHA-256 key computed from the event body; the same event sent twice creates one proposal
- **Policy rules as plain functions**: three tiers, written in Node.js and in Python, each with its own tests
- **Approval step**: approve and reject endpoints that record who decided and why

---

## About the Author

Built by **[Daniel Ciafro](https://www.linkedin.com/in/daniel-ciafro--growth-strategy/)** — freelance developer. This is a portfolio demo: it has not been used with a real CRM.

[LinkedIn](https://www.linkedin.com/in/daniel-ciafro--growth-strategy/) · [GitHub](https://github.com/Daniel5569)
## Architecture Decisions FAQ

**Q: Why a Python engine for risk scoring instead of doing it in the Node.js gateway?**

The scoring rules are rule-based policy logic — three tiers, deterministic inputs, no async I/O. Python makes that easier to unit-test in isolation (plain `unittest`, no HTTP layer to mock), and keeps the gateway a thin HTTP layer rather than mixing policy evaluation with request handling. The split also means the scoring engine can be swapped or versioned without touching the API surface.

**Q: Why would the target design use Redis Streams instead of a direct database poll?**

At-least-once delivery with consumer groups means a worker crash does not lose the proposal — the message stays pending until explicitly acknowledged. A database poll would require a separate scheduler, heartbeat logic, and a `claimed_at` column to avoid duplicate processing. Redis Streams give that for free at the cost of one extra dependency.

**Q: What happens if an approval webhook is never triggered — does the proposal expire?**

In the current implementation proposals stay in `pending` indefinitely. A production deployment would add a TTL-based expiry job: proposals older than N hours move to `expired` and the original event is re-evaluated or discarded. That job is not included.

**Q: Why SHA-256 content hashing on the event body instead of database-level deduplication?**

Database uniqueness constraints protect against exact-duplicate rows but not semantically duplicate payloads with different timestamps or envelope metadata. Hashing the canonical event body catches those before they reach the worker and before any side effects occur. It also makes replay-safe testing trivial — repost the same fixture, see the same idempotency key, no duplicated proposals.

**Q: Why three risk tiers instead of a binary approve/auto flag?**

Two tiers would force every edge case into one bucket. `blocked` exists for actions that should never execute regardless of human approval — sending external email, deleting CRM records, overwriting a closed status. Collapsing that into `requires_approval` would let a reviewer approve something the policy explicitly forbids. The approve endpoint enforces that rule and records the refused attempt.

**Q: Why write the audit event before the response returns?**

If the audit write is deferred (fire-and-forget, background job), a crash between response and write produces a CRM change with no audit record — the worst-case compliance failure. Here the audit list lives in memory, so it shows the order of operations but does not survive a restart.

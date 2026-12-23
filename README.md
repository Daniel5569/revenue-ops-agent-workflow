# CRM Revenue Ops Agent Workflow

For sales teams: when something happens with a contact, the program suggests the next step and says whether it is safe, needs a person's approval, or is forbidden.

![Dashboard with the proposal queue, one proposal in detail and the audit trail marked as sample data](docs/screenshot.png)

*The web page with its fixed sample data. The buttons on it do nothing.*

[Live demo](https://revenue-ops-agent-workflow-web.vercel.app). This is a demonstration with invented data. It has never been used with a real CRM, the system where a company keeps its contacts and deals.

## How it works

1. A program sends an event, for example "new contact from a target company".
2. The same event sent twice is recognised and counted once.
3. Fixed rules suggest an action, such as assigning the contact to a salesperson.
4. The action is marked as safe, waiting for approval, or blocked.
5. A person approves or rejects it. A blocked action can never be approved.

## Try it

You need Node.js 20 or later.

```bash
npm install
npm run dev
```

Then, in a second terminal:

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
      "seniority": "vp",
      "signals": ["pricing_page", "product_docs"]
    }
  }'
```

## Built with

Next.js, React, TypeScript, Python and JSON Schema.

## What works and what doesn't

- Works: the API that receives events, suggests actions and records approvals, with 15 automatic tests.
- The web page shows fixed sample data. Its buttons do nothing, and events sent to the API do not appear on it.
- No AI model and no CRM connection. No action is ever executed.
- Data is kept in memory and lost on restart. PostgreSQL and Redis are prepared but not connected.
- No login: the reviewer's name is whatever the request says.

More: [technical details](docs/DETAILS.md).

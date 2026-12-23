import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { createIdempotencyKey } from "../src/lib/idempotency.mjs";
import { createProposalFromEvent } from "../src/lib/proposals.mjs";
import { decideProposal, getAuditForTests, getProposal, resetStoreForTests, saveProposal } from "../src/lib/store.mjs";

function proposalFor(payload) {
  const event = {
    source: "hubspot-demo",
    externalRef: "lead_2001",
    eventType: "lead.created",
    occurredAt: "2026-06-12T09:30:00Z",
    payload: { accountName: "SummitIQ", domain: "summitiq.example", ...payload }
  };
  return saveProposal(createProposalFromEvent(event, createIdempotencyKey(event)));
}

beforeEach(() => resetStoreForTests());

test("a blocked proposal cannot be approved, and the attempt is recorded", () => {
  const blocked = proposalFor({ requestedAction: "send_external_email" });
  assert.equal(blocked.status, "blocked");

  const result = decideProposal(blocked.id, "approve", "ops@example.com", "please");

  assert.equal(result.status, "blocked");
  assert.equal(getProposal(blocked.id).status, "blocked");
  assert.equal(getAuditForTests().at(-1).eventType, "proposal.approval_refused");
});

test("a blocked proposal stays unapprovable after it has been rejected", () => {
  const blocked = proposalFor({ requestedAction: "send_external_email" });

  assert.equal(decideProposal(blocked.id, "reject", "ops@example.com").status, "rejected");
  assert.equal(decideProposal(blocked.id, "approve", "ops@example.com").status, "rejected");
});

test("a proposal that needs approval can still be approved", () => {
  const pending = proposalFor({ seniority: "vp" });
  assert.equal(pending.status, "pending");

  assert.equal(decideProposal(pending.id, "approve", "ops@example.com").status, "approved");
  assert.equal(getAuditForTests().at(-1).eventType, "proposal.approved");
});

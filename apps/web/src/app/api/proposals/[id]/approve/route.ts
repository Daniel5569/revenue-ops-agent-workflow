import { NextResponse } from "next/server";
import { decideProposal } from "../../../../../lib/store.mjs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json();
  const proposal = decideProposal(id, "approve", body.reviewer ?? "demo.reviewer@example.com", body.reason ?? "");

  if (!proposal) {
    return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
  }

  if (proposal.status !== "approved") {
    return NextResponse.json({ error: "Blocked by policy: this proposal cannot be approved", proposal }, { status: 409 });
  }

  return NextResponse.json(proposal);
}

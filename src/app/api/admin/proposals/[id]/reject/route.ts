import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent, Inquiry, Proposal } from "@/lib/models";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({})) as { reason?: string };
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const proposal = await Proposal.findById(id);
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  proposal.publicationStatus = "rejected";
  proposal.decision = { ...(proposal.decision as object || {}), adminReason: body.reason || "Rejected for revision" };
  await Promise.all([
    proposal.save(),
    Inquiry.updateOne({ _id: proposal.inquiryId }, { status: "revision_requested" }),
    AuditEvent.create({ actor: "admin", action: "reject_proposal", target: id, data: body }),
  ]);
  return NextResponse.json({ ok: true });
}

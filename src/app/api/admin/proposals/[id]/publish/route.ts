import mongoose from "mongoose";
import { after, NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent, Inquiry, Proposal } from "@/lib/models";
import { notifyAdmins } from "@/lib/telegram";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const proposal = await Proposal.findById(id);
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (proposal.publicationStatus === "published") return NextResponse.json({ ok: true, idempotent: true });
  proposal.publicationStatus = "published";
  proposal.publishedAt = new Date();
  proposal.approvedBy = "admin";
  await Promise.all([
    proposal.save(),
    Inquiry.updateOne({ _id: proposal.inquiryId }, { status: "published", publishedProposalId: proposal._id }),
    AuditEvent.create({ actor: "admin", action: "publish_proposal", target: id }),
  ]);
  after(() => notifyAdmins(`Proposal ${id} published by admin.`));
  return NextResponse.json({ ok: true });
}

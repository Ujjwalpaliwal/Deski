import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent, Inquiry, Proposal } from "@/lib/models";
import { proposalContentSchema } from "@/lib/schemas/agent";
import { renderProposalHtml } from "@/lib/proposal/render";
import { getSettings } from "@/lib/settings";
import type { PricingResult } from "@/lib/engines/pricing";
import type { TimelineResult } from "@/lib/engines/timeline";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proposal = await Proposal.findById(id).lean() as any;
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const versions = await Proposal.find({ inquiryId: proposal.inquiryId }).sort({ version: -1 }).select("_id version publicationStatus createdAt").lean();
  return NextResponse.json({ proposal, versions });
}

const editSchema = z.object({
  structuredContent: proposalContentSchema,
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const parsed = editSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid proposal content." }, { status: 400 });
  await connectDb();
  const proposal = await Proposal.findById(id);
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const [inquiry, settings] = await Promise.all([
    Inquiry.findById(proposal.inquiryId).select("clientName clientEmail companyName").lean() as Promise<{ clientName?: string; clientEmail?: string; companyName?: string } | null>,
    getSettings(),
  ]);
  proposal.structuredContent = parsed.data.structuredContent;
  proposal.html = renderProposalHtml({
    content: parsed.data.structuredContent,
    pricing: proposal.estimatedBudget as PricingResult,
    timeline: proposal.estimatedTimeline as TimelineResult,
    settings,
    client: { name: inquiry?.clientName, email: inquiry?.clientEmail, company: inquiry?.companyName },
    inquiryId: proposal.inquiryId.toString(),
  });
  await proposal.save();
  await AuditEvent.create({ actor: "admin", action: "edit_proposal", target: id });
  return NextResponse.json({ ok: true, html: proposal.html });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const proposal = await Proposal.findByIdAndDelete(id).lean() as { _id: unknown; inquiryId?: unknown } | null;
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });

  if (proposal.inquiryId) {
    const remaining = await Proposal.findOne({ inquiryId: proposal.inquiryId, publicationStatus: "published" })
      .sort({ version: -1 })
      .select("_id")
      .lean() as { _id: unknown } | null;

    if (remaining) {
      await Inquiry.updateOne(
        { _id: proposal.inquiryId, publishedProposalId: proposal._id },
        { $set: { publishedProposalId: remaining._id, status: "published" } },
      );
    } else {
      const anyLeft = await Proposal.findOne({ inquiryId: proposal.inquiryId })
        .sort({ version: -1 })
        .select("publicationStatus")
        .lean() as { publicationStatus?: string } | null;
      await Inquiry.updateOne(
        { _id: proposal.inquiryId, publishedProposalId: proposal._id },
        {
          $unset: { publishedProposalId: "" },
          $set: { status: anyLeft?.publicationStatus === "pending_review" ? "awaiting_review" : "submitted" },
        },
      );
    }
  }

  await AuditEvent.create({ actor: "admin", action: "delete_proposal", target: id });
  return NextResponse.json({ ok: true, deletedId: id });
}

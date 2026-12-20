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
  const parsed = editSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid proposal content." }, { status: 400 });
  await connectDb();
  const proposal = await Proposal.findById(id);
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const inquiry = await Inquiry.findById(proposal.inquiryId).lean() as { clientName?: string; clientEmail?: string; companyName?: string } | null;
  const settings = await getSettings();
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
  return NextResponse.json({ ok: true });
}

import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Inquiry, Proposal } from "@/lib/models";
import { renderProposalPdf } from "@/lib/proposal/pdf";
import { getSettings } from "@/lib/settings";
import type { ProposalContent } from "@/lib/schemas/agent";
import type { PricingResult } from "@/lib/engines/pricing";
import type { TimelineResult } from "@/lib/engines/timeline";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const proposal = await Proposal.findById(id);
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const isAdmin = adminFromRequest(request);
  const token = new URL(request.url).searchParams.get("token") || "";
  const inquiry = await Inquiry.findById(proposal.inquiryId).lean() as { trackingTokenHash: string; clientName?: string; companyName?: string } | null;
  if (!isAdmin) {
    if (proposal.publicationStatus !== "published" || !inquiry) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (inquiry.trackingTokenHash !== createHash("sha256").update(token).digest("hex")) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
  }
  const settings = await getSettings();
  const bytes = await renderProposalPdf({
    content: proposal.structuredContent as ProposalContent,
    pricing: proposal.estimatedBudget as PricingResult,
    timeline: proposal.estimatedTimeline as TimelineResult,
    settings,
    client: { name: inquiry?.clientName, company: inquiry?.companyName },
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="proposal-${id}.pdf"`,
    },
  });
}

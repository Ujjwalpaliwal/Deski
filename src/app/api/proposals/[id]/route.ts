import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Inquiry, Proposal } from "@/lib/models";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proposal = await Proposal.findById(id).lean() as any;
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const isAdmin = adminFromRequest(request);
  const token = new URL(request.url).searchParams.get("token") || "";
  if (!isAdmin) {
    if (proposal.publicationStatus !== "published") return NextResponse.json({ error: "Not found." }, { status: 404 });
    const inquiry = await Inquiry.findById(proposal.inquiryId).select("trackingTokenHash").lean() as { trackingTokenHash: string } | null;
    const hash = createHash("sha256").update(token).digest("hex");
    if (!inquiry || inquiry.trackingTokenHash !== hash) return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  return NextResponse.json({
    id: proposal._id.toString(),
    html: proposal.html,
    publicationStatus: proposal.publicationStatus,
    structuredContent: isAdmin ? proposal.structuredContent : {
      projectTitle: (proposal.structuredContent as { projectTitle?: string })?.projectTitle,
      overview: (proposal.structuredContent as { overview?: string })?.overview,
      deliverables: (proposal.structuredContent as { deliverables?: string[] })?.deliverables,
    },
    estimatedBudget: proposal.estimatedBudget,
    estimatedTimeline: proposal.estimatedTimeline,
  });
}

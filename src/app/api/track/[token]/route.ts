import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { Execution, Inquiry, Proposal } from "@/lib/models";

export const runtime = "nodejs";

export async function GET(_: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
      return NextResponse.json({ error: "Inquiry not found." }, { status: 404 });
    }
    await connectDb();
    const hash = createHash("sha256").update(token).digest("hex");
    const inquiry = await Inquiry.findOne({ trackingTokenHash: hash })
      .select("status projectCategory createdAt publishedProposalId clientResponse")
      .lean() as {
        _id: unknown;
        status: string;
        projectCategory?: string;
        createdAt: Date;
        publishedProposalId?: unknown;
        clientResponse?: { action?: string };
      } | null;
    if (!inquiry) return NextResponse.json({ error: "Inquiry not found." }, { status: 404 });
    const execution = await Execution.findOne({ inquiryId: inquiry._id })
      .select("executionStatus stages.name stages.status")
      .lean() as { executionStatus?: string; stages?: { name?: string; status?: string }[] } | null;
    const proposal = inquiry.publishedProposalId
      ? await Proposal.findById(inquiry.publishedProposalId)
        .select("structuredContent.projectTitle estimatedBudget.rangeMin estimatedBudget.rangeMax estimatedTimeline.estimatedDurationDays publicationStatus")
        .lean() as { _id: unknown; structuredContent?: { projectTitle?: string }; estimatedBudget?: { rangeMin?: number; rangeMax?: number }; estimatedTimeline?: { estimatedDurationDays?: number } } | null
      : inquiry.status === "published"
        ? await Proposal.findOne({ inquiryId: inquiry._id, publicationStatus: "published" })
          .select("structuredContent.projectTitle estimatedBudget.rangeMin estimatedBudget.rangeMax estimatedTimeline.estimatedDurationDays publicationStatus")
          .lean() as { _id: unknown; structuredContent?: { projectTitle?: string }; estimatedBudget?: { rangeMin?: number; rangeMax?: number }; estimatedTimeline?: { estimatedDurationDays?: number } } | null
        : null;
    return NextResponse.json({
      status: inquiry.status,
      executionStatus: execution?.executionStatus ?? "queued",
      createdAt: inquiry.createdAt,
      projectCategory: inquiry.projectCategory || null,
      stages: (execution?.stages ?? []).map((stage) => ({ name: stage.name, status: stage.status })),
      proposal: proposal
        ? {
            id: String(proposal._id),
            title: (proposal as { structuredContent?: { projectTitle?: string } }).structuredContent?.projectTitle,
            rangeMin: (proposal as { estimatedBudget?: { rangeMin?: number } }).estimatedBudget?.rangeMin,
            rangeMax: (proposal as { estimatedBudget?: { rangeMax?: number } }).estimatedBudget?.rangeMax,
            durationDays: (proposal as { estimatedTimeline?: { estimatedDurationDays?: number } }).estimatedTimeline?.estimatedDurationDays,
          }
        : null,
      clientResponse: inquiry.clientResponse?.action || null,
    });
  } catch {
    return NextResponse.json({ error: "Tracking is temporarily unavailable." }, { status: 503 });
  }
}

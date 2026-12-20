import mongoose from "mongoose";
import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";
import { getSettings } from "@/lib/settings";
import { renderProposalPdf } from "@/lib/proposal/pdf";
import type { ProposalContent } from "@/lib/schemas/agent";
import type { PricingResult } from "@/lib/engines/pricing";
import type { TimelineResult } from "@/lib/engines/timeline";

export const PROPOSAL_PAGE_SIZE = 5;
export const REVISION_ELIGIBLE_STATUSES = ["pending_review", "published", "rejected"] as const;

type ProposalContentLite = {
  projectTitle?: string;
  overview?: string;
  scopeSummary?: string;
};

export type ProposalRow = {
  id: string;
  version: number;
  status: string;
  title: string;
  createdAt?: Date;
};

export type ProposalDetail = {
  id: string;
  version: number;
  status: string;
  title: string;
  overview: string;
  scopeSummary: string;
  riskLevel?: string;
  createdAt?: Date;
  updatedAt?: Date;
  publishedAt?: Date | null;
  client: { name?: string; company?: string; email?: string };
  inquiryId?: string;
  inquiryStatus?: string;
  budget?: { rangeMin?: number; rangeMax?: number };
  durationDays?: number;
  adminReason?: string;
  latest: { id: string; version: number; status: string } | null;
};

export type ProposalActionResult = {
  ok: boolean;
  outcome: "approved" | "rejected" | "stale" | "not_found";
  reason: string;
};

export function canReviseProposal(status?: string | null): boolean {
  return REVISION_ELIGIBLE_STATUSES.includes((status || "") as (typeof REVISION_ELIGIBLE_STATUSES)[number]);
}

export async function countPendingProposals(): Promise<number> {
  return Proposal.countDocuments({ publicationStatus: "pending_review" });
}

export async function listPendingProposals(pageInput: number): Promise<{
  rows: ProposalRow[];
  page: number;
  totalPages: number;
  total: number;
}> {
  const total = await Proposal.countDocuments({ publicationStatus: "pending_review" });
  const totalPages = Math.max(1, Math.ceil(total / PROPOSAL_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(pageInput) || 1), totalPages);
  const rows = await Proposal.find({ publicationStatus: "pending_review" })
    .sort({ createdAt: -1 })
    .skip((page - 1) * PROPOSAL_PAGE_SIZE)
    .limit(PROPOSAL_PAGE_SIZE)
    .select("_id version publicationStatus structuredContent createdAt")
    .lean() as unknown as {
      _id: unknown;
      version?: number;
      publicationStatus?: string;
      structuredContent?: ProposalContentLite;
      createdAt?: Date;
    }[];

  return {
    rows: rows.map((row) => ({
      id: String(row._id),
      version: row.version || 1,
      status: row.publicationStatus || "pending_review",
      title: row.structuredContent?.projectTitle || "Proposal",
      createdAt: row.createdAt,
    })),
    page,
    totalPages,
    total,
  };
}

export async function getProposalDetail(proposalId: string): Promise<ProposalDetail | null> {
  if (!mongoose.Types.ObjectId.isValid(proposalId)) return null;
  const proposal = await Proposal.findById(proposalId).lean() as {
    _id: unknown;
    inquiryId?: unknown;
    version?: number;
    publicationStatus?: string;
    structuredContent?: ProposalContentLite;
    estimatedBudget?: { rangeMin?: number; rangeMax?: number };
    estimatedTimeline?: { estimatedDurationDays?: number };
    riskLevel?: string;
    decision?: { adminReason?: string };
    createdAt?: Date;
    updatedAt?: Date;
    publishedAt?: Date;
  } | null;
  if (!proposal) return null;

  const inquiry = proposal.inquiryId
    ? await Inquiry.findById(proposal.inquiryId)
        .select("clientName companyName clientEmail status")
        .lean() as {
          clientName?: string;
          companyName?: string;
          clientEmail?: string;
          status?: string;
        } | null
    : null;

  const latestRaw = proposal.inquiryId
    ? await Proposal.find({ inquiryId: proposal.inquiryId })
        .sort({ version: -1 })
        .limit(1)
        .select("_id version publicationStatus")
        .lean() as unknown as { _id: unknown; version?: number; publicationStatus?: string }[]
    : [];

  const latest = latestRaw[0]
    ? {
        id: String(latestRaw[0]._id),
        version: latestRaw[0].version || 1,
        status: latestRaw[0].publicationStatus || "draft",
      }
    : null;

  return {
    id: String(proposal._id),
    version: proposal.version || 1,
    status: proposal.publicationStatus || "draft",
    title: proposal.structuredContent?.projectTitle || "Proposal",
    overview: proposal.structuredContent?.overview || "",
    scopeSummary: proposal.structuredContent?.scopeSummary || "",
    riskLevel: proposal.riskLevel,
    createdAt: proposal.createdAt,
    updatedAt: proposal.updatedAt,
    publishedAt: proposal.publishedAt || null,
    client: {
      name: inquiry?.clientName,
      company: inquiry?.companyName,
      email: inquiry?.clientEmail,
    },
    inquiryId: proposal.inquiryId ? String(proposal.inquiryId) : undefined,
    inquiryStatus: inquiry?.status,
    budget: proposal.estimatedBudget
      ? { rangeMin: proposal.estimatedBudget.rangeMin, rangeMax: proposal.estimatedBudget.rangeMax }
      : undefined,
    durationDays: proposal.estimatedTimeline?.estimatedDurationDays,
    adminReason: proposal.decision?.adminReason,
    latest,
  };
}

export async function approveProposal(input: {
  proposalId: string;
  expectedVersion?: number;
  actor: string;
}): Promise<ProposalActionResult> {
  const { proposalId, expectedVersion, actor } = input;
  if (!mongoose.Types.ObjectId.isValid(proposalId)) {
    return { ok: false, outcome: "not_found", reason: "Proposal not found." };
  }

  const current = await Proposal.findById(proposalId)
    .select("version publicationStatus")
    .lean() as { version?: number; publicationStatus?: string } | null;
  if (!current) return { ok: false, outcome: "not_found", reason: "Proposal not found." };
  if (current.publicationStatus !== "pending_review") {
    return {
      ok: false,
      outcome: "stale",
      reason: `This proposal is already ${(current.publicationStatus || "changed").replaceAll("_", " ")}.`,
    };
  }
  if (expectedVersion !== undefined && current.version !== expectedVersion) {
    return {
      ok: false,
      outcome: "stale",
      reason: "This proposal has a newer version. Open the latest version instead.",
    };
  }

  const updated = await Proposal.findOneAndUpdate(
    {
      _id: proposalId,
      publicationStatus: "pending_review",
      version: expectedVersion ?? current.version,
    },
    {
      $set: {
        publicationStatus: "published",
        publishedAt: new Date(),
        approvedBy: actor,
      },
    },
    { new: true },
  ).lean() as { _id: unknown; inquiryId: unknown } | null;

  if (!updated) {
    const latest = await Proposal.findById(proposalId).select("publicationStatus").lean() as {
      publicationStatus?: string;
    } | null;
    return {
      ok: false,
      outcome: "stale",
      reason: `This proposal is already ${(latest?.publicationStatus || "changed").replaceAll("_", " ")}.`,
    };
  }

  await Proposal.updateMany(
    {
      inquiryId: updated.inquiryId,
      _id: { $ne: updated._id },
      publicationStatus: { $in: ["published", "pending_review"] },
    },
    { $set: { publicationStatus: "superseded" } },
  );
  await Inquiry.updateOne(
    { _id: updated.inquiryId },
    { status: "published", publishedProposalId: updated._id },
  );
  await AuditEvent.create({
    actor,
    action: "publish_proposal",
    target: proposalId,
    data: { channel: "telegram" },
  });
  return { ok: true, outcome: "approved", reason: "Approved and published." };
}

export async function rejectProposal(input: {
  proposalId: string;
  expectedVersion?: number;
  actor: string;
  reason?: string;
}): Promise<ProposalActionResult> {
  const { proposalId, expectedVersion, actor } = input;
  const reason = (input.reason || "Rejected for revision").trim().slice(0, 1000);
  if (!mongoose.Types.ObjectId.isValid(proposalId)) {
    return { ok: false, outcome: "not_found", reason: "Proposal not found." };
  }

  const current = await Proposal.findById(proposalId)
    .select("version publicationStatus decision")
    .lean() as { version?: number; publicationStatus?: string; decision?: object } | null;
  if (!current) return { ok: false, outcome: "not_found", reason: "Proposal not found." };
  if (current.publicationStatus !== "pending_review") {
    return {
      ok: false,
      outcome: "stale",
      reason: `This proposal is already ${(current.publicationStatus || "changed").replaceAll("_", " ")}.`,
    };
  }
  if (expectedVersion !== undefined && current.version !== expectedVersion) {
    return {
      ok: false,
      outcome: "stale",
      reason: "This proposal has a newer version. Open the latest version instead.",
    };
  }

  const updated = await Proposal.findOneAndUpdate(
    {
      _id: proposalId,
      publicationStatus: "pending_review",
      version: expectedVersion ?? current.version,
    },
    {
      $set: {
        publicationStatus: "rejected",
        decision: {
          ...((current.decision as object) || {}),
          adminReason: reason,
          reviewedBy: actor,
        },
      },
    },
    { new: true },
  ).lean() as { _id: unknown; inquiryId: unknown } | null;

  if (!updated) {
    const latest = await Proposal.findById(proposalId).select("publicationStatus").lean() as {
      publicationStatus?: string;
    } | null;
    return {
      ok: false,
      outcome: "stale",
      reason: `This proposal is already ${(latest?.publicationStatus || "changed").replaceAll("_", " ")}.`,
    };
  }

  await Inquiry.updateOne({ _id: updated.inquiryId }, { status: "revision_requested" });
  await AuditEvent.create({
    actor,
    action: "reject_proposal",
    target: proposalId,
    data: { reason, channel: "telegram" },
  });
  return { ok: true, outcome: "rejected", reason: "Rejected and marked for revision." };
}

export async function hasActiveDraftProposal(proposalId: string): Promise<boolean> {
  if (!mongoose.Types.ObjectId.isValid(proposalId)) return false;
  const proposal = await Proposal.findById(proposalId).select("publicationStatus").lean() as {
    publicationStatus?: string;
  } | null;
  return Boolean(proposal && canReviseProposal(proposal.publicationStatus));
}

export async function getProposalPdf(proposalId: string): Promise<{
  bytes: Uint8Array;
  title: string;
  version: number;
}> {
  if (!mongoose.Types.ObjectId.isValid(proposalId)) throw new Error("Proposal not found.");
  const proposal = await Proposal.findById(proposalId).lean() as {
    inquiryId?: unknown;
    version?: number;
    structuredContent?: ProposalContent;
    estimatedBudget?: PricingResult;
    estimatedTimeline?: TimelineResult;
  } | null;
  if (!proposal || !proposal.structuredContent) throw new Error("Proposal content is not available.");
  if (!proposal.estimatedBudget || !proposal.estimatedTimeline) {
    throw new Error("Proposal pricing or timeline is not available.");
  }
  const inquiry = proposal.inquiryId
    ? await Inquiry.findById(proposal.inquiryId)
        .select("clientName companyName")
        .lean() as { clientName?: string; companyName?: string } | null
    : null;
  const settings = await getSettings();
  const bytes = await renderProposalPdf({
    content: proposal.structuredContent,
    pricing: proposal.estimatedBudget,
    timeline: proposal.estimatedTimeline,
    settings,
    client: { name: inquiry?.clientName, company: inquiry?.companyName },
  });
  return {
    bytes,
    title: proposal.structuredContent.projectTitle || "Proposal",
    version: proposal.version || 1,
  };
}

// Used only by legacy /revise so it can report the same errors as the button flow.
export async function getRevisionBusyError(inquiryId?: unknown): Promise<string | null> {
  if (!inquiryId) return null;
  const busy = await Execution.findOne({
    inquiryId,
    type: "revision",
    executionStatus: { $in: ["queued", "processing"] },
  }).select("_id").lean();
  return busy ? "A revision is already in progress for this proposal." : null;
}

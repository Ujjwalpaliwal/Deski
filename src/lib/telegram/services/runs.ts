import mongoose from "mongoose";
import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";

export const RUN_PAGE_SIZE = 5;

export type RunRow = {
  id: string;
  type: string;
  status: string;
  retryCount: number;
  createdAt?: Date;
  completedAt?: Date | null;
};

export type RunDetail = {
  id: string;
  type: string;
  status: string;
  retryCount: number;
  startedAt?: Date | null;
  completedAt?: Date | null;
  durationMs?: number | null;
  createdAt?: Date;
  errorMessages: string[];
  revisionInstructions?: string;
  inquiryId?: string;
  inquiryStatus?: string;
  finalProposalId?: string | null;
  baseProposalId?: string | null;
};

export type RunRetryResult = {
  ok: boolean;
  outcome: "requeued" | "not_retryable" | "not_found" | "stale";
  reason: string;
};

export async function listRuns(pageInput: number): Promise<{
  rows: RunRow[];
  page: number;
  totalPages: number;
  total: number;
}> {
  const total = await Execution.countDocuments({});
  const totalPages = Math.max(1, Math.ceil(total / RUN_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(pageInput) || 1), totalPages);
  const rows = await Execution.find({})
    .sort({ createdAt: -1 })
    .skip((page - 1) * RUN_PAGE_SIZE)
    .limit(RUN_PAGE_SIZE)
    .select("_id type executionStatus retryCount createdAt completedAt")
    .lean() as unknown as {
      _id: unknown;
      type?: string;
      executionStatus?: string;
      retryCount?: number;
      createdAt?: Date;
      completedAt?: Date;
    }[];

  return {
    rows: rows.map((row) => ({
      id: String(row._id),
      type: row.type || "inquiry",
      status: row.executionStatus || "queued",
      retryCount: row.retryCount || 0,
      createdAt: row.createdAt,
      completedAt: row.completedAt || null,
    })),
    page,
    totalPages,
    total,
  };
}

export async function getRunDetail(executionId: string): Promise<RunDetail | null> {
  if (!mongoose.Types.ObjectId.isValid(executionId)) return null;
  const run = await Execution.findById(executionId)
    .select(
      "type executionStatus retryCount startedAt completedAt durationMs createdAt errorMessages revisionInstructions inquiryId finalProposalId baseProposalId",
    )
    .lean() as {
      _id?: unknown;
      type?: string;
      executionStatus?: string;
      retryCount?: number;
      startedAt?: Date;
      completedAt?: Date;
      durationMs?: number;
      createdAt?: Date;
      errorMessages?: string[];
      revisionInstructions?: string;
      inquiryId?: unknown;
      finalProposalId?: unknown;
      baseProposalId?: unknown;
    } | null;
  if (!run) return null;

  const inquiry = run.inquiryId
    ? await Inquiry.findById(run.inquiryId).select("status").lean() as { status?: string } | null
    : null;

  return {
    id: String(run._id),
    type: run.type || "inquiry",
    status: run.executionStatus || "queued",
    retryCount: run.retryCount || 0,
    startedAt: run.startedAt || null,
    completedAt: run.completedAt || null,
    durationMs: run.durationMs ?? null,
    createdAt: run.createdAt,
    errorMessages: run.errorMessages || [],
    revisionInstructions: run.revisionInstructions,
    inquiryId: run.inquiryId ? String(run.inquiryId) : undefined,
    inquiryStatus: inquiry?.status,
    finalProposalId: run.finalProposalId ? String(run.finalProposalId) : null,
    baseProposalId: run.baseProposalId ? String(run.baseProposalId) : null,
  };
}

export async function retryRun(input: { runId: string; actor: string }): Promise<RunRetryResult> {
  const { runId, actor } = input;
  if (!mongoose.Types.ObjectId.isValid(runId)) {
    return { ok: false, outcome: "not_found", reason: "Run not found." };
  }
  const current = await Execution.findById(runId)
    .select("executionStatus inquiryId")
    .lean() as { executionStatus?: string; inquiryId?: unknown } | null;
  if (!current) return { ok: false, outcome: "not_found", reason: "Run not found." };
  if (current.executionStatus !== "failed") {
    return {
      ok: false,
      outcome: "not_retryable",
      reason: `Only failed runs can be retried. This run is ${(current.executionStatus || "unknown").replaceAll("_", " ")}.`,
    };
  }

  const updated = await Execution.findOneAndUpdate(
    { _id: runId, executionStatus: "failed" },
    {
      $set: { executionStatus: "queued", errorMessages: [] },
      $unset: { completedAt: "" },
    },
    { new: true },
  ).select("_id inquiryId").lean() as { _id: unknown; inquiryId: unknown } | null;

  if (!updated) {
    return { ok: false, outcome: "stale", reason: "This run has already changed. Open it again for the current status." };
  }

  await Inquiry.updateOne({ _id: updated.inquiryId }, { status: "submitted" });
  await AuditEvent.create({
    actor,
    action: "retry_execution",
    target: runId,
    data: { channel: "telegram" },
  });
  return { ok: true, outcome: "requeued", reason: "Retry queued." };
}

// Used to find the latest related record after revisions.
export async function findLatestProposalForInquiry(inquiryId: string): Promise<string | null> {
  if (!mongoose.Types.ObjectId.isValid(inquiryId)) return null;
  const proposal = await Proposal.findOne({ inquiryId }).sort({ version: -1 }).select("_id").lean() as {
    _id: unknown;
  } | null;
  return proposal ? String(proposal._id) : null;
}

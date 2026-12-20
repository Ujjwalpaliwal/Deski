import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { connectDb } from "@/lib/db";
import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";
import {
  analysisSchema,
  analysisSchemaGuide,
  proposalContentSchema,
  proposalContentSchemaGuide,
  type Analysis,
  type ProposalContent,
} from "@/lib/schemas/agent";
import { groqJson, GroqUnavailableError } from "@/lib/ai/groq";
import { calculatePricing } from "@/lib/engines/pricing";
import { calculateTimeline } from "@/lib/engines/timeline";
import { decidePublication } from "@/lib/engines/decision";
import { renderProposalHtml } from "@/lib/proposal/render";
import { getSettings } from "@/lib/settings";
import { notifyAdmins, notifyAdminsWithProposal, telegramSend } from "@/lib/telegram";
import { MAX_EXECUTION_RETRIES, PROMPT_VERSION, STALE_PROCESSING_MS } from "@/lib/env";

type InquiryDoc = {
  _id: mongoose.Types.ObjectId;
  dataset?: string;
  source?: string;
  telegramUserId?: string;
  telegramChatId?: string;
  clientName?: string;
  clientEmail?: string;
  companyName?: string;
  projectDescription: string;
  projectCategory?: string;
  budget?: string;
  expectedDeadline?: string;
  preferredTechnology?: string;
  referenceWebsites?: string;
  additionalInfo?: string;
  status: string;
};

type ProposalDoc = {
  _id: mongoose.Types.ObjectId;
  inquiryId: mongoose.Types.ObjectId;
  executionId: mongoose.Types.ObjectId;
  structuredContent?: ProposalContent;
  publicationStatus?: string;
  estimatedBudget?: unknown;
  estimatedTimeline?: unknown;
};

const ANALYSIS_SYSTEM =
  "You extract software project requirements as JSON only. Distinguish client facts from inferences. Be practical and grounded: do NOT inflate complexity for ordinary websites, portfolios, landing pages, or small CRUD apps — use 'low' for simple sites, 'medium' for standard full-stack/admin apps, and reserve 'high'/'very_high' for genuinely complex multi-service systems. Keep modules focused (typically 2-6 core modules). Parse Indian rupee budgets accurately (e.g. '10k' = 10000, '₹15,000' = 15000, '1.5 lakh' = 150000). Map category to static_website, dynamic_website, ecommerce, custom_integration, or other. If budget or deadline was not provided, mark present=false.";

const PROPOSAL_SYSTEM =
  "Write a clear, simple, practical software project proposal as JSON for an Indian client. Follow our standard INR pricing bands strictly: static/simple websites ₹1,000–₹6,000, web apps ₹6,000–₹26,000, full applications/ecommerce/integrations ₹10,000–₹80,000 (client overpaying above the band is totally fine — never inflate prices just because they have more budget). Respect the client's stated budget and stay inside the provided target INR range; if tight, prioritize MVP and move extras to Phase 2. Always include practical deploymentNotes (low-cost hosting like Vercel/Netlify/Render/Hostinger/MongoDB Atlas, domain, SSL) and a simple costBreakdown in INR (₹) separating one-time build items from fixed/estimated add-on costs for any extra technologies (domain, hosting, SMS/WhatsApp/email/AI APIs, payment gateway). Avoid legalese, jargon, and rigid delivery guarantees.";

function redactPersonalData(value: string, inquiry: InquiryDoc): string {
  let safe = value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email removed]")
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, "[phone removed]");
  for (const identifier of [inquiry.clientName, inquiry.companyName, inquiry.clientEmail]) {
    const exact = identifier?.trim();
    if (!exact || exact.length < 3) continue;
    safe = safe.replace(new RegExp(exact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[identity removed]");
  }
  return safe;
}

function inquiryBrief(inquiry: InquiryDoc) {
  return {
    projectCategory: inquiry.projectCategory || null,
    budget: inquiry.budget || null,
    expectedDeadline: inquiry.expectedDeadline || null,
    preferredTechnology: inquiry.preferredTechnology ? redactPersonalData(inquiry.preferredTechnology, inquiry) : null,
    referenceWebsites: inquiry.referenceWebsites ? redactPersonalData(inquiry.referenceWebsites, inquiry) : null,
    additionalInfo: inquiry.additionalInfo ? redactPersonalData(inquiry.additionalInfo, inquiry) : null,
    projectDescription: redactPersonalData(inquiry.projectDescription, inquiry),
  };
}

async function appendEvent(id: mongoose.Types.ObjectId, type: string, message: string, data?: unknown) {
  await Execution.updateOne({ _id: id }, { $push: { events: { at: new Date(), type, message, data } } });
}

async function upsertStage(id: mongoose.Types.ObjectId, name: string, patch: Record<string, unknown>) {
  const execution = await Execution.findById(id);
  if (!execution) return;
  const stages = (execution.stages || []) as { name?: string }[];
  const index = stages.findIndex((stage) => stage.name === name);
  if (index === -1) execution.stages.push({ name, ...patch });
  else Object.assign(execution.stages[index], patch);
  await execution.save();
}

async function failExecution(
  id: mongoose.Types.ObjectId,
  inquiryId: mongoose.Types.ObjectId,
  error: string,
  inquiryStatus = "failed",
) {
  await Execution.updateOne(
    { _id: id },
    {
      executionStatus: "failed",
      completedAt: new Date(),
      $push: { errorMessages: error, events: { at: new Date(), type: "error", message: error } },
    },
  );
  await Inquiry.updateOne({ _id: inquiryId }, { status: inquiryStatus });
  await notifyAdmins(`Deski execution failed.\n${error}\nExecution: ${id.toString()}`);
}

async function runAnalysis(
  executionId: mongoose.Types.ObjectId,
  brief: ReturnType<typeof inquiryBrief>,
  options?: { priorAnalysis?: Analysis; changeRequest?: string },
) {
  const changeRequest = options?.changeRequest?.trim();
  const system = changeRequest
    ? `${ANALYSIS_SYSTEM} You are updating an existing analysis after a change request. Start from the previous analysis and apply only the requested changes. Keep providedBudget, providedDeadline, providedFacts and client constraints unchanged unless the change request clearly changes them.`
    : ANALYSIS_SYSTEM;
  const startedAt = new Date();
  await upsertStage(executionId, "requirement_analysis", {
    status: "running",
    startedAt,
    input: changeRequest ? { brief, changeRequest } : brief,
  });
  const result = await groqJson(analysisSchema, {
    system,
    schemaHint: analysisSchemaGuide,
    maxCompletionTokens: 3000,
    user: JSON.stringify(
      changeRequest
        ? { brief, previousAnalysis: options?.priorAnalysis ?? null, changeRequest }
        : brief,
    ),
  });
  const analysis: Analysis = analysisSchema.parse(result.data);
  await upsertStage(executionId, "requirement_analysis", {
    status: "completed",
    completedAt: new Date(),
    durationMs: result.latencyMs,
    output: analysis,
    modelName: result.model,
    promptVersion: PROMPT_VERSION,
    tokenUsage: result.usage,
  });
  await Execution.updateOne({ _id: executionId }, { modelName: result.model });
  return analysis;
}

async function runProposalContent(
  executionId: mongoose.Types.ObjectId,
  analysis: Analysis,
  pricing: ReturnType<typeof calculatePricing>,
  timeline: ReturnType<typeof calculateTimeline>,
  options?: { previousContent?: ProposalContent; changeRequest?: string },
) {
  const changeRequest = options?.changeRequest?.trim();
  const system = changeRequest
    ? `${PROPOSAL_SYSTEM} Revise the previous proposal to apply the change request. Keep unaffected sections as they are.`
    : PROPOSAL_SYSTEM;
  const startedAt = new Date();
  await upsertStage(executionId, "proposal_generation", { status: "running", startedAt });
  const result = await groqJson(proposalContentSchema, {
    system,
    schemaHint: proposalContentSchemaGuide,
    maxCompletionTokens: 2000,
    user: JSON.stringify({
      analysis: {
        projectCategory: analysis.projectCategory,
        projectType: analysis.projectType,
        complexity: analysis.complexity,
        objectives: analysis.businessObjectives,
        modules: analysis.modules,
        features: analysis.features,
        deliverables: analysis.deliverables,
        assumptions: analysis.assumptions,
        exclusions: analysis.exclusions,
        providedFacts: analysis.providedFacts,
        inferredFacts: analysis.inferredFacts,
      },
      commercialGuidance: {
        currency: "INR (₹)",
        clientBudgetInr: pricing.clientBudgetInr,
        targetBuildRangeInr: { min: pricing.rangeMin, max: pricing.rangeMax },
        budgetAligned: pricing.budgetAligned,
        estimatedTimelineDays: timeline.estimatedDurationDays,
        deploymentCostEstimateInrPerYear: pricing.deploymentEstimateInr,
      },
      ...(changeRequest
        ? { previousProposal: options?.previousContent ?? null, changeRequest }
        : {}),
    }),
  });
  const content = proposalContentSchema.parse(result.data);
  await upsertStage(executionId, "proposal_generation", {
    status: "completed",
    completedAt: new Date(),
    durationMs: result.latencyMs,
    output: content,
    modelName: result.model,
    promptVersion: PROMPT_VERSION,
    tokenUsage: result.usage,
  });
  return content;
}

async function notifyTelegramRequester(inquiry: InquiryDoc, message: string) {
  if (inquiry.source !== "telegram-demo" || !inquiry.telegramChatId) return;
  try {
    const botToken = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
    if (!botToken) return;
    await telegramSend(
      botToken,
      inquiry.telegramChatId,
      `${message}\nReference: ${inquiry._id.toString()}`,
    );
  } catch (followUpError) {
    console.error("Telegram follow-up failed", followUpError);
  }
}

async function runInitial(
  id: mongoose.Types.ObjectId,
  inquiry: InquiryDoc,
  claimed: { startedAt?: Date },
) {
  const settings = await getSettings();
  const brief = inquiryBrief(inquiry);
  const analysis = await runAnalysis(id, brief);

  const pricing = calculatePricing(analysis, settings, inquiry.budget);
  const timeline = calculateTimeline(analysis, settings, inquiry.expectedDeadline);
  await upsertStage(id, "pricing_timeline", {
    status: "completed",
    startedAt: new Date(),
    completedAt: new Date(),
    input: { category: analysis.projectCategory, complexity: analysis.complexity, modules: analysis.modules.length },
    output: { pricing, timeline },
  });

  const content = await runProposalContent(id, analysis, pricing, timeline);
  const html = renderProposalHtml({
    content,
    pricing,
    timeline,
    settings,
    client: { name: inquiry.clientName, email: inquiry.clientEmail, company: inquiry.companyName },
    inquiryId: inquiry._id.toString(),
  });

  const version = await Proposal.countDocuments({ inquiryId: inquiry._id }) + 1;
  const decision = decidePublication({
    analysis,
    pricing,
    timeline,
    settings,
    structuredOutputValid: true,
  });

  const proposal = await Proposal.create({
    inquiryId: inquiry._id,
    executionId: id,
    dataset: inquiry.dataset || "production",
    version,
    structuredContent: content,
    estimatedBudget: pricing,
    estimatedTimeline: timeline,
    riskLevel: decision.riskLevel,
    decision,
    publicationStatus: decision.decision === "publish" ? "published" : "pending_review",
    publishedAt: decision.decision === "publish" ? new Date() : undefined,
    approvedBy: decision.decision === "publish" ? "decision_engine" : undefined,
    html,
  });

  await upsertStage(id, "decision", { status: "completed", completedAt: new Date(), output: decision });

  const inquiryStatus = decision.decision === "publish" ? "published" : "awaiting_review";
  await Inquiry.updateOne(
    { _id: inquiry._id },
    {
      status: inquiryStatus,
      publishedProposalId: decision.decision === "publish" ? proposal._id : undefined,
    },
  );
  const completedAt = new Date();
  await Execution.updateOne(
    { _id: id },
    {
      executionStatus: "succeeded",
      completedAt,
      durationMs: completedAt.getTime() - (claimed.startedAt?.getTime() || completedAt.getTime()),
      decision,
      finalProposalId: proposal._id,
    },
  );
  await appendEvent(id, "complete", `Proposal ${proposal._id.toString()} ${decision.decision}.`, decision);
  const notification =
    `Deski ${inquiry.dataset || "production"} inquiry processed.\nTitle: ${content.projectTitle}\nDecision: ${decision.decision}\nReason: ${decision.reason}\nProposal: ${proposal._id.toString()}` +
    (decision.decision === "publish" ? "" : "\nTap a button below, or approve in the admin portal.");
  if (decision.decision === "publish") await notifyAdmins(notification);
  else await notifyAdminsWithProposal(proposal._id.toString(), notification);
  await notifyTelegramRequester(
    inquiry,
    decision.decision === "publish"
      ? "Your Deski proposal is ready. Open the tracking link I sent earlier to view and download it."
      : "Your Deski proposal is ready for review. Your tracking link will update after approval.",
  );
}

async function loadPreviousAnalysis(proposal: ProposalDoc): Promise<Analysis | null> {
  const execution = await Execution.findById(proposal.executionId)
    .select("stages.name stages.output")
    .lean() as { stages?: { name?: string; output?: unknown }[] } | null;
  const raw = execution?.stages?.find((stage) => stage.name === "requirement_analysis")?.output;
  if (!raw) return null;
  try {
    return analysisSchema.parse(raw);
  } catch {
    return null;
  }
}

async function runRevision(
  id: mongoose.Types.ObjectId,
  inquiry: InquiryDoc,
  claimed: {
    startedAt?: Date;
    baseProposalId?: mongoose.Types.ObjectId;
    revisionInstructions?: string;
  },
) {
  const instructions = String(claimed.revisionInstructions || "").trim().slice(0, 2000);
  const baseProposal = claimed.baseProposalId
    ? await Proposal.findById(claimed.baseProposalId).lean() as ProposalDoc | null
    : null;
  if (!baseProposal) {
    await failExecution(
      id,
      inquiry._id,
      "The proposal to revise was not found.",
      "awaiting_review",
    );
    return;
  }

  const settings = await getSettings();
  const brief = inquiryBrief(inquiry);
  let priorAnalysis = await loadPreviousAnalysis(baseProposal);
  if (!priorAnalysis) {
    priorAnalysis = await runAnalysis(id, brief);
    await appendEvent(id, "analysis", "Previous analysis was not found; rebuilt it from the original brief.");
  }
  const analysis = await runAnalysis(id, brief, { priorAnalysis, changeRequest: instructions });

  const pricing = calculatePricing(analysis, settings, inquiry.budget);
  const timeline = calculateTimeline(analysis, settings, inquiry.expectedDeadline);
  await upsertStage(id, "pricing_timeline", {
    status: "completed",
    startedAt: new Date(),
    completedAt: new Date(),
    input: {
      category: analysis.projectCategory,
      complexity: analysis.complexity,
      modules: analysis.modules.length,
      revision: true,
    },
    output: { pricing, timeline },
  });

  const content = await runProposalContent(id, analysis, pricing, timeline, {
    previousContent: baseProposal.structuredContent,
    changeRequest: instructions,
  });
  const html = renderProposalHtml({
    content,
    pricing,
    timeline,
    settings,
    client: { name: inquiry.clientName, email: inquiry.clientEmail, company: inquiry.companyName },
    inquiryId: inquiry._id.toString(),
  });

  const version = await Proposal.countDocuments({ inquiryId: inquiry._id }) + 1;
  const decision = decidePublication({
    analysis,
    pricing,
    timeline,
    settings,
    structuredOutputValid: true,
  });

  const proposal = await Proposal.create({
    inquiryId: inquiry._id,
    executionId: id,
    dataset: inquiry.dataset || "production",
    version,
    structuredContent: content,
    estimatedBudget: pricing,
    estimatedTimeline: timeline,
    riskLevel: decision.riskLevel,
    decision,
    publicationStatus: decision.decision === "publish" ? "published" : "pending_review",
    publishedAt: decision.decision === "publish" ? new Date() : undefined,
    approvedBy: decision.decision === "publish" ? "decision_engine" : undefined,
    revisionInstructions: instructions,
    html,
  });

  // Retire earlier live versions so the new version is the single current proposal.
  await Proposal.updateMany(
    {
      inquiryId: inquiry._id,
      _id: { $ne: proposal._id },
      publicationStatus: { $in: ["published", "pending_review"] },
    },
    { $set: { publicationStatus: "superseded" } },
  );

  await upsertStage(id, "decision", { status: "completed", completedAt: new Date(), output: decision });

  if (decision.decision === "publish") {
    await Inquiry.updateOne(
      { _id: inquiry._id },
      { status: "published", publishedProposalId: proposal._id },
    );
  } else {
    await Inquiry.updateOne(
      { _id: inquiry._id },
      { status: "awaiting_review" },
    );
    await Inquiry.updateOne({ _id: inquiry._id }, { $unset: { publishedProposalId: "" } });
  }

  const completedAt = new Date();
  await Execution.updateOne(
    { _id: id },
    {
      executionStatus: "succeeded",
      completedAt,
      durationMs: completedAt.getTime() - (claimed.startedAt?.getTime() || completedAt.getTime()),
      decision,
      finalProposalId: proposal._id,
    },
  );
  await appendEvent(id, "complete", `Revised proposal ${proposal._id.toString()} ${decision.decision}.`, decision);
  const revisionNotification =
    `Deski revision ready for proposal ${baseProposal._id.toString()}.\nTitle: ${content.projectTitle}\nChange request: ${instructions.slice(0, 300)}\nDecision: ${decision.decision}\nNew proposal: ${proposal._id.toString()}` +
    (decision.decision === "publish" ? "" : "\nTap a button below, or approve in the admin portal.");
  if (decision.decision === "publish") await notifyAdmins(revisionNotification);
  else await notifyAdminsWithProposal(proposal._id.toString(), revisionNotification);
  await notifyTelegramRequester(
    inquiry,
    decision.decision === "publish"
      ? "Your revised Deski proposal is ready. Open the tracking link I sent earlier to view it."
      : "Your revised Deski proposal is waiting for review. Your tracking link will update after approval.",
  );
}

export async function startRevision(input: {
  proposalId: string;
  instructions: string;
  actor: string;
}): Promise<{ executionId: string } | { error: string }> {
  await connectDb();
  if (!mongoose.Types.ObjectId.isValid(input.proposalId)) return { error: "Proposal not found." };
  const instructions = input.instructions.trim().slice(0, 2000);
  if (instructions.length < 3) return { error: "Describe the changes you want." };

  const proposal = await Proposal.findById(input.proposalId).lean() as ProposalDoc | null;
  if (!proposal) return { error: "Proposal not found." };
  const inquiry = await Inquiry.findById(proposal.inquiryId);
  if (!inquiry) return { error: "Inquiry not found." };

  const busy = await Execution.findOne({
    inquiryId: inquiry._id,
    type: "revision",
    executionStatus: { $in: ["queued", "processing"] },
  }).select("_id status").lean();
  if (busy) return { error: "A revision is already in progress for this proposal." };

  const execution = await Execution.create({
    inquiryId: inquiry._id,
    type: "revision",
    baseProposalId: proposal._id,
    revisionInstructions: instructions,
    dataset: inquiry.dataset || "production",
    executionStatus: "queued",
    idempotencyKey: `revision:${proposal._id.toString()}:${randomBytes(6).toString("hex")}`,
    stages: [
      {
        name: "revision_requested",
        status: "completed",
        completedAt: new Date(),
        input: { instructions, actor: input.actor },
      },
    ],
  });
  await Inquiry.updateOne({ _id: inquiry._id }, { status: "processing" });
  await AuditEvent.create({
    actor: input.actor,
    action: "revise_proposal",
    target: proposal._id.toString(),
    data: { instructions, executionId: execution._id.toString() },
  });
  await appendEvent(execution._id, "revision_requested", `Revision requested: ${instructions.slice(0, 500)}`);
  await notifyAdmins(
    `Deski revision requested by ${input.actor} on proposal ${proposal._id.toString()}.\nChange request: ${instructions.slice(0, 400)}`,
  );
  return { executionId: execution._id.toString() };
}

export async function processExecution(executionId: string): Promise<void> {
  await connectDb();
  if (!mongoose.Types.ObjectId.isValid(executionId)) return;
  const id = new mongoose.Types.ObjectId(executionId);
  const claimed = await Execution.findOneAndUpdate(
    {
      _id: id,
      executionStatus: { $in: ["queued", "failed"] },
    },
    {
      executionStatus: "processing",
      startedAt: new Date(),
      claimedAt: new Date(),
      modelProvider: "groq",
      promptVersion: PROMPT_VERSION,
    },
    { new: true },
  );
  if (!claimed) return;

  const inquiry = await Inquiry.findById(claimed.inquiryId).lean() as InquiryDoc | null;
  if (!inquiry) {
    await failExecution(id, claimed.inquiryId, "Inquiry record was not found.");
    return;
  }

  await Inquiry.updateOne({ _id: inquiry._id }, { status: "processing" });
  await appendEvent(
    id,
    "start",
    claimed.type === "revision" ? "Revision execution claimed for processing." : "Execution claimed for processing.",
  );

  try {
    if (claimed.type === "revision") {
      await runRevision(id, inquiry, claimed);
    } else {
      await runInitial(id, inquiry, claimed);
    }
  } catch (error) {
    const message = error instanceof GroqUnavailableError
      ? error.message
      : error instanceof Error
        ? error.message
        : "Unknown execution failure";
    const retryCount = (claimed.retryCount || 0) + 1;
    await Execution.updateOne({ _id: id }, { retryCount });
    if (retryCount < MAX_EXECUTION_RETRIES && !(error instanceof GroqUnavailableError)) {
      await Execution.updateOne({ _id: id }, { executionStatus: "queued" });
      await Inquiry.updateOne({ _id: inquiry._id }, { status: "submitted" });
      await appendEvent(id, "retry", message);
      return processExecution(executionId);
    }
    if (claimed.type === "revision") {
      const base = claimed.baseProposalId
        ? await Proposal.findById(claimed.baseProposalId).select("publicationStatus").lean() as { publicationStatus?: string } | null
        : null;
      const restoreStatus = base?.publicationStatus === "published" ? "published" : "awaiting_review";
      await failExecution(id, inquiry._id, message, restoreStatus);
      return;
    }
    await failExecution(id, inquiry._id, message);
  }
}

export async function processQueuedExecutions(limit = 20) {
  await connectDb();
  const queued = await Execution.find({ executionStatus: "queued" })
    .sort({ createdAt: 1 })
    .limit(limit)
    .select("_id");
  for (const item of queued) {
    await processExecution(item._id.toString());
  }
  return queued.length;
}

export async function recoverStuckExecutions() {
  await connectDb();
  const cutoff = new Date(Date.now() - STALE_PROCESSING_MS);
  const stale = await Execution.find({ executionStatus: "processing", claimedAt: { $lt: cutoff } })
    .select("_id inquiryId retryCount type baseProposalId").limit(20);
  for (const execution of stale) {
    const retryCount = (execution.retryCount || 0) + 1;
    const canRetry = retryCount < MAX_EXECUTION_RETRIES;
    const message = "Execution exceeded the processing time limit.";
    const changed = await Execution.updateOne(
      { _id: execution._id, executionStatus: "processing", claimedAt: { $lt: cutoff } },
      {
        $set: canRetry ? { executionStatus: "queued" } : { executionStatus: "failed", completedAt: new Date() },
        $inc: { retryCount: 1 },
        $push: {
          errorMessages: message,
          events: { at: new Date(), type: canRetry ? "recovered" : "error", message: canRetry ? `${message} Retry queued.` : `${message} Retry limit reached.` },
        },
      },
    );
    if (changed.modifiedCount && !canRetry) {
      let status = "failed";
      if (execution.type === "revision") {
        const base = execution.baseProposalId
          ? await Proposal.findById(execution.baseProposalId).select("publicationStatus").lean() as { publicationStatus?: string } | null
          : null;
        status = base?.publicationStatus === "published" ? "published" : "awaiting_review";
      }
      await Inquiry.updateOne({ _id: execution.inquiryId }, { status });
    }
  }
  await processQueuedExecutions(3);
}

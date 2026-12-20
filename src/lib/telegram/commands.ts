import { createHash, randomBytes } from "node:crypto";
import { after } from "next/server";
import mongoose from "mongoose";
import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";
import { encryptTrackingToken } from "@/lib/crypto";
import { getSettings, updateSettings } from "@/lib/settings";
import {
  authorizeTelegramUser,
  deleteMessage,
  isAdminTelegramUser,
  proposalKeyboard,
  revokeTelegramAdmin,
  syncTelegramCommands,
  telegramAnswerCallbackQuery,
  telegramEditMessageText,
  telegramSend,
  type InlineKeyboard,
} from "@/lib/telegram";
import { rateLimit } from "@/lib/rate-limit";
import { processExecution, startRevision } from "@/lib/ai/orchestrator";
import { connectDb } from "@/lib/db";
import { consumeTelegramAuthCode } from "@/lib/telegram-auth";
import { verifyClientLogin } from "@/lib/client-auth";

type TelegramMessage = {
  chat: { id: number };
  message_id?: number;
  from?: { id: number; username?: string; first_name?: string };
  text?: string;
};

type CallbackQuery = {
  id: string;
  from: { id: number; username?: string; first_name?: string };
  data?: string;
  message?: { chat: { id: number }; message_id?: number; text?: string };
};

type Update = {
  message?: TelegramMessage;
  callback_query?: CallbackQuery;
};

const DEMO_MIN_LENGTH = 20;
const DEMO_MAX_LENGTH = 4000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function shortId(value: unknown): string {
  const s = String(value || "");
  return `#${s.slice(-6).toUpperCase()}`;
}

function decisionSummary(decision: unknown, riskLevel?: string): string {
  const d = (decision || {}) as {
    decision?: string;
    reason?: string;
    rulesEvaluated?: { rule: string; passed: boolean }[];
  };
  const rules = Array.isArray(d.rulesEvaluated) ? d.rulesEvaluated : [];
  const passed = rules.filter((r) => r.passed).length;
  const risk = riskLevel ? riskLevel.toUpperCase() : "LOW";
  const verdict = d.decision === "publish" ? "Auto-publish" : "Needs review";
  const parts = [`Decision: ${verdict} · Risk: ${risk}`];
  if (rules.length) parts.push(`Rules: ${passed}/${rules.length} passed`);
  if (d.reason) parts.push(d.reason);
  return parts.join("\n");
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function trackingStageLabel(status: string): string {
  switch (status) {
    case "submitted":
      return "Step 1/5 · Brief received";
    case "processing":
      return "Step 2/5 · AI processing";
    case "awaiting_review":
      return "Step 4/5 · Waiting for admin review";
    case "published":
      return "Step 5/5 · Proposal published";
    case "accepted":
      return "Completed · Accepted";
    case "declined":
      return "Completed · Declined";
    case "revision_requested":
      return "Revision requested";
    case "failed":
      return "Processing delayed — team notified";
    default:
      return status.replaceAll("_", " ");
  }
}

function formatTrackingTimeline(status: string): string {
  const stages = [
    { key: "submitted", label: "Brief received" },
    { key: "processing", label: "AI processing" },
    { key: "generated", label: "Proposal generated" },
    { key: "awaiting_review", label: "Admin review" },
    { key: "published", label: "Published" },
  ];
  const doneKeys = new Set<string>(["submitted"]);
  if (["processing", "awaiting_review", "published", "accepted", "declined", "revision_requested", "failed"].includes(status)) {
    doneKeys.add("processing");
  }
  if (["awaiting_review", "published", "accepted", "declined", "revision_requested"].includes(status)) {
    doneKeys.add("generated");
  }
  if (["awaiting_review"].includes(status)) {
    doneKeys.add("awaiting_review");
  }
  if (["published", "accepted", "declined", "revision_requested"].includes(status)) {
    doneKeys.add("awaiting_review");
    doneKeys.add("published");
  }
  return stages
    .map((stage) => `${doneKeys.has(stage.key) ? "✓" : "○"} ${stage.label}`)
    .join("\n");
}

type ClientPrompt = { step: "email" } | { step: "password"; email: string };
type ClientSession = { email: string; expiresAt: number };

const CLIENT_TG_SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes

type RevisionState = typeof globalThis & {
  __deskiPendingRevisions?: Map<string, string>;
  __deskiPendingTrack?: Map<string, ClientPrompt>;
  __deskiClientTgSessions?: Map<string, ClientSession>;
};

function revisionPrompts(): Map<string, string> {
  const state = globalThis as RevisionState;
  state.__deskiPendingRevisions ??= new Map();
  return state.__deskiPendingRevisions;
}

function trackingPrompts(): Map<string, ClientPrompt> {
  const state = globalThis as RevisionState;
  state.__deskiPendingTrack ??= new Map();
  return state.__deskiPendingTrack;
}

function clientTgSessions(): Map<string, ClientSession> {
  const state = globalThis as RevisionState;
  state.__deskiClientTgSessions ??= new Map();
  return state.__deskiClientTgSessions;
}

function getActiveClientSession(userId: string): ClientSession | null {
  const session = clientTgSessions().get(userId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    clientTgSessions().delete(userId);
    return null;
  }
  return session;
}

async function sendClientTrackingView(input: {
  token: string;
  chatId: number | string;
  email: string;
  siteUrl: string;
}) {
  const { token, chatId, email, siteUrl } = input;
  const rows = await Inquiry.find({
    clientEmail: { $regex: `^${escapeRegex(email)}$`, $options: "i" },
  })
    .sort({ createdAt: -1 })
    .limit(5)
    .select("_id status projectCategory updatedAt createdAt clientResponse")
    .lean() as unknown as {
      _id: unknown;
      status: string;
      projectCategory?: string;
      createdAt?: Date;
      updatedAt?: Date;
      clientResponse?: { action?: string };
    }[];

  if (!rows.length) {
    await telegramSend(
      token,
      chatId,
      `No proposals found for ${email}.\n\nSubmit a brief on the site using this email to get started.`,
      {
        inline_keyboard: [
          [{ text: "Lock session", callback_data: "ct:logout" }],
        ],
      },
    );
    return;
  }

  const inquiryIds = rows.map((row) => row._id);
  const proposals = await Proposal.find({ inquiryId: { $in: inquiryIds } })
    .sort({ version: -1 })
    .select("inquiryId version publicationStatus structuredContent.projectTitle")
    .lean() as unknown as {
      _id: unknown;
      inquiryId: unknown;
      version?: number;
      publicationStatus?: string;
      structuredContent?: { projectTitle?: string };
    }[];

  const latestByInquiry = new Map<string, (typeof proposals)[number]>();
  for (const p of proposals) {
    const key = String(p.inquiryId);
    if (!latestByInquiry.has(key)) latestByInquiry.set(key, p);
  }

  const sections = rows.map((row, idx) => {
    const latest = latestByInquiry.get(String(row._id));
    const title =
      latest?.structuredContent?.projectTitle ||
      (row.projectCategory ? row.projectCategory.replaceAll("_", " ") : "Project brief");
    const updated = row.updatedAt || row.createdAt;
    const dateStr = updated ? new Date(updated).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
    return [
      `${idx + 1}. ${title}${latest?.version ? ` (v${latest.version})` : ""} · ${shortId(row._id)}`,
      `Status: ${trackingStageLabel(row.status)}`,
      formatTrackingTimeline(row.status),
      `Updated: ${dateStr}`,
    ].join("\n");
  });

  const base = (siteUrl || process.env.APP_URL || "").replace(/\/+$/, "");
  const footer =
    base && /^https?:\/\//i.test(base)
      ? `\n\nView full PDF at ${base}/track (same email & password).`
      : "\n\nSession expires automatically in 15 minutes.";

  const deleteButtons = rows.slice(0, 3).map((row) => [
    { text: `Delete ${shortId(row._id)}`, callback_data: `ct:del:${String(row._id)}` },
  ]);

  await telegramSend(
    token,
    chatId,
    `Verified session for ${email} (15m)\n\n${sections.join("\n\n")}${footer}`,
    {
      inline_keyboard: [
        ...deleteButtons,
        [
          { text: "Refresh", callback_data: "ct:refresh" },
          { text: "Lock & clear session", callback_data: "ct:logout" },
        ],
      ],
    },
  );
}

// Inside a web request `after()` runs work after the response. Long polling runs
// outside a request scope, so start the work directly in that case.
function scheduleExecution(executionId: string) {
  const run = () => {
    void processExecution(executionId);
  };
  try {
    after(run);
  } catch {
    run();
  }
}

async function startTelegramDemo(input: {
  chatId: number;
  userId: string;
  displayName?: string;
  brief: string;
  siteUrl: string;
  reply: (text: string) => Promise<unknown>;
}) {
  const { chatId, userId, displayName, siteUrl, reply } = input;
  const brief = input.brief.trim().slice(0, DEMO_MAX_LENGTH);

  if (!rateLimit(`tgdemo:${userId}`, 3, 10 * 60 * 1000)) {
    await reply("Demo limit reached. Please try again in 10 minutes.");
    return;
  }
  if (brief.length < DEMO_MIN_LENGTH) {
    await reply("Send /demo followed by your project brief, e.g. /demo We need a customer portal with... (at least 20 characters).");
    return;
  }

  const trackingToken = randomBytes(24).toString("base64url");
  const inquiry = await Inquiry.create({
    projectDescription: brief,
    dataset: "production",
    source: "telegram-demo",
    telegramUserId: userId,
    telegramChatId: String(chatId),
    clientName: displayName ? `@${displayName}` : undefined,
    trackingTokenHash: createHash("sha256").update(trackingToken).digest("hex"),
    trackingTokenCipher: encryptTrackingToken(trackingToken),
    status: "submitted",
  });
  const execution = await Execution.create({
    inquiryId: inquiry._id,
    dataset: "production",
    executionStatus: "queued",
    idempotencyKey: `telegram-demo:${inquiry._id.toString()}`,
    stages: [{ name: "inquiry_received", status: "completed", completedAt: new Date() }],
  });

  await AuditEvent.create({
    actor: `telegram:${userId}`,
    action: "telegram_demo_started",
    target: inquiry._id.toString(),
    data: { channel: "telegram" },
  });

  const base = (siteUrl || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  scheduleExecution(execution._id.toString());

  await reply(
    `Got it! I'm putting your proposal together now.\n` +
      `Ref: ${shortId(inquiry._id)}\n` +
      `Track it live: ${base}/track/${trackingToken}\n` +
      "I'll ping you right here as soon as it's ready.",
  );
}

async function stats() {
  const [inquiries, executions, succeeded, failed, proposals, published, pending] = await Promise.all([
    Inquiry.countDocuments({}),
    Execution.countDocuments({}),
    Execution.countDocuments({ executionStatus: "succeeded" }),
    Execution.countDocuments({ executionStatus: "failed" }),
    Proposal.countDocuments({}),
    Proposal.countDocuments({ publicationStatus: "published" }),
    Proposal.countDocuments({ publicationStatus: "pending_review" }),
  ]);
  return [
    "Hey! Here's your deski snapshot:",
    "",
    `Inquiries: ${inquiries}`,
    `Proposals: ${proposals} (${published} published · ${pending} waiting)`,
    `Runs: ${executions} (${succeeded} ok · ${failed} failed)`,
  ].join("\n");
}

async function approveProposal(proposalId: string, actor: string): Promise<{ ok: boolean; text: string }> {
  if (!mongoose.Types.ObjectId.isValid(proposalId)) return { ok: false, text: "Invalid proposal id." };
  const proposal = await Proposal.findById(proposalId);
  if (!proposal) return { ok: false, text: "Proposal not found." };
  if (proposal.publicationStatus === "published") {
    return { ok: true, text: `Proposal ${proposalId} is already published.` };
  }
  proposal.publicationStatus = "published";
  proposal.publishedAt = new Date();
  proposal.approvedBy = actor;
  await proposal.save();
  await Inquiry.updateOne(
    { _id: proposal.inquiryId },
    { status: "published", publishedProposalId: proposal._id },
  );
  await AuditEvent.create({
    actor,
    action: "publish_proposal",
    target: proposalId,
    data: { channel: "telegram" },
  });
  return { ok: true, text: `Approved & published ${shortId(proposalId)}!` };
}

async function rejectProposal(
  proposalId: string,
  actor: string,
  reason: string,
): Promise<{ ok: boolean; text: string }> {
  if (!mongoose.Types.ObjectId.isValid(proposalId)) return { ok: false, text: "Invalid proposal id." };
  const proposal = await Proposal.findById(proposalId);
  if (!proposal) return { ok: false, text: "Proposal not found." };
  proposal.publicationStatus = "rejected";
  proposal.decision = {
    ...((proposal.decision as object) || {}),
    adminReason: reason || "Rejected for revision",
    reviewedBy: actor,
  };
  await proposal.save();
  await Inquiry.updateOne({ _id: proposal.inquiryId }, { status: "revision_requested" });
  await AuditEvent.create({
    actor,
    action: "reject_proposal",
    target: proposalId,
    data: { reason: reason || "Rejected for revision", channel: "telegram" },
  });
  return { ok: true, text: `Sent ${shortId(proposalId)} back for revision.` };
}

function menuText(authorized: boolean): string {
  if (!authorized) {
    return [
      "deski — Proposal Tracking",
      "",
      "Tracking is password-protected. Use /track (or tap Track by email below) to verify with your email and password.",
      "",
      "Your password message is deleted immediately after checking, and the session clears after 15 minutes.",
      "",
      "Admin access: run /auth <code> from Admin → Settings.",
    ].join("\n");
  }
  return [
    "deski — Admin Console",
    "",
    "Admin commands:",
    "/pending — proposals waiting for approval",
    "/dashboard — quick counts",
    "/inquiries /runs — latest records",
    "/demo <brief> — create a proposal",
    "/proposal <id> — show a proposal",
    "/approve <id> /reject <id> [reason]",
    "/revise <id> <changes> — ask the AI to revise",
    "/track <email> — check tracking status",
    "/pause /resume /retry <id>",
    "/whoami /revoke <id> /auth <code>",
    "",
    "Tip: use the buttons below for approvals and revisions.",
  ].join("\n");
}

function menuKeyboard(authorized: boolean): InlineKeyboard {
  const rows: InlineKeyboard["inline_keyboard"] = [];
  if (authorized) {
    rows.push([
      { text: "📋 Pending approvals", callback_data: "menu:pending" },
      { text: "📊 Dashboard", callback_data: "menu:dashboard" },
    ]);
  }
  rows.push([
    { text: "🔎 Track by email", callback_data: "menu:track" },
    { text: "❓ Help", callback_data: "menu:help" },
  ]);
  return { inline_keyboard: rows };
}

async function sendPendingProposals(token: string, chatId: number | string) {
  const rows = await Proposal.find({ publicationStatus: "pending_review" })
    .sort({ createdAt: -1 })
    .limit(5)
    .select("_id version riskLevel decision estimatedBudget structuredContent.projectTitle structuredContent.overview")
    .lean() as unknown as {
      _id: unknown;
      version?: number;
      riskLevel?: string;
      decision?: unknown;
      estimatedBudget?: { rangeMin?: number; rangeMax?: number };
      structuredContent?: { projectTitle?: string; overview?: string };
    }[];
  if (!rows.length) {
    await telegramSend(token, chatId, "All caught up — no proposals waiting for review!");
    return;
  }
  await Promise.all(
    rows.map((row) => {
      const content = row.structuredContent || {};
      const id = String(row._id);
      const priceLine =
        row.estimatedBudget?.rangeMin != null
          ? `Estimate: ₹${row.estimatedBudget.rangeMin.toLocaleString("en-IN")}–₹${(row.estimatedBudget.rangeMax ?? row.estimatedBudget.rangeMin).toLocaleString("en-IN")}`
          : "";
      const text = [
        `${content.projectTitle || "Proposal"} (v${row.version || 1}) · ${shortId(id)}`,
        priceLine,
        decisionSummary(row.decision, row.riskLevel),
        "",
        content.overview ? content.overview.slice(0, 200) : "",
        "",
        "Pick an action below:",
      ].filter(Boolean).join("\n");
      return telegramSend(token, chatId, text, proposalKeyboard(id, row.version));
    }),
  );
}

async function finishDecisionMessage(
  token: string,
  chatId: number | string,
  messageId: number | undefined,
  originalText: string | undefined,
  resultText: string,
) {
  if (!messageId) {
    await telegramSend(token, chatId, resultText);
    return;
  }
  const base = (originalText || "Proposal").replace(/\n\nChoose an action below\.?$/i, "");
  await telegramEditMessageText(token, chatId, messageId, `${base}\n\n${resultText}`);
}

async function handleCallbackQuery(token: string, callback: CallbackQuery) {
  const userId = String(callback.from.id);
  const data = callback.data || "";
  const chatId = callback.message?.chat.id;
  const messageId = callback.message?.message_id;
  const answer = (text?: string) => telegramAnswerCallbackQuery(token, callback.id, text);
  if (!chatId) {
    await answer();
    return;
  }
  const authorized = await isAdminTelegramUser(userId);

  if (data === "menu:help") {
    void answer();
    await telegramSend(token, chatId, menuText(authorized), menuKeyboard(authorized));
    return;
  }
  if (data === "menu:track") {
    const existing = getActiveClientSession(userId);
    if (existing) {
      void answer("Loading your proposals…");
      await sendClientTrackingView({ token, chatId, email: existing.email, siteUrl: process.env.APP_URL || "" });
      return;
    }
    trackingPrompts().set(userId, { step: "email" });
    void answer("Send your email address");
    await telegramSend(
      token,
      chatId,
      "Step 1/2: Send the email address for your deski account.",
    );
    return;
  }
  if (data === "ct:refresh") {
    const session = getActiveClientSession(userId);
    if (!session) {
      void answer("Session expired");
      await telegramSend(token, chatId, "Your 15-minute session expired. Use /track to sign in again.");
      return;
    }
    void answer("Refreshing…");
    await sendClientTrackingView({ token, chatId, email: session.email, siteUrl: process.env.APP_URL || "" });
    return;
  }
  if (data === "ct:logout") {
    clientTgSessions().delete(userId);
    trackingPrompts().delete(userId);
    void answer("Session cleared");
    await telegramSend(token, chatId, "Session locked and cleared. Send /track anytime to verify again.");
    return;
  }
  if (data.startsWith("ct:del:")) {
    const session = getActiveClientSession(userId);
    if (!session) {
      void answer("Session expired");
      await telegramSend(token, chatId, "Your session expired. Sign in again with /track before deleting.");
      return;
    }
    const targetId = data.slice(7);
    if (!mongoose.Types.ObjectId.isValid(targetId)) {
      void answer("Invalid reference");
      return;
    }
    void answer("Deleting…");
    const doc = await Inquiry.findById(targetId).select("clientEmail").lean() as { clientEmail?: string } | null;
    if (!doc || !doc.clientEmail || doc.clientEmail.trim().toLowerCase() !== session.email) {
      await telegramSend(token, chatId, "You can only delete your own proposals.");
      return;
    }
    await Promise.all([
      Inquiry.deleteOne({ _id: targetId }),
      Execution.deleteMany({ inquiryId: targetId }),
      Proposal.deleteMany({ inquiryId: targetId }),
      AuditEvent.create({ actor: `telegram-client:${session.email}`, action: "client_delete_inquiry", target: targetId }),
    ]);
    await telegramSend(token, chatId, `Deleted ${shortId(targetId)} from records.`);
    await sendClientTrackingView({ token, chatId, email: session.email, siteUrl: process.env.APP_URL || "" });
    return;
  }
  if (data === "menu:demo") {
    if (!authorized) {
      void answer("Admins only");
      await telegramSend(
        token,
        chatId,
        "Creating proposals here is for admins only. Send your email (or /track <email>) to check your tracking status.",
      );
      return;
    }
    void answer();
    await telegramSend(
      token,
      chatId,
      "Send /demo followed by your project brief.\n\nExample:\n/demo We need a customer portal with login, ticket list, and an admin reply page.",
    );
    return;
  }
  if (data === "menu:dashboard") {
    if (!authorized) {
      void answer("Admins only");
      return;
    }
    void answer("Loading…");
    await telegramSend(token, chatId, await stats());
    return;
  }
  if (data === "menu:pending") {
    if (!authorized) {
      void answer("Admins only");
      return;
    }
    void answer("Loading pending…");
    await sendPendingProposals(token, chatId);
    return;
  }

  const [action, proposalId] = data.split(":");
  if (!["approve", "reject", "revise"].includes(action)) {
    await answer();
    return;
  }
  if (!authorized) {
    await answer("Admins only. Use /auth <code> first.");
    return;
  }
  if (!proposalId || !mongoose.Types.ObjectId.isValid(proposalId)) {
    await answer("Invalid proposal id.");
    return;
  }
  const actor = `telegram:${userId}`;

  if (action === "approve") {
    void answer("Approving…");
    const result = await approveProposal(proposalId, actor);
    await finishDecisionMessage(token, chatId, messageId, callback.message?.text, result.text);
    return;
  }
  if (action === "reject") {
    void answer("Rejecting…");
    const result = await rejectProposal(proposalId, actor, "Rejected from Telegram");
    await finishDecisionMessage(token, chatId, messageId, callback.message?.text, result.text);
    return;
  }

  revisionPrompts().set(userId, proposalId);
  void answer("Send the changes next");
  await telegramSend(
    token,
    chatId,
    `Got it! Reply with what you'd like changed on ${shortId(proposalId)}.\n\nExample:\nAdd a payment page and keep the same budget.`,
  );
}

export async function handleTelegramUpdate(
  token: string,
  update: Update,
  siteUrl = process.env.APP_URL || "http://localhost:3000",
) {
  const message = update.message;
  const callback = update.callback_query;
  if (!message && !callback) return;

  await connectDb();

  if (callback) {
    await handleCallbackQuery(token, callback);
    return;
  }
  if (!message?.text || !message.from) return;

  const userId = String(message.from.id);
  const displayName = message.from.username || message.from.first_name;
  const chatId = message.chat.id;
  const reply = (text: string) => telegramSend(token, chatId, text);
  const text = message.text.trim();
  const isCommand = text.startsWith("/");
  const [rawCommand, ...rest] = text.split(/\s+/);
  const command = isCommand ? rawCommand.split("@")[0].toLowerCase() : "";
  const arg = rest.join(" ").trim();

  if (isCommand) {
    revisionPrompts().delete(userId);
    trackingPrompts().delete(userId);
  }

  const authCodeFromStart = command === "/start" && arg.startsWith("auth_") ? arg.slice(5).trim() : "";
  if (command === "/auth" || authCodeFromStart) {
    const code = authCodeFromStart || arg;
    if (!rateLimit(`tgauth:${userId}`, 5, 15 * 60 * 1000)) {
      await reply("Too many authorization attempts. Try again in 15 minutes.");
      return;
    }
    if (!code) {
      await reply("Usage: /auth <code>");
      return;
    }
    if (!(await consumeTelegramAuthCode(code))) {
      await reply("That code is not valid, expired, or already used. Generate a new code in Admin → Settings and send it again.");
      return;
    }
    await authorizeTelegramUser(userId, displayName);
    await syncTelegramCommands(token, String(chatId));
    await AuditEvent.create({
      actor: `telegram:${userId}`,
      action: "telegram_auth",
      target: userId,
      data: { channel: "telegram" },
    });
    await telegramSend(
      token,
      chatId,
      `Authorized. Your Telegram user id is ${userId}.\n\n${menuText(true)}`,
      menuKeyboard(true),
    );
    return;
  }

  const authorized = await isAdminTelegramUser(userId);

  if (command === "/start" || command === "/help" || command === "/menu") {
    await telegramSend(token, chatId, menuText(authorized), menuKeyboard(authorized));
    return;
  }

  if (command === "/logout") {
    clientTgSessions().delete(userId);
    trackingPrompts().delete(userId);
    await reply("Your tracking session has been locked and cleared.");
    return;
  }

  if (command === "/track") {
    const active = getActiveClientSession(userId);
    if (active && !arg) {
      await sendClientTrackingView({ token, chatId, email: active.email, siteUrl });
      return;
    }
    if (arg && EMAIL_PATTERN.test(arg)) {
      const normalized = arg.trim().toLowerCase();
      trackingPrompts().set(userId, { step: "password", email: normalized });
      await reply("Step 2/2: Now send your password. I'll delete your password message immediately after verifying.");
      return;
    }
    trackingPrompts().set(userId, { step: "email" });
    await reply("Step 1/2: Send the email address for your deski account.");
    return;
  }

  if (!isCommand) {
    const pendingTrack = trackingPrompts().get(userId);
    if (pendingTrack) {
      if (pendingTrack.step === "email") {
        if (!EMAIL_PATTERN.test(text)) {
          await reply("That doesn't look like a valid email. Please send your email address (or /start to cancel).");
          return;
        }
        trackingPrompts().set(userId, { step: "password", email: text.toLowerCase() });
        await reply("Step 2/2: Now send your password. I'll delete that message immediately after checking.");
        return;
      }

      // Password step: delete the user's password message immediately for safety.
      trackingPrompts().delete(userId);
      if (message.message_id) {
        void deleteMessage(token, chatId, message.message_id).catch(() => undefined);
      }
      if (!rateLimit(`tglogin:${userId}`, 5, 15 * 60 * 1000)) {
        await reply("Too many sign-in attempts. Please wait 15 minutes and try again.");
        return;
      }
      const login = await verifyClientLogin(pendingTrack.email, text);
      if (!login.ok) {
        await reply("Invalid email or password. Use /track to try again.");
        return;
      }
      clientTgSessions().set(userId, {
        email: login.email,
        expiresAt: Date.now() + CLIENT_TG_SESSION_TTL_MS,
      });
      await sendClientTrackingView({ token, chatId, email: login.email, siteUrl });
      return;
    }
    if (authorized) {
      const pendingProposalId = revisionPrompts().get(userId);
      if (pendingProposalId) {
        revisionPrompts().delete(userId);
        const started = await startRevision({
          proposalId: pendingProposalId,
          instructions: text,
          actor: `telegram:${userId}`,
        });
        if ("error" in started) {
          await reply(started.error);
          return;
        }
        scheduleExecution(started.executionId);
        await reply(`Revision started for ${shortId(pendingProposalId)}. I’ll notify you when the new version is ready.`);
        return;
      }
    }
    if (!authorized) {
      const active = getActiveClientSession(userId);
      if (active) {
        await sendClientTrackingView({ token, chatId, email: active.email, siteUrl });
        return;
      }
      await telegramSend(
        token,
        chatId,
        "Tracking is password-protected. Tap below or send /track to sign in with your email and password.\n\nAdmin commands require /auth <code>.",
        menuKeyboard(false),
      );
      return;
    }
  }

  if (!authorized) {
    await telegramSend(
      token,
      chatId,
      "This command is for admins only. Run /auth <code> from Admin → Settings to unlock it.\n\nTo track a proposal, send your email address or /track <email>.",
      menuKeyboard(false),
    );
    return;
  }

  if (command === "/whoami") {
    await reply(`Your Telegram user id: ${userId}\nAuthorized: yes`);
    return;
  }

  if (command === "/demo") {
    await startTelegramDemo({ chatId, userId, displayName, brief: arg, siteUrl, reply });
    return;
  }

  if (command === "/pending") {
    await sendPendingProposals(token, chatId);
    return;
  }

  if (command === "/dashboard") {
    await reply(await stats());
    return;
  }

  if (command === "/inquiries") {
    const rows = await Inquiry.find({}).sort({ createdAt: -1 }).limit(5).lean();
    if (!rows.length) {
      await reply("No inquiries.");
      return;
    }
    await reply(
      rows
        .map((row) => `${shortId(row._id)} · ${row.status}\n${(row.projectDescription as string).slice(0, 80)}`)
        .join("\n\n"),
    );
    return;
  }

  if (command === "/runs") {
    const rows = await Execution.find({}).sort({ createdAt: -1 }).limit(5).lean();
    await reply(
      rows.length
        ? rows.map((row) => `${shortId(row._id)} · ${row.executionStatus} (retries: ${row.retryCount || 0})`).join("\n")
        : "No executions yet.",
    );
    return;
  }

  if (command === "/proposal") {
    if (!mongoose.Types.ObjectId.isValid(arg)) {
      await reply("Provide a proposal id.");
      return;
    }
    const proposal = await Proposal.findById(arg)
      .select("version publicationStatus riskLevel decision estimatedBudget structuredContent.projectTitle structuredContent.overview")
      .lean() as {
      version?: number;
      riskLevel?: string;
      decision?: unknown;
      estimatedBudget?: { rangeMin?: number; rangeMax?: number };
      structuredContent?: { projectTitle?: string; overview?: string };
      publicationStatus?: string;
    } | null;
    if (!proposal) {
      await reply("Proposal not found.");
      return;
    }
    const content = proposal.structuredContent || {};
    const priceLine =
      proposal.estimatedBudget?.rangeMin != null
        ? `Estimate: ₹${proposal.estimatedBudget.rangeMin.toLocaleString("en-IN")}–₹${(proposal.estimatedBudget.rangeMax ?? proposal.estimatedBudget.rangeMin).toLocaleString("en-IN")}`
        : "";
    const responseText = [
      `${content.projectTitle || "Proposal"} (v${proposal.version || 1}) · ${shortId(arg)}`,
      `Status: ${proposal.publicationStatus}`,
      priceLine,
      decisionSummary(proposal.decision, proposal.riskLevel),
      "",
      (content.overview || "").slice(0, 320),
    ].filter(Boolean).join("\n");
    if (proposal.publicationStatus === "pending_review") {
      await telegramSend(token, chatId, responseText, proposalKeyboard(arg, proposal.version));
    } else {
      await reply(responseText);
    }
    return;
  }

  if (command === "/pause") {
    const settings = await getSettings();
    await updateSettings({ autonomy: { ...settings.autonomy, paused: true } });
    await reply("Autonomy paused. New proposals will escalate.");
    return;
  }

  if (command === "/resume") {
    const settings = await getSettings();
    await updateSettings({ autonomy: { ...settings.autonomy, paused: false } });
    await reply("Autonomy resumed.");
    return;
  }

  if (command === "/approve" || command === "/reject") {
    const [proposalId, ...reasonParts] = rest;
    if (!proposalId || !mongoose.Types.ObjectId.isValid(proposalId)) {
      await reply(`Usage: ${command} <proposalId>${command === "/reject" ? " [reason]" : ""}`);
      return;
    }
    const reason = reasonParts.join(" ").trim();
    const result = command === "/approve"
      ? await approveProposal(proposalId, `telegram:${userId}`)
      : await rejectProposal(proposalId, `telegram:${userId}`, reason || "Rejected for revision");
    await reply(result.text);
    return;
  }

  if (command === "/revise") {
    const [proposalId, ...instructionParts] = rest;
    const instructions = instructionParts.join(" ").trim();
    if (!proposalId || !mongoose.Types.ObjectId.isValid(proposalId) || instructions.length < 3) {
      await reply("Usage: /revise <proposalId> <changes you want>");
      return;
    }
    const started = await startRevision({ proposalId, instructions, actor: `telegram:${userId}` });
    if ("error" in started) {
      await reply(started.error);
      return;
    }
    scheduleExecution(started.executionId);
    await reply(`Revision started for ${proposalId}. I’ll notify you when the new proposal is ready.`);
    return;
  }

  if (command === "/retry") {
    if (!mongoose.Types.ObjectId.isValid(arg)) {
      await reply("Provide an execution id.");
      return;
    }
    const execution = await Execution.findById(arg).select("inquiryId");
    if (!execution) {
      await reply("Execution not found.");
      return;
    }
    await Execution.updateOne(
      { _id: arg },
      { executionStatus: "queued", completedAt: undefined, errorMessages: [] },
    );
    await Inquiry.updateOne({ _id: execution.inquiryId }, { status: "submitted" });
    await AuditEvent.create({ actor: `telegram:${userId}`, action: "retry_execution", target: arg });
    scheduleExecution(arg);
    await reply("Retry queued.");
    return;
  }

  if (command === "/revoke") {
    if (!arg) {
      await reply("Usage: /revoke <telegramUserId>");
      return;
    }
    await revokeTelegramAdmin(arg);
    await AuditEvent.create({ actor: `telegram:${userId}`, action: "revoke_telegram_admin", target: arg });
    await reply(`Revoked Telegram admin access for ${arg}.`);
    return;
  }

  await reply("Unknown command. Send /help to open the menu.");
}

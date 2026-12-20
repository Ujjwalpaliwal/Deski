import { createHash, randomBytes } from "node:crypto";
import { after } from "next/server";
import mongoose from "mongoose";
import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";
import { encryptTrackingToken } from "@/lib/crypto";
import { getSettings, updateSettings } from "@/lib/settings";
import {
  authorizeTelegramUser,
  isAdminTelegramUser,
  revokeTelegramAdmin,
  telegramSend,
  verifyTelegramAuthCode,
} from "@/lib/telegram";
import { rateLimit } from "@/lib/rate-limit";
import { processExecution, startRevision } from "@/lib/ai/orchestrator";
import { connectDb } from "@/lib/db";
import { clearTelegramAuthCode } from "@/lib/telegram-auth";

type Update = {
  message?: {
    chat: { id: number };
    from?: { id: number; username?: string; first_name?: string };
    text?: string;
  };
};

const DEMO_MIN_LENGTH = 20;
const DEMO_MAX_LENGTH = 4000;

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
  after(() => processExecution(execution._id.toString()));

  await reply(
    "Got it. Deski is analysing your brief.\n" +
      `Reference: ${inquiry._id.toString()}\n` +
      `Track it here: ${base}/track/${trackingToken}\n` +
      "I’ll send another message here when the proposal is ready.",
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
    `Inquiries: ${inquiries}`,
    `Executions: ${executions}`,
    `Succeeded: ${succeeded}`,
    `Failed: ${failed}`,
    `Proposals: ${proposals}`,
    `Published: ${published}`,
    `Pending review: ${pending}`,
  ].join("\n");
}

export async function handleTelegramUpdate(
  token: string,
  update: Update,
  siteUrl = process.env.APP_URL || "http://localhost:3000",
) {
  const message = update.message;
  if (!message?.text || !message.from) return;

  await connectDb();

  const userId = String(message.from.id);
  const displayName = message.from.username || message.from.first_name;
  const chatId = message.chat.id;
  const reply = (text: string) => telegramSend(token, chatId, text);
  const [rawCommand, ...rest] = message.text.trim().split(/\s+/);
  const command = rawCommand.split("@")[0];
  const arg = rest.join(" ").trim();

  if (command === "/auth") {
    if (!rateLimit(`tgauth:${userId}`, 5, 15 * 60 * 1000)) {
      await reply("Too many authorization attempts. Try again in 15 minutes.");
      return;
    }
    if (!arg) {
      await reply("Usage: /auth <code>");
      return;
    }
    if (!(await verifyTelegramAuthCode(arg))) {
      await reply("That code is not valid.");
      return;
    }
    await clearTelegramAuthCode();
    await authorizeTelegramUser(userId, displayName);
    await AuditEvent.create({
      actor: `telegram:${userId}`,
      action: "telegram_auth",
      target: userId,
      data: { channel: "telegram" },
    });
    await reply(`Authorized. Your Telegram user id is ${userId}. Use /help for commands.`);
    return;
  }

  const authorized = await isAdminTelegramUser(userId);

  if (command === "/whoami") {
    await reply(`Your Telegram user id: ${userId}\nAuthorized: ${authorized ? "yes" : "no"}`);
    return;
  }

  if (command === "/start" || command === "/help") {
    await reply(
      "Deski bot\n\n" +
        "Public demo:\n" +
        "/demo <project brief> — send requirements and create a proposal\n" +
        "/whoami — show your Telegram user id\n\n" +
        (authorized
          ? "Admin commands:\n" +
            "/dashboard /inquiries /runs /proposal <id>\n" +
            "/approve <proposalId>\n" +
            "/reject <proposalId> [reason]\n" +
            "/revise <proposalId> <changes> — ask the AI to revise a proposal\n" +
            "/pause /resume /retry <executionId>\n" +
            "/revoke <telegramUserId>\n" +
            "/auth <code> — authorize another admin"
          : "Admin commands require /auth <code> from the dashboard."),
    );
    return;
  }

  if (command === "/demo") {
    await startTelegramDemo({ chatId, userId, displayName, brief: arg, siteUrl, reply });
    return;
  }

  if (!authorized) {
    await reply("This bot has a public demo: /demo <project brief>. Admin commands need /auth <code>.");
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
        .map((row) => `${row._id}\n${row.status} · ${(row.projectDescription as string).slice(0, 80)}`)
        .join("\n\n"),
    );
    return;
  }

  if (command === "/runs") {
    const rows = await Execution.find({}).sort({ createdAt: -1 }).limit(5).lean();
    await reply(
      rows.length
        ? rows.map((row) => `${row._id}\n${row.executionStatus} retries=${row.retryCount || 0}`).join("\n\n")
        : "No executions.",
    );
    return;
  }

  if (command === "/proposal") {
    if (!mongoose.Types.ObjectId.isValid(arg)) {
      await reply("Provide a proposal id.");
      return;
    }
    const proposal = await Proposal.findById(arg).lean() as {
      structuredContent?: { projectTitle?: string; overview?: string };
      publicationStatus?: string;
    } | null;
    if (!proposal) {
      await reply("Proposal not found.");
      return;
    }
    const content = proposal.structuredContent || {};
    await reply(`${content.projectTitle || "Proposal"}\nStatus: ${proposal.publicationStatus}\n${(content.overview || "").slice(0, 400)}`);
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
    const proposal = await Proposal.findById(proposalId);
    if (!proposal) {
      await reply("Proposal not found.");
      return;
    }
    const reason = reasonParts.join(" ").trim();

    if (command === "/approve") {
      if (proposal.publicationStatus === "published") {
        await reply(`Proposal ${proposalId} is already published.`);
        return;
      }
      proposal.publicationStatus = "published";
      proposal.publishedAt = new Date();
      proposal.approvedBy = `telegram:${userId}`;
      await proposal.save();
      await Inquiry.updateOne(
        { _id: proposal.inquiryId },
        { status: "published", publishedProposalId: proposal._id },
      );
      await AuditEvent.create({
        actor: `telegram:${userId}`,
        action: "publish_proposal",
        target: proposalId,
        data: { channel: "telegram" },
      });
      await reply(`Approved and published: ${proposalId}`);
      return;
    }

    proposal.publicationStatus = "rejected";
    proposal.decision = {
      ...((proposal.decision as object) || {}),
      adminReason: reason || "Rejected for revision",
      reviewedBy: `telegram:${userId}`,
    };
    await proposal.save();
    await Inquiry.updateOne({ _id: proposal.inquiryId }, { status: "revision_requested" });
    await AuditEvent.create({
      actor: `telegram:${userId}`,
      action: "reject_proposal",
      target: proposalId,
      data: { reason: reason || "Rejected for revision", channel: "telegram" },
    });
    await reply(`Rejected and marked for revision: ${proposalId}`);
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
    after(() => processExecution(started.executionId));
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
    void processExecution(arg);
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

  await reply(authorized ? "Unknown command. Use /help." : "Try /demo <project brief> or send /help.");
}

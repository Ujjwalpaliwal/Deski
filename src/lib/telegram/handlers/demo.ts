import { createHash, randomBytes } from "node:crypto";
import { AuditEvent, Execution, Inquiry } from "@/lib/models";
import { encryptTrackingToken } from "@/lib/crypto";
import { rateLimit } from "@/lib/rate-limit";
import { bold, code, escapeHtml, link } from "../formatting";
import { sendReply, type TelegramContext } from "../render";
import { scheduleExecution } from "../schedule";

const DEMO_MIN_LENGTH = 20;
const DEMO_MAX_LENGTH = 4000;

export async function startTelegramDemo(ctx: TelegramContext, rawBrief: string): Promise<void> {
  const brief = rawBrief.trim().slice(0, DEMO_MAX_LENGTH);

  if (!rateLimit(`tgdemo:${ctx.userId}`, 3, 10 * 60 * 1000)) {
    await sendReply(ctx, "Demo limit reached. Please try again in 10 minutes.");
    return;
  }
  if (brief.length < DEMO_MIN_LENGTH) {
    await sendReply(
      ctx,
      `Send /demo followed by your project brief, e.g. <code>/demo We need a customer portal with...</code> (at least 20 characters).`,
    );
    return;
  }

  const trackingToken = randomBytes(24).toString("base64url");
  const inquiry = await Inquiry.create({
    projectDescription: brief,
    dataset: "production",
    source: "telegram-demo",
    telegramUserId: ctx.userId,
    telegramChatId: String(ctx.chatId),
    clientName: ctx.displayName ? `@${ctx.displayName}` : undefined,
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
    actor: `telegram:${ctx.userId}`,
    action: "telegram_demo_started",
    target: inquiry._id.toString(),
    data: { channel: "telegram" },
  });

  const base = (ctx.siteUrl || process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const trackingUrl = `${base}/track/${trackingToken}`;
  scheduleExecution(execution._id.toString());

  await sendReply(
    ctx,
    [
      `Got it. ${bold("Deski is analysing your brief.")}`,
      "",
      `${bold("Reference:")} ${code(inquiry._id.toString())}`,
      `${bold("Track it here:")} ${link(escapeHtml(trackingUrl), trackingUrl)}`,
      "",
      "I’ll send another message here when the proposal is ready.",
    ].join("\n"),
  );
}

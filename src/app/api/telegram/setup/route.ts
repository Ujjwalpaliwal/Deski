import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent } from "@/lib/models";
import {
  getBotInfo,
  getWebhookInfo,
  listTelegramAdmins,
  normalizeBaseUrl,
  notifyAdmins,
  revokeTelegramAdmin,
  syncTelegramCommands,
  telegramSendRaw,
} from "@/lib/telegram";

export const runtime = "nodejs";

function token() {
  return process.env.TELEGRAM_PERSONAL_BOT_TOKEN || "";
}

function secretTokenField() {
  const secret = process.env.TELEGRAM_PERSONAL_WEBHOOK_SECRET;
  return secret ? { secret_token: secret } : {};
}

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const botToken = token();
  const appUrl = normalizeBaseUrl(process.env.APP_URL || new URL(request.url).origin);

  await connectDb().catch(() => undefined);
  const admins = await listTelegramAdmins().catch(() => []);

  if (!botToken) {
    return NextResponse.json({
      configured: false,
      webhookSecretConfigured: Boolean(process.env.TELEGRAM_PERSONAL_WEBHOOK_SECRET),
      appUrl,
      bot: null,
      webhook: null,
      admins,
      error: "TELEGRAM_PERSONAL_BOT_TOKEN is not set on the server.",
    });
  }

  const [me, hook] = await Promise.all([
    getBotInfo(botToken),
    getWebhookInfo(botToken),
  ]);

  return NextResponse.json({
    configured: true,
    tokenValid: me.ok,
    webhookSecretConfigured: Boolean(process.env.TELEGRAM_PERSONAL_WEBHOOK_SECRET),
    appUrl,
    bot: me.ok && me.result
      ? { id: me.result.id, username: me.result.username || "", name: me.result.first_name || "" }
      : null,
    botError: me.ok ? null : (me.description || "Invalid bot token."),
    webhook: hook.ok && hook.result
      ? {
          url: hook.result.url || "",
          pendingUpdateCount: hook.result.pending_update_count ?? 0,
          lastErrorMessage: hook.result.last_error_message || null,
          lastErrorDate: hook.result.last_error_date
            ? new Date(hook.result.last_error_date * 1000).toISOString()
            : null,
        }
      : null,
    webhookError: hook.ok ? null : (hook.description || null),
    admins,
  });
}

export async function POST(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const botToken = token();
  if (!botToken) {
    return NextResponse.json({ error: "TELEGRAM_PERSONAL_BOT_TOKEN is not configured." }, { status: 503 });
  }

  const body = await request.json().catch(() => ({})) as { baseUrl?: string };
  const rawBase = body.baseUrl?.trim() || process.env.APP_URL || new URL(request.url).origin;
  const origin = normalizeBaseUrl(rawBase);

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(origin);
  } catch {
    return NextResponse.json({ error: "Invalid webhook base URL. Provide a full URL like https://your-domain.com." }, { status: 400 });
  }

  if (parsedUrl.protocol !== "https:") {
    return NextResponse.json({
      error: "Telegram requires an HTTPS webhook URL. Set APP_URL to your deployed https:// domain or enter a public HTTPS tunnel URL.",
    }, { status: 400 });
  }

  const webhookUrl = `${origin}/api/telegram/personal`;
  const result = await telegramSendRaw(botToken, "setWebhook", {
    url: webhookUrl,
    allowed_updates: ["message", "callback_query"],
    ...secretTokenField(),
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.description || "Telegram rejected the webhook registration.", result },
      { status: 502 },
    );
  }

  await syncTelegramCommands(botToken).catch(() => undefined);
  return NextResponse.json({ ok: true, webhookUrl, result });
}

export async function PATCH(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const botToken = token();
  if (!botToken) {
    return NextResponse.json({ error: "TELEGRAM_PERSONAL_BOT_TOKEN is not configured." }, { status: 503 });
  }

  await connectDb();
  const me = await getBotInfo(botToken);
  if (!me.ok) {
    return NextResponse.json({ error: me.description || "Bot token check failed." }, { status: 502 });
  }

  const notify = await notifyAdmins("deski test notification: your Telegram bot is connected and working.");
  if (notify.sent === 0 && notify.failed === 0) {
    return NextResponse.json({
      ok: true,
      warning: `Bot @${me.result?.username || "bot"} is valid, but no authorized Telegram admins are configured yet. Generate an auth code below and send /auth <code> to your bot.`,
    });
  }
  if (notify.sent === 0) {
    return NextResponse.json(
      { error: `Bot is valid, but test message failed: ${notify.errors[0] || "Check that you started a chat with the bot first."}` },
      { status: 502 },
    );
  }
  return NextResponse.json({
    ok: true,
    sent: notify.sent,
    failed: notify.failed,
    message: `Test message sent to ${notify.sent} admin(s).`,
  });
}

export async function DELETE(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const revokeUserId = new URL(request.url).searchParams.get("revokeUserId")?.trim();
  if (revokeUserId) {
    await connectDb();
    await revokeTelegramAdmin(revokeUserId);
    await AuditEvent.create({ actor: "admin", action: "revoke_telegram_admin", target: revokeUserId });
    return NextResponse.json({ ok: true, revoked: revokeUserId });
  }

  const botToken = token();
  if (!botToken) return NextResponse.json({ error: "TELEGRAM_PERSONAL_BOT_TOKEN is not configured." }, { status: 503 });
  const result = await telegramSendRaw(botToken, "deleteWebhook", { drop_pending_updates: true });
  if (!result.ok) {
    return NextResponse.json({ error: result.description || "Failed to remove webhook.", result }, { status: 502 });
  }
  return NextResponse.json({ ok: true, result });
}

import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { telegramSendRaw } from "@/lib/telegram";

function token() {
  return process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
}

function secretTokenField() {
  const secret = process.env.TELEGRAM_PERSONAL_WEBHOOK_SECRET;
  return secret ? { secret_token: secret } : {};
}

export async function POST(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const botToken = token();
  if (!botToken) return NextResponse.json({ error: "Telegram bot is not configured." }, { status: 503 });

  const origin = process.env.APP_URL || new URL(request.url).origin;
  const result = await telegramSendRaw(botToken, "setWebhook", {
    url: `${origin}/api/telegram/personal`,
    ...secretTokenField(),
  });
  return NextResponse.json({ result });
}

export async function DELETE(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const botToken = token();
  if (!botToken) return NextResponse.json({ error: "Telegram bot is not configured." }, { status: 503 });
  const result = await telegramSendRaw(botToken, "deleteWebhook", { drop_pending_updates: true });
  return NextResponse.json({ result });
}

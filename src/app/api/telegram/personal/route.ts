import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { handleTelegramUpdate } from "@/lib/telegram/commands";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  if (!token) return NextResponse.json({ error: "Telegram bot is not configured." }, { status: 503 });

  const secret = process.env.TELEGRAM_PERSONAL_WEBHOOK_SECRET;
  if (secret) {
    const provided = request.headers.get("x-telegram-bot-api-secret-token") || "";
    if (!safeEqual(provided, secret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const update = await request.json();
    const siteUrl = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
    await handleTelegramUpdate(token, update, siteUrl);
  } catch (error) {
    console.error("Telegram webhook handler error", error);
  }
  return NextResponse.json({ ok: true });
}

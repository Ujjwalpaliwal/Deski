import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent } from "@/lib/models";
import { getSettings, updateSettings } from "@/lib/settings";
import { companySettingsSchema } from "@/lib/schemas/settings";
import { hasTelegramAuthCode } from "@/lib/telegram-auth";
import { DEFAULT_GROQ_MODEL } from "@/lib/env";

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const [settings, telegramAuthConfigured] = await Promise.all([
    getSettings(),
    hasTelegramAuthCode(),
  ]);
  return NextResponse.json({
    settings,
    databaseConfigured: Boolean(process.env.MONGODB_URI),
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    groqModel: process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL,
    appUrl: (process.env.APP_URL || "").replace(/\/+$/, ""),
    telegramConfigured: Boolean(process.env.TELEGRAM_PERSONAL_BOT_TOKEN),
    telegramAdminConfigured: Boolean(process.env.TELEGRAM_ADMIN_USER_IDS),
    telegramAuthConfigured,
  });
}

export async function PUT(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = companySettingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return NextResponse.json({
      error: "Invalid settings. Please check the highlighted values.",
      details: fieldErrors,
    }, { status: 400 });
  }
  await connectDb();
  const settings = await updateSettings(parsed.data);
  await AuditEvent.create({ actor: "admin", action: "update_settings" });
  return NextResponse.json({ settings });
}

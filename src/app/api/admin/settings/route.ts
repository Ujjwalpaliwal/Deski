import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent } from "@/lib/models";
import { getSettings, updateSettings } from "@/lib/settings";
import { companySettingsSchema } from "@/lib/schemas/settings";
import { hasTelegramAuthCode } from "@/lib/telegram-auth";

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const settings = await getSettings();
  return NextResponse.json({
    settings,
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    telegramConfigured: Boolean(process.env.TELEGRAM_PERSONAL_BOT_TOKEN),
    telegramAdminConfigured: Boolean(process.env.TELEGRAM_ADMIN_USER_IDS),
    telegramAuthConfigured: await hasTelegramAuthCode(),
  });
}

export async function PUT(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = companySettingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({
      error: "Invalid settings.",
      details: parsed.error.flatten().fieldErrors,
    }, { status: 400 });
  }
  await connectDb();
  const settings = await updateSettings(parsed.data);
  await AuditEvent.create({ actor: "admin", action: "update_settings" });
  return NextResponse.json({ settings });
}

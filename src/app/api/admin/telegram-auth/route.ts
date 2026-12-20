import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent } from "@/lib/models";
import {
  clearTelegramAuthCode,
  generateTelegramAuthCode,
  getTelegramAuthCodeStatus,
} from "@/lib/telegram-auth";

export const runtime = "nodejs";

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function unauthorized() {
  return noStore(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
}

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return unauthorized();
  await connectDb();
  return noStore(NextResponse.json(await getTelegramAuthCodeStatus()));
}

export async function POST(request: Request) {
  if (!adminFromRequest(request)) return unauthorized();
  await connectDb();

  const result = await generateTelegramAuthCode();
  await AuditEvent.create({
    actor: "admin",
    action: "generate_telegram_auth_code",
    target: "company",
    data: { expiresAt: result.expiresAt },
  });

  return noStore(NextResponse.json({ ok: true, ...result }));
}

export async function DELETE(request: Request) {
  if (!adminFromRequest(request)) return unauthorized();
  await connectDb();
  await clearTelegramAuthCode();
  await AuditEvent.create({
    actor: "admin",
    action: "clear_telegram_auth_code",
    target: "company",
  });
  return noStore(NextResponse.json({ ok: true, ...(await getTelegramAuthCodeStatus()) }));
}

import { NextResponse } from "next/server";
import { z } from "zod";
import {
  clearClientCookie,
  clientFromRequest,
  ensureOrVerifyClientAccount,
  normalizeEmail,
  setClientCookie,
  verifyClientLogin,
} from "@/lib/client-auth";
import { connectDb } from "@/lib/db";
import { ClientAccount } from "@/lib/models";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const authSchema = z.object({
  action: z.enum(["signup", "login", "logout"]),
  email: z.string().trim().email().max(200).optional(),
  password: z.string().min(6, "Password must be at least 6 characters.").max(120).optional(),
  name: z.string().trim().max(120).optional(),
});

export async function GET(request: Request) {
  const session = clientFromRequest(request);
  if (!session) return NextResponse.json({ authenticated: false });
  return NextResponse.json({
    authenticated: true,
    email: session.email,
    expiresAt: new Date(session.expiresAt).toISOString(),
  });
}

export async function POST(request: Request) {
  if (!rateLimit(`clientauth:${clientIp(request)}`, 15, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
  }
  const parsed = authSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email and password (min 6 characters)." }, { status: 400 });
  }

  const { action, email, password, name } = parsed.data;
  if (action === "logout") {
    await clearClientCookie();
    return NextResponse.json({ ok: true, authenticated: false });
  }

  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  await connectDb();
  const normalized = normalizeEmail(email);

  if (action === "signup") {
    const existing = await ClientAccount.findOne({ email: normalized }).select("_id").lean();
    if (existing) {
      return NextResponse.json({ error: "An account already exists for this email. Please sign in instead." }, { status: 409 });
    }
    const created = await ensureOrVerifyClientAccount({ email: normalized, password, name });
    if (!created.ok) return NextResponse.json({ error: created.error }, { status: 401 });
    const expiresAt = await setClientCookie(normalized, request);
    return NextResponse.json({
      ok: true,
      authenticated: true,
      email: normalized,
      expiresAt: new Date(expiresAt).toISOString(),
    }, { status: 201 });
  }

  const login = await verifyClientLogin(normalized, password);
  if (!login.ok) {
    return NextResponse.json({ error: login.error }, { status: 401 });
  }
  const expiresAt = await setClientCookie(login.email, request);
  return NextResponse.json({
    ok: true,
    authenticated: true,
    email: login.email,
    expiresAt: new Date(expiresAt).toISOString(),
  });
}

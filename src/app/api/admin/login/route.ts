import { NextResponse } from "next/server";
import { setAdminCookie, verifyAdminPassword } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (!rateLimit(`admin:${clientIp(request)}`, 8, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts." }, { status: 429 });
  }
  if (!process.env.ADMIN_PASSWORD) {
    return NextResponse.json({ error: "ADMIN_PASSWORD is not configured." }, { status: 503 });
  }
  const body = await request.json().catch(() => ({})) as { password?: string };
  if (!verifyAdminPassword(body.password || "")) {
    return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
  }
  await setAdminCookie(request);
  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { processExecution, recoverStuckExecutions } from "@/lib/ai/orchestrator";
import { safeEqual } from "@/lib/crypto";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorised(request: Request): boolean {
  const secret = process.env.JOB_SECRET || process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return Boolean(token) && token.length === secret.length && safeEqual(token, secret);
}

export async function POST(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { executionId?: string };
  if (body.executionId) await processExecution(body.executionId);
  else await recoverStuckExecutions();
  return NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await recoverStuckExecutions();
  return NextResponse.json({ ok: true });
}

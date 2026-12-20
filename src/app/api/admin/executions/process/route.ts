import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { processQueuedExecutions, recoverStuckExecutions } from "@/lib/ai/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await recoverStuckExecutions();
  const processed = await processQueuedExecutions(20);
  return NextResponse.json({ ok: true, processed });
}

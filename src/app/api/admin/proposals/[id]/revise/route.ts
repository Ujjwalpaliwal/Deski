import { after, NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Proposal } from "@/lib/models";
import { processExecution, startRevision } from "@/lib/ai/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  instructions: z.string().trim().min(3).max(2000),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Describe the changes you want the AI to make." }, { status: 400 });
  }
  await connectDb();
  const proposal = await Proposal.findById(id).select("_id").lean();
  if (!proposal) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const started = await startRevision({
    proposalId: id,
    instructions: parsed.data.instructions,
    actor: "admin",
  });
  if ("error" in started) return NextResponse.json({ error: started.error }, { status: 409 });

  after(() => processExecution(started.executionId));
  return NextResponse.json({ ok: true, executionId: started.executionId });
}

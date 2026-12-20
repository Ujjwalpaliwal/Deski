import { createHash } from "node:crypto";
import { after, NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDb } from "@/lib/db";
import { Inquiry, Proposal } from "@/lib/models";
import { notifyAdmins } from "@/lib/telegram";
import { processExecution, startRevision } from "@/lib/ai/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  token: z.string().min(20),
  action: z.enum(["accepted", "declined", "revision_requested"]),
  message: z.string().max(2000).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success || !mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  await connectDb();
  const proposal = await Proposal.findById(id);
  if (!proposal || proposal.publicationStatus !== "published") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const inquiry = await Inquiry.findById(proposal.inquiryId);
  if (!inquiry) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const hash = createHash("sha256").update(parsed.data.token).digest("hex");
  if (inquiry.trackingTokenHash !== hash) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { action, message } = parsed.data;

  if (action === "revision_requested") {
    const instructions = (message || "").trim();
    if (instructions.length < 3) {
      return NextResponse.json({ error: "Add a short note to tell the AI what to change." }, { status: 400 });
    }
    const started = await startRevision({
      proposalId: id,
      instructions,
      actor: "client",
    });
    if ("error" in started) {
      return NextResponse.json({ error: started.error }, { status: 409 });
    }
    inquiry.clientResponse = { action, message: instructions, at: new Date() };
    await inquiry.save();
    after(() => processExecution(started.executionId));
    return NextResponse.json({ ok: true, status: "processing", executionId: started.executionId });
  }

  inquiry.status = action;
  inquiry.clientResponse = { action, message, at: new Date() };
  await inquiry.save();
  await notifyAdmins(`Client response ${action} on proposal ${id}`);
  return NextResponse.json({ ok: true, status: inquiry.status });
}

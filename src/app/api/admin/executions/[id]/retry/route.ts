import mongoose from "mongoose";
import { after, NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent, Execution, Inquiry } from "@/lib/models";
import { processExecution } from "@/lib/ai/orchestrator";

export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const execution = await Execution.findById(id);
  if (!execution) return NextResponse.json({ error: "Not found." }, { status: 404 });
  execution.executionStatus = "queued";
  await execution.save();
  await Inquiry.updateOne({ _id: execution.inquiryId }, { status: "submitted" });
  await AuditEvent.create({ actor: "admin", action: "retry_execution", target: id });
  after(() => processExecution(id));
  return NextResponse.json({ ok: true });
}

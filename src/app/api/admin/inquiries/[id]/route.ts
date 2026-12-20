import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const [inquiry, executions, proposals] = await Promise.all([
    Inquiry.findById(id).select("-trackingTokenHash -trackingTokenCipher").lean(),
    Execution.find({ inquiryId: id })
      .sort({ createdAt: -1 })
      .select("_id executionStatus type retryCount durationMs modelName createdAt")
      .lean(),
    Proposal.find({ inquiryId: id })
      .sort({ version: -1 })
      .select("_id version publicationStatus riskLevel createdAt structuredContent.projectTitle")
      .lean(),
  ]);
  if (!inquiry) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ inquiry, executions, proposals });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const deleted = await Inquiry.findByIdAndDelete(id).lean();
  if (!deleted) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await Promise.all([
    Execution.deleteMany({ inquiryId: id }),
    Proposal.deleteMany({ inquiryId: id }),
    AuditEvent.create({ actor: "admin", action: "delete_inquiry", target: id }),
  ]);
  return NextResponse.json({ ok: true, deletedId: id });
}

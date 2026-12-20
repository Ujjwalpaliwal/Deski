import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Execution, Inquiry, Proposal } from "@/lib/models";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const inquiry = await Inquiry.findById(id).lean();
  if (!inquiry) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const executions = await Execution.find({ inquiryId: id }).sort({ createdAt: -1 }).lean();
  const proposals = await Proposal.find({ inquiryId: id }).sort({ version: -1 }).lean();
  return NextResponse.json({ inquiry, executions, proposals });
}

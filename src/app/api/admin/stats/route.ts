import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Execution, Inquiry, Proposal } from "@/lib/models";

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const dataset = new URL(request.url).searchParams.get("dataset") || undefined;
  const filter = dataset ? { dataset } : {};
  const [inquiries, executions, succeeded, failed, proposals, published, pending] = await Promise.all([
    Inquiry.countDocuments(filter),
    Execution.countDocuments(filter),
    Execution.countDocuments({ ...filter, executionStatus: "succeeded" }),
    Execution.countDocuments({ ...filter, executionStatus: "failed" }),
    Proposal.countDocuments(filter),
    Proposal.countDocuments({ ...filter, publicationStatus: "published" }),
    Proposal.countDocuments({ ...filter, publicationStatus: "pending_review" }),
  ]);
  return NextResponse.json({ inquiries, executions, succeeded, failed, proposals, published, pending });
}

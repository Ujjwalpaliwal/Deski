import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Execution, Inquiry, Proposal } from "@/lib/models";

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const dataset = new URL(request.url).searchParams.get("dataset") || undefined;
  const match = dataset ? { dataset } : {};

  const [inquiries, execAgg, propAgg] = await Promise.all([
    Inquiry.countDocuments(match),
    Execution.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          succeeded: { $sum: { $cond: [{ $eq: ["$executionStatus", "succeeded"] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ["$executionStatus", "failed"] }, 1, 0] } },
        },
      },
    ]),
    Proposal.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          published: { $sum: { $cond: [{ $eq: ["$publicationStatus", "published"] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ["$publicationStatus", "pending_review"] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const execRow = execAgg[0] ?? { total: 0, succeeded: 0, failed: 0 };
  const propRow = propAgg[0] ?? { total: 0, published: 0, pending: 0 };

  return NextResponse.json({
    inquiries,
    executions: execRow.total,
    succeeded: execRow.succeeded,
    failed: execRow.failed,
    proposals: propRow.total,
    published: propRow.published,
    pending: propRow.pending,
  });
}

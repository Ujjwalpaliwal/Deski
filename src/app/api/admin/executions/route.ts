import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Execution } from "@/lib/models";

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const status = new URL(request.url).searchParams.get("status") || "";
  const filter: Record<string, unknown> = {};
  if (status) filter.executionStatus = status;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await Execution.find(filter).sort({ createdAt: -1 }).limit(100).lean() as any[];
  return NextResponse.json({
    executions: rows.map((row) => ({
      id: row._id.toString(),
      inquiryId: row.inquiryId,
      executionStatus: row.executionStatus,
      retryCount: row.retryCount,
      durationMs: row.durationMs,
      modelName: row.modelName,
      createdAt: row.createdAt,
      dataset: row.dataset,
    })),
  });
}

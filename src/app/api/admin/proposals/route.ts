import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Proposal } from "@/lib/models";

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const status = new URL(request.url).searchParams.get("status") || "";
  const filter: Record<string, unknown> = {};
  if (status) filter.publicationStatus = status;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await Proposal.find(filter).sort({ createdAt: -1 }).limit(100).lean() as any[];
  return NextResponse.json({
    proposals: rows.map((row) => ({
      id: row._id.toString(),
      inquiryId: row.inquiryId,
      version: row.version,
      publicationStatus: row.publicationStatus,
      riskLevel: row.riskLevel,
      createdAt: row.createdAt,
      title: (row.structuredContent as { projectTitle?: string })?.projectTitle,
    })),
  });
}

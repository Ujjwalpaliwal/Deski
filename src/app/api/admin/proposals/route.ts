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
  const rows = await Proposal.find(filter)
    .sort({ createdAt: -1 })
    .limit(100)
    .select("inquiryId version publicationStatus riskLevel createdAt structuredContent.projectTitle")
    .lean() as unknown as {
      _id: { toString(): string };
      inquiryId: unknown;
      version?: number;
      publicationStatus?: string;
      riskLevel?: string;
      createdAt?: Date;
      structuredContent?: { projectTitle?: string };
    }[];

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

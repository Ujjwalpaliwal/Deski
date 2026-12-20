import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Inquiry } from "@/lib/models";

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const url = new URL(request.url);
  const q = url.searchParams.get("q") || "";
  const status = url.searchParams.get("status") || "";
  const dataset = url.searchParams.get("dataset") || "";
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (dataset) filter.dataset = dataset;
  if (q) filter.$or = [
    { clientName: new RegExp(q, "i") },
    { companyName: new RegExp(q, "i") },
    { projectDescription: new RegExp(q, "i") },
  ];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await Inquiry.find(filter).sort({ createdAt: -1 }).limit(100).lean() as any[];
  return NextResponse.json({
    inquiries: rows.map((row) => ({
      id: row._id.toString(),
      status: row.status,
      dataset: row.dataset,
      clientName: row.clientName,
      companyName: row.companyName,
      projectCategory: row.projectCategory,
      createdAt: row.createdAt,
      preview: String(row.projectDescription).slice(0, 140),
    })),
  });
}

import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Inquiry } from "@/lib/models";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: Request) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
  const status = url.searchParams.get("status") || "";
  const dataset = url.searchParams.get("dataset") || "";
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (dataset) filter.dataset = dataset;
  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    filter.$or = [
      { clientName: regex },
      { clientEmail: regex },
      { companyName: regex },
      { projectDescription: regex },
    ];
  }
  const rows = await Inquiry.find(filter)
    .sort({ createdAt: -1 })
    .limit(100)
    .select("status dataset clientName clientEmail companyName projectCategory createdAt projectDescription")
    .lean() as unknown as {
      _id: { toString(): string };
      status?: string;
      dataset?: string;
      clientName?: string;
      clientEmail?: string;
      companyName?: string;
      projectCategory?: string;
      createdAt?: Date;
      projectDescription?: string;
    }[];

  return NextResponse.json({
    inquiries: rows.map((row) => ({
      id: row._id.toString(),
      status: row.status,
      dataset: row.dataset,
      clientName: row.clientName,
      clientEmail: row.clientEmail,
      companyName: row.companyName,
      projectCategory: row.projectCategory,
      createdAt: row.createdAt,
      preview: String(row.projectDescription || "").slice(0, 140),
    })),
  });
}

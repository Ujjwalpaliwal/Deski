import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptTrackingToken } from "@/lib/crypto";
import { connectDb } from "@/lib/db";
import { Inquiry, Proposal } from "@/lib/models";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(200),
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type InquiryRow = {
  _id: unknown;
  status: string;
  projectCategory?: string;
  projectDescription?: string;
  createdAt: Date;
  trackingTokenCipher?: string;
  publishedProposalId?: unknown;
};

type ProposalRow = {
  _id: unknown;
  publicationStatus?: string;
  structuredContent?: { projectTitle?: string };
};

export async function POST(request: Request) {
  try {
    if (!rateLimit(`tracklookup:${clientIp(request)}`, 10, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many lookups. Please wait and try again." }, { status: 429 });
    }
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    await connectDb();
    const email = parsed.data.email;
    const rows = await Inquiry.find({
      clientEmail: { $regex: `^${escapeRegex(email)}$`, $options: "i" },
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .select("status projectCategory projectDescription createdAt trackingTokenCipher publishedProposalId")
      .lean() as unknown as InquiryRow[];

    const base = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");

    const inquiries = await Promise.all(
      rows.map(async (row) => {
        const token = decryptTrackingToken(row.trackingTokenCipher);
        const published = row.publishedProposalId
          ? await Proposal.findById(row.publishedProposalId)
            .select("structuredContent.projectTitle publicationStatus")
            .lean() as ProposalRow | null
          : null;
        const latest = published
          ?? (await Proposal.findOne({ inquiryId: row._id })
            .sort({ version: -1 })
            .select("structuredContent.projectTitle publicationStatus")
            .lean() as ProposalRow | null);
        return {
          id: String(row._id),
          status: row.status,
          createdAt: row.createdAt,
          title: latest?.structuredContent?.projectTitle
            || (row.projectCategory ? row.projectCategory.replaceAll("_", " ") : "Project inquiry"),
          preview: String(row.projectDescription || "").slice(0, 140),
          trackingUrl: token ? `${base}/track/${token}` : null,
          proposalId: latest?._id ? String(latest._id) : null,
          proposalStatus: latest?.publicationStatus || null,
        };
      }),
    );

    return NextResponse.json({ inquiries });
  } catch (error) {
    console.error("Tracking lookup failed", error);
    return NextResponse.json({ error: "Lookup is temporarily unavailable." }, { status: 503 });
  }
}

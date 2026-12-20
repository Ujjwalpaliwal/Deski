import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptTrackingToken } from "@/lib/crypto";
import { clientFromRequest, normalizeEmail, setClientCookie, verifyClientLogin } from "@/lib/client-auth";
import { connectDb } from "@/lib/db";
import { Inquiry, Proposal } from "@/lib/models";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(200).optional(),
  password: z.string().min(1).max(120).optional(),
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
  inquiryId: unknown;
  version?: number;
  publicationStatus?: string;
  structuredContent?: { projectTitle?: string };
};

export async function POST(request: Request) {
  try {
    if (!rateLimit(`tracklookup:${clientIp(request)}`, 12, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many lookups. Please wait and try again." }, { status: 429 });
    }
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
    }
    await connectDb();

    let verifiedEmail = "";
    const existingSession = clientFromRequest(request);

    if (parsed.data.email && parsed.data.password) {
      const login = await verifyClientLogin(parsed.data.email, parsed.data.password);
      if (!login.ok) {
        return NextResponse.json({ error: login.error }, { status: 401 });
      }
      verifiedEmail = login.email;
      await setClientCookie(verifiedEmail, request);
    } else if (existingSession) {
      if (parsed.data.email && normalizeEmail(parsed.data.email) !== existingSession.email) {
        return NextResponse.json({ error: "Enter the password for that email address." }, { status: 401 });
      }
      verifiedEmail = existingSession.email;
    } else {
      return NextResponse.json({ error: "Sign in with your email and password to view your proposals." }, { status: 401 });
    }

    const rows = await Inquiry.find({
      clientEmail: { $regex: `^${escapeRegex(verifiedEmail)}$`, $options: "i" },
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .select("status projectCategory projectDescription createdAt trackingTokenCipher publishedProposalId")
      .lean() as unknown as InquiryRow[];

    const base = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
    const inquiryIds = rows.map((row) => row._id);

    const proposals = inquiryIds.length
      ? await Proposal.find({ inquiryId: { $in: inquiryIds } })
        .sort({ version: -1 })
        .select("inquiryId version structuredContent.projectTitle publicationStatus")
        .lean() as unknown as ProposalRow[]
      : [];

    const byId = new Map<string, ProposalRow>();
    const latestByInquiry = new Map<string, ProposalRow>();
    for (const p of proposals) {
      byId.set(String(p._id), p);
      const inqKey = String(p.inquiryId);
      if (!latestByInquiry.has(inqKey)) latestByInquiry.set(inqKey, p);
    }

    const inquiries = rows.map((row) => {
      const token = decryptTrackingToken(row.trackingTokenCipher);
      const published = row.publishedProposalId ? byId.get(String(row.publishedProposalId)) : undefined;
      const latest = published ?? latestByInquiry.get(String(row._id));
      return {
        id: String(row._id),
        refCode: `#${String(row._id).slice(-6).toUpperCase()}`,
        status: row.status,
        createdAt: row.createdAt,
        title: latest?.structuredContent?.projectTitle
          || (row.projectCategory ? row.projectCategory.replaceAll("_", " ") : "Project inquiry"),
        preview: String(row.projectDescription || "").slice(0, 140),
        trackingUrl: token ? `${base}/track/${token}` : null,
        proposalId: latest?._id ? String(latest._id) : null,
        proposalStatus: latest?.publicationStatus || null,
      };
    });

    return NextResponse.json({ email: verifiedEmail, inquiries });
  } catch (error) {
    console.error("Tracking lookup failed", error);
    return NextResponse.json({ error: "Lookup is temporarily unavailable." }, { status: 503 });
  }
}

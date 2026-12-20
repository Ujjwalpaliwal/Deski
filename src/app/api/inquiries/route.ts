import { createHash, randomBytes } from "node:crypto";
import { encryptTrackingToken } from "@/lib/crypto";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { connectDb } from "@/lib/db";
import { Execution, Inquiry } from "@/lib/models";
import { processExecution } from "@/lib/ai/orchestrator";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const inquirySchema = z.object({
  projectDescription: z.string().trim().min(20).max(10000),
  clientName: z.string().trim().max(120).optional(),
  clientEmail: z.string().trim().email().optional().or(z.literal("")),
  companyName: z.string().trim().max(160).optional(),
  projectCategory: z.string().trim().max(100).optional(),
  budget: z.string().trim().max(100).optional(),
  expectedDeadline: z.string().trim().max(100).optional(),
  preferredTechnology: z.string().trim().max(200).optional(),
  referenceWebsites: z.string().trim().max(2000).optional(),
  additionalInfo: z.string().trim().max(5000).optional(),
});

export async function POST(request: Request) {
  try {
    if (!rateLimit(`inq:${clientIp(request)}`, 8, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many inquiries. Please wait and try again." }, { status: 429 });
    }
    const parsed = inquirySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Please check the inquiry fields.", details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }
    await connectDb();
    const token = randomBytes(32).toString("base64url");
    const fields = parsed.data;
    const inquiry = await Inquiry.create({
      ...fields,
      dataset: "production",
      source: "web",
      trackingTokenHash: createHash("sha256").update(token).digest("hex"),
      trackingTokenCipher: encryptTrackingToken(token),
      status: "submitted",
    });
    const execution = await Execution.create({
      inquiryId: inquiry._id,
      dataset: inquiry.dataset,
      executionStatus: "queued",
      idempotencyKey: `inquiry:${inquiry._id.toString()}`,
      stages: [{ name: "inquiry_received", status: "completed", completedAt: new Date() }],
    });
    const executionId = execution._id.toString();
    after(() => processExecution(executionId));
    const base = process.env.APP_URL || new URL(request.url).origin;
    return NextResponse.json({
      inquiryId: inquiry._id.toString(),
      executionId,
      trackingUrl: `${base}/track/${token}`,
      status: "submitted",
    }, { status: 201 });
  } catch (error) {
    console.error("Inquiry submission failed", error);
    return NextResponse.json({
      error: process.env.MONGODB_URI ? "Inquiry could not be saved." : "Database is not configured yet.",
    }, { status: 503 });
  }
}

import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { clientFromRequest, normalizeEmail } from "@/lib/client-auth";
import { connectDb } from "@/lib/db";
import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";

export const runtime = "nodejs";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = clientFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Sign in with your email and password first." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  await connectDb();
  const inquiry = await Inquiry.findById(id).select("clientEmail").lean() as { clientEmail?: string } | null;
  if (!inquiry) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!inquiry.clientEmail || normalizeEmail(inquiry.clientEmail) !== session.email) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  await Promise.all([
    Inquiry.deleteOne({ _id: id }),
    Execution.deleteMany({ inquiryId: id }),
    Proposal.deleteMany({ inquiryId: id }),
    AuditEvent.create({ actor: `client:${session.email}`, action: "client_delete_inquiry", target: id }),
  ]);

  return NextResponse.json({ ok: true, deletedId: id });
}

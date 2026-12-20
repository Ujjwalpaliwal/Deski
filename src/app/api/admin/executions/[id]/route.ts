import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { AuditEvent, Execution } from "@/lib/models";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const execution = await Execution.findById(id).lean();
  if (!execution) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ execution });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminFromRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const deleted = await Execution.findByIdAndDelete(id).lean();
  if (!deleted) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await AuditEvent.create({ actor: "admin", action: "delete_execution", target: id });
  return NextResponse.json({ ok: true, deletedId: id });
}

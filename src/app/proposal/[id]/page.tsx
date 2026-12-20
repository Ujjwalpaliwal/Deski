import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ADMIN_COOKIE, verifyAdminToken } from "@/lib/auth-token";
import { connectDb } from "@/lib/db";
import { Inquiry, Proposal } from "@/lib/models";
import { DeskiLogo } from "@/components/deski-logo";

export default async function ProposalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  if (!mongoose.Types.ObjectId.isValid(id)) notFound();
  await connectDb();
  const proposal = await Proposal.findById(id).lean() as { html?: string; publicationStatus?: string; inquiryId: mongoose.Types.ObjectId } | null;
  if (!proposal?.html) notFound();
  const jar = await cookies();
  const isAdmin = verifyAdminToken(jar.get(ADMIN_COOKIE)?.value);
  if (!isAdmin) {
    if (proposal.publicationStatus !== "published" || !token) notFound();
    const inquiry = await Inquiry.findById(proposal.inquiryId).select("trackingTokenHash").lean() as { trackingTokenHash: string } | null;
    if (!inquiry || inquiry.trackingTokenHash !== createHash("sha256").update(token).digest("hex")) notFound();
  }

  const backHref = token ? `/track/${token}` : "/admin/proposals";
  const pdfHref = `/api/proposals/${id}/pdf${token ? `?token=${token}` : ""}`;

  return (
    <main>
      <div className="doc-toolbar">
        <DeskiLogo href={backHref} compact />
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link className="button ghost" href={backHref}>← Back</Link>
          <a className="button" href={pdfHref}>Download PDF ↓</a>
        </div>
      </div>
      <div className="doc-frame">
        <iframe title="Proposal" srcDoc={proposal.html} />
      </div>
    </main>
  );
}

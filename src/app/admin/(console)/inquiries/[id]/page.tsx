"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui";

type Detail = {
  inquiry?: Record<string, unknown> & { status?: string };
  executions?: { _id: string; executionStatus?: string; type?: string; durationMs?: number }[];
  proposals?: { _id: string; version: number; publicationStatus?: string; structuredContent?: { projectTitle?: string } }[];
};

export default function InquiryDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function deleteInquiry() {
    if (!window.confirm("Delete this inquiry along with all its executions and proposals?")) return;
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/inquiries/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const d = await response.json().catch(() => ({}));
        setError(d.error || "Unable to delete inquiry.");
        return;
      }
      router.push("/admin/inquiries");
      router.refresh();
    } catch {
      setError("Network error while deleting inquiry.");
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    fetch(`/api/admin/inquiries/${id}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Not found.");
        setData(d);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load inquiry."));
  }, [id]);

  if (error) {
    return (
      <div className="card">
        <p className="form-error">{error}</p>
        <Link className="button ghost" href="/admin/inquiries">← Back to inquiries</Link>
      </div>
    );
  }
  if (!data?.inquiry) {
    return (
      <div className="card">
        <span className="skeleton" style={{ width: 220, height: 22, marginBottom: 12 }} />
        <br />
        <span className="skeleton" style={{ width: "100%", height: 110 }} />
      </div>
    );
  }
  const inquiry = data.inquiry;

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="Inquiry"
        title={String(inquiry.clientName || inquiry.companyName || "Inquiry")}
        description="The original brief and everything generated from it."
        actions={
          <>
            <Link className="button ghost" href="/admin/inquiries">← All inquiries</Link>
            <StatusPill value={inquiry.status} />
            <button className="button danger ghost" disabled={deleting} onClick={() => void deleteInquiry()}>
              {deleting ? "Deleting…" : "Delete inquiry"}
            </button>
          </>
        }
      />

      <div className="detail-grid">
        <section className="card">
          <p className="eyebrow">Original request</p>
          <p className="mt-3 whitespace-pre-wrap" style={{ lineHeight: 1.75 }}>{String(inquiry.projectDescription)}</p>
          <div className="divider" />
          <dl className="kv">
            <dt>Source</dt><dd>{String(inquiry.source || "web")}</dd>
            <dt>Budget</dt><dd>{String(inquiry.budget || "Not provided")}</dd>
            <dt>Deadline</dt><dd>{String(inquiry.expectedDeadline || "Not provided")}</dd>
            <dt>Category</dt><dd>{String(inquiry.projectCategory || "Not provided")}</dd>
            <dt>Email</dt><dd>{String(inquiry.clientEmail || "Not provided")}</dd>
            <dt>Company</dt><dd>{String(inquiry.companyName || "Not provided")}</dd>
          </dl>
        </section>

        <div>
          <section className="card">
            <p className="eyebrow">Executions</p>
            {data.executions?.length ? (
              <ul className="list-clean">
                {data.executions.map((item) => (
                  <li key={item._id}>
                    <Link href={`/admin/executions/${item._id}`}>#{item._id.slice(-6).toUpperCase()} ({item.type || "inquiry"}) ↗</Link>
                    <div className="mt-2" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <StatusPill value={item.executionStatus} />
                      {item.durationMs ? <span className="small muted">{Math.round(item.durationMs / 1000)}s</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 small muted">No executions recorded.</p>}
          </section>

          <section className="card">
            <p className="eyebrow">Proposals</p>
            {data.proposals?.length ? (
              <ul className="list-clean">
                {data.proposals.map((item) => (
                  <li key={item._id}>
                    <Link href={`/admin/proposals?focus=${item._id}`}>
                      v{item.version} · {item.structuredContent?.projectTitle || item._id.slice(-10)} ↗
                    </Link>
                    <div className="mt-2"><StatusPill value={item.publicationStatus} /></div>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No proposals yet" description="They appear once a run succeeds." />}
          </section>
        </div>
      </div>
    </div>
  );
}

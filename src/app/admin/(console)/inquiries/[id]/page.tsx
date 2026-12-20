"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui";

type Detail = {
  inquiry?: Record<string, unknown> & { status?: string };
  executions?: { _id: string; executionStatus?: string }[];
  proposals?: { _id: string; version: number; publicationStatus?: string }[];
};

export default function InquiryDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Detail | null>(null);

  useEffect(() => {
    fetch(`/api/admin/inquiries/${id}`).then((r) => r.json()).then(setData).catch(() => undefined);
  }, [id]);

  if (!data?.inquiry) return <div className="card">Loading inquiry…</div>;
  const inquiry = data.inquiry;

  return (
    <div>
      <PageHeader
        eyebrow="Inquiry"
        title={String(inquiry.clientName || inquiry.companyName || "Inquiry")}
        description="The original request and everything generated from it."
        actions={<StatusPill value={inquiry.status} />}
      />

      <div className="detail-grid">
        <section className="card">
          <p className="eyebrow">Original request</p>
          <p className="mt-3 whitespace-pre-wrap" style={{ lineHeight: 1.75 }}>{String(inquiry.projectDescription)}</p>
          <div className="divider" />
          <dl className="kv">
            <dt>Budget</dt><dd>{String(inquiry.budget || "Not provided")}</dd>
            <dt>Deadline</dt><dd>{String(inquiry.expectedDeadline || "Not provided")}</dd>
            <dt>Category</dt><dd>{String(inquiry.projectCategory || "Not provided")}</dd>
            <dt>Email</dt><dd>{String(inquiry.clientEmail || "Not provided")}</dd>
          </dl>
        </section>

        <div>
          <section className="card">
            <p className="eyebrow">Executions</p>
            {data.executions?.length ? (
              <ul className="list-clean">
                {data.executions.map((item) => (
                  <li key={item._id}>
                    <Link href={`/admin/executions/${item._id}`}>{item._id.slice(-10)} ↗</Link>
                    <div className="mt-2"><StatusPill value={item.executionStatus} /></div>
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
                    <Link href={`/admin/proposals?focus=${item._id}`}>v{item.version} · {item._id.slice(-10)} ↗</Link>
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

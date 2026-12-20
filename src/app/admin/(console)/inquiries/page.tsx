"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui";

type Row = {
  id: string;
  status: string;
  dataset: string;
  clientName?: string;
  companyName?: string;
  preview: string;
  createdAt: string;
};

export default function InquiriesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    setLoading(true);
    fetch(`/api/admin/inquiries?${params}`)
      .then((r) => r.json())
      .then((d) => setRows(d.inquiries || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [q, status]);

  return (
    <div>
      <PageHeader
        eyebrow="Inbox"
        title="Client requests"
        description="Every inquiry submitted through the public form, with its latest saved status."
      />

      <div className="toolbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, or request…" aria-label="Search inquiries" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {["submitted", "processing", "awaiting_review", "published", "accepted", "failed"].map((item) => (
            <option key={item} value={item}>{item.replaceAll("_", " ")}</option>
          ))}
        </select>
        <span className="pill soft">{rows.length} shown</span>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Client</th><th>Status</th><th>Dataset</th><th>Preview</th><th>Received</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><Link href={`/admin/inquiries/${row.id}`}>{row.clientName || row.companyName || row.id.slice(-6)}</Link></td>
                <td><StatusPill value={row.status} /></td>
                <td><span className="pill">{row.dataset}</span></td>
                <td className="small muted">{row.preview}</td>
                <td className="small muted">{row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-IN") : "—"}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={5}><EmptyState title="No inquiries found" description="Try a different search or status filter." /></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

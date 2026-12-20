"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui";

type Row = {
  id: string;
  status: string;
  dataset: string;
  clientName?: string;
  clientEmail?: string;
  companyName?: string;
  preview: string;
  createdAt: string;
};

export default function InquiriesPage() {
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (debouncedQ) params.set("q", debouncedQ);
    if (status) params.set("status", status);
    setLoading(true);
    fetch(`/api/admin/inquiries?${params}`, { signal: controller.signal })
      .then((r) => r.json())
      .then((d) => setRows(d.inquiries || []))
      .catch((err) => {
        if (err?.name !== "AbortError") setRows([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debouncedQ, status]);

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="Inbox"
        title="Client requests"
        description="Every brief submitted through the form or Telegram bot, with live saved status."
      />

      <div className="toolbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, or brief…" aria-label="Search inquiries" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {["submitted", "processing", "awaiting_review", "published", "accepted", "declined", "revision_requested", "failed"].map((item) => (
            <option key={item} value={item}>{item.replaceAll("_", " ")}</option>
          ))}
        </select>
        <span className="pill soft">{loading ? "Loading…" : `${rows.length} shown`}</span>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Client</th><th>Status</th><th>Preview</th><th>Received</th></tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && [1, 2, 3].map((n) => (
              <tr key={n}>
                <td><span className="skeleton" style={{ width: 120, height: 14 }} /></td>
                <td><span className="skeleton" style={{ width: 80, height: 22 }} /></td>
                <td><span className="skeleton" style={{ width: "80%", height: 14 }} /></td>
                <td><span className="skeleton" style={{ width: 70, height: 14 }} /></td>
              </tr>
            ))}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={`/admin/inquiries/${row.id}`}>
                    {row.clientName || row.companyName || row.clientEmail || `#${row.id.slice(-6).toUpperCase()}`}
                  </Link>
                  {row.clientEmail && row.clientName && (
                    <div className="small muted">{row.clientEmail}</div>
                  )}
                </td>
                <td><StatusPill value={row.status} /></td>
                <td className="small muted">{row.preview}</td>
                <td className="small muted" style={{ whiteSpace: "nowrap" }}>
                  {row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-IN") : "—"}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={4}><EmptyState title="No inquiries found" description="Try a different search or status filter." /></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui";

type Row = {
  id: string;
  executionStatus: string;
  type?: string;
  retryCount: number;
  modelName?: string;
  durationMs?: number;
  dataset: string;
  createdAt?: string;
};

export default function ExecutionsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/executions${status ? `?status=${status}` : ""}`, { signal });
      const data = await response.json().catch(() => ({}));
      if (!signal?.aborted) setRows(data.executions || []);
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setRows([]);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function processQueue() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/executions/process", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      setMessage(response.ok ? `Processed ${data.processed ?? 0} queued run(s).` : data.error || "Unable to process queue.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="Agent"
        title="Executions"
        description="Inspect each analysis run, its stages, token usage, and retry history."
        actions={
          <button className="button ghost" disabled={busy} onClick={() => void processQueue()}>
            {busy ? "Processing…" : "Process queued runs ↻"}
          </button>
        }
      />

      <div className="toolbar">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter executions">
          <option value="">All statuses</option>
          {["queued", "processing", "succeeded", "failed"].map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <span className="pill soft">{loading ? "Loading…" : `${rows.length} shown`}</span>
        {message && <span className="small muted">{message}</span>}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Run</th><th>Type</th><th>Status</th><th>Model</th><th>Retries</th><th>Duration</th></tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && [1, 2, 3].map((n) => (
              <tr key={n}>
                <td><span className="skeleton" style={{ width: 70, height: 14 }} /></td>
                <td><span className="skeleton" style={{ width: 60, height: 18 }} /></td>
                <td><span className="skeleton" style={{ width: 80, height: 22 }} /></td>
                <td><span className="skeleton" style={{ width: 120, height: 14 }} /></td>
                <td><span className="skeleton" style={{ width: 24, height: 14 }} /></td>
                <td><span className="skeleton" style={{ width: 40, height: 14 }} /></td>
              </tr>
            ))}
            {rows.map((row) => (
              <tr key={row.id}>
                <td><Link href={`/admin/executions/${row.id}`}>#{row.id.slice(-6).toUpperCase()}</Link></td>
                <td><span className="pill">{row.type || "inquiry"}</span></td>
                <td><StatusPill value={row.executionStatus} /></td>
                <td className="small muted">{row.modelName || "—"}</td>
                <td>{row.retryCount}</td>
                <td className="small muted">{row.durationMs ? `${Math.round(row.durationMs / 1000)}s` : "—"}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={6}><EmptyState title="No executions found" description="Queued runs will appear here after an inquiry is submitted." /></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

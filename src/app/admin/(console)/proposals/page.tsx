"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui";

type Row = {
  id: string;
  title?: string;
  publicationStatus: string;
  version: number;
  riskLevel?: string;
  createdAt?: string;
};

export default function ProposalsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingItem, setLoadingItem] = useState(false);
  const [html, setHtml] = useState("");
  const [edit, setEdit] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const openAbortRef = useRef<AbortController | null>(null);

  const loadList = useCallback(async (signal?: AbortSignal) => {
    setLoadingList(true);
    try {
      const url = `/api/admin/proposals${statusFilter ? `?status=${statusFilter}` : ""}`;
      const data = await fetch(url, { signal, cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
      if (!signal?.aborted) setRows(data.proposals || []);
      return (data.proposals || []) as Row[];
    } finally {
      if (!signal?.aborted) setLoadingList(false);
    }
  }, [statusFilter]);

  const open = useCallback(async (id: string) => {
    openAbortRef.current?.abort();
    const controller = new AbortController();
    openAbortRef.current = controller;
    setPreviewOpen(true);
    setLoadingItem(true);
    try {
      const response = await fetch(`/api/admin/proposals/${id}`, { signal: controller.signal, cache: "no-store" });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setIsError(true);
        setMessage(data.error || "Unable to load proposal.");
        return;
      }
      setSelected(data.proposal);
      setHtml(data.proposal?.html || "");
      setEdit(JSON.stringify(data.proposal?.structuredContent, null, 2));
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setIsError(true);
        setMessage("Unable to load proposal.");
      }
    } finally {
      if (!controller.signal.aborted) setLoadingItem(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const list = await loadList(controller.signal);
      if (controller.signal.aborted) return;
      const focus = new URLSearchParams(window.location.search).get("focus");
      if (focus && list.some((item) => item.id === focus)) await open(focus);
    })();
    return () => controller.abort();
  }, [loadList, open]);

  useEffect(() => () => openAbortRef.current?.abort(), []);

  async function act(path: "publish" | "reject") {
    if (!selected) return;
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      const response = await fetch(`/api/admin/proposals/${selected._id}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(path === "reject" ? { reason: note.trim() || undefined } : {}),
      });
      const payload = await response.json().catch(() => ({}));
      setIsError(!response.ok);
      setMessage(response.ok ? (path === "publish" ? "Proposal approved and published." : "Proposal rejected.") : payload.error || "Action failed.");
      if (response.ok && path === "reject") setNote("");
      await Promise.all([open(String(selected._id)), loadList()]);
    } finally {
      setBusy(false);
    }
  }

  async function askAi() {
    if (!selected) return;
    if (note.trim().length < 3) {
      setIsError(true);
      setMessage("Describe the changes you want the AI to make in the note box first.");
      return;
    }
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      const response = await fetch(`/api/admin/proposals/${selected._id}/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions: note }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setIsError(true);
        setMessage(payload.error || "Unable to start a revision.");
        return;
      }
      setMessage("Revision started. Checking progress automatically…");
      setNote("");
      const execId = payload.executionId as string | undefined;
      if (execId) {
        let attempts = 0;
        const poll = async () => {
          attempts += 1;
          try {
            const res = await fetch(`/api/admin/executions/${execId}`, { cache: "no-store" });
            const d = await res.json().catch(() => ({}));
            const execStatus = d.execution?.executionStatus;
            if (execStatus === "succeeded") {
              setIsError(false);
              setMessage("Revised proposal is ready!");
              await loadList();
              const nextId = d.execution?.finalProposalId;
              if (nextId) await open(String(nextId));
              return;
            }
            if (execStatus === "failed") {
              setIsError(true);
              setMessage("Revision failed. Check the execution log for details.");
              return;
            }
          } catch { /* retry softly */ }
          if (attempts < 15) setTimeout(() => void poll(), 3000);
        };
        setTimeout(() => void poll(), 3000);
      }
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!selected) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(edit);
    } catch {
      setIsError(true);
      setMessage("The proposal JSON is not valid.");
      return;
    }
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      const response = await fetch(`/api/admin/proposals/${selected._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ structuredContent: parsed }),
      });
      const payload = await response.json().catch(() => ({}));
      setIsError(!response.ok);
      setMessage(response.ok ? "Edits saved." : payload.error || "Unable to save edits.");
      if (response.ok && payload.html) setHtml(payload.html);
    } finally {
      setBusy(false);
    }
  }

  async function removeProposal(id: string) {
    if (!window.confirm("Delete this proposal permanently? This cannot be undone.")) return;
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      const response = await fetch(`/api/admin/proposals/${id}`, { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setIsError(true);
        setMessage(payload.error || "Unable to delete proposal.");
        return;
      }
      if (selected && String(selected._id) === id) {
        setSelected(null);
        setPreviewOpen(false);
        setHtml("");
        setEdit("");
      }
      setMessage("Proposal deleted.");
      await loadList();
    } finally {
      setBusy(false);
    }
  }

  const budget = selected?.estimatedBudget as { rangeMin?: number; rangeMax?: number; clientBudgetInr?: number | null } | undefined;
  const timeline = selected?.estimatedTimeline as { estimatedDurationDays?: number } | undefined;

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="Documents"
        title="Proposals"
        description="Browse proposals in one clean list. Click Preview to inspect, approve, or revise."
        actions={<span className="pill soft">{loadingList ? "Loading…" : `${rows.length} shown`}</span>}
      />

      {message && !previewOpen && <p className={`notice mb-4${isError ? " error-tone" : ""}`}>{message}</p>}

      <div className="toolbar">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter proposals by status">
          <option value="">All statuses</option>
          {["pending_review", "published", "rejected", "superseded", "draft"].map((item) => (
            <option key={item} value={item}>{item.replaceAll("_", " ")}</option>
          ))}
        </select>
        <button className="button ghost sm" onClick={() => void loadList()} disabled={loadingList}>
          Refresh ↻
        </button>
      </div>

      {/* Single-column list with explicit Preview button */}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Proposal</th>
              <th>Status</th>
              <th>Risk</th>
              <th>Created</th>
              <th style={{ textAlign: "right" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {loadingList && rows.length === 0 && [1, 2, 3].map((n) => (
              <tr key={n}>
                <td><span className="skeleton" style={{ width: 200, height: 14 }} /></td>
                <td><span className="skeleton" style={{ width: 84, height: 22 }} /></td>
                <td><span className="skeleton" style={{ width: 56, height: 20 }} /></td>
                <td><span className="skeleton" style={{ width: 76, height: 14 }} /></td>
                <td style={{ textAlign: "right" }}><span className="skeleton" style={{ width: 80, height: 30 }} /></td>
              </tr>
            ))}
            {rows.map((row) => (
              <tr
                key={row.id}
                className={selected && String(selected._id) === row.id && previewOpen ? "selected" : ""}
              >
                <td>
                  <strong>v{row.version}</strong>{" "}
                  <span style={{ color: "var(--ink)", fontWeight: 600 }}>{row.title || `#${row.id.slice(-6).toUpperCase()}`}</span>
                </td>
                <td><StatusPill value={row.publicationStatus} /></td>
                <td><span className="pill">{row.riskLevel || "not set"}</span></td>
                <td className="small muted" style={{ whiteSpace: "nowrap" }}>
                  {row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-IN") : "—"}
                </td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <button
                      type="button"
                      className="button ghost sm"
                      onClick={() => {
                        setMessage("");
                        setIsError(false);
                        setNote("");
                        setShowJson(false);
                        void open(row.id);
                      }}
                    >
                      Preview ↗
                    </button>
                    <button
                      type="button"
                      className="button danger ghost sm"
                      disabled={busy}
                      onClick={() => void removeProposal(row.id)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loadingList && rows.length === 0 && (
              <tr><td colSpan={5}><EmptyState title="No proposals yet" description="Generated proposals will appear here." /></td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Single-column Preview Panel / Modal */}
      {previewOpen && (
        <section className="card proposal-detail-panel fade-up" style={{ marginTop: 18 }}>
          <div className="page-head" style={{ marginBottom: 14 }}>
            <div>
              <p className="eyebrow">
                {selected ? `Proposal preview · v${String(selected.version || 1)}` : "Proposal preview"}
              </p>
              {budget?.rangeMin != null && (
                <p className="small muted mt-1">
                  ₹{budget.rangeMin.toLocaleString("en-IN")} – ₹{(budget.rangeMax ?? budget.rangeMin).toLocaleString("en-IN")}
                  {timeline?.estimatedDurationDays ? ` · ${timeline.estimatedDurationDays} days` : ""}
                  {budget.clientBudgetInr ? ` · Client budget ₹${budget.clientBudgetInr.toLocaleString("en-IN")}` : ""}
                </p>
              )}
            </div>
            <div className="page-actions">
              {selected && (
                <>
                  <button className="button sm" disabled={busy} onClick={() => void act("publish")}>Approve &amp; publish</button>
                  <button className="button danger ghost sm" disabled={busy} onClick={() => void act("reject")}>Reject</button>
                  <Link className="button ghost sm" href={`/proposal/${selected._id}`}>Full page ↗</Link>
                  <a className="button ghost sm" href={`/api/proposals/${selected._id}/pdf`}>PDF ↓</a>
                  <button className="button danger ghost sm" disabled={busy} onClick={() => void removeProposal(String(selected._id))}>Delete</button>
                </>
              )}
              <button
                type="button"
                className="button ghost sm"
                onClick={() => setPreviewOpen(false)}
              >
                Close ✕
              </button>
            </div>
          </div>

          {message && <p className={`notice mb-4${isError ? " error-tone" : ""}`}>{message}</p>}

          {loadingItem && !selected ? (
            <span className="skeleton" style={{ width: "100%", height: 340 }} />
          ) : selected ? (
            <div style={{ opacity: loadingItem ? 0.6 : 1, transition: "opacity .15s" }}>
              <iframe title="Proposal preview" className="proposal-preview proposal-preview-tall" srcDoc={html} />

              <div className="divider" />
              <p className="eyebrow">Ask AI to revise</p>
              <textarea
                className="mt-3"
                style={{ width: "100%" }}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-label="Changes for the AI or reason for rejection"
                placeholder="Describe changes (or a rejection reason), e.g. Keep within ₹10,000 and focus on core pages."
              />
              <div className="page-actions mt-3">
                <button className="button" disabled={busy} onClick={() => void askAi()}>Ask AI to revise</button>
                <button type="button" className="button ghost" onClick={() => setShowJson((v) => !v)}>
                  {showJson ? "Hide JSON editor" : "Edit structured JSON"}
                </button>
              </div>

              {showJson && (
                <div style={{ marginTop: 16 }}>
                  <p className="eyebrow">Structured content</p>
                  <textarea
                    className="mt-3 min-h-48"
                    style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12 }}
                    value={edit}
                    onChange={(e) => setEdit(e.target.value)}
                    aria-label="Proposal structured content"
                  />
                  <button className="button mt-3" disabled={busy} onClick={() => void save()}>Save edits</button>
                </div>
              )}
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}

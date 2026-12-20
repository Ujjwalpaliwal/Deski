"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui";

type Row = { id: string; title?: string; publicationStatus: string; version: number; riskLevel?: string };

export default function ProposalsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [html, setHtml] = useState("");
  const [edit, setEdit] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    const data = await fetch("/api/admin/proposals").then((r) => r.json()).catch(() => ({}));
    setRows(data.proposals || []);
    return (data.proposals || []) as Row[];
  }, []);

  const open = useCallback(async (id: string) => {
    const data = await fetch(`/api/admin/proposals/${id}`).then((r) => r.json());
    setSelected(data.proposal);
    setHtml(data.proposal?.html || "");
    setEdit(JSON.stringify(data.proposal?.structuredContent, null, 2));
  }, []);

  useEffect(() => {
    void (async () => {
      const list = await loadList();
      const focus = new URLSearchParams(window.location.search).get("focus");
      if (focus && list.some((item) => item.id === focus)) await open(focus);
    })();
  }, [loadList, open]);

  async function act(path: "publish" | "reject") {
    if (!selected) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/proposals/${selected._id}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(path === "reject" ? { reason: note.trim() || undefined } : {}),
      });
      const payload = await response.json().catch(() => ({}));
      setMessage(response.ok ? (path === "publish" ? "Proposal approved and published." : "Proposal rejected.") : payload.error || "Action failed.");
      if (response.ok && path === "reject") setNote("");
      await open(String(selected._id));
      await loadList();
    } finally {
      setBusy(false);
    }
  }

  async function askAi() {
    if (!selected) return;
    if (note.trim().length < 3) {
      setMessage("Describe the changes you want the AI to make in the note box first.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/proposals/${selected._id}/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions: note }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(payload.error || "Unable to start a revision.");
        return;
      }
      setMessage("Revision started. The AI is reworking the proposal. A new version will appear here shortly.");
      setNote("");
      const id = String(selected._id);
      setTimeout(() => {
        void loadList();
        void open(id);
      }, 10000);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!selected) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/proposals/${selected._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ structuredContent: JSON.parse(edit) }),
      });
      const payload = await response.json().catch(() => ({}));
      setMessage(response.ok ? "Edits saved." : payload.error || "Unable to save edits.");
      await open(String(selected._id));
    } catch {
      setMessage("The proposal JSON is not valid.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Documents"
        title="Proposals"
        description="Review, approve, edit, or ask the AI to revise generated proposals."
        actions={<span className="pill soft">{rows.length} total</span>}
      />

      <div className="detail-grid">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Proposal</th><th>Status</th><th>Risk</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className={`clickable${selected && String(selected._id) === row.id ? " selected" : ""}`}
                  onClick={() => { setMessage(""); setNote(""); void open(row.id); }}
                >
                  <td><strong>v{row.version}</strong> <span className="muted small">{row.title || row.id.slice(-6)}</span></td>
                  <td><StatusPill value={row.publicationStatus} /></td>
                  <td><span className="pill">{row.riskLevel || "not set"}</span></td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={3}><EmptyState title="No proposals yet" description="Published or escalated proposals will appear here." /></td></tr>
              )}
            </tbody>
          </table>
        </div>

        {selected ? (
          <section className="card">
            <div className="page-actions mb-4">
              <button className="button" disabled={busy} onClick={() => void act("publish")}>Approve & publish</button>
              <button className="button danger ghost" disabled={busy} onClick={() => void act("reject")}>Reject</button>
              <Link className="button ghost" href={`/proposal/${selected._id}`}>Open preview ↗</Link>
            </div>
            {message && <p className="notice mb-4">{message}</p>}
            <p className="eyebrow">Document preview</p>
            <iframe title="Proposal preview" className="proposal-preview mt-3" srcDoc={html} />
            <div className="divider" />
            <p className="eyebrow">Suggest changes to the AI</p>
            <textarea
              className="mt-3"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Changes for the AI or reason for rejection"
              placeholder="Describe the changes you want the AI to make, for example: Add a payment gateway and an admin report page. Or write a reason before rejecting."
            />
            <div className="page-actions mt-3">
              <button className="button" disabled={busy} onClick={() => void askAi()}>Ask AI to revise</button>
              <span className="small muted">The AI rewrites the proposal, re-checks the rules, and creates a new version.</span>
            </div>
            <div className="divider" />
            <p className="eyebrow">Structured content</p>
            <textarea className="mt-3 min-h-48" value={edit} onChange={(e) => setEdit(e.target.value)} aria-label="Proposal structured content" />
            <button className="button mt-3" disabled={busy} onClick={() => void save()}>Save edits</button>
          </section>
        ) : (
          <section className="card">
            <EmptyState title="Select a proposal" description="Choose a row to preview and manage it here." />
          </section>
        )}
      </div>
    </div>
  );
}

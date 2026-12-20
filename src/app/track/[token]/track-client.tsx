"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";
import { StatusPill } from "@/components/ui";

type TrackData = {
  status: string;
  executionStatus: string;
  proposal: { id: string; title?: string; rangeMin?: number; rangeMax?: number; durationDays?: number } | null;
  clientResponse: string | null;
  error?: string;
};

const steps = [
  { key: "submitted", label: "Inquiry received" },
  { key: "processing", label: "AI processing" },
  { key: "generated", label: "Proposal generated" },
  { key: "awaiting_review", label: "Admin review" },
  { key: "published", label: "Proposal published" },
  { key: "response", label: "Client response" },
];

const TERMINAL = new Set(["accepted", "declined", "failed"]);

function activeKeys(data: TrackData | null): string[] {
  if (!data) return [];
  const keys = ["submitted"];
  if (["processing", "queued"].includes(data.executionStatus) || ["processing", "published", "awaiting_review", "accepted", "declined", "revision_requested"].includes(data.status)) {
    keys.push("processing");
  }
  if (["succeeded"].includes(data.executionStatus) || ["awaiting_review", "published", "accepted", "declined", "revision_requested"].includes(data.status)) {
    keys.push("generated");
  }
  if (data.status === "awaiting_review") keys.push("awaiting_review");
  if (["published", "accepted", "declined", "revision_requested"].includes(data.status)) keys.push("published");
  if (data.clientResponse) keys.push("response");
  if (data.status === "failed") keys.push("processing");
  return keys;
}

export default function TrackClient({ token }: { token: string }) {
  const [data, setData] = useState<TrackData | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [copied, setCopied] = useState(false);
  const status = data?.status;

  useEffect(() => {
    if (status && TERMINAL.has(status)) return;
    let live = true;
    const load = () =>
      fetch(`/api/track/${token}`, { cache: "no-store" })
        .then((response) => response.json())
        .then((payload) => {
          if (!live) return;
          if (payload.error) setError(payload.error);
          else {
            setError("");
            setData(payload);
          }
        })
        .catch(() => {
          if (live) setError("Tracking is temporarily unavailable.");
        });
    void load();
    const id = setInterval(load, 4000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [token, status]);

  const keys = activeKeys(data);

  async function respond(action: "accepted" | "declined" | "revision_requested") {
    if (!data?.proposal?.id) return;
    if (action === "revision_requested" && message.trim().length < 3) {
      setError("Add a short note to tell the AI what to change.");
      return;
    }
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/proposals/${data.proposal.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action, message }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        setData({ ...data, status: payload.status, clientResponse: action });
        setMessage("");
        setFeedback(
          action === "accepted"
            ? "Proposal accepted! We’ll follow up shortly."
            : action === "declined"
              ? "Your response has been recorded."
              : "Revision sent to the AI. This page will update automatically.",
        );
      } else {
        setError(payload.error || "Unable to record your response.");
      }
    } catch {
      setError("Unable to reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copyTrackingUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Copy was blocked. Copy the URL from your address bar.");
    }
  }

  const canRespond =
    data?.status === "published" &&
    (!data.clientResponse || data.clientResponse === "revision_requested");
  const revising = data?.status === "processing";

  return (
    <main className="form-shell tracking-page">
      <aside className="form-aside">
        <div className="aside-brand"><DeskiLogo /></div>
        <p className="aside-label">Request status</p>
        <div className="aside-item"><strong>Private tracking</strong><p>This link shows live saved updates for your brief.</p></div>
        <div className="aside-item"><strong>Other proposals?</strong><p><Link href="/track">Find all your proposals by email →</Link></p></div>
        <p className="aside-foot">deski · <a href="mailto:ujjwalpaliwal35@gmail.com">ujjwalpaliwal35@gmail.com</a></p>
      </aside>
      <section className="form-main">
        <Link className="back" href="/">← Back home</Link>
        <p className="eyebrow">Private inquiry tracking</p>
        {error && !data ? (
          <>
            <h1>{error}</h1>
            <p className="intro">Check that you used the complete link from your confirmation.</p>
            <Link className="button ghost" href="/track" style={{ alignSelf: "flex-start" }}>Look up by email →</Link>
          </>
        ) : (
          <>
            {revising && (
              <p className="notice" style={{ marginTop: 16 }}>
                The AI is working on this request. This page updates automatically.
              </p>
            )}
            {feedback && <p className="notice" style={{ marginTop: 16 }}>{feedback}</p>}
            {error && <p className="form-error" style={{ marginTop: 16 }}>{error}</p>}

            <div className="page-head" style={{ marginBottom: 0, marginTop: 6 }}>
              <div>
                <h1 style={{ textTransform: data && data.status !== "failed" ? "capitalize" : "none" }}>
                  {data?.status === "failed"
                    ? "Processing could not be completed."
                    : data
                      ? data.status.replaceAll("_", " ")
                      : "Loading your inquiry…"}
                </h1>
                <p className="intro" style={{ marginBottom: 0 }}>Every update below is saved on the server, so you can return to this link anytime.</p>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {data && <StatusPill value={data.status} />}
                <button type="button" className="button ghost" style={{ padding: "8px 12px", fontSize: 12 }} onClick={() => void copyTrackingUrl()}>
                  {copied ? "Copied ✓" : "Copy link"}
                </button>
              </div>
            </div>

            <div className="status-list tracking-status">
              {steps.map((step, index) => (
                <div key={step.key} className={`status ${keys.includes(step.key) ? "active" : ""}`}>
                  <b>{String(index + 1).padStart(2, "0")}</b>
                  <span>{step.label}</span>
                  <i>{keys.includes(step.key) ? "Recorded" : "Pending"}</i>
                </div>
              ))}
            </div>

            {data?.proposal && (
              <section className="card mt-8 fade-up">
                <p className="eyebrow">Published proposal</p>
                <h2 style={{ fontSize: 22, letterSpacing: "-0.03em", margin: "8px 0 10px", color: "var(--ink)" }}>
                  {data.proposal.title}
                </h2>
                <div className="preview-grid" style={{ margin: "14px 0 18px" }}>
                  {data.proposal.rangeMin != null && (
                    <div className="preview-stat">
                      <b>₹{data.proposal.rangeMin.toLocaleString("en-IN")} – ₹{data.proposal.rangeMax?.toLocaleString("en-IN")}</b>
                      <span>Indicative range</span>
                    </div>
                  )}
                  {data.proposal.durationDays != null && (
                    <div className="preview-stat">
                      <b>{data.proposal.durationDays} days</b>
                      <span>Estimated duration</span>
                    </div>
                  )}
                </div>
                <div className="page-actions">
                  <a className="button" href={`/proposal/${data.proposal.id}?token=${token}`}>View proposal ↗</a>
                  <a className="button ghost" href={`/api/proposals/${data.proposal.id}/pdf?token=${token}`}>Download PDF</a>
                </div>
                {canRespond && (
                  <div className="mt-6">
                    <textarea
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      placeholder="Add a note. To revise, tell the AI what to change."
                      style={{ width: "100%" }}
                    />
                    <div className="page-actions mt-3">
                      <button className="button" disabled={busy} onClick={() => void respond("accepted")}>
                        {busy ? "Saving…" : "Accept"}
                      </button>
                      <button className="button ghost" disabled={busy} onClick={() => void respond("revision_requested")}>
                        Request AI changes
                      </button>
                      <button className="button ghost" disabled={busy} onClick={() => void respond("declined")}>
                        Decline
                      </button>
                    </div>
                  </div>
                )}
                {data.clientResponse === "revision_requested" && data.status !== "published" && (
                  <p className="email-note">Your change request was sent to the AI.</p>
                )}
                {data.clientResponse === "revision_requested" && data.status === "published" && (
                  <p className="email-note">A revised proposal is ready. You can accept it, or request more changes.</p>
                )}
              </section>
            )}
          </>
        )}
      </section>
    </main>
  );
}

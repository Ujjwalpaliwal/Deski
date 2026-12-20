"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";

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

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(`/api/track/${token}`, { cache: "no-store" })
        .then((response) => response.json())
        .then((payload) => {
          if (!live) return;
          if (payload.error) setError(payload.error);
          else setData(payload);
        })
        .catch(() => setError("Tracking is temporarily unavailable."));
    void load();
    const id = setInterval(load, 4000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [token]);

  const keys = activeKeys(data);

  async function respond(action: "accepted" | "declined" | "revision_requested") {
    if (!data?.proposal?.id) return;
    if (action === "revision_requested" && message.trim().length < 3) {
      setError("Add a short note to tell the AI what to change.");
      return;
    }
    setError("");
    const response = await fetch(`/api/proposals/${data.proposal.id}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, action, message }),
    });
    const payload = await response.json();
    if (response.ok) setData({ ...data, status: payload.status, clientResponse: action });
    else setError(payload.error || "Unable to record your response.");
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
        <div className="aside-item"><strong>Private tracking</strong><p>This link shows saved updates for your inquiry.</p></div>
        <div className="aside-item"><strong>Other proposals?</strong><p><Link href="/track">Find all your proposals by email →</Link></p></div>
        <p className="aside-foot">Deski · Clear plans start here.</p>
      </aside>
      <section className="form-main">
      <p className="eyebrow">PRIVATE INQUIRY TRACKING</p>
      {error ? <h1>{error}</h1> : (
        <>
          {revising && (
            <p className="notice" style={{ marginTop: 16 }}>
              The AI is working on this request. This page updates automatically. If you asked for changes, a new proposal version will appear here after review.
            </p>
          )}
          <div className="page-head" style={{ marginBottom: 0 }}>
            <div>
              <h1>
                {data?.status === "failed"
                  ? "Processing could not be completed."
                  : data
                    ? data.status.replaceAll("_", " ")
                    : "Loading your inquiry…"}
              </h1>
              <p className="intro" style={{ marginBottom: 0 }}>Every update below is saved by the backend, so you can return to this private link at any time.</p>
            </div>
            {data && <span className="status-pill" data-tone={data.status === "failed" ? "danger" : "success"}>{data.status.replaceAll("_", " ")}</span>}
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
            <section className="card mt-8">
              <p className="eyebrow">PUBLISHED PROPOSAL</p>
              <h2 className="text-2xl mt-3 mb-3">{data.proposal.title}</h2>
              {data.proposal.rangeMin != null && (
                <p>Indicative range: ₹{data.proposal.rangeMin.toLocaleString("en-IN")} – ₹{data.proposal.rangeMax?.toLocaleString("en-IN")}</p>
              )}
              {data.proposal.durationDays != null && <p>Estimated duration: {data.proposal.durationDays} days</p>}
              <div className="mt-4 flex gap-3 flex-wrap">
                <a className="button" href={`/proposal/${data.proposal.id}?token=${token}`}>View proposal ↗</a>
                <a className="button ghost" href={`/api/proposals/${data.proposal.id}/pdf?token=${token}`}>Download PDF</a>
              </div>
              {canRespond && (
                <div className="mt-6">
                  <textarea
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Add a note. For change requests, tell the AI what to change."
                  />
                  <div className="mt-3 flex gap-3 flex-wrap">
                    <button className="button" onClick={() => void respond("accepted")}>Accept</button>
                    <button className="button ghost" onClick={() => void respond("revision_requested")}>Request changes from AI</button>
                    <button className="button ghost" onClick={() => void respond("declined")}>Decline</button>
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

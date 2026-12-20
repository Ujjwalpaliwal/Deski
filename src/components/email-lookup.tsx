"use client";

import { useState } from "react";
import { StatusPill } from "@/components/ui";

type LookupRow = {
  id: string;
  status: string;
  createdAt: string;
  title: string;
  preview: string;
  trackingUrl: string | null;
  proposalId: string | null;
  proposalStatus: string | null;
};

export default function EmailLookup() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [rows, setRows] = useState<LookupRow[]>([]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSearched(false);
    try {
      const response = await fetch("/api/track/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to look up proposals.");
      setRows(data.inquiries || []);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to look up proposals.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lookup-wrap">
      <form className="lookup-form" onSubmit={submit}>
        <input
          type="email"
          required
          autoComplete="email"
          aria-label="Email address used in your inquiry"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Looking up…" : "Find my proposals"}
        </button>
      </form>
      <p className="email-note">
        Use the same email you entered with each inquiry. This shows only proposals submitted with that email.
      </p>
      {error && <p className="form-error" style={{ marginTop: 12 }}>{error}</p>}
      {searched && rows.length === 0 && !error && (
        <p className="email-note" style={{ marginTop: 14 }}>
          No proposals found for this email. Check the spelling or use the private tracking link from your confirmation.
        </p>
      )}
      {rows.length > 0 && (
        <div className="lookup-results">
          {rows.map((row) => (
            <article className="lookup-row" key={row.id}>
              <div className="lookup-row-top">
                <h4>{row.title}</h4>
                <StatusPill value={row.status} />
              </div>
              <p>{row.preview}{row.preview.length >= 140 ? "…" : ""}</p>
              <div className="lookup-row-foot">
                <span className="small muted">
                  {row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""}
                </span>
                {row.trackingUrl ? (
                  <a className="button ghost" href={row.trackingUrl}>Open tracking ↗</a>
                ) : (
                  <span className="small muted">Use the tracking link from your original confirmation.</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

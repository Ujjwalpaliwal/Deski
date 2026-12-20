"use client";

import { useEffect, useState } from "react";
import { StatusPill } from "@/components/ui";

type LookupRow = {
  id: string;
  refCode?: string;
  status: string;
  createdAt: string;
  title: string;
  preview: string;
  trackingUrl: string | null;
  proposalId: string | null;
  proposalStatus: string | null;
};

export default function EmailLookup() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [searched, setSearched] = useState(false);
  const [rows, setRows] = useState<LookupRow[]>([]);

  async function fetchProposals(creds?: { email: string; password: string }) {
    const response = await fetch("/api/track/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(creds || {}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Unable to load proposals.");
    setSessionEmail(data.email || null);
    setRows(data.inquiries || []);
    setSearched(true);
  }

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/client/auth", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (data.authenticated && data.email) {
          setSessionEmail(data.email);
          await fetchProposals();
        }
      } catch {
        /* show login form */
      }
    })();
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "signup") {
        const res = await fetch("/api/client/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "signup", email, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Unable to create account.");
        setNotice("Account created! Short-lived 30-min session started.");
      }
      await fetchProposals({ email, password });
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/client/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setSessionEmail(null);
    setRows([]);
    setSearched(false);
    setNotice("Signed out.");
  }

  async function deleteRecord(id: string) {
    if (!window.confirm("Delete this brief and its proposals permanently?")) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/client/inquiries/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to delete.");
      setRows((cur) => cur.filter((item) => item.id !== id));
      setNotice("Deleted from records.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete.");
    } finally {
      setBusy(false);
    }
  }

  if (sessionEmail) {
    return (
      <div className="lookup-wrap">
        <div className="lookup-row-top" style={{ marginBottom: 14 }}>
          <span className="small muted">
            Signed in as <strong style={{ color: "var(--ink)" }}>{sessionEmail}</strong> · 30m session
          </span>
          <button type="button" className="button ghost sm" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
        {notice && <p className="notice" style={{ marginBottom: 12 }}>{notice}</p>}
        {error && <p className="form-error">{error}</p>}
        {searched && rows.length === 0 && (
          <p className="email-note">No proposals yet under this account.</p>
        )}
        {rows.length > 0 && (
          <div className="lookup-results">
            {rows.map((row) => (
              <article className="lookup-row" key={row.id}>
                <div className="lookup-row-top">
                  <h4>
                    {row.title}{" "}
                    <span className="small muted">{row.refCode || `#${row.id.slice(-6).toUpperCase()}`}</span>
                  </h4>
                  <StatusPill value={row.status} />
                </div>
                <p>{row.preview}{row.preview.length >= 140 ? "…" : ""}</p>
                <div className="lookup-row-foot">
                  <span className="small muted">
                    {row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""}
                  </span>
                  <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                    {row.trackingUrl && (
                      <a className="button ghost sm" href={row.trackingUrl}>Open ↗</a>
                    )}
                    <button
                      type="button"
                      className="button danger ghost sm"
                      disabled={busy}
                      onClick={() => void deleteRecord(row.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="lookup-wrap">
      <div className="settings-tabs" style={{ marginBottom: 14 }} role="tablist">
        <button type="button" className={`settings-tab${mode === "login" ? " active" : ""}`} onClick={() => setMode("login")}>
          Sign in
        </button>
        <button type="button" className={`settings-tab${mode === "signup" ? " active" : ""}`} onClick={() => setMode("signup")}>
          Create account
        </button>
      </div>

      <form className="lookup-form-stack" onSubmit={submit}>
        <input
          type="email"
          required
          autoComplete="email"
          aria-label="Email address"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <input
          type="password"
          required
          minLength={6}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          aria-label="Password"
          placeholder="Password (min 6 characters)"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Verifying…" : mode === "signup" ? "Create account & view proposals" : "Sign in to view proposals"}
        </button>
      </form>
      <p className="email-note">
        Protected with a short-lived 30-minute session. You can delete your proposals anytime after signing in.
      </p>
      {notice && <p className="notice" style={{ marginTop: 12 }}>{notice}</p>}
      {error && <p className="form-error" style={{ marginTop: 12 }}>{error}</p>}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Fields = {
  projectDescription: string;
  projectCategory: string;
  budget: string;
  expectedDeadline: string;
  clientName: string;
  clientEmail: string;
  clientPassword: string;
};

type TrackingState = {
  trackingUrl: string;
  token: string;
  refCode?: string;
  status: string;
  executionStatus: string;
};

const empty: Fields = {
  projectDescription: "",
  projectCategory: "",
  budget: "",
  expectedDeadline: "",
  clientName: "",
  clientEmail: "",
  clientPassword: "",
};

const starterPrompts = [
  { label: "Portfolio site", category: "Website", text: "I need a clean, mobile-friendly portfolio website with Home, Work, About, and a Contact form." },
  { label: "Clinic booking", category: "Web application", text: "We need a booking website for our clinic with appointment slots, WhatsApp reminders, and a simple admin calendar." },
  { label: "Online store", category: "E-commerce", text: "I want a simple e-commerce store with product pages, cart, UPI/Razorpay checkout, and order management." },
  { label: "Admin dashboard", category: "Web application", text: "We need a lightweight admin dashboard to manage leads, update statuses, and export reports." },
];

const TERMINAL = new Set(["published", "accepted", "declined", "failed"]);

export default function BriefComposer() {
  const [fields, setFields] = useState<Fields>(empty);
  const [showDetails, setShowDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [tracking, setTracking] = useState<TrackingState | null>(null);
  const [copied, setCopied] = useState(false);

  const token = tracking?.token;
  const status = tracking?.status;

  function update(key: keyof Fields, value: string) {
    setFields((cur) => ({ ...cur, [key]: value }));
  }

  useEffect(() => {
    if (!token) return;
    if (status && TERMINAL.has(status)) return;
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/track/${token}`, { cache: "no-store" });
        const data = await res.json();
        if (alive && res.ok) {
          setTracking((cur) =>
            cur ? { ...cur, status: data.status, executionStatus: data.executionStatus } : cur,
          );
        }
      } catch {
        /* keep last saved state */
      }
    };
    void poll();
    const id = setInterval(poll, 3500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [token, status]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (fields.projectDescription.trim().length < 20) {
      setError("Write at least 20 characters so we can prepare a useful proposal.");
      return;
    }
    if (!fields.clientEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.clientEmail.trim())) {
      setError("Please enter a valid email address so you can track your proposal.");
      return;
    }
    if (fields.clientPassword.length < 6) {
      setError("Create or enter a password (min 6 characters) to protect your tracking.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to send your brief.");
      const nextToken = String(data.trackingUrl).split("/track/").pop() || "";
      setTracking({
        trackingUrl: data.trackingUrl,
        token: nextToken,
        refCode: data.refCode || (data.inquiryId ? `#${String(data.inquiryId).slice(-6).toUpperCase()}` : undefined),
        status: data.status,
        executionStatus: "queued",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to send your brief.");
    } finally {
      setSubmitting(false);
    }
  }

  async function copyLink() {
    if (!tracking) return;
    try {
      await navigator.clipboard.writeText(tracking.trackingUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Copy was blocked. Select the link above and copy manually.");
    }
  }

  if (tracking) {
    const generated =
      tracking.executionStatus === "succeeded" ||
      ["awaiting_review", "published", "accepted", "declined", "revision_requested"].includes(tracking.status);
    const failed = tracking.executionStatus === "failed" || tracking.status === "failed";
    const step = generated ? 3 : tracking.executionStatus === "processing" ? 2 : 1;

    return (
      <section className="chat-result wizard-step-enter" aria-live="polite">
        <div className="chat-result-head">
          <div className="success-mark" style={{ width: 42, height: 42, borderRadius: 13 }}>
            <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: 20, height: 20 }}>
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </div>
          <div>
            <h2>
              {tracking.status === "published" ? "Proposal ready!" : failed ? "Needs a quick retry." : "Drafting your proposal…"}
              {tracking.refCode && <span className="pill soft" style={{ marginLeft: 8, verticalAlign: "middle" }}>{tracking.refCode}</span>}
            </h2>
            <p className="small muted" style={{ margin: 0 }}>
              {generated && tracking.status === "awaiting_review"
                ? "Waiting for review. Your link updates automatically."
                : "Protected by your email & password. Follow progress below."}
            </p>
          </div>
        </div>

        <div className="copy-row" style={{ marginTop: 18 }}>
          <input
            aria-label="Private tracking link"
            readOnly
            value={tracking.trackingUrl}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button type="button" onClick={() => void copyLink()}>{copied ? "Copied ✓" : "Copy"}</button>
        </div>

        <div className="processing-steps" style={{ marginTop: 16 }}>
          {["Brief received", "AI analysis & pricing", "Proposal ready"].map((label, idx) => {
            const done = idx === 0 || (idx === 1 && step >= 2) || (idx === 2 && generated);
            const current = !failed && !done && idx + 1 === step;
            return (
              <div key={label} className={`processing-step${done ? " complete" : ""}${current ? " current" : ""}`}>
                <span className={current ? "step-loader" : "step-check"}>{done ? "✓" : ""}</span>
                <span>{label}</span>
              </div>
            );
          })}
        </div>

        {failed && <p className="form-error" style={{ marginTop: 14, marginBottom: 0 }}>Processing paused — your brief is saved and the team has been notified.</p>}

        <div className="success-actions" style={{ marginTop: 18 }}>
          <Link className="button" href={`/track/${tracking.token}`}>Open tracking ↗</Link>
          <button type="button" className="button ghost" onClick={() => { setTracking(null); setFields(empty); setShowDetails(false); }}>
            New brief
          </button>
        </div>
      </section>
    );
  }

  return (
    <form className="chat-composer-wrap" onSubmit={submit}>
      <div className={`chat-composer${submitting ? " is-busy" : ""}`}>
        <textarea
          className="chat-input"
          name="projectDescription"
          aria-label="Describe your project"
          placeholder="Tell us what you want to build…"
          value={fields.projectDescription}
          onChange={(e) => { update("projectDescription", e.target.value); if (error) setError(""); }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={3}
          minLength={20}
          maxLength={10000}
          required
        />

        <div className="chat-auth-row">
          <input
            className="chat-email-input"
            type="email"
            name="clientEmail"
            required
            autoComplete="email"
            value={fields.clientEmail}
            onChange={(e) => { update("clientEmail", e.target.value); if (error) setError(""); }}
            placeholder="Your email (required)"
            aria-label="Your email address"
          />
          <input
            className="chat-email-input"
            type="password"
            name="clientPassword"
            required
            minLength={6}
            autoComplete="new-password"
            value={fields.clientPassword}
            onChange={(e) => { update("clientPassword", e.target.value); if (error) setError(""); }}
            placeholder="Set tracking password (6+ chars)"
            aria-label="Password to protect proposal tracking"
          />
        </div>

        {showDetails && (
          <div className="chat-details wizard-step-enter">
            <input
              value={fields.budget}
              onChange={(e) => update("budget", e.target.value)}
              placeholder="Budget in ₹ (optional)"
              aria-label="Budget in rupees"
            />
            <input
              value={fields.expectedDeadline}
              onChange={(e) => update("expectedDeadline", e.target.value)}
              placeholder="Timeline (e.g. 2 weeks)"
              aria-label="Target timeline"
            />
            <input
              value={fields.clientName}
              onChange={(e) => update("clientName", e.target.value)}
              placeholder="Your name (optional)"
              aria-label="Your name"
              style={{ gridColumn: "1 / -1" }}
            />
          </div>
        )}

        <div className="chat-bar">
          <button
            type="button"
            className={`chat-toggle${showDetails ? " active" : ""}`}
            onClick={() => setShowDetails((v) => !v)}
          >
            {showDetails ? "− Fewer details" : "+ Budget, timeline & name"}
          </button>

          <button
            type="submit"
            className="chat-send"
            disabled={submitting}
            aria-label="Send brief and get proposal"
          >
            {submitting ? <span className="step-loader" style={{ borderColor: "rgba(255,255,255,.35)", borderTopColor: "#fff" }} /> : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5" />
                <path d="m5 12 7-7 7 7" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {error && <p className="form-error" style={{ marginTop: 12, marginBottom: 0 }}>{error}</p>}

      <div className="chat-chips" role="group" aria-label="Example briefs">
        {starterPrompts.map((p) => (
          <button
            key={p.label}
            type="button"
            className="choice-chip warm-chip"
            onClick={() => {
              setFields((cur) => ({ ...cur, projectCategory: p.category, projectDescription: p.text }));
              setError("");
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
    </form>
  );
}

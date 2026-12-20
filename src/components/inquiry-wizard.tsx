"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type InquiryFields = {
  projectDescription: string;
  projectCategory: string;
  preferredTechnology: string;
  referenceWebsites: string;
  additionalInfo: string;
  budget: string;
  expectedDeadline: string;
  clientName: string;
  clientEmail: string;
  clientPassword: string;
  companyName: string;
};

type TrackingState = {
  trackingUrl: string;
  token: string;
  status: string;
  executionStatus: string;
};

const emptyFields: InquiryFields = {
  projectDescription: "",
  projectCategory: "",
  preferredTechnology: "",
  referenceWebsites: "",
  additionalInfo: "",
  budget: "",
  expectedDeadline: "",
  clientName: "",
  clientEmail: "",
  clientPassword: "",
  companyName: "",
};

const quickCategories = ["Website", "Web application", "E-commerce", "Integration", "Other"];

const TERMINAL_STATUSES = new Set(["published", "accepted", "declined", "failed"]);

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field-label">
      {label}
      {hint && <span className="field-hint">{hint}</span>}
      {children}
    </label>
  );
}

export default function InquiryWizard() {
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState(emptyFields);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [tracking, setTracking] = useState<TrackingState | null>(null);
  const [copied, setCopied] = useState(false);
  const trackingToken = tracking?.token;
  const trackingStatus = tracking?.status;

  function update(name: keyof InquiryFields, value: string) {
    setFields((current) => ({ ...current, [name]: value }));
  }

  useEffect(() => {
    if (!trackingToken) return;
    if (trackingStatus && TERMINAL_STATUSES.has(trackingStatus)) return;
    let alive = true;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/track/${trackingToken}`, { cache: "no-store" });
        const data = await response.json();
        if (alive && response.ok) {
          setTracking((current) =>
            current ? { ...current, status: data.status, executionStatus: data.executionStatus } : current,
          );
        }
      } catch {
        /* Keep the last persisted status visible during a brief network interruption. */
      }
    };
    void refresh();
    const timer = setInterval(refresh, 3500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [trackingToken, trackingStatus]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to submit the inquiry.");
      const token = String(data.trackingUrl).split("/track/").pop() || "";
      setTracking({ trackingUrl: data.trackingUrl, token, status: data.status, executionStatus: "queued" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit the inquiry.");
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
      setError("Copy was blocked by the browser. Select the link and copy it manually.");
    }
  }

  function resetWizard() {
    setFields(emptyFields);
    setStep(0);
    setTracking(null);
    setError("");
    setCopied(false);
  }

  const descLen = fields.projectDescription.trim().length;
  const steps = ["Brief received", "AI analysis & rules", "Proposal ready"];
  const generated =
    tracking?.executionStatus === "succeeded" ||
    ["awaiting_review", "published", "accepted", "declined", "revision_requested"].includes(tracking?.status || "");
  const failed = tracking?.executionStatus === "failed" || tracking?.status === "failed";
  const currentStep = generated ? 3 : tracking?.executionStatus === "processing" ? 2 : 1;

  if (submitting) {
    return (
      <div className="success-wrap wizard-step-enter" role="status" aria-live="polite">
        <div className="loading-row"><span className="step-loader" />Sending your brief…</div>
        <p className="form-copy" style={{ marginTop: 12 }}>
          Saving your project securely and queuing the AI proposal agent.
        </p>
      </div>
    );
  }

  if (tracking) {
    return (
      <section className="success-wrap wizard-step-enter" aria-live="polite">
        <div className="success-mark">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        </div>
        <p className="eyebrow" style={{ marginTop: 20 }}>Brief received</p>
        <h2 className="success-title">We’re drafting your proposal.</h2>
        <p className="success-copy">
          Keep your private link below to view live progress, download the PDF once ready, or request changes.
        </p>
        <div className="copy-row">
          <input
            aria-label="Private tracking link"
            readOnly
            value={tracking.trackingUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button type="button" onClick={() => void copyLink()}>{copied ? "Copied ✓" : "Copy"}</button>
        </div>
        <div className="success-actions">
          <Link className="button" href={`/track/${tracking.token}`}>
            Track live status <span aria-hidden="true">↗</span>
          </Link>
          <button type="button" className="button ghost" onClick={resetWizard}>
            Send another brief
          </button>
        </div>
        <div className="processing-box">
          <div className="processing-head">
            {!failed && !generated && <span className="processing-dot" aria-hidden="true" />}
            {failed
              ? "Needs a second look"
              : tracking.status === "published"
                ? "Your proposal is published!"
                : generated
                  ? "Draft complete — waiting for review"
                  : "Working on your proposal"}
          </div>
          <div className="processing-steps">
            {steps.map((label, index) => {
              const done = index === 0 || (index === 1 && currentStep >= 2) || (index === 2 && generated);
              const current = !failed && !done && index + 1 === currentStep;
              return (
                <div key={label} className={`processing-step${done ? " complete" : ""}${current ? " current" : ""}`}>
                  <span className={current ? "step-loader" : "step-check"}>{done ? "✓" : ""}</span>
                  <span>{label}</span>
                  {current && <span className="field-hint" style={{ marginLeft: "auto" }}>In progress</span>}
                </div>
              );
            })}
          </div>
          {failed && (
            <p className="form-error" style={{ margin: "14px 0 0" }}>
              Processing did not finish. Your brief is safely saved and our team can retry it.
            </p>
          )}
          {tracking.status === "published" && (
            <p className="email-note" style={{ color: "var(--green-dark)", fontWeight: 600 }}>
              Open the tracking link above to read and download your proposal.
            </p>
          )}
        </div>
        <p className="email-note">
          Sent multiple briefs? <Link href="/track"><u>Find all proposals by email →</u></Link>
        </p>
      </section>
    );
  }

  return (
    <>
      <div className="wizard-progress" aria-label={`Step ${step + 1} of 3`}>
        {["Your brief", "Details", "Contact"].map((label, index) => (
          <button
            key={label}
            type="button"
            className={`step${index < step ? " done" : ""}${index === step ? " current" : ""}`}
            onClick={() => { if (index < step) setStep(index); }}
            disabled={index >= step}
            aria-current={index === step ? "step" : undefined}
          >
            <span />
            <small>{label}</small>
          </button>
        ))}
      </div>

      <div key={step} className="wizard-step-enter">
        <p className="eyebrow">Step {step + 1} of 3</p>
        <h2 className="wizard-title">
          {step === 0
            ? "Tell us what you need."
            : step === 1
              ? "Add helpful scope details."
              : "Where should we follow up?"}
        </h2>
        <p className="form-copy">
          {step === 0
            ? "Describe your project in plain language. We’ll turn it into a structured proposal."
            : step === 1
              ? "Everything here is optional — skip ahead if you just want a fast estimate."
              : "We need your email for tracking. Contact details stay private and are never sent to the AI."}
        </p>

        <form
          className="wizard-form"
          onSubmit={step < 2 ? (event) => { event.preventDefault(); setStep(step + 1); } : submit}
        >
          {step === 0 && (
            <>
              <div className="chip-row" role="group" aria-label="Quick project type">
                {quickCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`choice-chip${fields.projectCategory === cat ? " active" : ""}`}
                    onClick={() => update("projectCategory", fields.projectCategory === cat ? "" : cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <Field
                label="Project description"
                hint={descLen >= 20 ? "Ready ✓" : `${descLen} / 20 min`}
              >
                <textarea
                  className="field-control field-textarea"
                  name="projectDescription"
                  minLength={20}
                  maxLength={10000}
                  required
                  value={fields.projectDescription}
                  onChange={(event) => update("projectDescription", event.target.value)}
                  placeholder="Example: We need a modern booking website for our clinic with appointment slots, WhatsApp reminders, and an admin calendar."
                />
              </Field>
            </>
          )}

          {step === 1 && (
            <>
              <div className="wizard-grid">
                <Field label="Budget" hint="Optional">
                  <input
                    className="field-control"
                    value={fields.budget}
                    onChange={(event) => update("budget", event.target.value)}
                    placeholder="e.g. ₹25,000"
                  />
                </Field>
                <Field label="Target timeline" hint="Optional">
                  <input
                    className="field-control"
                    value={fields.expectedDeadline}
                    onChange={(event) => update("expectedDeadline", event.target.value)}
                    placeholder="e.g. 4 weeks"
                  />
                </Field>
              </div>
              <div className="wizard-grid">
                <Field label="Preferred tech" hint="Optional">
                  <input
                    className="field-control"
                    value={fields.preferredTechnology}
                    onChange={(event) => update("preferredTechnology", event.target.value)}
                    placeholder="Next.js, Shopify…"
                  />
                </Field>
                <Field label="Category" hint="Optional">
                  <select
                    className="field-control"
                    value={fields.projectCategory}
                    onChange={(event) => update("projectCategory", event.target.value)}
                  >
                    <option value="">Choose a category</option>
                    {quickCategories.map((cat) => (
                      <option key={cat}>{cat}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Links or extra notes" hint="Optional">
                <textarea
                  className="field-control field-textarea"
                  style={{ minHeight: 88 }}
                  value={fields.additionalInfo}
                  onChange={(event) => update("additionalInfo", event.target.value)}
                  placeholder="Reference websites, must-have features, or constraints"
                />
              </Field>
            </>
          )}

          {step === 2 && (
            <>
              <div className="wizard-grid">
                <Field label="Your name" hint="Optional">
                  <input
                    className="field-control"
                    value={fields.clientName}
                    onChange={(event) => update("clientName", event.target.value)}
                    placeholder="Your name"
                  />
                </Field>
                <Field label="Email" hint="Required">
                  <input
                    className="field-control"
                    type="email"
                    required
                    value={fields.clientEmail}
                    onChange={(event) => update("clientEmail", event.target.value)}
                    placeholder="you@example.com"
                  />
                </Field>
              </div>
              <div className="wizard-grid">
                <Field label="Tracking password" hint="Required (6+ chars)">
                  <input
                    className="field-control"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={fields.clientPassword}
                    onChange={(event) => update("clientPassword", event.target.value)}
                    placeholder="Protect your tracking"
                  />
                </Field>
                <Field label="Company" hint="Optional">
                  <input
                    className="field-control"
                    value={fields.companyName}
                    onChange={(event) => update("companyName", event.target.value)}
                    placeholder="Company or team name"
                  />
                </Field>
              </div>
              <div className="privacy-note">
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 1.5 3 4v5.3c0 4.4 2.8 7.6 7 9.2 4.2-1.6 7-4.8 7-9.2V4l-7-2.5Zm-1 12.2-3-3 1.2-1.2L9 11.3l3.8-3.8L14 8.7l-5 5Z" />
                </svg>
                <span>Add your email so you can look up all your proposals later. Contact details are excluded from AI prompts.</span>
              </div>
            </>
          )}

          {error && <p className="form-error">{error}</p>}

          <div className="wizard-actions">
            {step > 0 ? (
              <button type="button" className="wizard-back" onClick={() => setStep(step - 1)}>← Back</button>
            ) : (
              <span className="small muted">Takes ~60 seconds</span>
            )}
            <button type="submit" className="button">
              {step < 2 ? "Continue" : "Get proposal"}
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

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
  companyName: "",
};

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

  function update(name: keyof InquiryFields, value: string) {
    setFields((current) => ({ ...current, [name]: value }));
  }

  useEffect(() => {
    if (!trackingToken) return;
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
  }, [trackingToken]);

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

  const steps = ["Inquiry received", "AI review", "Proposal generation"];
  const generated =
    tracking?.executionStatus === "succeeded" ||
    ["awaiting_review", "published", "accepted", "declined", "revision_requested"].includes(tracking?.status || "");
  const failed = tracking?.executionStatus === "failed" || tracking?.status === "failed";
  const currentStep = generated ? 3 : tracking?.executionStatus === "processing" ? 2 : 1;

  if (submitting) {
    return (
      <div className="success-wrap" role="status" aria-live="polite">
        <div className="loading-row"><span className="step-loader" />Saving your inquiry securely…</div>
        <p className="form-copy" style={{ marginTop: 12 }}>
          This usually takes a moment. Please keep this page open while we save your request.
        </p>
      </div>
    );
  }

  if (tracking) {
    return (
      <section className="success-wrap" aria-live="polite">
        <div className="success-mark">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        </div>
        <p className="eyebrow" style={{ marginTop: 22 }}>REQUEST RECEIVED</p>
        <h2 className="success-title">Thanks, we have your project.</h2>
        <p className="success-copy">
          Copy your private link below to follow the review and proposal generation. If you contact us later, use the same email you entered with this request.
        </p>
        <div className="copy-row">
          <input
            aria-label="Private tracking link"
            readOnly
            value={tracking.trackingUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button type="button" onClick={() => void copyLink()}>{copied ? "Copied ✓" : "Copy link"}</button>
        </div>
        <p className="email-note">This link is private. Anyone who has it can view the request status, so keep it somewhere safe.</p>
        <p className="email-note">
          Have more than one request? <Link href="/track"><u>Find all your proposals by email →</u></Link>
        </p>
        <div className="processing-box">
          <div className="processing-head">
            {failed ? "We need another look" : generated ? "Proposal generation complete" : "Your request is moving through review"}
          </div>
          <div className="processing-steps">
            {steps.map((label, index) => {
              const done = index === 0 || (index === 1 && currentStep >= 2) || (index === 2 && generated);
              const current = !failed && !done && index + 1 === currentStep;
              return (
                <div key={label} className={`processing-step${done ? " complete" : ""}${current ? " current" : ""}`}>
                  <span className={current ? "step-loader" : "step-check"}>{done ? "✓" : ""}</span>
                  {label}
                  {current && <span className="field-hint">In progress</span>}
                </div>
              );
            })}
          </div>
          {failed && (
            <p className="form-error" style={{ margin: "14px 0 0" }}>
              Processing did not finish. Your request is saved; the team can inspect and retry it.
            </p>
          )}
          {generated && tracking.status === "awaiting_review" && (
            <p className="email-note">Your proposal is ready and waiting for the team’s review.</p>
          )}
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="wizard-progress" aria-label={`Step ${step + 1} of 3`}>
        {["Your idea", "Scope", "Contact"].map((label, index) => (
          <div key={label} className={`step${index < step ? " done" : ""}${index === step ? " current" : ""}`}>
            <span />
            <small>{label}</small>
          </div>
        ))}
      </div>

      <p className="eyebrow">PROJECT INQUIRY · STEP {step + 1} OF 3</p>
      <h2 className="wizard-title">
        {step === 0 ? "Tell us what you’re building." : step === 1 ? "A little more about the scope." : "Where should we follow up?"}
      </h2>
      <p className="form-copy">
        {step === 0
          ? "Start with the idea, the problem it solves, and who it is for."
          : step === 1
            ? "These details help us understand the work and prepare a useful estimate."
            : "Contact details are optional. They stay with your inquiry and are not sent to the AI."}
      </p>

      <form
        className="wizard-form"
        onSubmit={step < 2 ? (event) => { event.preventDefault(); setStep(step + 1); } : submit}
      >
        {step === 0 && (
          <Field label="Project description" hint="Required">
            <textarea
              className="field-control field-textarea"
              name="projectDescription"
              minLength={20}
              maxLength={10000}
              required
              value={fields.projectDescription}
              onChange={(event) => update("projectDescription", event.target.value)}
              placeholder="What do you want to build? What should it help people do?"
            />
          </Field>
        )}

        {step === 1 && (
          <>
            <div className="wizard-grid">
              <Field label="Project category" hint="Optional">
                <select
                  className="field-control"
                  value={fields.projectCategory}
                  onChange={(event) => update("projectCategory", event.target.value)}
                >
                  <option value="">Choose a category</option>
                  <option>Website</option>
                  <option>Web application</option>
                  <option>E-commerce</option>
                  <option>Integration</option>
                  <option>Other</option>
                </select>
              </Field>
              <Field label="Preferred technology" hint="Optional">
                <input
                  className="field-control"
                  value={fields.preferredTechnology}
                  onChange={(event) => update("preferredTechnology", event.target.value)}
                  placeholder="Next.js, WordPress…"
                />
              </Field>
            </div>
            <Field label="Reference websites" hint="Optional">
              <input
                className="field-control"
                value={fields.referenceWebsites}
                onChange={(event) => update("referenceWebsites", event.target.value)}
                placeholder="Links that show the direction you like"
              />
            </Field>
            <Field label="Extra context" hint="Optional">
              <textarea
                className="field-control field-textarea"
                style={{ minHeight: 96 }}
                value={fields.additionalInfo}
                onChange={(event) => update("additionalInfo", event.target.value)}
                placeholder="Features, constraints, or anything else we should know"
              />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <div className="wizard-grid">
              <Field label="Budget" hint="Optional">
                <input
                  className="field-control"
                  value={fields.budget}
                  onChange={(event) => update("budget", event.target.value)}
                  placeholder="For example, ₹25,000"
                />
              </Field>
              <Field label="Target date" hint="Optional">
                <input
                  className="field-control"
                  value={fields.expectedDeadline}
                  onChange={(event) => update("expectedDeadline", event.target.value)}
                  placeholder="For example, October 2026"
                />
              </Field>
              <Field label="Your name" hint="Optional">
                <input
                  className="field-control"
                  value={fields.clientName}
                  onChange={(event) => update("clientName", event.target.value)}
                  placeholder="Name"
                />
              </Field>
              <Field label="Email" hint="Optional">
                <input
                  className="field-control"
                  type="email"
                  value={fields.clientEmail}
                  onChange={(event) => update("clientEmail", event.target.value)}
                  placeholder="you@example.com"
                />
              </Field>
            </div>
            <Field label="Company" hint="Optional">
              <input
                className="field-control"
                value={fields.companyName}
                onChange={(event) => update("companyName", event.target.value)}
                placeholder="Company name"
              />
            </Field>
            <div className="privacy-note">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 1.5 3 4v5.3c0 4.4 2.8 7.6 7 9.2 4.2-1.6 7-4.8 7-9.2V4l-7-2.5Zm-1 12.2-3-3 1.2-1.2L9 11.3l3.8-3.8L14 8.7l-5 5Z" />
              </svg>
              <span>Your name, email, and company are stored with this inquiry for follow-up. They are excluded from AI prompts.</span>
            </div>
          </>
        )}

        {error && <p className="form-error">{error}</p>}

        <div className="wizard-actions">
          {step > 0 ? (
            <button type="button" className="wizard-back" onClick={() => setStep(step - 1)}>← Go back</button>
          ) : (
            <span />
          )}
          <button type="submit" className="button">
            {step < 2 ? "Continue" : "Send inquiry"}
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </form>
    </>
  );
}

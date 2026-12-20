"use client";

import { useEffect, useState } from "react";
import { PageHeader, StatusPill } from "@/components/ui";

export default function SettingsPage() {
  const [json, setJson] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [authCode, setAuthCode] = useState("");
  const [authExpiresAt, setAuthExpiresAt] = useState("");
  const [authConfigured, setAuthConfigured] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [settingsResponse, authResponse] = await Promise.all([
          fetch("/api/admin/settings"),
          fetch("/api/admin/telegram-auth"),
        ]);
        const settingsPayload = await settingsResponse.json().catch(() => ({}));
        const authPayload = await authResponse.json().catch(() => ({}));
        setJson(JSON.stringify(settingsPayload.settings || {}, null, 2));
        setAuthExpiresAt(authPayload.expiresAt || "");
        setAuthConfigured(Boolean(authPayload.configured));
        if (!authPayload.configured && !settingsPayload.telegramAdminConfigured) {
          setMessage("Generate a Telegram auth code below, then send /auth <code> to your bot.");
        }
      } catch {
        setMessage("Unable to load settings.");
      }
    })();
  }, []);

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const parsed = JSON.parse(json) as Record<string, unknown>;
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const payload = await response.json().catch(() => ({}));
      setMessage(response.ok ? "Settings saved." : payload.error || "Unable to save settings.");
      if (response.ok) setJson(JSON.stringify(payload.settings, null, 2));
    } catch {
      setMessage("The settings text is not valid JSON.");
    } finally {
      setBusy(false);
    }
  }

  async function registerWebhook() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/telegram/setup", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      setMessage(response.ok ? "Telegram webhook registered." : payload.error || "Webhook setup failed.");
    } finally {
      setBusy(false);
    }
  }

  async function removeWebhook() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/telegram/setup", { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      setMessage(response.ok ? "Telegram webhook removed." : payload.error || "Unable to remove webhook.");
    } finally {
      setBusy(false);
    }
  }

  async function generateAuthCode() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/telegram-auth", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(payload.error || "Unable to generate an auth code.");
        return;
      }
      setAuthCode(payload.code || "");
      setAuthExpiresAt(payload.expiresAt || "");
      setAuthConfigured(true);
      setMessage(`Send /auth ${payload.code} to your bot. This code is shown only now.`);
    } finally {
      setBusy(false);
    }
  }

  async function clearAuthCode() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/telegram-auth", { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      setAuthCode("");
      setAuthExpiresAt("");
      setAuthConfigured(Boolean(payload.configured));
      setMessage("Current auth code cleared.");
    } finally {
      setBusy(false);
    }
  }

  async function copyAuthCode() {
    try {
      await navigator.clipboard.writeText(authCode);
      setMessage("Auth code copied.");
    } catch {
      setMessage("Select the code above and copy it manually.");
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="System"
        title="Company rules"
        description="Pricing, timeline, autonomy, and Telegram access. Groq never invents missing rates."
      />

      <section className="card">
        <div className="page-head" style={{ marginBottom: 16 }}>
          <div>
            <p className="eyebrow">Configuration</p>
            <p className="small muted mt-1">Edit the JSON below and save. Values are validated before they are stored.</p>
          </div>
          <button className="button" disabled={busy} onClick={() => void save()}>Save settings</button>
        </div>
        <textarea className="min-h-[420px]" value={json} onChange={(e) => setJson(e.target.value)} aria-label="Company settings JSON" />
        <div className="divider" />
        <p className="eyebrow mb-3">Telegram webhook</p>
        <div className="page-actions">
          <button className="button ghost" disabled={busy} onClick={() => void registerWebhook()}>Register webhook</button>
          <button className="button danger ghost" disabled={busy} onClick={() => void removeWebhook()}>Remove webhook</button>
        </div>
      </section>

      <section className="card">
        <div className="page-head" style={{ marginBottom: 14 }}>
          <div>
            <p className="eyebrow">Telegram access</p>
            <p className="small muted mt-1">Generate a fresh code, then send <code>/auth &lt;code&gt;</code> to your bot once.</p>
          </div>
          <StatusPill value={authConfigured ? "active" : "pending"} />
        </div>
        <p className="small muted" style={{ lineHeight: 1.7 }}>
          Admin login is unchanged. The code expires in 24 hours and is consumed on first use.
          Generating a new code invalidates the old one.
        </p>
        <div className="page-actions mt-4">
          <button className="button ghost" disabled={busy} onClick={() => void generateAuthCode()}>Generate new auth code</button>
          {authCode && <button className="button ghost" disabled={busy} onClick={() => void copyAuthCode()}>Copy code</button>}
          <button className="button danger ghost" disabled={busy || !authConfigured} onClick={() => void clearAuthCode()}>Clear current code</button>
        </div>
        {authCode && (
          <div className="auth-code-box">
            <code>{authCode}</code>
            <small className="block mt-2" style={{ color: "var(--muted)" }}>
              Expires {authExpiresAt ? new Date(authExpiresAt).toLocaleString("en-IN") : "in 24 hours"}
            </small>
          </div>
        )}
      </section>

      {message && <p className="notice mt-4">{message}</p>}
    </div>
  );
}

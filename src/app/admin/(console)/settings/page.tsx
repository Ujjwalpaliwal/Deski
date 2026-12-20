"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader, StatusPill } from "@/components/ui";
import type { CategoryKey, CompanySettings, Complexity } from "@/lib/settings-defaults";

type TelegramAdminRow = {
  telegramUserId: string;
  displayName: string | null;
  status: string;
  source: "env" | "auth_code";
  authorizedAt: string | null;
  lastSeenAt: string | null;
};

type TelegramStatus = {
  configured: boolean;
  tokenValid?: boolean;
  webhookSecretConfigured?: boolean;
  appUrl?: string;
  bot?: { id: number; username: string; name: string } | null;
  botError?: string | null;
  webhook?: {
    url: string;
    pendingUpdateCount: number;
    lastErrorMessage: string | null;
    lastErrorDate: string | null;
  } | null;
  webhookError?: string | null;
  admins?: TelegramAdminRow[];
  error?: string;
};

type EnvStatus = {
  databaseConfigured: boolean;
  groqConfigured: boolean;
  groqModel: string;
  appUrl: string;
  telegramConfigured: boolean;
  telegramAdminConfigured: boolean;
  telegramAuthConfigured: boolean;
};

const CATEGORIES: { key: CategoryKey; label: string }[] = [
  { key: "static_website", label: "Static website" },
  { key: "dynamic_website", label: "Dynamic website" },
  { key: "ecommerce", label: "E-commerce" },
  { key: "custom_integration", label: "Custom integration" },
  { key: "other", label: "Other" },
];

const COMPLEXITIES: { key: Complexity; label: string }[] = [
  { key: "low", label: "Low" },
  { key: "medium", label: "Medium" },
  { key: "high", label: "High" },
  { key: "very_high", label: "Very high" },
];

export default function SettingsPage() {
  const [tab, setTab] = useState<"visual" | "json">("visual");
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [json, setJson] = useState("");
  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [tgStatus, setTgStatus] = useState<TelegramStatus | null>(null);
  const [webhookBaseUrl, setWebhookBaseUrl] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authCode, setAuthCode] = useState("");
  const [authExpiresAt, setAuthExpiresAt] = useState("");
  const [authConfigured, setAuthConfigured] = useState(false);
  const [newTerm, setNewTerm] = useState("");

  const notify = (text: string, error = false) => {
    setMessage(text);
    setIsError(error);
  };

  const loadTelegramStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/telegram/setup", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json() as TelegramStatus;
        setTgStatus(data);
        setWebhookBaseUrl((current) => current || data.appUrl || "");
      }
    } catch {
      /* keep existing status */
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [settingsResponse, authResponse, tgResponse] = await Promise.all([
          fetch("/api/admin/settings", { cache: "no-store" }),
          fetch("/api/admin/telegram-auth", { cache: "no-store" }),
          fetch("/api/telegram/setup", { cache: "no-store" }),
        ]);
        const settingsPayload = await settingsResponse.json().catch(() => ({}));
        const authPayload = await authResponse.json().catch(() => ({}));
        const tgPayload = await tgResponse.json().catch(() => null);

        if (settingsPayload.settings) {
          setSettings(settingsPayload.settings as CompanySettings);
          setJson(JSON.stringify(settingsPayload.settings, null, 2));
        }
        setEnvStatus({
          databaseConfigured: Boolean(settingsPayload.databaseConfigured),
          groqConfigured: Boolean(settingsPayload.groqConfigured),
          groqModel: String(settingsPayload.groqModel || "openai/gpt-oss-20b"),
          appUrl: String(settingsPayload.appUrl || ""),
          telegramConfigured: Boolean(settingsPayload.telegramConfigured),
          telegramAdminConfigured: Boolean(settingsPayload.telegramAdminConfigured),
          telegramAuthConfigured: Boolean(settingsPayload.telegramAuthConfigured),
        });
        setAuthExpiresAt(authPayload.expiresAt || "");
        setAuthConfigured(Boolean(authPayload.configured));
        if (tgPayload) {
          setTgStatus(tgPayload as TelegramStatus);
          setWebhookBaseUrl(tgPayload.appUrl || settingsPayload.appUrl || "");
        }
      } catch {
        notify("Unable to load settings.", true);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  function updateSettingsState(updater: (current: CompanySettings) => CompanySettings) {
    setSettings((current) => {
      if (!current) return current;
      const next = updater(current);
      setJson(JSON.stringify(next, null, 2));
      return next;
    });
  }

  async function save() {
    let payloadToSave: CompanySettings | null = settings;
    if (tab === "json") {
      try {
        payloadToSave = JSON.parse(json) as CompanySettings;
      } catch {
        notify("The settings JSON is not valid.", true);
        return;
      }
    }
    if (!payloadToSave) return;

    setBusy(true);
    notify("");
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadToSave),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        notify(payload.error || "Unable to save settings.", true);
        return;
      }
      setSettings(payload.settings as CompanySettings);
      setJson(JSON.stringify(payload.settings, null, 2));
      notify("Settings saved and applied.");
    } finally {
      setBusy(false);
    }
  }

  async function registerWebhook() {
    setBusy(true);
    notify("");
    try {
      const response = await fetch("/api/telegram/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: webhookBaseUrl.trim() || undefined }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        notify(payload.error || "Webhook registration failed.", true);
        return;
      }
      notify(`Telegram webhook registered at ${payload.webhookUrl}`);
      await loadTelegramStatus();
    } finally {
      setBusy(false);
    }
  }

  async function testBot() {
    setBusy(true);
    notify("");
    try {
      const response = await fetch("/api/telegram/setup", { method: "PATCH" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        notify(payload.error || "Telegram bot test failed.", true);
        return;
      }
      notify(payload.message || payload.warning || "Bot check passed.", Boolean(payload.warning));
      await loadTelegramStatus();
    } finally {
      setBusy(false);
    }
  }

  async function removeWebhook() {
    setBusy(true);
    notify("");
    try {
      const response = await fetch("/api/telegram/setup", { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        notify(payload.error || "Unable to remove webhook.", true);
        return;
      }
      notify("Telegram webhook removed.");
      await loadTelegramStatus();
    } finally {
      setBusy(false);
    }
  }

  async function revokeAdmin(userId: string) {
    setBusy(true);
    notify("");
    try {
      const response = await fetch(`/api/telegram/setup?revokeUserId=${encodeURIComponent(userId)}`, {
        method: "DELETE",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        notify(payload.error || "Unable to revoke admin.", true);
        return;
      }
      notify(`Revoked Telegram access for ${userId}.`);
      await loadTelegramStatus();
    } finally {
      setBusy(false);
    }
  }

  async function generateAuthCode() {
    setBusy(true);
    notify("");
    try {
      const response = await fetch("/api/admin/telegram-auth", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        notify(payload.error || "Unable to generate an auth code.", true);
        return;
      }
      setAuthCode(payload.code || "");
      setAuthExpiresAt(payload.expiresAt || "");
      setAuthConfigured(true);
      notify(`Send /auth ${payload.code} to your bot. Shown only once.`);
    } finally {
      setBusy(false);
    }
  }

  async function clearAuthCode() {
    setBusy(true);
    notify("");
    try {
      const response = await fetch("/api/admin/telegram-auth", { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      setAuthCode("");
      setAuthExpiresAt("");
      setAuthConfigured(Boolean(payload.configured));
      notify("Current auth code cleared.");
    } finally {
      setBusy(false);
    }
  }

  async function copyAuthCode() {
    try {
      await navigator.clipboard.writeText(authCode);
      notify("Auth code copied.");
    } catch {
      notify("Select the code above and copy it manually.", true);
    }
  }

  function addTerm() {
    const trimmed = newTerm.trim();
    if (!trimmed) return;
    updateSettingsState((s) => ({ ...s, terms: [...s.terms, trimmed] }));
    setNewTerm("");
  }

  const isLocalApp = Boolean(
    (webhookBaseUrl || envStatus?.appUrl || "").match(/^http:\/\/(localhost|127\.0\.0\.1)/i),
  );

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="System"
        title="Settings &amp; Telegram"
        description="Configure pricing rules, autonomy, proposal terms, and your Telegram bot."
        actions={
          <button className="button" disabled={busy || loading || !settings} onClick={() => void save()}>
            {busy ? "Saving…" : "Save settings"}
          </button>
        }
      />

      {message && (
        <p className={`notice mb-4${isError ? " error-tone" : ""}`} role="status">
          {message}
        </p>
      )}

      {/* Live Integration Health */}
      <section className="integration-grid" aria-label="System integration status">
        <div className="integration-card">
          <div className="integration-top">
            <strong>Database</strong>
            <StatusPill value={envStatus?.databaseConfigured ? "active" : "error"} />
          </div>
          <span className="small muted">{envStatus?.databaseConfigured ? "MongoDB URI configured" : "MONGODB_URI missing"}</span>
        </div>

        <div className="integration-card">
          <div className="integration-top">
            <strong>Groq AI</strong>
            <StatusPill value={envStatus?.groqConfigured ? "active" : "error"} />
          </div>
          <span className="small muted">{envStatus?.groqConfigured ? envStatus.groqModel : "GROQ_API_KEY missing"}</span>
        </div>

        <div className="integration-card">
          <div className="integration-top">
            <strong>Telegram bot</strong>
            <StatusPill value={tgStatus?.tokenValid ? "active" : tgStatus?.configured ? "error" : "pending"} />
          </div>
          <span className="small muted">
            {tgStatus?.bot?.username
              ? `@${tgStatus.bot.username}`
              : tgStatus?.botError || (tgStatus?.configured ? "Checking…" : "Token not set")}
          </span>
        </div>

        <div className="integration-card">
          <div className="integration-top">
            <strong>Bot delivery</strong>
            <StatusPill value={tgStatus?.webhook?.url ? "active" : isLocalApp ? "queued" : "pending"} />
          </div>
          <span className="small muted">
            {tgStatus?.webhook?.url
              ? `Webhook (${tgStatus.webhook.pendingUpdateCount} pending)`
              : isLocalApp
                ? "Local long polling mode"
                : "No webhook registered"}
          </span>
        </div>
      </section>

      {/* Telegram Bot Management */}
      <section className="card">
        <div className="page-head" style={{ marginBottom: 14 }}>
          <div>
            <p className="eyebrow">Telegram bot</p>
            <p className="small muted mt-1">
              Manage webhook registration, test delivery, and authorize Telegram admins.
            </p>
          </div>
          <StatusPill value={authConfigured || (tgStatus?.admins || []).some((a) => a.status === "active") ? "active" : "pending"} />
        </div>

        {tgStatus?.webhook?.lastErrorMessage && (
          <p className="form-error">
            Last webhook error: {tgStatus.webhook.lastErrorMessage}
            {tgStatus.webhook.lastErrorDate ? ` (${new Date(tgStatus.webhook.lastErrorDate).toLocaleString("en-IN")})` : ""}
          </p>
        )}

        <div className="settings-field" style={{ marginBottom: 12 }}>
          <label htmlFor="webhook-base">Webhook base URL (HTTPS required for production webhooks)</label>
          <input
            id="webhook-base"
            value={webhookBaseUrl}
            onChange={(e) => setWebhookBaseUrl(e.target.value)}
            placeholder="https://your-domain.com"
          />
          {isLocalApp && (
            <span className="small muted">
              Local HTTP detected — Telegram cannot reach localhost webhooks, so deski automatically uses local long polling while running in dev.
            </span>
          )}
        </div>

        <div className="page-actions">
          <button className="button ghost" disabled={busy || !tgStatus?.configured} onClick={() => void registerWebhook()}>
            Register webhook
          </button>
          <button className="button soft" disabled={busy || !tgStatus?.configured} onClick={() => void testBot()}>
            Send test message
          </button>
          <button className="button ghost" disabled={busy} onClick={() => void loadTelegramStatus()}>
            Refresh status ↻
          </button>
          <button className="button danger ghost" disabled={busy || !tgStatus?.configured} onClick={() => void removeWebhook()}>
            Remove webhook
          </button>
        </div>

        <div className="divider" />

        <p className="settings-section-title">Admin authorization</p>
        <p className="small muted" style={{ lineHeight: 1.65 }}>
          Public users can only send their email (or <code>/track &lt;email&gt;</code>) to view tracking status — not full proposals.
          Generate a one-time code and send <code>/auth &lt;code&gt;</code> to unlock all admin commands. Codes expire in 24 hours.
        </p>
        <div className="page-actions mt-3">
          <button className="button ghost" disabled={busy} onClick={() => void generateAuthCode()}>
            Generate new auth code
          </button>
          {authCode && (
            <button className="button ghost" disabled={busy} onClick={() => void copyAuthCode()}>
              Copy code
            </button>
          )}
          <button className="button danger ghost" disabled={busy || !authConfigured} onClick={() => void clearAuthCode()}>
            Clear current code
          </button>
        </div>
        {authCode && (
          <div className="auth-code-box">
            <code>/auth {authCode}</code>
            <small className="block mt-2" style={{ color: "var(--muted)" }}>
              Expires {authExpiresAt ? new Date(authExpiresAt).toLocaleString("en-IN") : "in 24 hours"}
            </small>
          </div>
        )}

        {(tgStatus?.admins?.length || 0) > 0 && (
          <>
            <div className="divider" />
            <p className="settings-section-title">Telegram admins</p>
            <div style={{ display: "grid", gap: 8 }}>
              {tgStatus?.admins?.map((admin) => (
                <div className="admin-list-row" key={admin.telegramUserId}>
                  <div>
                    <strong style={{ fontSize: 13, color: "var(--ink)" }}>
                      {admin.displayName ? `@${admin.displayName}` : admin.telegramUserId}
                    </strong>
                    <div className="small muted">
                      ID: {admin.telegramUserId} · {admin.source === "env" ? "From env" : "Authorized via code"}
                      {admin.lastSeenAt ? ` · Last seen ${new Date(admin.lastSeenAt).toLocaleDateString("en-IN")}` : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <StatusPill value={admin.status} />
                    {admin.source === "auth_code" && admin.status === "active" && (
                      <button
                        className="button danger ghost sm"
                        disabled={busy}
                        onClick={() => void revokeAdmin(admin.telegramUserId)}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Company Rules Editor */}
      <section className="card">
        <div className="page-head" style={{ marginBottom: 16 }}>
          <div>
            <p className="eyebrow">Company rules</p>
            <p className="small muted mt-1">Pricing, timeline, autonomy, and proposal terms. Changes apply to new proposals immediately.</p>
          </div>
          <div className="settings-tabs" role="tablist" aria-label="Settings editor mode">
            <button
              role="tab"
              aria-selected={tab === "visual"}
              className={`settings-tab${tab === "visual" ? " active" : ""}`}
              onClick={() => setTab("visual")}
            >
              Visual editor
            </button>
            <button
              role="tab"
              aria-selected={tab === "json"}
              className={`settings-tab${tab === "json" ? " active" : ""}`}
              onClick={() => setTab("json")}
            >
              Advanced JSON
            </button>
          </div>
        </div>

        {loading || !settings ? (
          <div style={{ display: "grid", gap: 12 }}>
            <span className="skeleton" style={{ width: "45%", height: 18 }} />
            <span className="skeleton" style={{ width: "100%", height: 120 }} />
          </div>
        ) : tab === "json" ? (
          <textarea
            className="min-h-[420px]"
            style={{ width: "100%", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12 }}
            value={json}
            onChange={(e) => setJson(e.target.value)}
            aria-label="Company settings JSON"
          />
        ) : (
          <div style={{ display: "grid", gap: 24 }}>
            {/* Company Info */}
            <div>
              <p className="settings-section-title">Company profile</p>
              <div className="settings-grid">
                <label className="settings-field">
                  Brand / Company name
                  <input
                    value={settings.company.name}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, company: { ...s.company, name: e.target.value } }))}
                  />
                </label>
                <label className="settings-field">
                  Contact email
                  <input
                    value={settings.company.contactEmail}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, company: { ...s.company, contactEmail: e.target.value } }))}
                  />
                </label>
                <label className="settings-field">
                  Phone
                  <input
                    value={settings.company.contactPhone}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, company: { ...s.company, contactPhone: e.target.value } }))}
                  />
                </label>
                <label className="settings-field">
                  Website
                  <input
                    value={settings.company.website}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, company: { ...s.company, website: e.target.value } }))}
                  />
                </label>
              </div>
            </div>

            <div className="divider" style={{ margin: 0 }} />

            {/* Autonomy */}
            <div>
              <p className="settings-section-title">Autonomy &amp; approval rules</p>
              <div className="settings-grid" style={{ marginBottom: 12 }}>
                <label className="settings-field">
                  Publication mode
                  <select
                    value={settings.autonomy.mode}
                    onChange={(e) => updateSettingsState((s) => ({
                      ...s,
                      autonomy: { ...s.autonomy, mode: e.target.value as "autonomous" | "supervised" },
                    }))}
                  >
                    <option value="autonomous">Autonomous (auto-publish clean proposals)</option>
                    <option value="supervised">Supervised (require approval for all)</option>
                  </select>
                </label>
                <label className="settings-field">
                  Max auto-publish amount (INR)
                  <input
                    type="number"
                    min={0}
                    value={settings.pricing.maxAutonomousAmount}
                    onChange={(e) => updateSettingsState((s) => ({
                      ...s,
                      pricing: { ...s.pricing, maxAutonomousAmount: Number(e.target.value) || 0 },
                    }))}
                  />
                </label>
                <label className="settings-field">
                  Company minimum (INR)
                  <input
                    type="number"
                    min={0}
                    value={settings.pricing.companyMinimum}
                    onChange={(e) => updateSettingsState((s) => ({
                      ...s,
                      pricing: { ...s.pricing, companyMinimum: Number(e.target.value) || 0 },
                    }))}
                  />
                </label>
                <label className="settings-field">
                  Max complexity for auto-publish
                  <select
                    value={settings.timeline.maxComplexityForAutonomy}
                    onChange={(e) => updateSettingsState((s) => ({
                      ...s,
                      timeline: { ...s.timeline, maxComplexityForAutonomy: e.target.value as Complexity },
                    }))}
                  >
                    {COMPLEXITIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </label>
              </div>
              <div className="toggle-grid">
                <label className="toggle-row">
                  <span>Pause autonomous publishing</span>
                  <input
                    type="checkbox"
                    checked={settings.autonomy.paused}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, autonomy: { ...s.autonomy, paused: e.target.checked } }))}
                  />
                </label>
                <label className="toggle-row">
                  <span>Escalate on missing critical info</span>
                  <input
                    type="checkbox"
                    checked={settings.autonomy.escalateOnMissingCritical}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, autonomy: { ...s.autonomy, escalateOnMissingCritical: e.target.checked } }))}
                  />
                </label>
                <label className="toggle-row">
                  <span>Escalate on insufficient budget</span>
                  <input
                    type="checkbox"
                    checked={settings.autonomy.escalateOnInsufficientBudget}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, autonomy: { ...s.autonomy, escalateOnInsufficientBudget: e.target.checked } }))}
                  />
                </label>
                <label className="toggle-row">
                  <span>Escalate on unrealistic deadline</span>
                  <input
                    type="checkbox"
                    checked={settings.autonomy.escalateOnUnrealisticDeadline}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, autonomy: { ...s.autonomy, escalateOnUnrealisticDeadline: e.target.checked } }))}
                  />
                </label>
                <label className="toggle-row">
                  <span>Escalate on high risk</span>
                  <input
                    type="checkbox"
                    checked={settings.autonomy.escalateOnHighRisk}
                    onChange={(e) => updateSettingsState((s) => ({ ...s, autonomy: { ...s.autonomy, escalateOnHighRisk: e.target.checked } }))}
                  />
                </label>
              </div>
            </div>

            <div className="divider" style={{ margin: 0 }} />

            {/* Category Pricing */}
            <div>
              <p className="settings-section-title">Category pricing (INR)</p>
              <div className="category-table">
                {CATEGORIES.map((cat) => (
                  <div className="category-row" key={cat.key}>
                    <strong>{cat.label}</strong>
                    <label className="settings-field">
                      Min
                      <input
                        type="number"
                        min={0}
                        value={settings.pricing.categories[cat.key].min}
                        onChange={(e) => updateSettingsState((s) => ({
                          ...s,
                          pricing: {
                            ...s.pricing,
                            categories: {
                              ...s.pricing.categories,
                              [cat.key]: { ...s.pricing.categories[cat.key], min: Number(e.target.value) || 0 },
                            },
                          },
                        }))}
                      />
                    </label>
                    <label className="settings-field">
                      Max
                      <input
                        type="number"
                        min={0}
                        value={settings.pricing.categories[cat.key].max}
                        onChange={(e) => updateSettingsState((s) => ({
                          ...s,
                          pricing: {
                            ...s.pricing,
                            categories: {
                              ...s.pricing.categories,
                              [cat.key]: { ...s.pricing.categories[cat.key], max: Number(e.target.value) || 0 },
                            },
                          },
                        }))}
                      />
                    </label>
                    <label className="settings-field">
                      Per module
                      <input
                        type="number"
                        min={0}
                        value={settings.pricing.categories[cat.key].perModule}
                        onChange={(e) => updateSettingsState((s) => ({
                          ...s,
                          pricing: {
                            ...s.pricing,
                            categories: {
                              ...s.pricing.categories,
                              [cat.key]: { ...s.pricing.categories[cat.key], perModule: Number(e.target.value) || 0 },
                            },
                          },
                        }))}
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <div className="divider" style={{ margin: 0 }} />

            {/* Timeline */}
            <div>
              <p className="settings-section-title">Timeline defaults (days)</p>
              <div className="settings-grid">
                {CATEGORIES.map((cat) => (
                  <label className="settings-field" key={cat.key}>
                    {cat.label}
                    <input
                      type="number"
                      min={0}
                      value={settings.timeline.baseDays[cat.key]}
                      onChange={(e) => updateSettingsState((s) => ({
                        ...s,
                        timeline: {
                          ...s.timeline,
                          baseDays: { ...s.timeline.baseDays, [cat.key]: Number(e.target.value) || 0 },
                        },
                      }))}
                    />
                  </label>
                ))}
                <label className="settings-field">
                  Extra days / module
                  <input
                    type="number"
                    min={0}
                    value={settings.timeline.daysPerModule}
                    onChange={(e) => updateSettingsState((s) => ({
                      ...s,
                      timeline: { ...s.timeline, daysPerModule: Number(e.target.value) || 0 },
                    }))}
                  />
                </label>
              </div>
            </div>

            <div className="divider" style={{ margin: 0 }} />

            {/* Terms */}
            <div>
              <p className="settings-section-title">Proposal terms</p>
              <div style={{ display: "grid", gap: 8 }}>
                {settings.terms.map((term, idx) => (
                  <div className="admin-list-row" key={idx} style={{ flexWrap: "nowrap" }}>
                    <input
                      style={{ flex: 1, minWidth: 0 }}
                      value={term}
                      onChange={(e) => updateSettingsState((s) => ({
                        ...s,
                        terms: s.terms.map((item, i) => (i === idx ? e.target.value : item)),
                      }))}
                    />
                    <button
                      type="button"
                      className="button danger ghost sm"
                      onClick={() => updateSettingsState((s) => ({
                        ...s,
                        terms: s.terms.filter((_, i) => i !== idx),
                      }))}
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="lookup-form" style={{ marginTop: 4 }}>
                  <input
                    value={newTerm}
                    onChange={(e) => setNewTerm(e.target.value)}
                    placeholder="Add a new term or condition…"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTerm();
                      }
                    }}
                  />
                  <button type="button" className="button ghost" onClick={addTerm}>
                    Add term
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button className="button" disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Save settings"}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

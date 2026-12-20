"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader, QuickLink } from "@/components/ui";

type Stats = {
  inquiries: number;
  executions: number;
  succeeded: number;
  failed: number;
  proposals: number;
  published: number;
  pending: number;
};

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/stats", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load dashboard stats.");
      setStats(await response.json());
    } catch {
      setError("Could not refresh stats right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = [
    { label: "Inquiries", value: stats?.inquiries, foot: "Client briefs received" },
    { label: "Executions", value: stats?.executions, foot: "Agent runs recorded" },
    { label: "Successful runs", value: stats?.succeeded, foot: "Completed without errors" },
    { label: "Failed runs", value: stats?.failed, foot: "Need inspection or retry" },
    { label: "Proposals", value: stats?.proposals, foot: "Generated documents" },
    { label: "Published", value: stats?.published, foot: "Visible to clients" },
    { label: "Pending reviews", value: stats?.pending, foot: "Awaiting admin decision" },
  ];

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="Overview"
        title="Operations"
        description="A live snapshot of inquiries, agent runs, and proposal decisions."
        actions={
          <>
            <button type="button" className="button ghost" onClick={() => void load()} disabled={loading}>
              {loading ? "Refreshing…" : "Refresh ↻"}
            </button>
            <a className="button" href="/inquiry">New brief ↗</a>
          </>
        }
      />

      {error && <p className="form-error">{error}</p>}

      <div className="stat-grid">
        {items.map((item) => (
          <div key={item.label} className="card stat-card">
            <p className="eyebrow stat-label">{item.label}</p>
            <p className="stat-value">
              {stats ? item.value ?? 0 : <span className="skeleton" style={{ width: 52, height: 30 }} />}
            </p>
            <p className="stat-foot">{item.foot}</p>
          </div>
        ))}
      </div>

      <div className="quick-grid">
        <QuickLink href="/admin/inquiries" eyebrow="Inbox" title="Review inquiries" description="Search requests and open their runs and proposals." />
        <QuickLink href="/admin/executions" eyebrow="Agent" title="Process queued runs" description="Recover stuck jobs and inspect stage-by-stage output." />
        <QuickLink href="/admin/proposals" eyebrow="Documents" title="Approve proposals" description="Preview, edit, publish, or ask the AI to revise." />
        <QuickLink href="/admin/settings" eyebrow="System" title="Rules & Telegram" description="Configure pricing, autonomy, webhook, and bot access." />
      </div>
    </div>
  );
}

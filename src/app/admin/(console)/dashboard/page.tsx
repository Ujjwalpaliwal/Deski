"use client";

import { useEffect, useState } from "react";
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

  useEffect(() => {
    fetch("/api/admin/stats").then((r) => r.json()).then(setStats).catch(() => undefined);
  }, []);

  const items = [
    { label: "Inquiries", value: stats?.inquiries, foot: "Client requests received" },
    { label: "Executions", value: stats?.executions, foot: "Agent runs recorded" },
    { label: "Successful runs", value: stats?.succeeded, foot: "Completed without errors" },
    { label: "Failed runs", value: stats?.failed, foot: "Need inspection or retry" },
    { label: "Proposals", value: stats?.proposals, foot: "Generated documents" },
    { label: "Published", value: stats?.published, foot: "Visible to clients" },
    { label: "Pending reviews", value: stats?.pending, foot: "Awaiting admin decision" },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title="Operations"
        description="A live snapshot of inquiries, agent runs, and proposal decisions."
        actions={<a className="button ghost" href="/inquiry">New inquiry ↗</a>}
      />

      <div className="stat-grid">
        {items.map((item) => (
          <div key={item.label} className="card stat-card">
            <p className="eyebrow stat-label">{item.label}</p>
            <p className="stat-value">{item.value ?? "—"}</p>
            <p className="stat-foot">{item.foot}</p>
          </div>
        ))}
      </div>

      <div className="quick-grid">
        <QuickLink href="/admin/inquiries" eyebrow="Inbox" title="Review inquiries" description="Search requests and open their runs and proposals." />
        <QuickLink href="/admin/executions" eyebrow="Agent" title="Process queued runs" description="Recover stuck jobs and inspect stage-by-stage output." />
        <QuickLink href="/admin/proposals" eyebrow="Documents" title="Approve proposals" description="Preview, edit, publish, or reject generated proposals." />
        <QuickLink href="/admin/settings" eyebrow="System" title="Company rules" description="Adjust pricing, autonomy, and Telegram access codes." />
      </div>
    </div>
  );
}

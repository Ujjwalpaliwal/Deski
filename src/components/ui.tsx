import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-subtitle">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

const tones: Record<string, string[]> = {
  success: ["published", "succeeded", "accepted", "active", "autonomous", "complete", "done"],
  warn: ["processing", "queued", "awaiting_review", "pending_review", "revision_requested", "review"],
  danger: ["failed", "rejected", "error", "declined", "revoked"],
  info: ["submitted", "draft", "generated", "pending"],
};

export function StatusPill({ value }: { value?: string | null }) {
  const label = (value || "unknown").replace(/_/g, " ");
  const key = label.toLowerCase();
  let tone = "neutral";
  for (const [name, values] of Object.entries(tones)) {
    if (values.some((item) => item.replace(/_/g, " ") === key)) {
      tone = name;
      break;
    }
  }
  return <span className="status-pill" data-tone={tone}>{label}</span>;
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="empty-state">
      <strong style={{ display: "block", color: "var(--ink)", marginBottom: 6 }}>{title}</strong>
      {description && <span>{description}</span>}
    </div>
  );
}

export function QuickLink({
  href,
  eyebrow,
  title,
  description,
}: {
  href: string;
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <Link href={href} className="card quick-card">
      <p className="eyebrow">{eyebrow}</p>
      <b>{title}</b>
      <span>{description}</span>
    </Link>
  );
}

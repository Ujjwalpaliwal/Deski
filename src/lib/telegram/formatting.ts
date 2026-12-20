import { escapeHtml } from "@/lib/html";

export { escapeHtml };

export function bold(value: unknown): string {
  return `<b>${escapeHtml(value)}</b>`;
}

export function italic(value: unknown): string {
  return `<i>${escapeHtml(value)}</i>`;
}

export function code(value: unknown): string {
  return `<code>${escapeHtml(value)}</code>`;
}

export function pre(value: unknown): string {
  return `<pre>${escapeHtml(value)}</pre>`;
}

export function link(text: unknown, url: string): string {
  return `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
}

export function truncate(value: unknown, max: number): string {
  const text = String(value ?? "").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function formatDate(value?: Date | string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return `${date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })} UTC`;
}

export function statusLabel(value?: string | null): string {
  if (!value) return "Unknown";
  return value.replaceAll("_", " ");
}

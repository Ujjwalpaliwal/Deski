export function normalizeBaseUrl(raw?: string | null): string {
  return (raw || "").trim().replace(/\/+$/, "");
}

// Only return a public HTTPS base for URL buttons. Never generate localhost
// links that will not open from Telegram.
export function publicBaseUrl(): string | null {
  const base = normalizeBaseUrl(process.env.APP_URL);
  if (!base) return null;
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== "https:") return null;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(parsed.hostname)) return null;
    return base;
  } catch {
    return null;
  }
}

export function publicUrl(path: string): string | null {
  const base = publicBaseUrl();
  if (!base) return null;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${base}${clean}`;
}

export function telegramStartLink(username: string, payload: string): string {
  const user = username.trim().replace(/^@/, "");
  return `https://t.me/${user}?start=${encodeURIComponent(payload)}`;
}

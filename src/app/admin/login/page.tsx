"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";

export default function AdminLogin() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Unable to sign in.");
        return;
      }
      router.push("/admin/dashboard");
      router.refresh();
    } catch {
      setError("Unable to reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-aside">
        <div><DeskiLogo /></div>
        <div>
          <p className="eyebrow">Deski operations</p>
          <h1>Every inquiry, one clear picture.</h1>
          <p>Review agent runs, approve proposals, adjust company rules, and manage Telegram access from a single console.</p>
        </div>
        <p className="small" style={{ color: "#86a892" }}>Secure admin access · Deski</p>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">Admin console</p>
          <h2>Sign in</h2>
          <p>Enter the administrator password to continue.</p>
          <form onSubmit={submit}>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                required
              />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="button" disabled={busy}>{busy ? "Signing in…" : "Continue →"}</button>
          </form>
          <Link className="auth-back" href="/">← Back to home</Link>
        </div>
      </section>
    </main>
  );
}

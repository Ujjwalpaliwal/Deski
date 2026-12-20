import Link from "next/link";

export default function NotFound() {
  return (
    <main className="state-shell">
      <div className="state-card">
        <span className="state-code">404</span>
        <p className="eyebrow">Page not found</p>
        <h1>This page isn’t here.</h1>
        <p>The link may be incorrect, or the proposal may not be published yet.</p>
        <div className="state-actions">
          <Link className="button" href="/">Return home ↗</Link>
          <Link className="button ghost" href="/inquiry">Start an inquiry</Link>
        </div>
      </div>
    </main>
  );
}

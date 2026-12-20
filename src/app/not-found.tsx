import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";

export default function NotFound() {
  return (
    <main className="state-shell">
      <div className="state-card">
        <div style={{ marginBottom: 20 }}><DeskiLogo compact /></div>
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

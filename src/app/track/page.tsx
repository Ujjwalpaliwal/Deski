import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";
import EmailLookup from "@/components/email-lookup";

export const metadata = {
  title: "Find your proposals — Deski",
  description: "Enter the email you used with your inquiry to find all your Deski proposals.",
};

export default function TrackLookupPage() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="shell top">
          <DeskiLogo />
          <nav className="top-links" aria-label="Primary">
            <Link href="/#flow">How it works</Link>
            <Link href="/#approve">Approval</Link>
            <Link href="/#start">Start a brief</Link>
          </nav>
          <div className="landing-nav-actions">
            <Link className="nav-note" href="/admin/login">Admin login</Link>
            <Link className="button" href="/inquiry">Start a brief</Link>
          </div>
        </div>
      </header>

      <main>
        <div className="shell">
          <section className="lookup-hero">
            <p className="eyebrow">Proposal tracking</p>
            <h1 className="lookup-title">Find all your proposals by email.</h1>
            <p className="intro">
              Enter the email you used with your inquiry. You will see every request submitted with that email, its
              current status, and a link to its tracking page. You can also open the private tracking link from your
              original confirmation to follow one proposal.
            </p>
            <div className="card lookup-card">
              <EmailLookup />
            </div>
            <p className="small muted" style={{ marginTop: 20 }}>
              New request? <Link href="/inquiry">Start a brief</Link> · <Link href="/">Back to home</Link>
            </p>
          </section>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="shell landing-copyright">
          Copyright © 2026 Deski. Licensed under Apache-2.0.
        </div>
      </footer>
    </div>
  );
}

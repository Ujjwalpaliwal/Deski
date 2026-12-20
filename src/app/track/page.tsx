import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";
import EmailLookup from "@/components/email-lookup";

export const metadata = {
  title: "Find your proposals — deski",
  description: "Enter the email you used with your brief to find all your deski proposals.",
};

export default function TrackLookupPage() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="shell top">
          <DeskiLogo />
          <nav className="top-links" aria-label="Primary">
            <Link href="/#how">How it works</Link>
            <Link href="/#start">Send a brief</Link>
          </nav>
          <div className="landing-nav-actions">
            <Link className="nav-note" href="/admin/login">Admin</Link>
            <Link className="button" href="/#start">Send a brief</Link>
          </div>
        </div>
      </header>

      <main>
        <div className="shell">
          <section className="lookup-hero fade-up">
            <p className="eyebrow">Proposal tracking</p>
            <h1 className="lookup-title">Find all your proposals by email.</h1>
            <p className="intro">
              Enter the email you used when sending your brief. We’ll show every proposal submitted under it with a
              direct link to view, download, or request changes.
            </p>
            <div className="card lookup-card">
              <EmailLookup />
            </div>
            <p className="small muted" style={{ marginTop: 20 }}>
              New project? <Link href="/#start"><u>Send a brief</u></Link> · <Link href="/"><u>Back to home</u></Link>
            </p>
          </section>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="shell landing-copyright">
          Copyright © 2026 deski · <a href="mailto:ujjwalpaliwal35@gmail.com">ujjwalpaliwal35@gmail.com</a>
        </div>
      </footer>
    </div>
  );
}

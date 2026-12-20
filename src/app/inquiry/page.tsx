import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";
import InquiryWizard from "@/components/inquiry-wizard";

export default function InquiryPage() {
  return (
    <main className="form-shell">
      <aside className="form-aside">
        <div className="aside-brand"><DeskiLogo /></div>
        <p className="aside-label">Your project, clearly scoped</p>
        <div className="aside-item">
          <strong>Share the essentials</strong>
          <p>Tell us what you want to build and what success looks like.</p>
        </div>
        <div className="aside-item">
          <strong>We’ll review it carefully</strong>
          <p>Our system checks requirements against configured business rules.</p>
        </div>
        <div className="aside-item">
          <strong>Follow every step</strong>
          <p>Your private link shows the status saved by the system.</p>
        </div>
        <p className="aside-foot">deski · <a href="mailto:ujjwalpaliwal35@gmail.com">ujjwalpaliwal35@gmail.com</a></p>
      </aside>

      <section className="form-main">
        <Link className="back" href="/">← Back to home</Link>
        <InquiryWizard />
      </section>
    </main>
  );
}

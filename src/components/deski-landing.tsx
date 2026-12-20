import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";
import BriefComposer from "@/components/brief-composer";
import { RotatingWord } from "@/components/rotating-word";
import { getBotUsername } from "@/lib/telegram";

const CONTACT_EMAIL = "ujjwalpaliwal35@gmail.com";

export async function DeskiLanding() {
  const botUsername = await getBotUsername();
  const telegramUrl = botUsername ? `https://t.me/${botUsername}` : "";

  return (
    <div className="chat-landing">
      {/* High-contrast circular SVG animation */}
      <div className="ambient-layer" aria-hidden="true">
        <svg className="ambient-rings" viewBox="0 0 1200 760" fill="none" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="orbA" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#147d53" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#147d53" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="orbB" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#b9eb46" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#b9eb46" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0f6b47" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#8bd44b" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#0f6b47" stopOpacity="0.12" />
            </linearGradient>
          </defs>

          <circle className="orb-float-slow" cx="170" cy="180" r="220" fill="url(#orbA)" />
          <circle className="orb-float-med" cx="1030" cy="210" r="250" fill="url(#orbB)" />

          {/* Crisp concentric animated rings */}
          <circle className="ring-spin" cx="600" cy="390" r="300" stroke="url(#ringGrad)" strokeWidth="1.8" strokeDasharray="10 12" />
          <circle className="ring-spin-reverse" cx="600" cy="390" r="385" stroke="#147d53" strokeOpacity="0.22" strokeWidth="1.3" strokeDasharray="4 14" />
          <circle className="ring-pulse" cx="600" cy="390" r="465" stroke="#147d53" strokeOpacity="0.16" strokeWidth="1.2" />

          {/* Orbiting accent dots */}
          <g className="ring-spin">
            <circle cx="600" cy="90" r="6" fill="#147d53" fillOpacity="0.72" />
            <circle cx="900" cy="390" r="5" fill="#9fd65d" fillOpacity="0.9" />
          </g>
          <g className="ring-spin-reverse">
            <circle cx="215" cy="390" r="5.5" fill="#147d53" fillOpacity="0.58" />
            <circle cx="600" cy="775" r="7" fill="#a8e05a" fillOpacity="0.78" />
          </g>
        </svg>
      </div>

      <header className="chat-nav">
        <DeskiLogo />
        <nav className="chat-nav-links" aria-label="Quick links">
          <Link className="nav-note" href="/track">Track</Link>
          {telegramUrl && (
            <a className="nav-note" href={telegramUrl} target="_blank" rel="noreferrer">Telegram</a>
          )}
          <Link className="nav-note" href="/admin/login">Admin</Link>
        </nav>
      </header>

      <main className="chat-stage fade-up">
        <h1 className="chat-heading">
          What are we <RotatingWord />
        </h1>
        <p className="chat-sub">Drop your brief, email, and a password to protect your tracking.</p>

        <BriefComposer />
      </main>

      <footer className="chat-footer">
        <div className="chat-footer-links">
          <Link href="/track">Track by email</Link>
          <Link href="/inquiry">Full form</Link>
          <Link href="/admin/login">Admin</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </div>
        <div className="chat-footer-credit">
          <span>Made by <strong>Ujjwal Paliwal</strong></span>
          <a
            className="github-pill"
            href="https://github.com/Ujjwalpaliwal"
            target="_blank"
            rel="noreferrer"
            aria-label="Ujjwal Paliwal on GitHub"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
            </svg>
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}

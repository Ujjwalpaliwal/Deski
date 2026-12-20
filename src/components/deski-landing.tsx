import Link from "next/link";
import { DeskiLogo } from "@/components/deski-logo";
import InquiryWizard from "@/components/inquiry-wizard";
import EmailLookup from "@/components/email-lookup";
import { getBotUsername } from "@/lib/telegram";

const flow = [
  {
    number: "01",
    title: "Tell us what you need",
    text: "Describe the project in plain language on this page, or send /demo <brief> to the Telegram bot. No account is needed.",
  },
  {
    number: "02",
    title: "AI reads the requirements",
    text: "The agent extracts scope, modules, features, risks, budget, and deadline as structured data. Validation rejects broken output.",
  },
  {
    number: "03",
    title: "Business rules are checked",
    text: "Pricing, timeline, and the publication decision come from your configured rules, not from model guesses.",
  },
  {
    number: "04",
    title: "A proposal is generated",
    text: "The agent writes the proposal. It gets a private tracking link and a PDF. Clean proposals publish automatically; risky ones wait for approval.",
  },
  {
    number: "05",
    title: "You approve from Telegram or the portal",
    text: "Publish or reject from the admin console, or send /approve <proposalId> in Telegram. The bot and the portal update the same proposal.",
  },
  {
    number: "06",
    title: "Change requests go back to the AI",
    text: "A client or an admin can suggest changes. The agent rewrites the proposal, re-checks the rules, and creates a new version for approval.",
  },
];

const outputs = [
  ["Structured proposal", "Title, overview, scope, modules, features, deliverables, assumptions, and exclusions."],
  ["Rule-based estimate", "An indicative price range and delivery window calculated from your company settings."],
  ["Clear decision", "Every publication rule is recorded with a pass or fail result, so you can see why a proposal published or waited."],
  ["HTML, PDF, and tracking", "A private link, a downloadable PDF, and status updates saved on the server."],
];

const telegramCommands = [
  ["/demo <brief>", "Send requirements and start a proposal."],
  ["/approve <proposalId>", "Publish a proposal that is waiting for approval."],
  ["/reject <proposalId> [reason]", "Reject a proposal and mark the inquiry for revision."],
  ["/revise <proposalId> <changes>", "Tell the AI what to change. It rewrites the proposal and runs the rules again."],
];

const portalActions = [
  ["Review", "Open any inquiry, its agent runs, and every proposal version."],
  ["Approve or reject", "Approve and publish, or reject with a reason from the proposals page."],
  ["Ask the AI to revise", "Write the changes you want in the proposal panel and let the agent rework it."],
  ["Edit and download", "Adjust structured content directly or download the PDF."],
];

export async function DeskiLanding() {
  const botUsername = await getBotUsername();
  const telegramUrl = botUsername ? `https://t.me/${botUsername}` : "";

  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="shell top">
          <DeskiLogo />
          <nav className="top-links" aria-label="Primary">
            <a href="#flow">How it works</a>
            <a href="#approve">Approve</a>
            <a href="#revise">AI changes</a>
            <a href="#track">Track</a>
            <a href="#start">Start a brief</a>
          </nav>
          <div className="landing-nav-actions">
            <Link className="nav-note" href="/admin/login">Admin login</Link>
            <a className="button" href="#start">Start a brief</a>
          </div>
        </div>
      </header>

      <main>
        <div className="shell">
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-copy">
              <p className="eyebrow">Deski · from requirements to approved proposal</p>
              <h1 className="display" id="hero-title">
                From a project brief to a <em>clear proposal.</em>
              </h1>
              <p className="intro">
                Send your requirements in plain language. The AI agent reads them, checks your business rules, and
                creates a proposal. Approve it from Telegram or the admin portal. Ask the AI to change it when needed.
                Track it with your private link or by email.
              </p>
              <div className="hero-actions">
                <a className="button" href="#start">Start a brief <span aria-hidden="true">↗</span></a>
                {telegramUrl ? (
                  <a className="button ghost" href={telegramUrl} target="_blank" rel="noreferrer">Try in Telegram</a>
                ) : (
                  <a className="button ghost" href="#flow">See how it works</a>
                )}
              </div>
              <p className="hero-proof" style={{ marginTop: 22 }}>
                <i aria-hidden="true">✓</i>
                No signup · AI + rule-based pricing · Approval in Telegram or portal · Track by link or email
              </p>
            </div>

            <aside className="preview-card" aria-label="Example proposal output">
              <div className="preview-head">
                <div>
                  <p className="preview-kicker">Example output</p>
                  <p className="preview-title">Customer portal</p>
                </div>
                <span className="preview-badge">Structured</span>
              </div>
              <div className="preview-grid">
                <div className="preview-stat">
                  <b>₹48,000–₹72,000</b>
                  <span>Indicative range</span>
                </div>
                <div className="preview-stat">
                  <b>21 days</b>
                  <span>Estimated timeline</span>
                </div>
              </div>
              <div className="preview-lines">
                <div className="preview-line">
                  <span>Requirements</span>
                  <div className="preview-track"><i style={{ width: "100%" }} /></div>
                  <b>done</b>
                </div>
                <div className="preview-line">
                  <span>Business rules</span>
                  <div className="preview-track"><i style={{ width: "100%" }} /></div>
                  <b>checked</b>
                </div>
                <div className="preview-line">
                  <span>Proposal</span>
                  <div className="preview-track"><i style={{ width: "100%" }} /></div>
                  <b>drafted</b>
                </div>
                <div className="preview-line">
                  <span>Approval</span>
                  <div className="preview-track"><i style={{ width: "100%" }} /></div>
                  <b>portal / bot</b>
                </div>
              </div>
              <div className="preview-foot">
                <span>Approve in Telegram or admin</span>
                <span>HTML + PDF</span>
              </div>
            </aside>
          </section>

          <div className="trust" aria-label="Current capabilities">
            <div><b>AI + rules</b>Requirements checked before publish</div>
            <div><b>Telegram + portal</b>Approve from either place</div>
            <div><b>Link + email</b>Track one proposal or all</div>
          </div>

          <section className="landing-section" id="flow" aria-labelledby="flow-title">
            <div className="section-head">
              <p className="eyebrow">How it works</p>
              <h2 id="flow-title">One clear flow from brief to approved proposal.</h2>
              <p>
                The model handles language. Your configured rules handle price, timeline, and the publish decision.
                You approve, or ask for changes, from the tool you prefer.
              </p>
            </div>
            <div className="flow-grid">
              {flow.map((item) => (
                <article className="flow-card" key={item.number}>
                  <span className="step-number">{item.number}</span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="landing-section" id="output" aria-labelledby="output-title">
            <div className="section-head">
              <p className="eyebrow">What you get</p>
              <h2 id="output-title">Everything needed to send a useful proposal.</h2>
            </div>
            <div className="output-grid">
              {outputs.map(([title, text]) => (
                <article className="card output-card" key={title}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="landing-section" id="approve" aria-labelledby="approve-title">
            <div className="section-head">
              <p className="eyebrow">Approval</p>
              <h2 id="approve-title">Approve from the Telegram bot or the admin portal.</h2>
              <p>
                Both places act on the same proposal. A decision from one is saved and visible in the other.
              </p>
            </div>
            <div className="channel-grid">
              <article className="channel-card">
                <p className="eyebrow">In Telegram</p>
                <h3>Use commands in the bot</h3>
                <p className="channel-copy">
                  Admins authorize once with <code>/auth &lt;code&gt;</code> from Settings, then manage proposals from
                  the chat.
                </p>
                <div className="command-list">
                  {telegramCommands.map(([command, text]) => (
                    <div className="command-row" key={command}>
                      <code>{command}</code>
                      <span>{text}</span>
                    </div>
                  ))}
                </div>
                {telegramUrl && (
                  <a className="button ghost" style={{ marginTop: 18 }} href={telegramUrl} target="_blank" rel="noreferrer">
                    Open the Telegram bot
                  </a>
                )}
              </article>
              <article className="channel-card">
                <p className="eyebrow">In the admin portal</p>
                <h3>Review, approve, and edit</h3>
                <p className="channel-copy">Sign in at <Link href="/admin/login">/admin/login</Link>.</p>
                <div className="command-list">
                  {portalActions.map(([title, text]) => (
                    <div className="command-row" key={title}>
                      <code>{title}</code>
                      <span>{text}</span>
                    </div>
                  ))}
                </div>
              </article>
            </div>
          </section>

          <section className="landing-section" id="revise" aria-labelledby="revise-title">
            <div className="section-head">
              <p className="eyebrow">Changes</p>
              <h2 id="revise-title">Suggest changes. The AI reworks the proposal.</h2>
              <p>
                A client can request changes from the tracking page. An admin can ask from the proposals page or with
                <code> /revise</code> in Telegram. Deski sends the note back to the AI.
              </p>
            </div>
            <div className="revise-panel">
              <article className="card revise-card">
                <p className="eyebrow">You write</p>
                <p className="revise-quote">
                  “Add a payment gateway and an admin report page. Keep the current delivery window.”
                </p>
                <span className="small muted">Client note, admin note, or Telegram command</span>
              </article>
              <article className="card revise-card">
                <p className="eyebrow">Deski does</p>
                <ul className="check-list" style={{ margin: 0 }}>
                  <li>Updates the requirement analysis with the requested changes.</li>
                  <li>Re-calculates price and timeline from your business rules.</li>
                  <li>Writes a new proposal version and retires the old one.</li>
                  <li>Sends it for approval, or publishes it when every rule passes.</li>
                </ul>
              </article>
            </div>
          </section>

          <section className="landing-section" id="track" aria-labelledby="track-title">
            <div className="track-panel">
              <div>
                <p className="eyebrow">Tracking</p>
                <h2 id="track-title">Track one proposal or find them all.</h2>
                <p>
                  Every brief gets a private tracking link. It shows the live status, the proposal when it is ready,
                  and buttons to accept, decline, or request changes.
                </p>
                <p>
                  Sent more than one brief? Enter your email to list every proposal you submitted with it.
                </p>
                <ul className="check-list">
                  <li>Private link for live status and changes.</li>
                  <li>Email lookup for all proposals under one email.</li>
                  <li>Accept, decline, or request AI changes from the tracking page.</li>
                </ul>
              </div>
              <div className="card lookup-card">
                <p className="eyebrow" style={{ marginBottom: 14 }}>Find your proposals</p>
                <EmailLookup />
              </div>
            </div>
          </section>

          <section className="landing-section onboarding-section" id="start" aria-labelledby="start-title">
            <div className="onboarding-grid">
              <div className="onboarding-copy">
                <p className="eyebrow">Start a brief</p>
                <h2 id="start-title">Tell us what you need. Get a structured proposal.</h2>
                <p>
                  Fill in the three short steps here. You do not need an account to submit a public inquiry. We return a
                  private link so you can follow the run, and you can open the proposal when it is ready.
                </p>
                <ul className="check-list">
                  <li>Describe the project in at least 20 characters.</li>
                  <li>Add a budget or deadline if you have one. Both are optional.</li>
                  <li>Contact details stay out of the AI prompt.</li>
                  <li>Each proposal is checked against the configured rules before it publishes.</li>
                </ul>
                <div className="onboarding-telegram" id="telegram">
                  <p className="eyebrow">Prefer Telegram?</p>
                  {telegramUrl ? (
                    <a className="button ghost" href={telegramUrl} target="_blank" rel="noreferrer">
                      Open the Telegram bot
                    </a>
                  ) : (
                    <p className="small muted">
                      Add your bot token in the server settings to turn on the Telegram bot.
                    </p>
                  )}
                </div>
              </div>

              <div className="onboarding-card">
                <div className="form-main landing-main">
                  <InquiryWizard />
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="shell landing-footer-inner">
          <div>
            <DeskiLogo compact />
            <p>From project brief to a clear proposal.</p>
          </div>
          <div className="landing-footer-links">
            <a href="#flow">How it works</a>
            <a href="#approve">Approve</a>
            <a href="#revise">AI changes</a>
            <a href="#track">Track</a>
            <a href="#start">Start a brief</a>
            <Link href="/track">Find proposals by email</Link>
            <Link href="/admin/login">Admin login</Link>
            <Link href="/inquiry">Inquiry page</Link>
            <a href="/LICENSE.txt">Apache-2.0 license</a>
          </div>
        </div>
        <div className="shell landing-copyright">
          Copyright © 2026 Deski. Licensed under Apache-2.0.
        </div>
      </footer>
    </div>
  );
}

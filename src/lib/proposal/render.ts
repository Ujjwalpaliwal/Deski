import { escapeHtml } from "@/lib/html";
import type { ProposalContent } from "@/lib/schemas/agent";
import type { PricingResult } from "@/lib/engines/pricing";
import type { TimelineResult } from "@/lib/engines/timeline";
import type { CompanySettings } from "@/lib/settings-defaults";

const formatInr = (value: number) => `₹${value.toLocaleString("en-IN")}`;

function list(items: string[], empty = "None recorded."): string {
  if (!items.length) return `<li class="empty">${empty}</li>`;
  return items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
}

function detailList(items: { name: string; description: string }[], empty = "None recorded."): string {
  if (!items.length) return `<p class="empty">${empty}</p>`;
  return items
    .map(
      (item) => `
        <div class="detail">
          <h4>${escapeHtml(item.name)}</h4>
          <p>${escapeHtml(item.description)}</p>
        </div>`,
    )
    .join("");
}

export function renderProposalHtml(input: {
  content: ProposalContent;
  pricing: PricingResult;
  timeline: TimelineResult;
  settings: CompanySettings;
  client: { name?: string; email?: string; company?: string };
  inquiryId: string;
}): string {
  const { content, pricing, timeline, settings, client, inquiryId } = input;
  const company = settings.company.name;
  const range = `${formatInr(pricing.rangeMin)} – ${formatInr(pricing.rangeMax)}`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(content.projectTitle)} — Proposal</title>
  <style>
    :root { --ink:#10251c; --text:#24352c; --muted:#6f7e75; --line:#dce6dd; --green:#147d53; --deep:#0d3527; --lime:#d9f27a; --soft:#f2f7f2; --paper:#fff; }
    * { box-sizing: border-box; }
    body { margin:0; background:#e9eee9; color:var(--text); font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; font-size:13px; line-height:1.6; }
    .page { max-width:880px; margin:0 auto; background:var(--paper); box-shadow:0 24px 80px rgba(16,37,28,.12); }
    .cover { position:relative; overflow:hidden; padding:54px 60px 46px; background:radial-gradient(circle at 88% 12%,rgba(217,242,122,.24),transparent 34%),linear-gradient(135deg,#0d3527,#123f30 55%,#0a261d); color:#fff; }
    .cover:after { content:""; position:absolute; width:300px; height:300px; right:-120px; bottom:-190px; border:1px solid rgba(217,242,122,.35); border-radius:50%; box-shadow:0 0 0 42px rgba(217,242,122,.05),0 0 0 84px rgba(217,242,122,.04); }
    .brand-row { display:flex; align-items:center; justify-content:space-between; gap:20px; position:relative; z-index:1; }
    .brand { display:inline-flex; align-items:baseline; font-size:24px; font-weight:800; letter-spacing:-.055em; line-height:1; color:#f4fbf6; }
    .brand .brand-i { position:relative; display:inline-block; line-height:1; color:#f4fbf6; }
    .brand .brand-star { position:absolute; left:50%; top:-0.14em; width:0.46em; height:0.46em; transform:translateX(-50%); color:var(--lime); }
    .kind { padding:7px 12px; border:1px solid rgba(255,255,255,.28); border-radius:999px; font-size:9px; font-weight:800; letter-spacing:.16em; text-transform:uppercase; color:#e7f7ec; }
    .cover h1 { position:relative; z-index:1; max-width:680px; margin:44px 0 14px; font-size:38px; line-height:1.08; letter-spacing:-.045em; color:#fff; }
    .cover .lede { position:relative; z-index:1; max-width:640px; margin:0; color:#bcd5c7; font-size:14px; line-height:1.7; }
    .meta { position:relative; z-index:1; display:grid; grid-template-columns:repeat(3,1fr); gap:18px; margin-top:42px; padding-top:22px; border-top:1px solid rgba(255,255,255,.16); }
    .meta span { display:block; color:#8fb5a0; font-size:9px; font-weight:800; letter-spacing:.14em; text-transform:uppercase; margin-bottom:5px; }
    .meta strong { font-size:12px; font-weight:650; color:#f4fbf6; }
    .stats { display:grid; grid-template-columns:1.2fr 1fr 1fr; background:var(--soft); border-bottom:1px solid var(--line); }
    .stat { padding:24px 28px; border-right:1px solid var(--line); }
    .stat:last-child { border-right:0; }
    .stat span { display:block; color:var(--muted); font-size:9px; font-weight:800; letter-spacing:.14em; text-transform:uppercase; }
    .stat b { display:block; margin-top:8px; color:var(--ink); font-size:20px; line-height:1.2; letter-spacing:-.03em; }
    .content { padding:46px 60px 56px; }
    section { margin:0 0 38px; }
    section:last-child { margin-bottom:0; }
    h2 { display:flex; align-items:center; gap:12px; margin:0 0 16px; font-size:11px; font-weight:800; letter-spacing:.16em; text-transform:uppercase; color:var(--green); }
    h2:before { content:""; width:18px; height:2px; background:var(--green); }
    h3 { margin:0 0 8px; color:var(--ink); font-size:17px; letter-spacing:-.02em; }
    h4 { margin:0 0 5px; color:var(--ink); font-size:13px; }
    p { margin:0 0 10px; }
    .prose { color:#415247; line-height:1.75; }
    ul { margin:0; padding-left:20px; }
    li { margin:0 0 7px; padding-left:2px; }
    li::marker { color:var(--green); }
    .empty { color:var(--muted); font-style:italic; list-style:none; margin-left:-20px; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
    .card { border:1px solid var(--line); border-radius:14px; padding:18px 20px; background:#fbfdfb; }
    .card p { color:#53645a; margin:0; }
    .detail-grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
    .detail { border:1px solid var(--line); border-left:3px solid var(--green); border-radius:10px; padding:14px 16px; background:#fbfdfb; }
    .detail p { margin:0; color:#53645a; }
    .callout { border-radius:16px; background:linear-gradient(135deg,var(--deep),#155c43); color:#eaf7ef; padding:24px 26px; }
    .callout span { display:block; margin-bottom:8px; color:var(--lime); font-size:9px; font-weight:800; letter-spacing:.16em; text-transform:uppercase; }
    .callout b { display:block; font-size:22px; letter-spacing:-.03em; color:#fff; }
    .callout p { margin:10px 0 0; color:#c7e2d1; }
    .note { margin-top:12px; padding:11px 14px; border-radius:10px; background:#fff7e8; color:#7b541c; font-size:12px; }
    .split { display:grid; grid-template-columns:1fr 1fr; gap:22px; }
    .split h3 { font-size:12px; letter-spacing:.04em; text-transform:uppercase; color:var(--muted); }
    footer { padding:26px 60px 34px; border-top:1px solid var(--line); background:#f7faf7; color:var(--muted); font-size:10px; }
    footer strong { color:var(--ink); }
    @media print { body { background:#fff; font-size:11px; } .page { max-width:none; box-shadow:none; } .cover { padding:40px 44px; } .content { padding:34px 44px; } .stats,.grid,.detail-grid,.split { break-inside:avoid; } section { break-inside:avoid; } footer { padding:20px 44px; } }
    @media (max-width:700px) { .cover,.content,footer { padding-left:24px; padding-right:24px; } .cover h1 { font-size:30px; } .meta,.stats,.grid,.detail-grid,.split { grid-template-columns:1fr; } .stat { border-right:0; border-bottom:1px solid var(--line); } }
  </style>
</head>
<body>
  <article class="page">
    <header class="cover">
      <div class="brand-row">
        <div class="brand">${
          /^deski$/i.test(company.trim())
            ? `desk<span class="brand-i">ı<svg class="brand-star" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.2c.55 6.05 4.75 10.25 10.8 10.8-6.05.55-10.25 4.75-10.8 10.8-.55-6.05-4.75-10.25-10.8-10.8C7.25 11.45 11.45 7.25 12 1.2Z"/></svg></span>`
            : `${escapeHtml(company)}`
        }</div>
        <div class="kind">Project proposal</div>
      </div>
      <h1>${escapeHtml(content.projectTitle)}</h1>
      <p class="lede">${escapeHtml(content.overview)}</p>
      <div class="meta">
        <div><span>Prepared for</span><strong>${escapeHtml(client.name || client.company || "Not provided")}</strong></div>
        <div><span>Company</span><strong>${escapeHtml(client.company || "—")}</strong></div>
        <div><span>Reference</span><strong>${escapeHtml(inquiryId)}</strong></div>
      </div>
    </header>

    <div class="stats">
      <div class="stat"><span>Indicative investment</span><b>${escapeHtml(range)}</b></div>
      <div class="stat"><span>Estimated duration</span><b>${escapeHtml(String(timeline.estimatedDurationDays))} days</b></div>
      <div class="stat"><span>Scope</span><b>${content.modules.length} modules · ${content.features.length} features</b></div>
    </div>

    <div class="content">
      <section>
        <h2>Objectives</h2>
        <ul>${list(content.objectives)}</ul>
      </section>

      <section>
        <h2>Scope</h2>
        <p class="prose">${escapeHtml(content.scopeSummary)}</p>
      </section>

      <section>
        <h2>Modules</h2>
        <div class="detail-grid">${detailList(content.modules)}</div>
      </section>

      <section>
        <h2>Features</h2>
        <div class="detail-grid">${detailList(content.features)}</div>
      </section>

      <section>
        <h2>Deliverables</h2>
        <ul>${list(content.deliverables)}</ul>
      </section>

      <section>
        <h2>Investment</h2>
        <div class="grid">
          <div class="callout">
            <span>Indicative build range</span>
            <b>${escapeHtml(range)}</b>
            <p>${escapeHtml(pricing.currency)}${pricing.clientBudgetInr ? ` · client budget ₹${pricing.clientBudgetInr.toLocaleString("en-IN")}` : ""}</p>
          </div>
          <div class="card"><p>${escapeHtml(pricing.explanation)}</p></div>
        </div>
        ${(content.costBreakdown || []).length ? `
          <div class="card" style="margin-top:14px;padding:12px 18px;">
            <table style="width:100%;border-collapse:collapse;font-size:12px;">
              <thead>
                <tr style="border-bottom:1px solid var(--line);color:var(--muted);text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.08em;">
                  <th style="padding:8px 4px;">Item</th>
                  <th style="padding:8px 4px;">Estimate (INR)</th>
                  <th style="padding:8px 4px;">Note</th>
                </tr>
              </thead>
              <tbody>
                ${(content.costBreakdown || []).map((row) => `
                  <tr style="border-bottom:1px solid var(--line);">
                    <td style="padding:9px 4px;font-weight:600;color:var(--ink);">${escapeHtml(row.item)}</td>
                    <td style="padding:9px 4px;white-space:nowrap;color:var(--green);font-weight:700;">${escapeHtml(row.estimateInr)}</td>
                    <td style="padding:9px 4px;color:var(--muted);">${escapeHtml(row.note || "")}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>` : ""}
      </section>

      ${(content.deploymentNotes || []).length || pricing.deploymentEstimateInr ? `
      <section>
        <h2>Deployment &amp; Hosting</h2>
        ${pricing.deploymentEstimateInr ? `<p class="prose"><strong>Typical recurring cost:</strong> ₹${pricing.deploymentEstimateInr.min.toLocaleString("en-IN")} – ₹${pricing.deploymentEstimateInr.max.toLocaleString("en-IN")}/year. ${escapeHtml(pricing.deploymentEstimateInr.note)}</p>` : ""}
        ${(content.deploymentNotes || []).length ? `<ul>${list(content.deploymentNotes || [])}</ul>` : ""}
      </section>` : ""}

      <section>
        <h2>Delivery</h2>
        <div class="grid">
          <div class="callout">
            <span>Estimated duration</span>
            <b>${escapeHtml(String(timeline.estimatedDurationDays))} calendar days</b>
            <p>Recommended window: ${escapeHtml(timeline.recommendedCompletion)}</p>
          </div>
          <div class="card"><p>${timeline.unrealisticDeadline ? "The requested deadline is shorter than the configured estimate and is not promised." : "The requested timeline is aligned with the configured estimate."}</p></div>
        </div>
        ${timeline.unrealisticDeadline ? '<p class="note">The requested deadline is shorter than the estimate. We will confirm feasibility before committing to a date.</p>' : ""}
      </section>

      <section class="split">
        <div><h3>Assumptions</h3><ul>${list(content.assumptions)}</ul></div>
        <div><h3>Exclusions</h3><ul>${list(content.exclusions)}</ul></div>
      </section>

      <section>
        <h2>Terms</h2>
        <ul>${list(settings.terms, "No additional terms configured.")}</ul>
      </section>
    </div>

    <footer>
      <strong>${escapeHtml(company)}</strong> · ${escapeHtml(settings.company.contactEmail)} · ${escapeHtml(settings.company.contactPhone)}<br />
      ${escapeHtml(settings.company.website)} · ${escapeHtml(settings.company.address)}
    </footer>
  </article>
</body>
</html>`;
}

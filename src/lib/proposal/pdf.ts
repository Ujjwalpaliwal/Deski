import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ProposalContent } from "@/lib/schemas/agent";
import type { PricingResult } from "@/lib/engines/pricing";
import type { TimelineResult } from "@/lib/engines/timeline";
import type { CompanySettings } from "@/lib/settings-defaults";

function pdfSafe(value: string): string {
  return value
    .replace(/\u20B9/g, "INR ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > width) {
      if (current) lines.push(current);
      current = word;
    } else current = next;
  }
  if (current) lines.push(current);
  return lines;
}

export async function renderProposalPdf(input: {
  content: ProposalContent;
  pricing: PricingResult;
  timeline: TimelineResult;
  settings: CompanySettings;
  client: { name?: string; company?: string };
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  let page = doc.addPage([595, 842]);
  let y = 800;

  const ensure = (need = 40) => {
    if (y < need) {
      page = doc.addPage([595, 842]);
      y = 800;
    }
  };

  const write = (text: string, size = 11, useBold = false) => {
    for (const line of wrap(pdfSafe(text), useBold ? 78 : 88)) {
      ensure();
      page.drawText(line, { x: 50, y, size, font: useBold ? bold : font, color: rgb(0.1, 0.11, 0.1) });
      y -= size + 6;
    }
  };

  const heading = (text: string) => {
    y -= 10;
    write(text, 13, true);
  };

  write(input.settings.company.name, 12, true);
  write(input.content.projectTitle, 18, true);
  write(`Prepared for ${input.client.name || input.client.company || "the client"}`);
  heading("Overview");
  write(input.content.overview);
  heading("Objectives");
  input.content.objectives.forEach((item) => write(`• ${item}`));
  heading("Scope");
  write(input.content.scopeSummary);
  heading("Pricing");
  write(`Indicative range: INR ${input.pricing.rangeMin.toLocaleString("en-IN")} - ${input.pricing.rangeMax.toLocaleString("en-IN")}`);
  write(input.pricing.explanation);
  if (input.content.costBreakdown?.length) {
    input.content.costBreakdown.forEach((row) => write(`• ${row.item}: ${row.estimateInr}${row.note ? ` (${row.note})` : ""}`));
  }
  if (input.content.deploymentNotes?.length || input.pricing.deploymentEstimateInr) {
    heading("Deployment & Hosting");
    if (input.pricing.deploymentEstimateInr) {
      write(`Typical recurring cost: INR ${input.pricing.deploymentEstimateInr.min} - ${input.pricing.deploymentEstimateInr.max}/year. ${input.pricing.deploymentEstimateInr.note}`);
    }
    (input.content.deploymentNotes || []).forEach((item) => write(`• ${item}`));
  }
  heading("Timeline");
  write(`Estimated duration: ${input.timeline.estimatedDurationDays} days. Recommended completion: ${input.timeline.recommendedCompletion}.`);
  heading("Deliverables");
  input.content.deliverables.forEach((item) => write(`• ${item}`));
  heading("Assumptions");
  input.content.assumptions.forEach((item) => write(`• ${item}`));
  heading("Exclusions");
  input.content.exclusions.forEach((item) => write(`• ${item}`));
  heading("Terms");
  input.settings.terms.forEach((item) => write(`• ${item}`));
  heading("Contact");
  write(`${input.settings.company.name} ${input.settings.company.contactEmail}`);
  return doc.save();
}

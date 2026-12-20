import type { Analysis } from "../schemas/agent";
import type { CompanySettings } from "../settings-defaults";

export type TimelineResult = {
  asOf: string;
  estimatedDurationDays: number;
  availableCalendarDays: number | null;
  requestedDeadline: string | null;
  unrealisticDeadline: boolean;
  recommendedCompletion: string;
  assumptions: string[];
  risks: string[];
};

export function parseDeadline(raw?: string | null, iso?: string | null, now = new Date()): Date | null {
  if (iso) {
    const parsedIso = new Date(iso);
    if (!Number.isNaN(parsedIso.getTime())) return parsedIso;
  }
  if (!raw) return null;
  const direct = new Date(raw);
  if (!Number.isNaN(direct.getTime())) return direct;
  const weeks = raw.match(/(\d+)\s*weeks?/i);
  if (weeks) return new Date(now.getTime() + Number(weeks[1]) * 7 * 86400000);
  const days = raw.match(/(\d+)\s*days?/i);
  if (days) return new Date(now.getTime() + Number(days[1]) * 86400000);
  const months = raw.match(/(\d+)\s*months?/i);
  if (months) return new Date(now.getTime() + Number(months[1]) * 30 * 86400000);
  return null;
}

export function calculateTimeline(
  analysis: Analysis,
  settings: CompanySettings,
  clientDeadlineRaw?: string | null,
  now = new Date(),
): TimelineResult {
  const moduleCount = Math.max(1, analysis.modules.length);
  const estimatedDurationDays =
    settings.timeline.baseDays[analysis.projectCategory] +
    settings.timeline.complexityExtraDays[analysis.complexity] +
    settings.timeline.daysPerModule * Math.max(0, moduleCount - 1);
  const deadline = parseDeadline(clientDeadlineRaw ?? analysis.providedDeadline.raw, analysis.providedDeadline.dateIso, now);
  const availableCalendarDays = deadline ? Math.floor((deadline.getTime() - now.getTime()) / 86400000) : null;
  const unrealisticDeadline = availableCalendarDays !== null && availableCalendarDays < estimatedDurationDays;
  const recommended = new Date(now.getTime() + estimatedDurationDays * 86400000);

  const risks: string[] = [];
  if (unrealisticDeadline) risks.push("Requested deadline is shorter than the configured estimate.");
  if (analysis.complexity === "very_high") risks.push("Very high complexity increases schedule uncertainty.");
  if (analysis.technicalDependencies.length > 3) risks.push("Multiple technical dependencies may extend delivery.");

  return {
    asOf: now.toISOString(),
    estimatedDurationDays,
    availableCalendarDays,
    requestedDeadline: deadline ? deadline.toISOString() : null,
    unrealisticDeadline,
    recommendedCompletion: recommended.toISOString().slice(0, 10),
    assumptions: [
      "Duration uses configured base days, complexity extras and per-module days.",
      "Calendar days are counted from the server date at calculation time.",
      "The recommended date is an estimate, not a contractual delivery commitment.",
    ],
    risks,
  };
}

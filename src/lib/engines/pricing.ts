import type { Analysis } from "../schemas/agent";
import type { CategoryKey, CompanySettings, Complexity } from "../settings-defaults";

export type PricingResult = {
  currency: "INR";
  category: CategoryKey;
  complexity: Complexity;
  moduleCount: number;
  rangeMin: number;
  rangeMax: number;
  midpoint: number;
  companyMinimum: number;
  clientBudgetInr: number | null;
  budgetSufficient: boolean | null;
  insufficientBudget: boolean;
  explanation: string;
  assumptions: string[];
  usedConfiguredRates: boolean;
};

export function parseInrAmount(raw?: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹,\s]/g, "").match(/(\d+(?:\.\d+)?)/);
  if (!cleaned) return null;
  const value = Number(cleaned[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (/lakh|lac/i.test(raw)) return Math.round(value * 100000);
  if (/k\b/i.test(raw) && value < 1000) return Math.round(value * 1000);
  return Math.round(value);
}

function roundToHundred(value: number): number {
  return Math.max(0, Math.round(value / 100) * 100);
}

export function calculatePricing(analysis: Analysis, settings: CompanySettings, clientBudgetRaw?: string | null): PricingResult {
  const category = analysis.projectCategory;
  const rates = settings.pricing.categories[category];
  const multiplier = settings.pricing.complexityMultipliers[analysis.complexity];
  const moduleCount = Math.max(1, analysis.modules.length);
  const extra = rates.perModule * Math.max(0, moduleCount - 1);
  const rangeMin = roundToHundred(Math.max(settings.pricing.companyMinimum, rates.min * multiplier + extra * 0.5));
  const rangeMax = roundToHundred(Math.max(rangeMin, rates.max * multiplier + extra));
  const midpoint = roundToHundred((rangeMin + rangeMax) / 2);
  const fromClient = parseInrAmount(clientBudgetRaw) ?? analysis.providedBudget.amountInr;
  const clientBudgetInr = fromClient && fromClient > 0 ? fromClient : null;
  const insufficientBudget = clientBudgetInr !== null && clientBudgetInr < settings.pricing.companyMinimum;
  const budgetSufficient = clientBudgetInr === null ? null : clientBudgetInr >= rangeMin;

  const explanation = [
    `Category ${category.replaceAll("_", " ")} uses configured bounds ₹${rates.min.toLocaleString("en-IN")}–₹${rates.max.toLocaleString("en-IN")}.`,
    `Complexity ${analysis.complexity} applies multiplier ${multiplier}.`,
    `${moduleCount} module(s) add configured per-module cost of ₹${rates.perModule.toLocaleString("en-IN")} after the first module.`,
    `Company minimum is ₹${settings.pricing.companyMinimum.toLocaleString("en-IN")}.`,
    clientBudgetInr === null
      ? "No client budget was provided, so the range is indicative."
      : `Client budget of ₹${clientBudgetInr.toLocaleString("en-IN")} is ${budgetSufficient ? "within or above" : "below"} the calculated minimum.`,
  ].join(" ");

  return {
    currency: "INR",
    category,
    complexity: analysis.complexity,
    moduleCount,
    rangeMin,
    rangeMax,
    midpoint,
    companyMinimum: settings.pricing.companyMinimum,
    clientBudgetInr,
    budgetSufficient,
    insufficientBudget,
    explanation,
    assumptions: [
      "Figures are indicative ranges from configured company rates, not a guaranteed quotation.",
      "Final commercials require a signed agreement.",
    ],
    usedConfiguredRates: true,
  };
}

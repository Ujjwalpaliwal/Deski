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
  budgetAligned: boolean;
  budgetSufficient: boolean | null;
  insufficientBudget: boolean;
  deploymentEstimateInr: { min: number; max: number; note: string };
  explanation: string;
  assumptions: string[];
  usedConfiguredRates: boolean;
};

export function parseInrAmount(raw?: string | null): number | null {
  if (!raw) return null;
  const text = raw.toLowerCase().replace(/,/g, "").replace(/₹/g, " ");
  const matches = Array.from(text.matchAll(/(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|l|k)?\b/g));
  if (!matches.length) return null;
  const values = matches
    .map((m) => {
      const n = Number(m[1]);
      if (!Number.isFinite(n) || n <= 0) return 0;
      const unit = m[2] || "";
      if (unit.startsWith("l")) return Math.round(n * 100000);
      if (unit === "k") return Math.round(n * 1000);
      return Math.round(n);
    })
    .filter((v) => v > 0);
  if (!values.length) return null;

  const lastUnit = matches[matches.length - 1]?.[2] || "";
  if (values.length >= 2 && lastUnit === "k" && values[0] < 1000) {
    values[0] = values[0] * 1000;
  } else if (values.length >= 2 && lastUnit.startsWith("l") && values[0] < 100) {
    values[0] = values[0] * 100000;
  }
  return Math.max(...values);
}

function roundToHundred(value: number): number {
  return Math.max(0, Math.round(value / 100) * 100);
}

function estimateDeploymentInr(category: CategoryKey): { min: number; max: number; note: string } {
  switch (category) {
    case "static_website":
      return {
        min: 800,
        max: 2500,
        note: "Domain (~₹800–₹1,200/yr) + free hosting (Vercel/Netlify/Cloudflare) or basic shared hosting (~₹1,500–₹2,500/yr). Extra integrations/APIs are charged separately as fixed add-ons.",
      };
    case "ecommerce":
    case "custom_integration":
      return {
        min: 2500,
        max: 12000,
        note: "Domain (~₹800–₹1,200/yr) + managed server/DB hosting (~₹500–₹1,500/mo on starter tiers). Extra technologies (payment gateways, WhatsApp/SMS/email/AI APIs) are billed separately at fixed/actual rates.",
      };
    default:
      return {
        min: 1000,
        max: 6000,
        note: "Domain (~₹800–₹1,200/yr) + starter hosting & DB (free tier to ~₹500/mo on Render/Vercel/MongoDB Atlas). Extra technologies/APIs are quoted separately as fixed add-ons.",
      };
  }
}

export function calculatePricing(
  analysis: Analysis,
  settings: CompanySettings,
  clientBudgetRaw?: string | null,
): PricingResult {
  const category = analysis.projectCategory;
  const rates = settings.pricing.categories[category];
  const multiplier = settings.pricing.complexityMultipliers[analysis.complexity];
  const moduleCount = Math.max(1, analysis.modules.length);
  const billableExtraModules = Math.min(4, Math.max(0, moduleCount - 1));
  const extra = rates.perModule * billableExtraModules;

  // Keep calculated base price strictly inside configured category bounds [rates.min, rates.max].
  // Extra technologies / third-party APIs are stated separately as fixed add-ons.
  const rawMin = Math.max(settings.pricing.companyMinimum, rates.min * multiplier + extra * 0.4);
  const rawMax = Math.max(rawMin, rates.min * multiplier + (rates.max - rates.min) * 0.65 + extra);
  let rangeMin = roundToHundred(Math.min(rates.max, Math.max(rates.min, rawMin)));
  let rangeMax = roundToHundred(Math.min(rates.max, Math.max(rangeMin, rawMax)));

  const fromClient = parseInrAmount(clientBudgetRaw) ?? analysis.providedBudget.amountInr;
  const clientBudgetInr = fromClient && fromClient > 0 ? fromClient : null;
  const insufficientBudget = clientBudgetInr !== null && clientBudgetInr < Math.min(settings.pricing.companyMinimum, rates.min);
  let budgetAligned = false;

  if (clientBudgetInr !== null && !insufficientBudget) {
    if (clientBudgetInr < rangeMax) {
      // Respect tight client budget when it is at or above minimum.
      budgetAligned = true;
      rangeMin = Math.max(settings.pricing.companyMinimum, roundToHundred(clientBudgetInr * 0.8));
      rangeMax = Math.max(rangeMin, roundToHundred(clientBudgetInr));
    }
    // If client budget exceeds the calculated range ("overpay is fine"), keep the fair quote
    // and mark budget as comfortably sufficient — never inflate unnecessarily.
  }

  const midpoint = roundToHundred((rangeMin + rangeMax) / 2);
  const budgetSufficient = clientBudgetInr === null ? null : !insufficientBudget && clientBudgetInr >= rangeMin;
  const deploymentEstimateInr = estimateDeploymentInr(category);

  const bandLabel = `₹${rates.min.toLocaleString("en-IN")}–₹${rates.max.toLocaleString("en-IN")}`;
  const explanation = [
    `Standard band for ${category.replaceAll("_", " ")} is ${bandLabel} (${analysis.complexity} complexity, ${moduleCount} module${moduleCount === 1 ? "" : "s"}).`,
    clientBudgetInr === null
      ? "No client budget was provided, so this uses our standard Indian-market range."
      : insufficientBudget
        ? `Client budget of ₹${clientBudgetInr.toLocaleString("en-IN")} is below our minimum of ₹${settings.pricing.companyMinimum.toLocaleString("en-IN")}.`
        : budgetAligned
          ? `Adjusted to fit your stated budget of ₹${clientBudgetInr.toLocaleString("en-IN")} (core scope prioritized; extra features/technologies can be added at fixed rates).`
          : `Your budget of ₹${clientBudgetInr.toLocaleString("en-IN")} comfortably covers this scope (overpay/buffer can be used for extra features or priority delivery).`,
    `Deployment/hosting estimate: ₹${deploymentEstimateInr.min.toLocaleString("en-IN")}–₹${deploymentEstimateInr.max.toLocaleString("en-IN")}/year. Extra technologies/APIs (if needed) are fixed separately.`,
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
    budgetAligned,
    budgetSufficient,
    insufficientBudget,
    deploymentEstimateInr,
    explanation,
    assumptions: [
      "Base build pricing covers core scope in INR (₹) within our standard bands.",
      "Extra technologies and third-party services (domain, paid hosting, SMS/WhatsApp/email/AI APIs, payment gateways) are quoted as separate fixed add-ons.",
      "Final commercials are confirmed before work begins.",
    ],
    usedConfiguredRates: true,
  };
}

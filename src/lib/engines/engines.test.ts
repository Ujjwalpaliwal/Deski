import assert from "node:assert/strict";
import test from "node:test";
import { calculatePricing, parseInrAmount } from "./pricing";
import { calculateTimeline } from "./timeline";
import { decidePublication } from "./decision";
import { DEFAULT_SETTINGS } from "../settings-defaults";
import type { Analysis } from "../schemas/agent";

const analysis: Analysis = {
  projectCategory: "static_website",
  projectType: "Marketing site",
  complexity: "low",
  requestedFeatures: ["Home", "Contact"],
  businessObjectives: ["Lead capture"],
  functionalRequirements: ["Contact form"],
  nonFunctionalRequirements: ["Mobile friendly"],
  providedBudget: { present: true, amountInr: 2500, raw: "2500", source: "client" },
  providedDeadline: { present: false, dateIso: null, raw: null, source: "missing" },
  missingInformation: [],
  criticalMissingInformation: [],
  explicitClientConstraints: [],
  technicalDependencies: [],
  potentialRisks: [],
  unrealisticExpectations: [],
  budgetConcerns: [],
  deadlineConcerns: [],
  technicalRisks: [],
  unresolvedTechnicalRisks: [],
  modules: [{ name: "Site", description: "Pages", estimatedEffort: "low" }],
  features: ["Home"],
  deliverables: ["Website"],
  assumptions: [],
  exclusions: [],
  providedFacts: ["Budget 2500"],
  inferredFacts: [],
};

test("parse INR amounts", () => {
  assert.equal(parseInrAmount("₹2,500"), 2500);
  assert.equal(parseInrAmount("2 lakh"), 200000);
  assert.equal(parseInrAmount("10k - 15k"), 15000);
  assert.equal(parseInrAmount("10 - 15k"), 15000);
});

test("static website pricing respects 1000-6000 band and client budget", () => {
  const result = calculatePricing(analysis, DEFAULT_SETTINGS, "2500");
  assert.equal(result.rangeMin >= 1000, true);
  assert.equal(result.rangeMax <= 2500, true);
  assert.equal(result.budgetAligned, true);
  assert.equal(result.budgetSufficient, true);
});

test("static website allows overpay without inflating beyond 6000", () => {
  const result = calculatePricing(analysis, DEFAULT_SETTINGS, "15000");
  assert.equal(result.rangeMin >= 1000, true);
  assert.equal(result.rangeMax <= 6000, true);
  assert.equal(result.budgetSufficient, true);
});

test("web app and full application bands match configured limits", () => {
  const noBudget = { present: false, amountInr: null, raw: null, source: "missing" as const };
  const webApp = calculatePricing(
    { ...analysis, projectCategory: "dynamic_website", complexity: "medium", providedBudget: noBudget },
    DEFAULT_SETTINGS,
    null,
  );
  assert.equal(webApp.rangeMin >= 6000, true);
  assert.equal(webApp.rangeMax <= 26000, true);

  const fullApp = calculatePricing(
    { ...analysis, projectCategory: "ecommerce", complexity: "high", providedBudget: noBudget },
    DEFAULT_SETTINGS,
    null,
  );
  assert.equal(fullApp.rangeMin >= 10000, true);
  assert.equal(fullApp.rangeMax <= 80000, true);
});

test("tight client budget aligns dynamic website pricing", () => {
  const dynamicAnalysis: Analysis = {
    ...analysis,
    projectCategory: "dynamic_website",
    complexity: "medium",
    modules: Array.from({ length: 6 }, (_, i) => ({
      name: `Module ${i + 1}`,
      description: "Feature",
      estimatedEffort: "medium" as const,
    })),
  };
  const result = calculatePricing(dynamicAnalysis, DEFAULT_SETTINGS, "8000");
  assert.equal(result.budgetAligned, true);
  assert.equal(result.rangeMax <= 8000, true);
  assert.equal(result.deploymentEstimateInr.min > 0, true);
});

test("insufficient budget is detected against company minimum", () => {
  const result = calculatePricing(analysis, DEFAULT_SETTINGS, "500");
  assert.equal(result.insufficientBudget, true);
});

test("unrealistic deadlines are flagged", () => {
  const now = new Date("2026-01-01");
  const result = calculateTimeline(
    { ...analysis, complexity: "high", projectCategory: "ecommerce" },
    DEFAULT_SETTINGS,
    "2026-01-03",
    now,
  );
  assert.equal(result.unrealisticDeadline, true);
});

test("supervised mode always escalates", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    autonomy: { ...DEFAULT_SETTINGS.autonomy, mode: "supervised" as const },
  };
  const pricing = calculatePricing(analysis, settings, "3000");
  const timeline = calculateTimeline(analysis, settings, null, new Date("2026-01-01"));
  const decision = decidePublication({
    analysis,
    pricing,
    timeline,
    settings,
    structuredOutputValid: true,
  });
  assert.equal(decision.decision, "escalate");
});

test("autonomous mode publishes when rules pass", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    autonomy: { ...DEFAULT_SETTINGS.autonomy, mode: "autonomous" as const, paused: false },
  };
  const pricing = calculatePricing(analysis, settings, "3000");
  const timeline = calculateTimeline(analysis, settings, null, new Date("2026-01-01"));
  const decision = decidePublication({
    analysis,
    pricing,
    timeline,
    settings,
    structuredOutputValid: true,
  });
  assert.equal(decision.decision, "publish");
});

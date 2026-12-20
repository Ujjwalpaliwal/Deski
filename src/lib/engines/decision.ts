import type { Analysis } from "../schemas/agent";
import type { PricingResult } from "./pricing";
import type { TimelineResult } from "./timeline";
import type { CompanySettings, Complexity } from "../settings-defaults";

const complexityRank: Record<Complexity, number> = { low: 1, medium: 2, high: 3, very_high: 4 };

export type DecisionResult = {
  decision: "publish" | "escalate";
  reason: string;
  rulesEvaluated: { rule: string; passed: boolean; detail: string }[];
  riskLevel: "low" | "medium" | "high";
  timestamp: string;
};

export function decidePublication(input: {
  analysis: Analysis;
  pricing: PricingResult;
  timeline: TimelineResult;
  settings: CompanySettings;
  structuredOutputValid: boolean;
}): DecisionResult {
  const { analysis, pricing, timeline, settings, structuredOutputValid } = input;
  const rules: DecisionResult["rulesEvaluated"] = [];

  const add = (rule: string, passed: boolean, detail: string) => {
    rules.push({ rule, passed, detail });
  };

  add("structured_output_valid", structuredOutputValid, structuredOutputValid ? "Proposal JSON validated." : "Structured output failed validation.");
  add("automation_not_paused", !settings.autonomy.paused, settings.autonomy.paused ? "Autonomy is paused." : "Autonomy is active.");
  add(
    "mode_allows_publish",
    settings.autonomy.mode === "autonomous",
    `Mode is ${settings.autonomy.mode}.`,
  );

  const missingCritical = analysis.criticalMissingInformation.length > 0;
  add("critical_requirements_present", !missingCritical, missingCritical ? analysis.criticalMissingInformation.join("; ") : "No critical gaps recorded.");

  const overComplexity =
    complexityRank[analysis.complexity] > complexityRank[settings.timeline.maxComplexityForAutonomy];
  add(
    "complexity_within_limit",
    !overComplexity,
    `Complexity ${analysis.complexity}; autonomy limit ${settings.timeline.maxComplexityForAutonomy}.`,
  );

  add(
    "deadline_realistic",
    !timeline.unrealisticDeadline,
    timeline.unrealisticDeadline ? "Available calendar days are below the configured estimate." : "Deadline is within the estimate or was not provided.",
  );

  add(
    "budget_meets_minimum",
    !pricing.insufficientBudget,
    pricing.insufficientBudget ? "Client budget is below company minimum." : "Budget meets company minimum or was not provided.",
  );

  const financialExposure = pricing.rangeMax > settings.pricing.maxAutonomousAmount;
  add(
    "financial_exposure_within_limit",
    !financialExposure,
    `Range max ₹${pricing.rangeMax.toLocaleString("en-IN")} vs autonomous cap ₹${settings.pricing.maxAutonomousAmount.toLocaleString("en-IN")}.`,
  );

  const unresolvedTech = analysis.unresolvedTechnicalRisks.length > 0;
  add("technical_risks_resolved", !unresolvedTech, unresolvedTech ? analysis.unresolvedTechnicalRisks.join("; ") : "No unresolved technical risks recorded.");

  const failed = rules.filter((rule) => !rule.passed);
  const publishableFailures = failed.filter((rule) => rule.rule !== "mode_allows_publish");
  const escalate =
    settings.autonomy.paused ||
    settings.autonomy.mode === "supervised" ||
    publishableFailures.length > 0;

  let riskLevel: DecisionResult["riskLevel"] = "low";
  if (overComplexity || financialExposure || unresolvedTech) riskLevel = "high";
  else if (timeline.unrealisticDeadline || pricing.insufficientBudget || missingCritical) riskLevel = "medium";

  const reason = escalate
    ? `Escalated: ${failed.map((rule) => rule.rule).join(", ")}.`
    : "All configured publication rules passed.";

  return {
    decision: escalate ? "escalate" : "publish",
    reason,
    rulesEvaluated: rules,
    riskLevel,
    timestamp: new Date().toISOString(),
  };
}

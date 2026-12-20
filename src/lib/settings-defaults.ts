export type CategoryKey =
  | "static_website"
  | "dynamic_website"
  | "ecommerce"
  | "custom_integration"
  | "other";

export type Complexity = "low" | "medium" | "high" | "very_high";

export type CompanySettings = {
  migrationVersion: number;
  company: {
    name: string;
    contactEmail: string;
    contactPhone: string;
    website: string;
    address: string;
  };
  pricing: {
    currency: "INR";
    companyMinimum: number;
    maxAutonomousAmount: number;
    categories: Record<CategoryKey, { min: number; max: number; perModule: number }>;
    complexityMultipliers: Record<Complexity, number>;
  };
  timeline: {
    baseDays: Record<CategoryKey, number>;
    complexityExtraDays: Record<Complexity, number>;
    daysPerModule: number;
    maxComplexityForAutonomy: Complexity;
  };
  autonomy: {
    mode: "autonomous" | "supervised";
    paused: boolean;
    escalateOnMissingCritical: boolean;
    escalateOnInsufficientBudget: boolean;
    escalateOnUnrealisticDeadline: boolean;
    escalateOnHighRisk: boolean;
  };
  terms: string[];
};

export const SETTINGS_MIGRATION_VERSION = 3;

export const DEFAULT_SETTINGS: CompanySettings = {
  migrationVersion: SETTINGS_MIGRATION_VERSION,
  company: {
    name: "Deski",
    contactEmail: "proposals@deski.example",
    contactPhone: "",
    website: "",
    address: "",
  },
  pricing: {
    currency: "INR",
    companyMinimum: 2000,
    maxAutonomousAmount: 50000,
    categories: {
      static_website: { min: 2000, max: 3000, perModule: 400 },
      dynamic_website: { min: 8000, max: 18000, perModule: 1500 },
      ecommerce: { min: 25000, max: 80000, perModule: 4000 },
      custom_integration: { min: 15000, max: 50000, perModule: 5000 },
      other: { min: 5000, max: 20000, perModule: 2000 },
    },
    complexityMultipliers: { low: 1, medium: 1.35, high: 1.8, very_high: 2.4 },
  },
  timeline: {
    baseDays: {
      static_website: 7,
      dynamic_website: 21,
      ecommerce: 45,
      custom_integration: 30,
      other: 14,
    },
    complexityExtraDays: { low: 0, medium: 7, high: 21, very_high: 35 },
    daysPerModule: 2,
    maxComplexityForAutonomy: "high",
  },
  autonomy: {
    mode: "autonomous",
    paused: false,
    escalateOnMissingCritical: true,
    escalateOnInsufficientBudget: true,
    escalateOnUnrealisticDeadline: true,
    escalateOnHighRisk: true,
  },
  terms: [
    "This proposal is indicative and does not constitute a binding contract.",
    "Final scope, commercial terms and delivery dates are confirmed only in a signed agreement.",
    "Intellectual property, payment schedule and change-request handling will be agreed separately.",
  ],
};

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

export const SETTINGS_MIGRATION_VERSION = 5;

export const DEFAULT_SETTINGS: CompanySettings = {
  migrationVersion: SETTINGS_MIGRATION_VERSION,
  company: {
    name: "deski",
    contactEmail: "ujjwalpaliwal35@gmail.com",
    contactPhone: "",
    website: "",
    address: "",
  },
  pricing: {
    currency: "INR",
    companyMinimum: 1000,
    maxAutonomousAmount: 50000,
    categories: {
      static_website: { min: 1000, max: 6000, perModule: 500 },
      dynamic_website: { min: 6000, max: 26000, perModule: 1500 },
      ecommerce: { min: 10000, max: 80000, perModule: 3000 },
      custom_integration: { min: 10000, max: 80000, perModule: 3000 },
      other: { min: 6000, max: 26000, perModule: 1500 },
    },
    complexityMultipliers: { low: 1, medium: 1.15, high: 1.35, very_high: 1.6 },
  },
  timeline: {
    baseDays: {
      static_website: 5,
      dynamic_website: 14,
      ecommerce: 28,
      custom_integration: 21,
      other: 12,
    },
    complexityExtraDays: { low: 0, medium: 5, high: 12, very_high: 21 },
    daysPerModule: 1.5,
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
    "Base build pricing covers core scope. Extra technologies or third-party services (domain, paid hosting, database, email/SMS/WhatsApp APIs, payment gateways, AI APIs) are billed separately at fixed/actual rates.",
    "Final scope, commercial terms, and delivery dates are confirmed only in a signed agreement.",
  ],
};

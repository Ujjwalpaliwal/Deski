import { z } from "zod";

const rangeSchema = z.object({
  min: z.number().finite().min(0),
  max: z.number().finite().min(0),
  perModule: z.number().finite().min(0),
});

const categoriesSchema = z.object({
  static_website: rangeSchema,
  dynamic_website: rangeSchema,
  ecommerce: rangeSchema,
  custom_integration: rangeSchema,
  other: rangeSchema,
});

const complexityMultipliersSchema = z.object({
  low: z.number().finite().positive(),
  medium: z.number().finite().positive(),
  high: z.number().finite().positive(),
  very_high: z.number().finite().positive(),
});

const baseDaysSchema = z.object({
  static_website: z.number().finite().min(0),
  dynamic_website: z.number().finite().min(0),
  ecommerce: z.number().finite().min(0),
  custom_integration: z.number().finite().min(0),
  other: z.number().finite().min(0),
});

const complexityExtraDaysSchema = z.object({
  low: z.number().finite().min(0),
  medium: z.number().finite().min(0),
  high: z.number().finite().min(0),
  very_high: z.number().finite().min(0),
});

export const companySettingsSchema = z.object({
  migrationVersion: z.number().int().nonnegative().optional(),
  company: z.object({
    name: z.string().trim().min(1).max(160),
    contactEmail: z.string().trim().max(160),
    contactPhone: z.string().trim().max(80),
    website: z.string().trim().max(300),
    address: z.string().trim().max(500),
  }),
  pricing: z.object({
    currency: z.literal("INR"),
    companyMinimum: z.number().finite().min(0),
    maxAutonomousAmount: z.number().finite().min(0),
    categories: categoriesSchema,
    complexityMultipliers: complexityMultipliersSchema,
  }),
  timeline: z.object({
    baseDays: baseDaysSchema,
    complexityExtraDays: complexityExtraDaysSchema,
    daysPerModule: z.number().finite().min(0),
    maxComplexityForAutonomy: z.enum(["low", "medium", "high", "very_high"]),
  }),
  autonomy: z.object({
    mode: z.enum(["autonomous", "supervised"]),
    paused: z.boolean(),
    escalateOnMissingCritical: z.boolean(),
    escalateOnInsufficientBudget: z.boolean(),
    escalateOnUnrealisticDeadline: z.boolean(),
    escalateOnHighRisk: z.boolean(),
  }),
  terms: z.array(z.string().trim().min(1).max(1000)).max(30),
});

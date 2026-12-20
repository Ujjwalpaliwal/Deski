import { z } from "zod";

export const categorySchema = z.enum([
  "static_website",
  "dynamic_website",
  "ecommerce",
  "custom_integration",
  "other",
]);

export const complexitySchema = z.enum(["low", "medium", "high", "very_high"]);

const budgetFactSchema = z.object({
  present: z.boolean().default(false),
  amountInr: z.number().nullable().default(null),
  raw: z.string().nullable().default(null),
  source: z.enum(["client", "inferred", "missing"]).default("missing"),
});

const deadlineFactSchema = z.object({
  present: z.boolean().default(false),
  dateIso: z.string().nullable().default(null),
  raw: z.string().nullable().default(null),
  source: z.enum(["client", "inferred", "missing"]).default("missing"),
});

export const analysisSchema = z.object({
  projectCategory: categorySchema,
  projectType: z.string().min(1).max(120),
  complexity: complexitySchema,
  requestedFeatures: z.array(z.string()).max(30).default([]),
  businessObjectives: z.array(z.string()).max(20).default([]),
  functionalRequirements: z.array(z.string()).max(40).default([]),
  nonFunctionalRequirements: z.array(z.string()).max(20).default([]),
  providedBudget: budgetFactSchema.default({ present: false, amountInr: null, raw: null, source: "missing" }),
  providedDeadline: deadlineFactSchema.default({ present: false, dateIso: null, raw: null, source: "missing" }),
  missingInformation: z.array(z.string()).max(20).default([]),
  criticalMissingInformation: z.array(z.string()).max(20).default([]),
  explicitClientConstraints: z.array(z.string()).max(20).default([]),
  technicalDependencies: z.array(z.string()).max(20).default([]),
  potentialRisks: z.array(z.string()).max(20).default([]),
  unrealisticExpectations: z.array(z.string()).max(15).default([]),
  budgetConcerns: z.array(z.string()).max(10).default([]),
  deadlineConcerns: z.array(z.string()).max(10).default([]),
  technicalRisks: z.array(z.string()).max(15).default([]),
  unresolvedTechnicalRisks: z.array(z.string()).max(10).default([]),
  modules: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        estimatedEffort: complexitySchema,
      }),
    )
    .max(20)
    .default([]),
  features: z.array(z.string()).max(40).default([]),
  deliverables: z.array(z.string()).max(30).default([]),
  assumptions: z.array(z.string()).max(20).default([]),
  exclusions: z.array(z.string()).max(20).default([]),
  providedFacts: z.array(z.string()).max(30).default([]),
  inferredFacts: z.array(z.string()).max(30).default([]),
});

export const proposalContentSchema = z.object({
  projectTitle: z.string().min(3).max(160),
  overview: z.string().min(20).max(4000),
  objectives: z.array(z.string()).max(15).default([]),
  scopeSummary: z.string().min(10).max(4000),
  features: z
    .array(z.object({ name: z.string(), description: z.string() }))
    .max(30)
    .default([]),
  modules: z
    .array(z.object({ name: z.string(), description: z.string() }))
    .max(20)
    .default([]),
  deploymentNotes: z.array(z.string()).max(12).default([]),
  costBreakdown: z
    .array(z.object({ item: z.string(), estimateInr: z.string(), note: z.string().optional().default("") }))
    .max(12)
    .default([]),
  deliverables: z.array(z.string()).max(30).default([]),
  assumptions: z.array(z.string()).max(20).default([]),
  exclusions: z.array(z.string()).max(20).default([]),
});

export const analysisSchemaGuide = `Return ONE JSON object. Include these fields:
projectCategory (one of static_website, dynamic_website, ecommerce, custom_integration, other), projectType (short string), complexity (low, medium, high, very_high — keep realistic, do NOT over-inflate simple websites/CRUD apps), requestedFeatures (string[]), businessObjectives (string[]), functionalRequirements (string[]), nonFunctionalRequirements (string[]), providedBudget ({present:boolean, amountInr:number|null, raw:string|null, source:"client"|"inferred"|"missing"}), providedDeadline ({present:boolean, dateIso:string|null, raw:string|null, source:"client"|"inferred"|"missing"}), missingInformation (string[]), criticalMissingInformation (string[]), explicitClientConstraints (string[]), technicalDependencies (string[]), potentialRisks (string[]), unrealisticExpectations (string[]), budgetConcerns (string[]), deadlineConcerns (string[]), technicalRisks (string[]), unresolvedTechnicalRisks (string[]), modules ({name:string, description:string, estimatedEffort:low|medium|high|very_high}[] — keep to 2-6 focused modules), features (string[]), deliverables (string[]), assumptions (string[]), exclusions (string[]), providedFacts (string[]), inferredFacts (string[]). Use [] for unknown lists and null for unknown amounts/dates. Always parse Indian budgets like "10k", "₹15,000", or "1.5 lakh" accurately into amountInr.`;

export const proposalContentSchemaGuide = `Return ONE JSON object. Include these fields:
projectTitle (3-160 chars), overview (>=20 chars), objectives (string[]), scopeSummary (>=10 chars), features ({name:string, description:string}[]), modules ({name:string, description:string}[]), deploymentNotes (string[] — recommended hosting/platform like Vercel/Render/Hostinger/MongoDB Atlas, domain, SSL, basic setup steps), costBreakdown ({item:string, estimateInr:string, note:string}[] — practical INR ₹ breakdown matching the provided target price range plus separate annual hosting/domain/API estimates), deliverables (string[]), assumptions (string[]), exclusions (string[]). Keep it simple, practical, and honest about what fits the client's budget.`;

export type Analysis = z.infer<typeof analysisSchema>;
export type ProposalContent = z.infer<typeof proposalContentSchema>;

import mongoose, { Schema } from "mongoose";

const InquirySchema = new Schema(
  {
    dataset: { type: String, enum: ["production"], default: "production", index: true },
    source: { type: String, enum: ["web", "admin", "telegram-demo"], default: "web" },
    telegramUserId: String,
    telegramChatId: String,
    clientName: String,
    clientEmail: String,
    companyName: String,
    projectDescription: { type: String, required: true },
    projectCategory: String,
    budget: String,
    expectedDeadline: String,
    preferredTechnology: String,
    referenceWebsites: String,
    additionalInfo: String,
    status: { type: String, default: "submitted", index: true },
    trackingTokenHash: { type: String, required: true, unique: true },
    trackingTokenCipher: String,
    publishedProposalId: { type: Schema.Types.ObjectId, ref: "Proposal" },
    clientResponse: {
      action: String,
      message: String,
      at: Date,
    },
  },
  { timestamps: true },
);
InquirySchema.index({ createdAt: -1 });
InquirySchema.index({ status: 1, createdAt: -1 });
InquirySchema.index({ clientEmail: 1, createdAt: -1 });

const StageSchema = new Schema(
  {
    name: String,
    status: String,
    startedAt: Date,
    completedAt: Date,
    durationMs: Number,
    input: Schema.Types.Mixed,
    output: Schema.Types.Mixed,
    error: String,
    modelName: String,
    promptVersion: String,
    tokenUsage: {
      prompt: Number,
      completion: Number,
      total: Number,
    },
  },
  { _id: false },
);

const ExecutionEventSchema = new Schema(
  {
    at: { type: Date, required: true },
    type: { type: String, required: true },
    message: { type: String, required: true },
    data: Schema.Types.Mixed,
  },
  { _id: false },
);

const ExecutionSchema = new Schema(
  {
    inquiryId: { type: Schema.Types.ObjectId, ref: "Inquiry", required: true, index: true },
    type: { type: String, enum: ["inquiry", "revision"], default: "inquiry", index: true },
    baseProposalId: { type: Schema.Types.ObjectId, ref: "Proposal" },
    revisionInstructions: String,
    dataset: { type: String, enum: ["production"], default: "production", index: true },
    executionStatus: { type: String, default: "queued", index: true },
    modelProvider: { type: String, default: "groq" },
    modelName: String,
    promptVersion: { type: String, default: "v1" },
    startedAt: Date,
    completedAt: Date,
    durationMs: Number,
    stages: [StageSchema],
    events: { type: [ExecutionEventSchema], default: [] },
    retryCount: { type: Number, default: 0 },
    errorMessages: [String],
    decision: Schema.Types.Mixed,
    finalProposalId: { type: Schema.Types.ObjectId, ref: "Proposal" },
    claimedAt: Date,
    idempotencyKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true },
);
ExecutionSchema.index({ createdAt: -1 });
ExecutionSchema.index({ executionStatus: 1, createdAt: -1 });
ExecutionSchema.index({ inquiryId: 1, createdAt: -1 });

const ProposalSchema = new Schema(
  {
    inquiryId: { type: Schema.Types.ObjectId, ref: "Inquiry", required: true, index: true },
    executionId: { type: Schema.Types.ObjectId, ref: "Execution", required: true },
    dataset: { type: String, enum: ["production"], default: "production" },
    version: { type: Number, default: 1 },
    structuredContent: Schema.Types.Mixed,
    estimatedBudget: Schema.Types.Mixed,
    estimatedTimeline: Schema.Types.Mixed,
    riskLevel: String,
    decision: Schema.Types.Mixed,
    publicationStatus: { type: String, default: "draft", index: true },
    approvedBy: String,
    publishedAt: Date,
    revisionInstructions: String,
    html: String,
  },
  { timestamps: true },
);
ProposalSchema.index({ createdAt: -1 });
ProposalSchema.index({ publicationStatus: 1, createdAt: -1 });
ProposalSchema.index({ inquiryId: 1, version: -1 });

const SettingsSchema = new Schema(
  {
    key: { type: String, unique: true, default: "company" },
    migrationVersion: { type: Number, default: 0 },
    company: {
      name: String,
      contactEmail: String,
      contactPhone: String,
      website: String,
      address: String,
    },
    pricing: Schema.Types.Mixed,
    timeline: Schema.Types.Mixed,
    autonomy: Schema.Types.Mixed,
    terms: [String],
    telegramAuthCodeHash: String,
    telegramAuthCodeGeneratedAt: Date,
    telegramAuthCodeExpiresAt: Date,
  },
  // Keep the settings document tolerant of new runtime fields.
  { timestamps: true, strict: false },
);

const TelegramAdminSchema = new Schema(
  {
    telegramUserId: { type: String, required: true, unique: true, index: true },
    displayName: String,
    status: { type: String, enum: ["active", "revoked"], default: "active", index: true },
    authorizedAt: { type: Date, default: Date.now },
    lastSeenAt: Date,
  },
  { timestamps: true },
);

const AuditSchema = new Schema(
  {
    actor: String,
    action: String,
    target: String,
    data: Schema.Types.Mixed,
  },
  { timestamps: true },
);

const TelegramConversationSchema = new Schema(
  {
    telegramUserId: { type: String, required: true, unique: true, index: true },
    chatId: { type: String, required: true },
    proposalId: { type: Schema.Types.ObjectId, ref: "Proposal", required: true },
    proposalVersion: Number,
    state: { type: String, enum: ["awaiting_revision_instructions"], default: "awaiting_revision_instructions" },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
TelegramConversationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const TelegramUpdateSchema = new Schema(
  {
    updateId: { type: String, required: true, unique: true },
    status: { type: String, enum: ["processing", "completed"], default: "processing", index: true },
    claimedAt: Date,
    completedAt: Date,
  },
  { timestamps: true },
);
TelegramUpdateSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

const ClientAccountSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    name: String,
    lastLoginAt: Date,
  },
  { timestamps: true },
);

// Mongoose schema inference is intentionally dynamic for these evolving collections.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Inquiry = (mongoose.models.Inquiry ?? mongoose.model("Inquiry", InquirySchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Execution = (mongoose.models.Execution ?? mongoose.model("Execution", ExecutionSchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Proposal = (mongoose.models.Proposal ?? mongoose.model("Proposal", ProposalSchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Settings = (mongoose.models.Settings ?? mongoose.model("Settings", SettingsSchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TelegramAdmin = (mongoose.models.TelegramAdmin ?? mongoose.model("TelegramAdmin", TelegramAdminSchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const AuditEvent = (mongoose.models.AuditEvent ?? mongoose.model("AuditEvent", AuditSchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TelegramConversation = (mongoose.models.TelegramConversation ?? mongoose.model("TelegramConversation", TelegramConversationSchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TelegramProcessedUpdate = (mongoose.models.TelegramUpdate ?? mongoose.model("TelegramUpdate", TelegramUpdateSchema)) as mongoose.Model<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ClientAccount = (mongoose.models.ClientAccount ?? mongoose.model("ClientAccount", ClientAccountSchema)) as mongoose.Model<any>;

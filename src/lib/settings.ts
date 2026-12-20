import { Settings } from "@/lib/models";
import {
  DEFAULT_SETTINGS,
  SETTINGS_MIGRATION_VERSION,
  type CompanySettings,
} from "@/lib/settings-defaults";

export type { CategoryKey, Complexity, CompanySettings } from "@/lib/settings-defaults";
export { DEFAULT_SETTINGS, SETTINGS_MIGRATION_VERSION } from "@/lib/settings-defaults";

export async function getSettings(): Promise<CompanySettings> {
  const unmigrated = {
    key: "company",
    $or: [
      { migrationVersion: { $exists: false } },
      { migrationVersion: { $lt: SETTINGS_MIGRATION_VERSION } },
    ],
  };

  // Rename old brand names only where they were left untouched.
  await Settings.updateOne(
    { "company.name": { $in: ["DealDesk AI", "DealDesk", "Now Deski", "NowDeski"] } },
    { $set: { "company.name": "Deski" } },
  );
  await Settings.updateOne(
    { ...unmigrated, "company.contactEmail": "proposals@dealdesk.example" },
    { $set: { "company.contactEmail": "proposals@deski.example" } },
  );

  await Settings.updateOne(
    unmigrated,
    {
      $set: {
        "autonomy.mode": "autonomous",
        migrationVersion: SETTINGS_MIGRATION_VERSION,
      },
    },
  );

  const doc = await Settings.findOneAndUpdate(
    { key: "company" },
    {
      $setOnInsert: {
        key: "company",
        ...DEFAULT_SETTINGS,
        migrationVersion: SETTINGS_MIGRATION_VERSION,
      },
    },
    { upsert: true, new: true },
  ).lean() as (Partial<CompanySettings> & {
    telegramAuthCodeHash?: string;
    telegramAuthCodeGeneratedAt?: Date;
    telegramAuthCodeExpiresAt?: Date;
  }) | null;

  // Never expose generated auth codes, even as hashes, through the settings UI.
  const stored = { ...(doc || {}) } as Partial<CompanySettings> & {
    _id?: unknown;
    key?: string;
    createdAt?: Date;
    updatedAt?: Date;
    __v?: number;
    telegramAuthCodeHash?: string;
    telegramAuthCodeGeneratedAt?: Date;
    telegramAuthCodeExpiresAt?: Date;
  };
  delete stored._id;
  delete stored.key;
  delete stored.createdAt;
  delete stored.updatedAt;
  delete stored.__v;
  delete stored.telegramAuthCodeHash;
  delete stored.telegramAuthCodeGeneratedAt;
  delete stored.telegramAuthCodeExpiresAt;

  return {
    ...DEFAULT_SETTINGS,
    migrationVersion: SETTINGS_MIGRATION_VERSION,
    ...stored,
    company: { ...DEFAULT_SETTINGS.company, ...stored.company },
    pricing: {
      ...DEFAULT_SETTINGS.pricing,
      ...stored.pricing,
      categories: { ...DEFAULT_SETTINGS.pricing.categories, ...stored.pricing?.categories },
      complexityMultipliers: { ...DEFAULT_SETTINGS.pricing.complexityMultipliers, ...stored.pricing?.complexityMultipliers },
    },
    timeline: {
      ...DEFAULT_SETTINGS.timeline,
      ...stored.timeline,
      baseDays: { ...DEFAULT_SETTINGS.timeline.baseDays, ...stored.timeline?.baseDays },
      complexityExtraDays: { ...DEFAULT_SETTINGS.timeline.complexityExtraDays, ...stored.timeline?.complexityExtraDays },
    },
    autonomy: { ...DEFAULT_SETTINGS.autonomy, ...stored.autonomy },
    terms: stored.terms?.length ? stored.terms : DEFAULT_SETTINGS.terms,
  };
}

export async function updateSettings(patch: Partial<CompanySettings>): Promise<CompanySettings> {
  await Settings.updateOne(
    { key: "company" },
    {
      $set: patch,
      $setOnInsert: { key: "company", migrationVersion: SETTINGS_MIGRATION_VERSION },
    },
    { upsert: true },
  );
  return getSettings();
}

import { Settings } from "@/lib/models";
import {
  DEFAULT_SETTINGS,
  SETTINGS_MIGRATION_VERSION,
  type CompanySettings,
} from "@/lib/settings-defaults";

export type { CategoryKey, Complexity, CompanySettings } from "@/lib/settings-defaults";
export { DEFAULT_SETTINGS, SETTINGS_MIGRATION_VERSION } from "@/lib/settings-defaults";

type SettingsCache = {
  migrated?: boolean;
  value?: CompanySettings;
  expiresAt?: number;
};

const CACHE_TTL_MS = 30_000;
const globalSettings = globalThis as typeof globalThis & { __deskiSettingsCache?: SettingsCache };
const state = globalSettings.__deskiSettingsCache ??= {};

function mergeDefaults(doc: Record<string, unknown> | null): CompanySettings {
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

async function runOneTimeMigration() {
  if (state.migrated) return;
  const unmigrated = {
    key: "company",
    $or: [
      { migrationVersion: { $exists: false } },
      { migrationVersion: { $lt: SETTINGS_MIGRATION_VERSION } },
    ],
  };

  await Settings.updateOne(
    { "company.name": { $in: ["DealDesk AI", "DealDesk", "Now Deski", "NowDeski"] } },
    { $set: { "company.name": "deski" } },
  );
  await Settings.updateOne(
    { ...unmigrated, "company.contactEmail": { $in: ["proposals@dealdesk.example", "proposals@deski.example"] } },
    { $set: { "company.contactEmail": "ujjwalpaliwal35@gmail.com" } },
  );
  await Settings.updateOne(
    { ...unmigrated, "company.name": { $in: ["DealDesk AI", "DealDesk", "Now Deski", "NowDeski", "Deski"] } },
    { $set: { "company.name": "deski" } },
  );
  await Settings.updateOne(
    unmigrated,
    {
      $set: {
        "autonomy.mode": "autonomous",
        "pricing.companyMinimum": DEFAULT_SETTINGS.pricing.companyMinimum,
        "pricing.categories": DEFAULT_SETTINGS.pricing.categories,
        "pricing.complexityMultipliers": DEFAULT_SETTINGS.pricing.complexityMultipliers,
        terms: DEFAULT_SETTINGS.terms,
        migrationVersion: SETTINGS_MIGRATION_VERSION,
      },
    },
  );
  state.migrated = true;
}

export function invalidateSettingsCache() {
  state.value = undefined;
  state.expiresAt = 0;
}

export async function getSettings(options?: { fresh?: boolean }): Promise<CompanySettings> {
  if (!options?.fresh && state.value && state.expiresAt && state.expiresAt > Date.now()) {
    return state.value;
  }

  await runOneTimeMigration();

  let doc = await Settings.findOne({ key: "company" })
    .select("-telegramAuthCodeHash -telegramAuthCodeGeneratedAt -telegramAuthCodeExpiresAt")
    .lean() as Record<string, unknown> | null;

  if (!doc) {
    doc = await Settings.findOneAndUpdate(
      { key: "company" },
      {
        $setOnInsert: {
          key: "company",
          ...DEFAULT_SETTINGS,
          migrationVersion: SETTINGS_MIGRATION_VERSION,
        },
      },
      { upsert: true, new: true },
    ).lean() as Record<string, unknown> | null;
  }

  const merged = mergeDefaults(doc);
  state.value = merged;
  state.expiresAt = Date.now() + CACHE_TTL_MS;
  return merged;
}

export async function updateSettings(patch: Partial<CompanySettings>): Promise<CompanySettings> {
  await Settings.updateOne(
    { key: "company" },
    {
      $set: {
        ...patch,
        migrationVersion: SETTINGS_MIGRATION_VERSION,
      },
      $setOnInsert: { key: "company" },
    },
    { upsert: true },
  );
  invalidateSettingsCache();
  return getSettings({ fresh: true });
}

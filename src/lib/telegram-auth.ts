import { Settings } from "@/lib/models";
import { randomToken, safeEqual, sha256 } from "@/lib/crypto";

const AUTH_CODE_TTL_MS = 24 * 60 * 60 * 1000;

type AuthCodeDoc = {
  telegramAuthCodeHash?: string;
  telegramAuthCodeExpiresAt?: Date | string;
};

function isExpired(expiresAt?: Date | string): boolean {
  if (!expiresAt) return false;
  const time = new Date(expiresAt).getTime();
  return Number.isFinite(time) && time < Date.now();
}

export async function generateTelegramAuthCode() {
  const code = randomToken(18);
  const generatedAt = new Date();
  const expiresAt = new Date(generatedAt.getTime() + AUTH_CODE_TTL_MS);

  await Settings.updateOne(
    { key: "company" },
    {
      $set: {
        telegramAuthCodeHash: sha256(code),
        telegramAuthCodeGeneratedAt: generatedAt,
        telegramAuthCodeExpiresAt: expiresAt,
      },
    },
    { upsert: true },
  );

  return { code, expiresAt: expiresAt.toISOString() };
}

export async function getTelegramAuthCodeStatus() {
  const doc = await Settings.findOne({ key: "company" })
    .select("telegramAuthCodeHash telegramAuthCodeExpiresAt")
    .lean() as AuthCodeDoc | null;
  const fromDashboard = Boolean(doc?.telegramAuthCodeHash);
  const envFallback = Boolean(process.env.TELEGRAM_AUTH_CODE);

  return {
    configured: fromDashboard ? !isExpired(doc?.telegramAuthCodeExpiresAt) : envFallback,
    source: fromDashboard ? "dashboard" : envFallback ? "env" : "none",
    expiresAt: fromDashboard && doc?.telegramAuthCodeExpiresAt
      ? new Date(doc.telegramAuthCodeExpiresAt).toISOString()
      : null,
  };
}

export async function hasTelegramAuthCode(): Promise<boolean> {
  return (await getTelegramAuthCodeStatus()).configured;
}

export async function verifyTelegramAuthCode(code: string): Promise<boolean> {
  const provided = code.trim();
  if (!provided) return false;

  const doc = await Settings.findOne({ key: "company" })
    .select("telegramAuthCodeHash telegramAuthCodeExpiresAt")
    .lean() as AuthCodeDoc | null;

  // A dashboard-generated code is authoritative. Its presence disables the
  // legacy env fallback, so generating a new code always invalidates old ones.
  if (doc?.telegramAuthCodeHash) {
    if (isExpired(doc.telegramAuthCodeExpiresAt)) return false;
    return safeEqual(sha256(provided), doc.telegramAuthCodeHash);
  }

  const envCode = process.env.TELEGRAM_AUTH_CODE;
  return envCode ? safeEqual(sha256(provided), sha256(envCode)) : false;
}

// Verify and consume a dashboard code in one atomic step. Two simultaneous
// redemptions cannot both succeed because only one update can match the hash.
export async function consumeTelegramAuthCode(code: string): Promise<boolean> {
  const provided = code.trim();
  if (!provided) return false;
  const hash = sha256(provided);

  const doc = await Settings.findOne({ key: "company" })
    .select("telegramAuthCodeHash telegramAuthCodeExpiresAt")
    .lean() as AuthCodeDoc | null;

  if (doc?.telegramAuthCodeHash) {
    if (isExpired(doc.telegramAuthCodeExpiresAt)) return false;
    if (!safeEqual(hash, doc.telegramAuthCodeHash)) return false;
    const consumed = await Settings.findOneAndUpdate(
      {
        key: "company",
        telegramAuthCodeHash: hash,
        $or: [
          { telegramAuthCodeExpiresAt: { $exists: false } },
          { telegramAuthCodeExpiresAt: null },
          { telegramAuthCodeExpiresAt: { $gt: new Date() } },
        ],
      },
      {
        $unset: {
          telegramAuthCodeHash: "",
          telegramAuthCodeGeneratedAt: "",
          telegramAuthCodeExpiresAt: "",
        },
      },
    ).lean();
    return Boolean(consumed);
  }

  // Optional legacy env fallback. It has no stored record to consume.
  const envCode = process.env.TELEGRAM_AUTH_CODE;
  return envCode ? safeEqual(provided, envCode) : false;
}

export async function clearTelegramAuthCode() {
  await Settings.updateOne(
    { key: "company" },
    {
      $unset: {
        telegramAuthCodeHash: "",
        telegramAuthCodeGeneratedAt: "",
        telegramAuthCodeExpiresAt: "",
      },
    },
  );
}

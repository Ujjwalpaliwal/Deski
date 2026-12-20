import { TelegramAdmin } from "@/lib/models";

export {
  hasTelegramAuthCode as telegramAuthCodeConfigured,
  verifyTelegramAuthCode,
} from "@/lib/telegram-auth";

const API = "https://api.telegram.org";

let cachedBotUsername: string | undefined;

// Resolve the bot username from env first, then from the bot token via getMe.
// This keeps the landing page Telegram link working when only the token is set.
export async function getBotUsername(): Promise<string> {
  if (cachedBotUsername !== undefined) return cachedBotUsername;
  const fromEnv = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || process.env.TELEGRAM_BOT_USERNAME || "")
    .trim()
    .replace(/^@/, "");
  if (fromEnv) {
    cachedBotUsername = fromEnv;
    return fromEnv;
  }
  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  if (!token) {
    cachedBotUsername = "";
    return "";
  }
  try {
    const response = await fetch(`${API}/bot${token}/getMe`, { next: { revalidate: 3600 } });
    const body = await response.json() as { ok?: boolean; result?: { username?: string } };
    cachedBotUsername = body.ok && body.result?.username ? body.result.username : "";
  } catch {
    cachedBotUsername = "";
  }
  return cachedBotUsername;
}

export async function telegramSend(token: string, chatId: string | number, text: string) {
  await fetch(`${API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  }).catch(() => undefined);
}

export async function telegramSendRaw(token: string, method: string, body: object) {
  const response = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.json();
}

export function adminUserIds(): string[] {
  return (process.env.TELEGRAM_ADMIN_USER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export async function isAdminTelegramUser(telegramUserId: string): Promise<boolean> {
  if (adminUserIds().includes(telegramUserId)) return true;
  const record = await TelegramAdmin.findOne({ telegramUserId, status: "active" }).lean();
  if (!record) return false;
  await TelegramAdmin.updateOne({ telegramUserId }, { $set: { lastSeenAt: new Date() } });
  return true;
}

export async function authorizeTelegramUser(telegramUserId: string, displayName?: string) {
  await TelegramAdmin.findOneAndUpdate(
    { telegramUserId },
    {
      $set: {
        displayName: displayName || null,
        status: "active",
        authorizedAt: new Date(),
        lastSeenAt: new Date(),
      },
    },
    { upsert: true, new: true },
  );
}

export async function revokeTelegramAdmin(telegramUserId: string) {
  await TelegramAdmin.updateOne(
    { telegramUserId },
    { $set: { status: "revoked", lastSeenAt: new Date() } },
  );
}

export async function notifyAdmins(text: string) {
  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  const stored = await TelegramAdmin.find({ status: "active" })
    .select("telegramUserId")
    .lean()
    .catch(() => []) as { telegramUserId: string }[];
  const ids = Array.from(new Set([
    ...adminUserIds(),
    ...stored.map((item) => item.telegramUserId),
  ]));
  if (!token || !ids.length) return;
  await Promise.all(ids.map((id) => telegramSend(token, id, text)));
}

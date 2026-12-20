import { TelegramAdmin } from "@/lib/models";
import { getBotInfo, telegramSend, telegramSendRaw } from "./client";
import { proposalKeyboard } from "./keyboards";

const API = "https://api.telegram.org";
let cachedBotUsername: { value: string; expiresAt: number } | null = null;

export function adminUserIds(): string[] {
  return (process.env.TELEGRAM_ADMIN_USER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export async function getBotUsername(): Promise<string> {
  const fromEnv = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || process.env.TELEGRAM_BOT_USERNAME || "")
    .trim()
    .replace(/^@/, "");
  if (fromEnv) return fromEnv;

  if (cachedBotUsername && cachedBotUsername.expiresAt > Date.now()) {
    return cachedBotUsername.value;
  }

  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  if (!token) return "";

  try {
    const response = await fetch(`${API}/bot${token}/getMe`, {
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 3600 },
    });
    const body = await response.json() as { ok?: boolean; result?: { username?: string } };
    const value = body.ok && body.result?.username ? body.result.username : "";
    cachedBotUsername = { value, expiresAt: Date.now() + (value ? 10 * 60_000 : 30_000) };
    return value;
  } catch {
    cachedBotUsername = { value: "", expiresAt: Date.now() + 30_000 };
    return "";
  }
}

const PUBLIC_COMMANDS = [
  { command: "start", description: "Open the deski tracking menu" },
  { command: "track", description: "Track your proposals by email" },
  { command: "help", description: "Show tracking instructions" },
  { command: "auth", description: "Admin authorization with code" },
];

const ADMIN_COMMANDS = [
  ...PUBLIC_COMMANDS,
  { command: "demo", description: "Create a proposal from a brief" },
  { command: "pending", description: "Proposals waiting for approval" },
  { command: "dashboard", description: "Show counts" },
  { command: "inquiries", description: "Browse client inquiries" },
  { command: "runs", description: "Browse agent runs" },
  { command: "proposal", description: "Open a proposal: /proposal <id>" },
  { command: "approve", description: "Approve a proposal: /approve <id>" },
  { command: "reject", description: "Reject a proposal: /reject <id> [reason]" },
  { command: "revise", description: "Ask AI to revise: /revise <id> <changes>" },
  { command: "pause", description: "Pause automatic publishing" },
  { command: "resume", description: "Resume automatic publishing" },
  { command: "retry", description: "Retry a run: /retry <id>" },
  { command: "whoami", description: "Show your Telegram id" },
  { command: "revoke", description: "Revoke an admin: /revoke <id>" },
];

export async function syncTelegramCommands(token: string, adminChatId?: string) {
  await telegramSendRaw(token, "setMyCommands", { commands: PUBLIC_COMMANDS });
  if (adminChatId) {
    await telegramSendRaw(token, "setMyCommands", {
      commands: ADMIN_COMMANDS,
      scope: { type: "chat", chat_id: Number(adminChatId) || adminChatId },
    });
  }
}

export async function listTelegramAdmins() {
  const envIds = new Set(adminUserIds());
  const stored = await TelegramAdmin.find({})
    .sort({ authorizedAt: -1 })
    .lean()
    .catch(() => []) as {
      telegramUserId: string;
      displayName?: string | null;
      status: string;
      authorizedAt?: Date;
      lastSeenAt?: Date;
    }[];

  const seen = new Set<string>();
  const admins = stored.map((row) => {
    seen.add(row.telegramUserId);
    return {
      telegramUserId: row.telegramUserId,
      displayName: row.displayName || null,
      status: envIds.has(row.telegramUserId) ? "active" : row.status,
      source: envIds.has(row.telegramUserId) ? "env" : "auth_code",
      authorizedAt: row.authorizedAt || null,
      lastSeenAt: row.lastSeenAt || null,
    };
  });

  for (const id of envIds) {
    if (!seen.has(id)) {
      admins.push({
        telegramUserId: id,
        displayName: null,
        status: "active",
        source: "env",
        authorizedAt: null,
        lastSeenAt: null,
      });
    }
  }
  return admins;
}

export async function isAdminTelegramUser(telegramUserId: string): Promise<boolean> {
  if (adminUserIds().includes(telegramUserId)) return true;
  const record = await TelegramAdmin.findOne({ telegramUserId, status: "active" })
    .select("_id")
    .lean();
  if (!record) return false;
  void TelegramAdmin.updateOne({ telegramUserId }, { $set: { lastSeenAt: new Date() } }).catch(() => undefined);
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

// Returns true only when an active stored admin record was changed.
// Static TELEGRAM_ADMIN_USER_IDS entries cannot be revoked here.
export async function revokeTelegramAdmin(telegramUserId: string): Promise<boolean> {
  if (adminUserIds().includes(telegramUserId)) return false;
  const result = await TelegramAdmin.updateOne(
    { telegramUserId, status: "active" },
    { $set: { status: "revoked", lastSeenAt: new Date() } },
  );
  return result.modifiedCount > 0;
}

async function activeAdminIds(): Promise<string[]> {
  const stored = await TelegramAdmin.find({ status: "active" })
    .select("telegramUserId")
    .lean()
    .catch(() => []) as { telegramUserId: string }[];
  return Array.from(new Set([
    ...adminUserIds(),
    ...stored.map((item) => item.telegramUserId),
  ]));
}

export async function notifyAdmins(text: string): Promise<{ sent: number; failed: number; errors: string[] }> {
  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  const ids = await activeAdminIds();
  if (!token || !ids.length) return { sent: 0, failed: 0, errors: [] };
  const results = await Promise.all(ids.map((id) => telegramSend(token, id, text)));
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const r of results) {
    if (r.ok) sent += 1;
    else {
      failed += 1;
      if (r.description) errors.push(r.description);
    }
  }
  return { sent, failed, errors };
}

export async function notifyAdminsWithProposal(
  proposalId: string,
  text: string,
  version?: number,
): Promise<{ sent: number; failed: number; errors: string[] }> {
  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  const ids = await activeAdminIds();
  if (!token || !ids.length) return { sent: 0, failed: 0, errors: [] };
  const keyboard = proposalKeyboard(proposalId, version);
  const results = await Promise.all(ids.map((id) => telegramSend(token, id, text, keyboard)));
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const r of results) {
    if (r.ok) sent += 1;
    else {
      failed += 1;
      if (r.description) errors.push(r.description);
    }
  }
  return { sent, failed, errors };
}

export async function botUsernameFromInfo(): Promise<string> {
  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  if (!token) return "";
  const info = await getBotInfo(token);
  return info.ok && info.result?.username ? info.result.username : "";
}

import { handleTelegramUpdate } from "@/lib/telegram/commands";
import { syncTelegramCommands, telegramGetUpdates, telegramSendRaw } from "@/lib/telegram";

type PollingState = typeof globalThis & {
  __deskiTelegramPolling?: boolean;
};

function pollingEnabled(): boolean {
  if (!process.env.TELEGRAM_PERSONAL_BOT_TOKEN) return false;
  const raw = (process.env.TELEGRAM_POLLING || "").trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(raw)) return true;
  if (["0", "false", "no", "off"].includes(raw)) return false;
  // Local development has no public HTTPS URL, so Telegram cannot call a webhook.
  // Use long polling automatically until APP_URL is a public HTTPS URL.
  const appUrl = (process.env.APP_URL || "").trim().toLowerCase();
  return !appUrl.startsWith("https://");
}

// Long polling receives Telegram updates without a public HTTPS webhook.
// It is used for local development. Production on Render uses the webhook.
export function startTelegramPolling() {
  const state = globalThis as PollingState;
  if (state.__deskiTelegramPolling) return;
  if (!pollingEnabled()) return;
  const token = process.env.TELEGRAM_PERSONAL_BOT_TOKEN;
  if (!token) return;
  state.__deskiTelegramPolling = true;
  const siteUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

  void (async () => {
    let offset = 0;
    try {
      // getUpdates is blocked while a webhook is set. Keep pending updates so
      // messages sent while no webhook was registered are still processed.
      await telegramSendRaw(token, "deleteWebhook", { drop_pending_updates: false });
      await syncTelegramCommands(token);
      console.log("Deski: Telegram long polling enabled (local mode).");
    } catch (error) {
      console.error("Telegram polling setup failed:", error instanceof Error ? error.message : error);
    }
    while (true) {
      try {
        const updates = await telegramGetUpdates(token, offset);
        for (const item of updates) {
          const update = item as { update_id?: number };
          if (typeof update.update_id === "number") {
            offset = Math.max(offset, update.update_id + 1);
          }
          try {
            await handleTelegramUpdate(
              token,
              update as Parameters<typeof handleTelegramUpdate>[1],
              siteUrl,
            );
          } catch (error) {
            console.error("Telegram update handling failed:", error instanceof Error ? error.message : error);
          }
        }
      } catch (error) {
        console.error("Telegram polling error:", error instanceof Error ? error.message : error);
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
  })();
}

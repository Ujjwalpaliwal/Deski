import { AuditEvent } from "@/lib/models";
import { rateLimit } from "@/lib/rate-limit";
import { consumeTelegramAuthCode } from "@/lib/telegram-auth";
import {
  authorizeTelegramUser,
  syncTelegramCommands,
} from "../admin";
import { sendReply, type TelegramContext } from "../render";
import { welcomeScreen } from "./menu";
import { renderScreen } from "../render";

// Shared by `/auth <code>` and `/start auth_<code>`. Raw codes are never logged.
export async function handleAuthAttempt(ctx: TelegramContext, rawCode: string): Promise<void> {
  if (!rateLimit(`tgauth:${ctx.userId}`, 5, 15 * 60 * 1000)) {
    await sendReply(ctx, "Too many authorization attempts. Try again in 15 minutes.");
    return;
  }

  const code = rawCode.trim();
  if (!code) {
    await sendReply(
      ctx,
      "Generate a one-time auth code in Admin → Settings, then use the “Open in Telegram” link or send /auth &lt;code&gt;.",
    );
    return;
  }

  const consumed = await consumeTelegramAuthCode(code);
  if (!consumed) {
    await sendReply(
      ctx,
      "That code is not valid, expired, or has already been used. Generate a new code in Admin → Settings and try again.",
    );
    return;
  }

  await authorizeTelegramUser(ctx.userId, ctx.displayName);
  await syncTelegramCommands(ctx.token, String(ctx.chatId)).catch(() => undefined);
  await AuditEvent.create({
    actor: `telegram:${ctx.userId}`,
    action: "telegram_auth",
    target: ctx.userId,
    data: { channel: "telegram" },
  });

  const authorizedCtx: TelegramContext = { ...ctx, authorized: true };
  await renderScreen(authorizedCtx, welcomeScreen(ctx.userId), "send");
}

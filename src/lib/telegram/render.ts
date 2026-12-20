import {
  answerCallbackQuery,
  editHtmlMessage,
  sendHtmlMessage,
} from "./client";
import { escapeHtml } from "./formatting";
import { callbackButton, inlineKeyboard, urlButton } from "./keyboards";
import type { InlineButton, InlineKeyboard, TelegramApiResult } from "./types";
import { publicUrl } from "./urls";

export type TelegramContext = {
  token: string;
  userId: string;
  chatId: number;
  messageId?: number;
  callbackId?: string;
  siteUrl: string;
  authorized: boolean;
  displayName?: string;
};

export type Screen = {
  text: string;
  keyboard?: InlineKeyboard;
};

export async function answerCallback(ctx: TelegramContext, text?: string) {
  if (!ctx.callbackId) return;
  await answerCallbackQuery(ctx.token, ctx.callbackId, text);
}

// Prefer editing the existing message. If Telegram refuses the edit (message
// too old, deleted, not editable), send a new message instead.
export async function renderScreen(
  ctx: TelegramContext,
  screen: Screen,
  mode: "edit" | "send" = "edit",
): Promise<TelegramApiResult> {
  if (mode === "edit" && ctx.messageId) {
    const result = await editHtmlMessage(
      ctx.token,
      ctx.chatId,
      ctx.messageId,
      screen.text,
      screen.keyboard,
    );
    if (result.ok) return result;
    if (/message is not modified/i.test(result.description || "")) {
      return { ok: true };
    }
  }
  return sendHtmlMessage(ctx.token, ctx.chatId, screen.text, screen.keyboard);
}

export async function sendReply(
  ctx: TelegramContext,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramApiResult> {
  return sendHtmlMessage(ctx.token, ctx.chatId, text, keyboard);
}

export function backToMenuRow(): InlineButton[] {
  return [callbackButton("⬅️ Menu", "m:home")];
}

export function noticeLine(notice?: string | null): string {
  if (!notice) return "";
  return `\n\n${escapeHtml(notice)}`;
}

export function portalButton(label: string, path: string): InlineButton | null {
  const url = publicUrl(path);
  return url ? urlButton(label, url) : null;
}

export function compactRows(rows: InlineButton[][]): InlineKeyboard {
  return inlineKeyboard(rows);
}

export function clampPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.trunc(page)), Math.max(1, totalPages));
}

export function parsePage(raw?: string): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 1;
}

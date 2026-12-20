import type { InlineKeyboard, TelegramApiResult } from "./types";

const API = "https://api.telegram.org";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Central Bot API call. Retries rate limits (429, respecting retry_after) and
// short server errors. Never logs the bot token.
export async function apiCall<T = unknown>(
  token: string,
  method: string,
  body?: object | FormData,
  options?: { timeoutMs?: number },
): Promise<TelegramApiResult<T>> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let lastResult: TelegramApiResult<T> | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const isForm = typeof FormData !== "undefined" && body instanceof FormData;
      const response = await fetch(`${API}/bot${token}/${method}`, {
        method: body ? "POST" : "GET",
        headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
        body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      const data = await response.json().catch(() => null) as TelegramApiResult<T> | null;
      if (!data) {
        return { ok: false, description: `Unexpected response from Telegram (HTTP ${response.status}).` };
      }
      if (data.ok) return data;
      lastResult = data;
      const retryAfter = data.parameters?.retry_after;
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt === MAX_RETRIES) return data;
      const waitMs = retryAfter
        ? Math.min(Math.max(retryAfter, 1) * 1000, 5000)
        : 500 * 2 ** attempt;
      await sleep(waitMs);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Network error reaching Telegram API.";
      lastResult = { ok: false, description: message };
      if (attempt === MAX_RETRIES) return lastResult;
      await sleep(400 * 2 ** attempt);
    }
  }
  return lastResult ?? { ok: false, description: "Telegram request failed." };
}

export async function telegramSendRaw<T = unknown>(
  token: string,
  method: string,
  body?: object,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<TelegramApiResult<T>> {
  return apiCall<T>(token, method, body, { timeoutMs });
}

// Plain text send kept for notifications and legacy callers.
export async function telegramSend(
  token: string,
  chatId: string | number,
  text: string,
  replyMarkup?: InlineKeyboard,
): Promise<TelegramApiResult> {
  return apiCall(token, "sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

export async function sendHtmlMessage(
  token: string,
  chatId: string | number,
  text: string,
  replyMarkup?: InlineKeyboard,
): Promise<TelegramApiResult> {
  return apiCall(token, "sendMessage", {
    chat_id: chatId,
    text: text.slice(0, 4096),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

export async function editHtmlMessage(
  token: string,
  chatId: string | number,
  messageId: number,
  text: string,
  replyMarkup?: InlineKeyboard,
): Promise<TelegramApiResult> {
  return apiCall(token, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: text.slice(0, 4096),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: replyMarkup ?? { inline_keyboard: [] },
  });
}

export async function telegramEditMessageText(
  token: string,
  chatId: string | number,
  messageId: number,
  text: string,
  replyMarkup?: InlineKeyboard,
): Promise<TelegramApiResult> {
  return editHtmlMessage(token, chatId, messageId, text, replyMarkup);
}

export async function editMessageReplyMarkup(
  token: string,
  chatId: string | number,
  messageId: number,
  replyMarkup: InlineKeyboard,
): Promise<TelegramApiResult> {
  return apiCall(token, "editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: replyMarkup,
  });
}

export async function deleteMessage(
  token: string,
  chatId: string | number,
  messageId: number,
): Promise<TelegramApiResult> {
  return apiCall(token, "deleteMessage", {
    chat_id: chatId,
    message_id: messageId,
  });
}

export async function answerCallbackQuery(
  token: string,
  callbackQueryId: string,
  text?: string,
): Promise<TelegramApiResult> {
  return apiCall(token, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text: text.slice(0, 190) } : {}),
  });
}

export async function telegramAnswerCallbackQuery(
  token: string,
  callbackQueryId: string,
  text?: string,
): Promise<TelegramApiResult> {
  return answerCallbackQuery(token, callbackQueryId, text);
}

export async function sendChatAction(
  token: string,
  chatId: string | number,
  action = "typing",
): Promise<TelegramApiResult> {
  return apiCall(token, "sendChatAction", { chat_id: chatId, action });
}

export async function sendDocument(
  token: string,
  input: {
    chatId: string | number;
    filename: string;
    bytes: Uint8Array;
    caption?: string;
    replyMarkup?: InlineKeyboard;
  },
): Promise<TelegramApiResult> {
  const form = new FormData();
  form.append("chat_id", String(input.chatId));
  form.append("document", new Blob([new Uint8Array(input.bytes)], { type: "application/pdf" }), input.filename);
  if (input.caption) {
    form.append("caption", input.caption.slice(0, 1024));
    form.append("parse_mode", "HTML");
  }
  if (input.replyMarkup) {
    form.append("reply_markup", JSON.stringify(input.replyMarkup));
  }
  return apiCall(token, "sendDocument", form, { timeoutMs: 30_000 });
}

export async function telegramGetUpdates(
  token: string,
  offset: number,
  timeout = 25,
): Promise<unknown[]> {
  const result = await apiCall<unknown[]>(
    token,
    "getUpdates",
    { offset, timeout, allowed_updates: ["message", "callback_query"] },
    { timeoutMs: (timeout + 15) * 1000 },
  );
  if (!result.ok || !Array.isArray(result.result)) {
    throw new Error(result.description || "Telegram getUpdates failed");
  }
  return result.result;
}

export async function getBotInfo(token: string) {
  return apiCall<{ id: number; username?: string; first_name?: string }>(token, "getMe");
}

export async function getWebhookInfo(token: string) {
  return apiCall<{
    url?: string;
    has_custom_certificate?: boolean;
    pending_update_count?: number;
    last_error_date?: number;
    last_error_message?: string;
  }>(token, "getWebhookInfo");
}

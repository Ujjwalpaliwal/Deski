import type { InlineButton, InlineKeyboard } from "./types";

const MAX_CALLBACK_BYTES = 64;
const MAX_COPY_TEXT = 256;

export function callbackButton(text: string, data: string): InlineButton {
  if (!data || Buffer.byteLength(data, "utf8") > MAX_CALLBACK_BYTES) {
    throw new Error("Telegram callback_data must be 1 to 64 bytes.");
  }
  return { text, callback_data: data };
}

export function urlButton(text: string, url: string): InlineButton {
  return { text, url };
}

export function webAppButton(text: string, url: string): InlineButton {
  return { text, web_app: { url } };
}

export function copyTextButton(text: string, copyText: string): InlineButton {
  return { text, copy_text: { text: copyText.slice(0, MAX_COPY_TEXT) } };
}

export function inlineKeyboard(rows: InlineButton[][]): InlineKeyboard {
  return { inline_keyboard: rows.filter((row) => row.length > 0) };
}

// Used in proposal notifications. Includes the version for stale-button checks.
export function proposalKeyboard(proposalId: string, version?: number): InlineKeyboard {
  const suffix = version ? `:${version}` : "";
  return inlineKeyboard([
    [
      callbackButton("✅ Approve", `pa:${proposalId}${suffix}`),
      callbackButton("❌ Reject", `pr:${proposalId}${suffix}`),
    ],
    [callbackButton("✏️ Ask AI to revise", `prv:${proposalId}${suffix}`)],
  ]);
}

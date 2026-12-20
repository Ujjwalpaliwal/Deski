export {
  hasTelegramAuthCode as telegramAuthCodeConfigured,
  verifyTelegramAuthCode,
  consumeTelegramAuthCode,
} from "@/lib/telegram-auth";

export type {
  InlineButton,
  InlineKeyboard,
  TelegramApiResult,
  TelegramCallbackQuery,
  TelegramMessage,
  TelegramUpdate,
  TelegramUser,
} from "./telegram/types";

export {
  bold,
  code,
  escapeHtml,
  formatDate,
  italic,
  link,
  pre,
  statusLabel,
  truncate,
} from "./telegram/formatting";

export {
  normalizeBaseUrl,
  publicBaseUrl,
  publicUrl,
  telegramStartLink,
} from "./telegram/urls";

export {
  answerCallbackQuery,
  apiCall,
  deleteMessage,
  editHtmlMessage,
  editMessageReplyMarkup,
  getBotInfo,
  getWebhookInfo,
  sendChatAction,
  sendDocument,
  sendHtmlMessage,
  telegramAnswerCallbackQuery,
  telegramEditMessageText,
  telegramGetUpdates,
  telegramSend,
  telegramSendRaw,
} from "./telegram/client";

export {
  callbackButton,
  copyTextButton,
  inlineKeyboard,
  proposalKeyboard,
  urlButton,
  webAppButton,
} from "./telegram/keyboards";

export {
  adminUserIds,
  authorizeTelegramUser,
  botUsernameFromInfo,
  getBotUsername,
  isAdminTelegramUser,
  listTelegramAdmins,
  notifyAdmins,
  notifyAdminsWithProposal,
  revokeTelegramAdmin,
  syncTelegramCommands,
} from "./telegram/admin";

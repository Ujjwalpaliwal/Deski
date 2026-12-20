export type TelegramApiResult<T = unknown> = {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: {
    retry_after?: number;
    migrate_to_chat_id?: number;
  };
};

export type InlineButton = {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
  copy_text?: { text: string };
};

export type InlineKeyboard = {
  inline_keyboard: InlineButton[][];
};

export type TelegramUser = {
  id: number;
  username?: string;
  first_name?: string;
};

export type TelegramMessage = {
  message_id?: number;
  chat: { id: number };
  from?: TelegramUser;
  text?: string;
};

export type TelegramCallbackQuery = {
  id: string;
  from: TelegramUser;
  data?: string;
  message?: {
    message_id?: number;
    chat: { id: number };
    text?: string;
  };
};

export type TelegramUpdate = {
  update_id?: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
};

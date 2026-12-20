import mongoose from "mongoose";
import { TelegramConversation } from "@/lib/models";

const CONVERSATION_TTL_MS = 30 * 60 * 1000;

export type RevisionConversation = {
  telegramUserId: string;
  chatId: string;
  proposalId: string;
  proposalVersion?: number;
  state: "awaiting_revision_instructions";
  expiresAt: Date;
};

// One active conversation per Telegram user. Setting a new prompt replaces the
// old one, so two revision prompts cannot run at the same time for one admin.
export async function setRevisionPrompt(input: {
  telegramUserId: string;
  chatId: string;
  proposalId: string;
  proposalVersion?: number;
}): Promise<void> {
  await TelegramConversation.findOneAndUpdate(
    { telegramUserId: input.telegramUserId },
    {
      $set: {
        chatId: input.chatId,
        proposalId: input.proposalId,
        proposalVersion: input.proposalVersion,
        state: "awaiting_revision_instructions",
        expiresAt: new Date(Date.now() + CONVERSATION_TTL_MS),
      },
    },
    { upsert: true, new: true },
  );
}

export async function getRevisionPrompt(
  telegramUserId: string,
  chatId?: string,
): Promise<RevisionConversation | null> {
  const doc = await TelegramConversation.findOne({ telegramUserId }).lean() as {
    telegramUserId: string;
    chatId: string;
    proposalId: unknown;
    proposalVersion?: number;
    state: string;
    expiresAt: Date;
  } | null;
  if (!doc) return null;
  if (new Date(doc.expiresAt).getTime() < Date.now()) {
    await TelegramConversation.deleteOne({ telegramUserId });
    return null;
  }
  if (doc.state !== "awaiting_revision_instructions") return null;
  if (chatId && doc.chatId !== String(chatId)) return null;
  return {
    telegramUserId: doc.telegramUserId,
    chatId: doc.chatId,
    proposalId: String(doc.proposalId),
    proposalVersion: doc.proposalVersion,
    state: "awaiting_revision_instructions",
    expiresAt: new Date(doc.expiresAt),
  };
}

export async function clearRevisionPrompt(telegramUserId: string): Promise<void> {
  await TelegramConversation.deleteOne({ telegramUserId });
}

export function isValidObjectId(value: string): boolean {
  return mongoose.Types.ObjectId.isValid(value);
}

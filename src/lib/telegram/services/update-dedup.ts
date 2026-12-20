import { TelegramProcessedUpdate } from "@/lib/models";

const PROCESSING_TAKEOVER_MS = 2 * 60 * 1000;

export type UpdateClaimResult = "claimed" | "duplicate" | "busy";

// Persistently claim a Telegram update_id before processing it. The unique
// index on updateId makes concurrent webhook deliveries safe.
export async function claimTelegramUpdate(updateId: number): Promise<UpdateClaimResult> {
  const key = String(updateId);
  try {
    await TelegramProcessedUpdate.create({
      updateId: key,
      status: "processing",
      claimedAt: new Date(),
    });
    return "claimed";
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 11000) throw error;
  }

  const existing = await TelegramProcessedUpdate.findOne({ updateId: key })
    .select("status claimedAt")
    .lean() as { status?: string; claimedAt?: Date } | null;

  if (!existing) {
    // The record may have expired between the insert and this read. Try once more.
    try {
      await TelegramProcessedUpdate.create({
        updateId: key,
        status: "processing",
        claimedAt: new Date(),
      });
      return "claimed";
    } catch {
      return "duplicate";
    }
  }
  if (existing.status === "completed") return "duplicate";

  // Recover a crashed worker that left an update in "processing".
  const staleBefore = new Date(Date.now() - PROCESSING_TAKEOVER_MS);
  const takeover = await TelegramProcessedUpdate.findOneAndUpdate(
    { updateId: key, status: "processing", claimedAt: { $lt: staleBefore } },
    { $set: { claimedAt: new Date() } },
    { new: true },
  ).lean();
  if (takeover) return "claimed";
  return "busy";
}

export async function completeTelegramUpdate(updateId: number): Promise<void> {
  await TelegramProcessedUpdate.updateOne(
    { updateId: String(updateId) },
    { $set: { status: "completed", completedAt: new Date() } },
  );
}

// Release a failed update so a Telegram retry or long-poll retry can process it.
export async function releaseTelegramUpdate(updateId: number): Promise<void> {
  await TelegramProcessedUpdate.deleteOne({
    updateId: String(updateId),
    status: "processing",
  });
}

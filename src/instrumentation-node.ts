import { recoverStuckExecutions } from "./lib/ai/orchestrator";
export { startTelegramPolling } from "./lib/telegram/polling";


const DEFAULT_RECOVERY_INTERVAL_MS = 5 * 60 * 1000;

type RecoveryState = typeof globalThis & {
  __nowDeskiRecoveryTimer?: ReturnType<typeof setInterval>;
};

// Start one recovery loop per Node server process. This replaces an external
// cron for queued or stuck executions while the web service stays awake.
export function startRecoveryLoop() {
  const state = globalThis as RecoveryState;
  if (state.__nowDeskiRecoveryTimer) return;

  const configured = Number(process.env.RECOVERY_INTERVAL_MS);
  const intervalMs =
    Number.isFinite(configured) && configured >= 60_000
      ? configured
      : DEFAULT_RECOVERY_INTERVAL_MS;

  const timer = setInterval(() => {
    void recoverStuckExecutions().catch((error) => {
      console.error("Scheduled recovery failed", error);
    });
  }, intervalMs);

  if (typeof timer === "object" && timer !== null && "unref" in timer) {
    (timer as { unref?: () => void }).unref?.();
  }
  state.__nowDeskiRecoveryTimer = timer;
}

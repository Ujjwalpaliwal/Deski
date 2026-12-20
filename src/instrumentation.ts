export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startRecoveryLoop, startTelegramPolling } = await import("./instrumentation-node");
    startRecoveryLoop();
    startTelegramPolling();
  }
}

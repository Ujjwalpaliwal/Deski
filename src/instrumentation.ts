export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startRecoveryLoop } = await import("./instrumentation-node");
    startRecoveryLoop();
  }
}

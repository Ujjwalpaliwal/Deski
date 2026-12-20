import { after } from "next/server";
import { processExecution } from "@/lib/ai/orchestrator";

// Inside a web request `after()` runs work after the response. Long polling runs
// outside a request scope, so start the work directly in that case.
export function scheduleExecution(executionId: string) {
  const run = () => {
    void processExecution(executionId);
  };
  try {
    after(run);
  } catch {
    run();
  }
}

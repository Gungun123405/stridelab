import { AnalyticsRejectedError } from "./analytics";
import type { AnalyticsClient } from "./analytics";
import type { Pool } from "./db";
import { setAnalysis } from "./repos/runs";
import type { AnalysisStatus } from "./repos/runs";
import type { PointBody } from "./validation";

/**
 * Asks the analytics service about a run and saves the answer.
 * - answered: "done"
 * - refused the data: "failed" (trying again would give the same answer)
 * - unreachable or broken: stays "pending", so the upload still succeeds and analysis can be retried
 */
export async function analyzeAndStore(
  pool: Pool,
  analytics: AnalyticsClient,
  runId: string,
  points: PointBody[]
): Promise<AnalysisStatus> {
  try {
    const result = await analytics.analyze(points);
    await setAnalysis(pool, runId, "done", result);
    return "done";
  } catch (error) {
    if (error instanceof AnalyticsRejectedError) {
      await setAnalysis(pool, runId, "failed", { error: error.message });
      return "failed";
    }
    console.warn(`Analysis of run ${runId} postponed:`, String(error));
    return "pending";
  }
}

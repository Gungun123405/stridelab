import type { Run } from "@/lib/types";

// Made-up runs, only so the skeleton screens have something to show.
// Stage 4 replaces this with runs read from the phone's database.
export const SAMPLE_RUNS: Run[] = [
    {
        id: "sample-1",
        startedAt: 1798078169777,
        endedAt: 1798080064306,
        status: "finished",
        syncStatus: "synced",
    },
    {
        id: "sample-2",
        startedAt: 1797914297444,
        endedAt: 1797914674000,
        status: "finished",
        syncStatus: "pending",
    },
    {
        id: "sample-3",
        startedAt: 1797800000000,
        endedAt: null,
        status: "interrupted",
        syncStatus: "pending",
    },
];

export function findSampleRun(id: string | undefined): Run | undefined {
    return SAMPLE_RUNS.find((run) => run.id === id);
}
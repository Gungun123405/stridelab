import { z } from "zod";

// 2000-01-01 and 2100-01-01 as Unix milliseconds: anything outside is a unit mistake.
const MIN_TIMESTAMP_MS = 946_684_800_000;
const MAX_TIMESTAMP_MS = 4_102_444_800_000;
export const MAX_POINTS_PER_RUN = 50_000;

const timestamp = z.number().int().min(MIN_TIMESTAMP_MS).max(MAX_TIMESTAMP_MS);

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  // A maximum too: hashing a huge password would be a cheap way to tie up the server.
  password: z.string().min(8, "must be at least 8 characters").max(128, "must be at most 128 characters"),
});

export const refreshBodySchema = z.object({ refreshToken: z.string().min(1).max(200) });

export const uuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "must be a UUID");

const pointSchema = z.object({
  timestamp,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).nullable().optional(),
  speed: z.number().min(0).nullable().optional(),
});

export const runBodySchema = z
  .object({
    startedAt: timestamp,
    endedAt: timestamp,
    pauses: z.array(z.object({ start: timestamp, end: timestamp })).max(1000),
    points: z.array(pointSchema).min(1).max(MAX_POINTS_PER_RUN),
  })
  .superRefine((run, context) => {
    if (run.endedAt <= run.startedAt) {
      context.addIssue({ code: "custom", path: ["endedAt"], message: "must be after startedAt" });
    }
    run.pauses.forEach((pause, index) => {
      if (pause.end < pause.start) {
        context.addIssue({ code: "custom", path: ["pauses", index, "end"], message: "must not be before start" });
      }
    });
    const seen = new Set<number>();
    for (const [index, point] of run.points.entries()) {
      if (seen.has(point.timestamp)) {
        context.addIssue({ code: "custom", path: ["points", index, "timestamp"], message: "duplicate timestamp" });
        break;
      }
      seen.add(point.timestamp);
    }
  });

export type RunBody = z.infer<typeof runBodySchema>;
export type PointBody = RunBody["points"][number];

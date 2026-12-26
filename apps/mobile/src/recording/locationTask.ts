import type { LocationObject } from "expo-location";
import * as TaskManager from "expo-task-manager";

import { locationsToLines } from "@/recording/pointFormat";
import { appendPoints, readActiveRun } from "@/recording/storage";

export const LOCATION_TASK = "stridelab-location-task";

// Defined at the top level of the module, never inside a component: when the screen is
// locked, Android may start the app's JavaScript with no screens at all.
// This function does one job: put each location on disk immediately.
TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn("Location task error:", error.message);
    return;
  }

  // Only record while a run is actively recording. Late deliveries after a pause are ignored.
  const active = readActiveRun();
  if (!active || active.status !== "recording") return;

  const text = locationsToLines(data.locations);
  if (text) appendPoints(active.id, text);
});

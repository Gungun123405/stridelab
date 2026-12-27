import type { LocationObject } from "expo-location";
import * as TaskManager from "expo-task-manager";

import { getDb } from "@/db/database";
import { recordPoints } from "@/db/runRepo";
import { locationsToPoints } from "@/recording/pointFormat";

export const LOCATION_TASK = "stridelab-location-task";

// Defined at the top level of the module, never inside a component: when the screen is
// locked, Android may start the app's JavaScript with no screens at all.
// This function does one job: put each location in the database immediately.
// recordPoints() stores nothing unless a run is recording, so late deliveries after a
// pause are ignored without any check here.
TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn("Location task error:", error.message);
    return;
  }

  try {
    const db = await getDb();
    await recordPoints(db, locationsToPoints(data.locations));
  } catch (caught) {
    console.warn("Could not save locations:", caught);
  }
});

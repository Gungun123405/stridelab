import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { Linking, Platform } from "react-native";

import { getReadyDb } from "@/db/ready";
import { loadPoints } from "@/db/runRepo";
import { pointsToLines } from "@/recording/pointFormat";

/** Opens the share sheet with a run's points as a file the analytics service can read. */
export async function shareRunPoints(id: string): Promise<void> {
  const points = await loadPoints(await getReadyDb(), id);
  if (points.length === 0) throw new Error("This run has no points.");
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");

  // A temporary copy in the cache folder; the database stays the only real copy.
  const file = new File(Paths.cache, `${id}.jsonl`);
  if (file.exists) file.delete();
  file.create();
  file.writeSync(pointsToLines(points));

  await Sharing.shareAsync(file.uri, { mimeType: "text/plain", dialogTitle: "Share run points" });
}

export async function openLocationSettings(): Promise<void> {
  try {
    if (Platform.OS === "android") {
      await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
      return;
    }
  } catch {
    // fall through to the general settings page
  }
  await Linking.openSettings();
}

export async function openAppSettings(): Promise<void> {
  await Linking.openSettings();
}

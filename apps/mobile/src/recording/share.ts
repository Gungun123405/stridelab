import { Linking, Platform } from "react-native";
import * as Sharing from "expo-sharing";

import { pointsFileFor } from "@/recording/storage";

/** Opens the share sheet with a run's points file, so it can be sent to the analytics service. */
export async function shareRunPoints(id: string): Promise<void> {
  const file = pointsFileFor(id);
  if (!file.exists) throw new Error("This run has no points file.");
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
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

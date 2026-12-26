import { Alert, Button, ScrollView, StyleSheet, Text, View } from "react-native";

import { formatClock, formatDuration, formatKm, formatPace } from "@/lib/format";
import { useRecorder } from "@/recording/useRecorder";
import { SIGNAL_TEXT } from "@/recording/signal";
import { openAppSettings, openLocationSettings, shareRunPoints } from "@/recording/share";

export default function RecordScreen() {
  const recorder = useRecorder();
  const { active, stats, problem, busy } = recorder;

  const confirmStop = () =>
    Alert.alert("Finish this run?", "The run will be saved.", [
      { text: "Keep recording", style: "cancel" },
      { text: "Finish", onPress: recorder.stop },
    ]);

  const confirmDiscard = () =>
    Alert.alert("Discard this run?", "Its recorded points will be deleted.", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: recorder.discard },
    ]);

  const share = (id: string) =>
    shareRunPoints(id).catch((error) => Alert.alert("Could not share", String(error)));

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Record</Text>

      {problem && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{problem.message}</Text>
          <View style={styles.row}>
            {problem.kind === "services_off" && (
              <Button title="Location settings" onPress={openLocationSettings} />
            )}
            {(problem.kind === "foreground_denied" || problem.kind === "background_denied") && (
              <Button
                title={problem.canAskAgain ? "Try again" : "Open settings"}
                onPress={problem.canAskAgain ? recorder.start : openAppSettings}
              />
            )}
            <Button title="Dismiss" onPress={recorder.dismissProblem} />
          </View>
        </View>
      )}

      {recorder.locationOff && active?.status === "recording" && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            Location is switched off, so no points are being recorded. Turn it back on.
          </Text>
          <Button title="Location settings" onPress={openLocationSettings} />
        </View>
      )}

      {/* An unfinished run found after the app was killed */}
      {active?.status === "interrupted" && (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>Your last run was interrupted</Text>
          <Text style={styles.bannerText}>
            The app was closed while recording.
            {recorder.hasPoints
              ? " Keep what was recorded, or discard it."
              : " Nothing was saved, so it can only be discarded."}
          </Text>
          <View style={styles.row}>
            {recorder.hasPoints && <Button title="Keep run" onPress={recorder.recover} disabled={busy} />}
            <Button title="Discard" color="crimson" onPress={confirmDiscard} disabled={busy} />
          </View>
        </View>
      )}

      {/* Nothing is being recorded */}
      {!active && (
        <View style={styles.center}>
          <Button title="Start run" onPress={recorder.start} disabled={busy} />
          {recorder.lastFinished && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Run saved</Text>
              <Text style={styles.text}>
                Duration:{" "}
                {formatDuration(recorder.lastFinished.startedAt, recorder.lastFinished.endedAt)}
                {recorder.lastFinished.recovered ? " (recovered)" : ""}
              </Text>
              <Button title="Share points file" onPress={() => share(recorder.lastFinished!.id)} />
              <Text style={styles.note}>
                History still shows sample runs until Stage 4. Share the file to analyze it with the
                analytics service.
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Recording or paused */}
      {active && active.status !== "interrupted" && (
        <View style={styles.center}>
          <Text style={styles.clock}>{formatClock(recorder.clockMs)}</Text>
          <Text style={styles.status}>{active.status === "paused" ? "Paused" : SIGNAL_TEXT[recorder.signal]}</Text>

          <View style={styles.stats}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{formatKm(stats?.distanceM ?? 0)}</Text>
              <Text style={styles.statName}>km</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{formatPace(stats?.currentPaceSPerKm ?? null)}</Text>
              <Text style={styles.statName}>pace /km</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{formatPace(stats?.averagePaceSPerKm ?? null)}</Text>
              <Text style={styles.statName}>avg /km</Text>
            </View>
          </View>

          <View style={styles.row}>
            {active.status === "recording" ? (
              <Button title="Pause" onPress={recorder.pause} disabled={busy} />
            ) : (
              <Button title="Resume" onPress={recorder.resume} disabled={busy} />
            )}
            <Button title="Finish" color="crimson" onPress={confirmStop} disabled={busy} />
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 16 },
  title: { fontSize: 24, fontWeight: "700" },
  center: { alignItems: "center", gap: 16, marginTop: 8 },
  row: { flexDirection: "row", gap: 12, justifyContent: "center", flexWrap: "wrap" },
  clock: { fontSize: 56, fontWeight: "700", fontVariant: ["tabular-nums"] },
  status: { fontSize: 16, color: "#555" },
  stats: { flexDirection: "row", gap: 24, marginVertical: 8 },
  stat: { alignItems: "center" },
  statValue: { fontSize: 28, fontWeight: "600", fontVariant: ["tabular-nums"] },
  statName: { color: "#555" },
  banner: { padding: 14, borderRadius: 10, borderWidth: 1, borderColor: "#e0a800", backgroundColor: "#fff8e1", gap: 10 },
  bannerTitle: { fontSize: 16, fontWeight: "700" },
  bannerText: { color: "#333" },
  card: { padding: 16, borderRadius: 10, borderWidth: 1, borderColor: "#ddd", gap: 10, alignSelf: "stretch" },
  cardTitle: { fontSize: 18, fontWeight: "700" },
  text: { fontSize: 16 },
  note: { color: "#555" },
});

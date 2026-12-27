import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Button, ScrollView, StyleSheet, Text } from "react-native";

import { getReadyDb } from "@/db/ready";
import { loadPoints, loadRun } from "@/db/runRepo";
import { formatClock, formatDateTime, formatKm, formatPace, SYNC_LABEL } from "@/lib/format";
import type { FinishedRunMeta, Point } from "@/lib/types";
import { finishedDurationMs } from "@/recording/runMachine";
import { shareRunPoints } from "@/recording/share";
import { computeStats } from "@/recording/stats";

type Loaded = { run: FinishedRunMeta; points: Point[] } | "missing" | null;

export default function RunDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setLoaded] = useState<Loaded>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const db = await getReadyDb();
      const run = id ? await loadRun(db, id) : null;
      if (cancelled) return;
      setLoaded(run ? { run, points: await loadPoints(db, run.id) } : "missing");
    })().catch(() => {
      if (!cancelled) setLoaded("missing");
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loaded === null) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.text}>Loading...</Text>
      </ScrollView>
    );
  }
  if (loaded === "missing" || loaded.run.endedAt === null) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.text}>This run was not found.</Text>
      </ScrollView>
    );
  }

  const { run, points } = loaded;
  const endedAt = run.endedAt as number;
  const stats = computeStats(points, run.pauses, endedAt);
  const clockMs = finishedDurationMs(run.startedAt, endedAt, run.pauses);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{formatDateTime(run.startedAt)}</Text>
      {run.recovered && <Text style={styles.note}>Recovered after the app was interrupted.</Text>}
      <Text style={styles.text}>Time: {formatClock(clockMs)}</Text>
      <Text style={styles.text}>Distance: {formatKm(stats.distanceM)} km</Text>
      <Text style={styles.text}>Average pace: {formatPace(stats.averagePaceSPerKm)} /km</Text>
      <Text style={styles.text}>
        Points: {points.length} recorded, {stats.pointsUsed} used after cleaning
      </Text>
      <Text style={styles.text}>Upload: {SYNC_LABEL[run.syncStatus]}</Text>

      <Button
        title="Share points file"
        onPress={() =>
          shareRunPoints(run.id).catch((error) => Alert.alert("Could not share", String(error)))
        }
      />
      <Text style={styles.note}>The route map and split table arrive in Stage 7.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 10 },
  title: { fontSize: 22, fontWeight: "700" },
  text: { fontSize: 16 },
  note: { marginTop: 8, color: "#555" },
});

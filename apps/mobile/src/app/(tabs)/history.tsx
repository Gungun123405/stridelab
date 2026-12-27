import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { getReadyDb } from "@/db/ready";
import { listFinishedRuns } from "@/db/runRepo";
import { formatDateTime, formatDuration, SYNC_LABEL } from "@/lib/format";
import type { FinishedRunMeta } from "@/lib/types";
import { finishedDurationMs } from "@/recording/runMachine";

export default function HistoryScreen() {
  const [runs, setRuns] = useState<FinishedRunMeta[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Reload every time this tab comes into view, so a run that was just finished shows up.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          const list = await listFinishedRuns(await getReadyDb());
          if (!cancelled) {
            setRuns(list);
            setError(null);
          }
        } catch (caught) {
          if (!cancelled) setError(String(caught));
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [])
  );

  return (
    <FlatList
      data={runs}
      keyExtractor={(run) => run.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={error ? <Text style={styles.error}>Could not load runs: {error}</Text> : undefined}
      ListEmptyComponent={<Text style={styles.empty}>No finished runs yet.</Text>}
      renderItem={({ item }) => (
        <Link href={{ pathname: "/run/[id]", params: { id: item.id } }} style={styles.row}>
          <View>
            <Text style={styles.date}>{formatDateTime(item.startedAt)}</Text>
            <Text style={styles.meta}>
              {formatDuration(0, finishedDurationMs(item.startedAt, item.endedAt ?? item.startedAt, item.pauses))}
              {item.recovered ? " · Recovered" : ""} · {SYNC_LABEL[item.syncStatus]}
            </Text>
          </View>
        </Link>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  row: { padding: 16, borderRadius: 10, borderWidth: 1, borderColor: "#ddd" },
  date: { fontSize: 16, fontWeight: "600" },
  meta: { marginTop: 4, color: "#555" },
  empty: { textAlign: "center", color: "#555", marginTop: 40 },
  error: { color: "crimson", marginBottom: 12 },
});

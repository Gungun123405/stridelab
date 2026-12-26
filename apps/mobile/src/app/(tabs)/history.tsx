import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { formatDateTime, formatDuration, SYNC_LABEL } from "@/lib/format";
import type { FinishedRunMeta } from "@/lib/types";
import { finishedDurationMs } from "@/recording/runMachine";
import { listFinishedRuns } from "@/recording/storage";

export default function HistoryScreen() {
  const [runs, setRuns] = useState<FinishedRunMeta[]>([]);

  // Reload every time this tab comes into view, so a run that was just finished shows up.
  useFocusEffect(
    useCallback(() => {
      setRuns(listFinishedRuns());
    }, [])
  );

  return (
    <FlatList
      data={runs}
      keyExtractor={(run) => run.id}
      contentContainerStyle={styles.list}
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
});

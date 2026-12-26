import { Link } from "expo-router";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { formatDateTime, formatDuration, STATUS_LABEL, SYNC_LABEL } from "@/lib/format";
import { SAMPLE_RUNS } from "@/lib/sampleRuns";

export default function HistoryScreen() {
    return (
        <FlatList
            data={SAMPLE_RUNS}
            keyExtractor={(run) => run.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.empty}>No runs yet.</Text>}
            renderItem={({ item }) => (
                <Link href={{ pathname: "/run/[id]", params: { id: item.id } }} style={styles.row}>
                    <View>
                        <Text style={styles.date}>{formatDateTime(item.startedAt)}</Text>
                        <Text style={styles.meta}>
                            {formatDuration(item.startedAt, item.endedAt)} · {STATUS_LABEL[item.status]} ·{" "}
                            {SYNC_LABEL[item.syncStatus]}
                        </Text>
                    </View>
                </Link>
            )}
        />
    );
}

const styles = StyleSheet.create({
    list: { padding: 16, gap: 12 },
    row: {
        padding: 16,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: "#ddd",
    },
    date: { fontSize: 16, fontWeight: "600" },
    meta: { marginTop: 4, color: "#555" },
    empty: { textAlign: "center", color: "#555", marginTop: 40 },
});
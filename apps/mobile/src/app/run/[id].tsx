import { useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { formatDateTime, formatDuration, STATUS_LABEL, SYNC_LABEL } from "@/lib/format";
import { findSampleRun } from "@/lib/sampleRuns";

export default function RunDetailScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const run = findSampleRun(id);

    if (!run) {
        return (
            <View style={styles.container}>
                <Text style={styles.text}>This run was not found.</Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <Text style={styles.title}>{formatDateTime(run.startedAt)}</Text>
            <Text style={styles.text}>Duration: {formatDuration(run.startedAt, run.endedAt)}</Text>
            <Text style={styles.text}>Status: {STATUS_LABEL[run.status]}</Text>
            <Text style={styles.text}>Upload: {SYNC_LABEL[run.syncStatus]}</Text>
            <Text style={styles.note}>The route map and split table arrive in Stage 7.</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, padding: 24, gap: 10 },
    title: { fontSize: 22, fontWeight: "700" },
    text: { fontSize: 16 },
    note: { marginTop: 16, color: "#555" },
});
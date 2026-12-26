import { Button, StyleSheet, Text, View } from "react-native";

import { useSession } from "@/lib/session";

export default function SettingsScreen() {
    const { signOut } = useSession();

    return (
        <View style={styles.container}>
            <Text style={styles.title}>Settings</Text>
            <Text style={styles.text}>Units, permissions help and account options will live here.</Text>
            <Button title="Log out" onPress={signOut} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
    title: { fontSize: 24, fontWeight: "700" },
    text: { textAlign: "center", color: "#555" },
});
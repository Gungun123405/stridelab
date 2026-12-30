import { useState } from "react";
import { ActivityIndicator, Alert, Button, ScrollView, StyleSheet, Text, View } from "react-native";

import { useSession } from "@/auth/session";
import { API_URL } from "@/lib/config";

export default function SettingsScreen() {
  const { user, signOut, checkServer } = useSession();
  const [checking, setChecking] = useState(false);
  const [serverMessage, setServerMessage] = useState<string | null>(null);

  const test = async () => {
    setChecking(true);
    setServerMessage(null);
    const result = await checkServer();
    setServerMessage(result.message);
    setChecking(false);
  };

  const confirmLogout = () =>
    Alert.alert("Log out?", "Runs recorded on this phone stay on this phone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: () => void signOut() },
    ]);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Settings</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Signed in as</Text>
        <Text style={styles.value}>{user?.email ?? "-"}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Server</Text>
        <Text style={styles.value}>{API_URL}</Text>
        {checking ? <ActivityIndicator /> : <Button title="Test connection" onPress={test} />}
        {serverMessage && <Text style={styles.note}>{serverMessage}</Text>}
      </View>

      <Button title="Log out" color="crimson" onPress={confirmLogout} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 16 },
  title: { fontSize: 24, fontWeight: "700" },
  card: { padding: 16, borderRadius: 10, borderWidth: 1, borderColor: "#ddd", gap: 8 },
  label: { color: "#555" },
  value: { fontSize: 16, fontWeight: "600" },
  note: { color: "#333" },
});

import { Button, StyleSheet, Text, View } from "react-native";

import { useSession } from "@/lib/session";

export default function LoginScreen() {
    const { signIn } = useSession();

    return (
        <View style={styles.container}>
            <Text style={styles.title}>StrideLab</Text>
            <Text style={styles.text}>
                Real login arrives in Stage 5. For now this button only lets you into the app so the
                navigation can be tested.
            </Text>
            <Button title="Continue" onPress={signIn} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
    title: { fontSize: 28, fontWeight: "700" },
    text: { textAlign: "center", color: "#555" },
});
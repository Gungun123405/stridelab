import { useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Button,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { describeAuthError, validateCredentials, type AuthMode } from "@/auth/messages";
import { useSession } from "@/auth/session";

export default function LoginScreen() {
  const { signIn, register } = useSession();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    const problem = validateCredentials(email, password, mode);
    if (problem) {
      setError(problem);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await (mode === "login" ? signIn : register)(email.trim(), password);
      // On success the root layout switches to the app by itself.
    } catch (caught) {
      setError(describeAuthError(caught));
      setBusy(false);
    }
  };

  const switchMode = () => {
    setMode(mode === "login" ? "register" : "login");
    setError(null);
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{mode === "login" ? "Log in" : "Create account"}</Text>

        <TextInput
          style={styles.input}
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => passwordInput.current?.focus()}
          editable={!busy}
        />
        <TextInput
          ref={passwordInput}
          style={styles.input}
          placeholder={mode === "register" ? "Password (at least 8 characters)" : "Password"}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          textContentType={mode === "login" ? "password" : "newPassword"}
          returnKeyType="go"
          onSubmitEditing={submit}
          editable={!busy}
        />

        {error && <Text style={styles.error}>{error}</Text>}

        {busy ? (
          <ActivityIndicator />
        ) : (
          <Button title={mode === "login" ? "Log in" : "Create account"} onPress={submit} />
        )}

        <Pressable onPress={switchMode} disabled={busy}>
          <Text style={styles.link}>
            {mode === "login" ? "New here? Create an account" : "Already have an account? Log in"}
          </Text>
        </Pressable>

        <View style={styles.note}>
          <Text style={styles.noteText}>
            Your runs are recorded on this phone, and they keep working without a connection.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 14 },
  title: { fontSize: 28, fontWeight: "700", marginBottom: 8 },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 8, padding: 12, fontSize: 16 },
  error: { color: "crimson" },
  link: { color: "#0b6bcb", textAlign: "center", paddingVertical: 8 },
  note: { marginTop: 16 },
  noteText: { color: "#555", textAlign: "center" },
});

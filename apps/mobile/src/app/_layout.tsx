import { Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import { SessionProvider, useSession } from "@/auth/session";

function RootNavigator() {
  const { state } = useSession();

  // Reading the saved login takes a moment; nothing needs the network for this.
  if (state.status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator />
      </View>
    );
  }

  const signedIn = state.status === "signedIn";

  return (
    <Stack>
      {/* Only reachable when signed in */}
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="run/[id]" options={{ title: "Run" }} />
      </Stack.Protected>

      {/* Only reachable when signed out */}
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ title: "StrideLab" }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <RootNavigator />
    </SessionProvider>
  );
}

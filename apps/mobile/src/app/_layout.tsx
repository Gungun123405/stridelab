import { Stack } from "expo-router";

import { SessionProvider, useSession } from "@/lib/session";

function RootNavigator() {
  const { signedIn } = useSession();

  return (
    <Stack>
      {/* Only reachable when signed in */}
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="run/[id]" options={{ title: "Run" }} />
      </Stack.Protected>

      {/* Only reachable when signed out */}
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ title: "Log in" }} />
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
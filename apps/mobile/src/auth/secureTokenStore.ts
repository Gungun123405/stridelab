import * as SecureStore from "expo-secure-store";

import { parseStoredSession, type StoredSession } from "@/auth/storedSession";
import type { TokenStore } from "@/auth/authClient";

const KEY = "stridelab.session";

// expo-secure-store keeps the value encrypted with a key held in the phone's hardware-backed keystore,
// so other apps cannot read it, unlike plain files or AsyncStorage.
export const secureTokenStore: TokenStore = {
  async load() {
    return parseStoredSession(await SecureStore.getItemAsync(KEY));
  },
  async save(session: StoredSession) {
    await SecureStore.setItemAsync(KEY, JSON.stringify(session));
  },
  async clear() {
    await SecureStore.deleteItemAsync(KEY);
  },
};

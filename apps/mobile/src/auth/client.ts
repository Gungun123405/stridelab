import { createAuthClient } from "@/auth/authClient";
import { secureTokenStore } from "@/auth/secureTokenStore";
import { API_URL } from "@/lib/config";

// One client for the whole app.
export const authClient = createAuthClient({ baseUrl: API_URL, store: secureTokenStore });

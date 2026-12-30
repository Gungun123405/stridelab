import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import type { AuthState, AuthUser } from "@/auth/authClient";
import { authClient } from "@/auth/client";

type Session = {
  state: AuthState;
  user: AuthUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  checkServer: () => Promise<{ ok: boolean; message: string }>;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    authClient.restore();
  }, []);

  const state = useSyncExternalStore(authClient.subscribe, authClient.getState);

  const value = useMemo<Session>(
    () => ({
      state,
      user: state.status === "signedIn" ? state.user : null,
      signIn: authClient.login,
      register: authClient.register,
      signOut: authClient.logout,
      checkServer: authClient.checkServer,
    }),
    [state]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside a SessionProvider");
  return session;
}

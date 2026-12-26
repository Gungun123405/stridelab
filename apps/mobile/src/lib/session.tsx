import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

// PLACEHOLDER. It only remembers "signed in or not" in memory, so the navigation
// can be built and tested. Stage 5 replaces it with real login and secure token storage.
type Session = {
    signedIn: boolean;
    signIn: () => void;
    signOut: () => void;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
    const [signedIn, setSignedIn] = useState(false);

    const value = useMemo<Session>(
        () => ({
            signedIn,
            signIn: () => setSignedIn(true),
            signOut: () => setSignedIn(false),
        }),
        [signedIn]
    );

    return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
    const session = useContext(SessionContext);
    if (!session) {
        throw new Error("useSession must be used inside a SessionProvider");
    }
    return session;
}
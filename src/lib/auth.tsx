import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, configureApi } from "./api";
import type { AuthResponse, Membership, User } from "./types";

const STORAGE_KEY = "procura.session";

interface Session {
  token: string;
  user: User;
  memberships: Membership[];
}

interface AuthContextValue {
  session: Session | null;
  signIn: (res: AuthResponse) => void;
  signOut: () => void;
  refreshMemberships: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function load(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    // Drop tokens that are already expired so the UI does not flash protected pages.
    const payload = JSON.parse(atob(s.token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(load);
  const queryClient = useQueryClient();

  const signOut = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    queryClient.clear();
  }, [queryClient]);

  const signIn = useCallback((res: AuthResponse) => {
    const s = { token: res.token, user: res.user, memberships: res.memberships };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    queryClient.clear();
    setSession(s);
  }, [queryClient]);

  // configureApi runs during render so the very first queries already carry the token.
  configureApi({ getToken: () => session?.token ?? null, onUnauthorized: signOut });

  const refreshMemberships = useCallback(async () => {
    const me = await api.auth.me();
    setSession((s) => {
      if (!s) return s;
      const next = { ...s, user: me.user, memberships: me.memberships };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // Keep sessions in other tabs consistent (sign-out in one tab signs out all).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setSession(load());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const value = useMemo(() => ({ session, signIn, signOut, refreshMemberships }), [session, signIn, signOut, refreshMemberships]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

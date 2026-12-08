"use client";

import type { Session, User } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState } from "react";
import { z } from "zod";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const profileSchema = z.object({
  id: z.uuid(),
  display_name: z.string().nullable(),
  role: z.enum(["member", "trusted", "moderator", "admin"]),
  preferred_locale: z.enum(["pt-BR", "fr", "tr", "en"]),
  accepted_contributions: z.number().int(),
  rejected_contributions: z.number().int(),
  muted_until: z.string().nullable(),
  created_at: z.string(),
});
export type Profile = z.infer<typeof profileSchema>;

interface AuthState {
  session: Session | null;
  user: User | null;
  /** true until the stored session has been read */
  loading: boolean;
}

const AuthContext = createContext<AuthState>({
  session: null,
  user: null,
  loading: true,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Without Supabase settings there is nothing to load: start as "signed out".
  const [state, setState] = useState<AuthState>(() => ({
    session: null,
    user: null,
    loading: isSupabaseConfigured(),
  }));
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const { auth } = getSupabase();
    // Reads the saved session (and finishes a sign-in if the URL carries a ?code).
    auth.getSession().then(async ({ data }) => {
      if (data.session) {
        // A saved session can belong to an account that no longer exists
        // (deleted account, local database reset). Ask the server once; if it
        // says "unknown user", sign out locally. Network errors (offline) keep
        // the session.
        const { error } = await auth.getUser();
        if (
          error &&
          (error.status === 401 || error.status === 403 || error.status === 404)
        ) {
          await auth.signOut({ scope: "local" });
          setState({ session: null, user: null, loading: false });
          return;
        }
      }
      setState({
        session: data.session,
        user: data.session?.user ?? null,
        loading: false,
      });
    });
    const { data } = auth.onAuthStateChange((event, session) => {
      setState({ session, user: session?.user ?? null, loading: false });
      if (event === "SIGNED_OUT")
        queryClient.removeQueries({ queryKey: ["profile"] });
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

export async function fetchProfile(userId: string): Promise<Profile> {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select(
      "id, display_name, role, preferred_locale, accepted_contributions, rejected_contributions, muted_until, created_at",
    )
    .eq("id", userId)
    .single();
  if (error) throw error;
  return profileSchema.parse(data);
}

export function useProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["profile", user?.id],
    queryFn: () => fetchProfile(user?.id as string),
    enabled: Boolean(user),
  });
}

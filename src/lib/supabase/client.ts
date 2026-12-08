import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Only public values here. The service-role key must never be imported in app code.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function isSupabaseConfigured(): boolean {
  return Boolean(url && publishableKey);
}

/** Google sign-in button is shown only once the provider is set up (docs/AUTH.md). */
export function isGoogleAuthEnabled(): boolean {
  return process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true";
}

let browserClient: SupabaseClient | null = null;

/** Shared client for the browser. Throws if env vars are missing. */
export function getSupabase(): SupabaseClient {
  if (!url || !publishableKey) {
    throw new Error(
      "Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local",
    );
  }
  if (typeof window === "undefined") {
    // Build time (static generation): no session, no storage.
    return createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  browserClient ??= createClient(url, publishableKey, {
    auth: {
      // PKCE: the sign-in link returns a one-time ?code instead of tokens in the URL.
      flowType: "pkce",
      detectSessionInUrl: true,
      persistSession: true,
    },
  });
  return browserClient;
}

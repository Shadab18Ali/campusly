import { createClient } from "@supabase/supabase-js";

// Password-reset requests use the implicit flow so the emailed link also works when it is opened
// on a different device or browser than the one that requested it (e.g. request on a laptop, open on a phone).
// The link then carries the session tokens, which /reset-password reads and uses only to set a new password.
export function createRecoveryClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase is not configured.");
  return createClient(url, key, { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

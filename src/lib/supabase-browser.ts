import { createClient, SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function supabaseBrowser(): SupabaseClient {
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
  }
  return client;
}

// fetchAll (halaman penuh + ulang otomatis saat timeout) ada di ./paging agar bisa diuji; diekspor ulang di sini.
export { fetchAll, withRetry } from "./paging";

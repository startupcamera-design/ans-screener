"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "./supabase-browser";

// Sesi login Supabase di browser + pemanggil API admin (token dikirim sebagai Bearer; server yang memeriksa ADMIN_EMAIL).
export function useAdmin() {
  const db = supabaseBrowser();
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    db.auth.getSession().then(({ data }) => {
      setEmail(data.session?.user.email ?? null);
      setReady(true);
    });
    const { data: sub } = db.auth.onAuthStateChange((_e, s) => setEmail(s?.user.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, [db]);

  const login = useCallback(
    async (e: string, p: string): Promise<string | null> => {
      const { error } = await db.auth.signInWithPassword({ email: e, password: p });
      return error ? error.message : null;
    },
    [db]
  );
  const logout = useCallback(() => db.auth.signOut(), [db]);

  const call = useCallback(
    async (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) => {
      const { data } = await db.auth.getSession();
      if (!data.session) throw new Error("Sesi login berakhir, silakan login ulang.");
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      return json;
    },
    [db]
  );

  return { email, ready, login, logout, call };
}

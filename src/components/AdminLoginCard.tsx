"use client";

import { useState } from "react";

// Kartu login admin untuk halaman privat (mis. /portfolio). Sesi memakai Supabase Auth (lihat use-admin.ts).
export default function AdminLoginCard({
  login,
  title = "Halaman privat",
  description = "Masuk dengan akun admin untuk melihat dan mengelola data ini.",
}: {
  login: (email: string, password: string) => Promise<string | null>;
  title?: string;
  description?: string;
}) {
  const [em, setEm] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(await login(em, pw));
          setBusy(false);
        }}
        className="mt-4 space-y-2"
      >
        <input type="email" required value={em} onChange={(e) => setEm(e.target.value)} placeholder="Email admin" aria-label="Email admin"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" aria-label="Password"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <button disabled={busy} className="w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {busy ? "Masuk…" : "Masuk"}
        </button>
        {err && <p className="text-xs text-rose-600">{err}</p>}
      </form>
    </div>
  );
}

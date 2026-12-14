"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { fetchAll, supabaseBrowser } from "@/lib/supabase-browser";
import { useAdmin } from "@/lib/use-admin";
import { INDEX_TICKER } from "@/lib/config";
import { SCORE_VERSION } from "@/lib/sop";
import { sortFlags, summarizeFlags, type Severity } from "@/lib/quality";
import AdminLoginCard from "./AdminLoginCard";

type Stat = { date: string; n_tickers: number };
type FlagRow = {
  id: number;
  ticker: string | null;
  date: string;
  type: string;
  severity: Severity;
  message: string;
  resolved: boolean;
};

const SEV_CLS: Record<Severity, string> = {
  high: "bg-rose-100 text-rose-800",
  warn: "bg-amber-100 text-amber-800",
  info: "bg-slate-100 text-slate-700",
};
const SEV_LABEL: Record<Severity, string> = { high: "Tinggi", warn: "Peringatan", info: "Info" };

export default function HealthClient() {
  const admin = useAdmin();
  const [stats, setStats] = useState<Stat[]>([]);
  const [latestDate, setLatestDate] = useState<string | null>(null);
  const [stale, setStale] = useState<{ ticker: string; date: string }[]>([]);
  const [flags, setFlags] = useState<FlagRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState("");
  const [scoreInfo, setScoreInfo] = useState<{ date: string; n: number; picks: number } | null>(null);
  const [scoring, setScoring] = useState(false);
  const [scoreMsg, setScoreMsg] = useState("");
  const [expFrom, setExpFrom] = useState("");
  const [expTo, setExpTo] = useState("");
  const [expCount, setExpCount] = useState<number | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);

  useEffect(() => {
    try {
      setLastBackup(localStorage.getItem("ans.backup.lastTo"));
    } catch {
      /* penyimpanan tidak tersedia: abaikan */
    }
  }, []);

  // Perkiraan jumlah baris untuk rentang yang dipilih
  useEffect(() => {
    if (!admin.email) return;
    let alive = true;
    setExpCount(null);
    const t = setTimeout(async () => {
      try {
        let q: any = supabaseBrowser().from("prices").select("ticker", { count: "exact", head: true });
        if (expFrom) q = q.gte("date", expFrom);
        if (expTo) q = q.lte("date", expTo);
        const { count, error } = await q;
        if (alive && !error) setExpCount(count ?? 0);
      } catch {
        /* abaikan: hanya perkiraan */
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [admin.email, expFrom, expTo]);

  function preset(days: number | null) {
    if (days === null) {
      setExpFrom("");
      setExpTo("");
      return;
    }
    const end = latestDate ?? new Date().toISOString().slice(0, 10);
    setExpTo("");
    setExpFrom(new Date(Date.parse(`${end}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10));
  }

  const load = useCallback(async () => {
    if (!admin.email) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const db = supabaseBrowser();
      const [st, latest, fl] = await Promise.all([
        db.from("data_daily_stats").select("date,n_tickers").order("date", { ascending: false }).limit(40),
        fetchAll<any>((from, to) => db.from("screener_latest").select("ticker,date").range(from, to)),
        admin.call("GET", "/api/quality?status=open").catch((e: any) => ({ flags: [], error: e.message })),
      ]);
      if (st.error) throw new Error(`data_daily_stats: ${st.error.message} (sudah jalankan migrasi 008?)`);
      setStats(((st.data ?? []) as Stat[]).slice().reverse());
      const rows = latest.filter((r) => r.ticker !== INDEX_TICKER);
      const mx = rows.reduce<string | null>((m, r) => (!m || r.date > m ? r.date : m), null);
      setLatestDate(mx);
      setStale(rows.filter((r) => r.date < (mx ?? "")).map((r) => ({ ticker: r.ticker as string, date: r.date as string })).sort((a, b) => (a.date < b.date ? -1 : 1)));
      setFlags((fl.flags ?? []) as FlagRow[]);
      // Skor tersimpan (daily_scores): tanggal terakhir, jumlah, dan jumlah Top Pick
      const sd = await db.from("daily_scores").select("date").eq("score_version", SCORE_VERSION).order("date", { ascending: false }).limit(1).maybeSingle();
      if (!sd.error && sd.data) {
        const d = sd.data.date as string;
        const [c1, c2] = await Promise.all([
          db.from("daily_scores").select("ticker", { count: "exact", head: true }).eq("date", d).eq("score_version", SCORE_VERSION),
          db.from("daily_scores").select("ticker", { count: "exact", head: true }).eq("date", d).eq("score_version", SCORE_VERSION).eq("top_pick", true),
        ]);
        setScoreInfo({ date: d, n: c1.count ?? 0, picks: c2.count ?? 0 });
      } else setScoreInfo(null);
      if (fl.error) setErr(`Temuan kualitas tidak dapat dimuat: ${fl.error} (sudah jalankan migrasi 008?)`);
    } catch (e: any) {
      setErr(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [admin.email, admin.call]);

  useEffect(() => {
    load();
  }, [load]);

  async function recomputeScores() {
    setScoring(true);
    setScoreMsg("Menghitung…");
    try {
      const r = await admin.call("POST", "/api/scores", {});
      setScoreMsg(`Selesai: ${r.scored} saham diberi skor, ${r.topPicks.length} Top Pick (${r.date}).`);
      await load();
    } catch (e: any) {
      setScoreMsg("");
      setErr(`Hitung skor gagal: ${e.message ?? e}`);
    } finally {
      setScoring(false);
    }
  }

  async function resolve(id: number) {
    try {
      await admin.call("PATCH", "/api/quality", { id, resolved: true });
      setFlags((l) => l.filter((f) => f.id !== id));
    } catch (e: any) {
      setErr(e.message ?? String(e));
    }
  }

  // Cadangan: tabel prices (seluruhnya atau rentang tanggal) dalam format yang sama dengan unggahan (bisa diunggah ulang untuk memulihkan)
  async function exportBackup() {
    if (expFrom && expTo && expFrom > expTo) {
      setErr("Rentang tanggal tidak valid: 'Dari' lebih baru daripada 'Sampai'.");
      return;
    }
    setExporting(true);
    setErr(null);
    setExportMsg("Mengambil data…");
    try {
      const db = supabaseBrowser();
      const parts: string[] = ["Ticker,Date/Time,Open,High,Low,Close,Volume(Unit)\n"];
      let offset = 0;
      let total = 0;
      let maxDate = "";
      for (;;) {
        let q: any = db.from("prices").select("ticker,date,open,high,low,close,volume");
        if (expFrom) q = q.gte("date", expFrom);
        if (expTo) q = q.lte("date", expTo);
        const { data, error } = await q.order("date").order("ticker").range(offset, offset + 999);
        if (error) throw new Error(error.message);
        if (!data || data.length === 0) break;
        for (const r of data as any[]) {
          parts.push(`${r.ticker},${r.date},${r.open},${r.high},${r.low},${r.close},${r.volume}\n`);
          if (r.date > maxDate) maxDate = r.date;
        }
        total += data.length;
        offset += data.length;
        setExportMsg(`${total.toLocaleString("id-ID")}${expCount ? ` / ${expCount.toLocaleString("id-ID")}` : ""} baris…`);
      }
      if (total === 0) {
        setExportMsg("Tidak ada data pada rentang itu.");
        return;
      }
      const url = URL.createObjectURL(new Blob(parts, { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `cadangan-harga_${expFrom || "awal"}_${expTo || maxDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      try {
        localStorage.setItem("ans.backup.lastTo", maxDate);
        setLastBackup(maxDate);
      } catch {
        /* abaikan */
      }
      setExportMsg(`Selesai: ${total.toLocaleString("id-ID")} baris diunduh (sampai ${maxDate}).`);
    } catch (e: any) {
      setExportMsg("");
      setErr(`Ekspor gagal: ${e.message ?? e}`);
    } finally {
      setExporting(false);
    }
  }

  if (!admin.ready) return <div className="py-10 text-center text-sm text-slate-500">Memeriksa sesi login…</div>;
  if (!admin.email) {
    return <AdminLoginCard login={admin.login} title="Kesehatan data (admin)" description="Masuk dengan akun admin untuk melihat kualitas data." />;
  }

  const fsum = summarizeFlags(flags);
  const maxN = Math.max(1, ...stats.map((s) => s.n_tickers));
  const lastN = stats.length ? stats[stats.length - 1].n_tickers : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Kesehatan data</h1>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/forward" className="text-slate-500 hover:text-slate-800">
            Forward test
          </Link>
          <Link href="/admin/upload" className="text-slate-500 hover:text-slate-800">
            ← Upload data
          </Link>
        </div>
      </div>

      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{err}</div>}
      {loading && <div className="text-sm text-slate-500">Memuat…</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card label="Tanggal data terakhir" value={latestDate ?? "–"} />
        <Card label="Ticker pada tanggal itu" value={lastN ? lastN.toLocaleString("id-ID") : "–"} />
        <Card label="Ticker data lama (stale)" value={String(stale.length)} warn={stale.length > 0} />
        <Card label="Temuan terbuka" value={`${fsum.high} tinggi · ${fsum.warn} perhatian`} warn={fsum.high > 0} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">Jumlah ticker per tanggal (40 hari terakhir)</h2>
        <p className="mt-0.5 text-xs text-slate-500">Batang yang merah = turun lebih dari 15% dari hari sebelumnya (file mungkin tidak lengkap).</p>
        <div className="mt-3 flex h-28 items-end gap-[3px]" role="img" aria-label="Grafik jumlah ticker per tanggal">
          {stats.map((s, i) => {
            const prev = i > 0 ? stats[i - 1].n_tickers : s.n_tickers;
            const bad = prev >= 50 && s.n_tickers < prev * 0.85;
            return (
              <div
                key={s.date}
                title={`${s.date}: ${s.n_tickers} ticker`}
                className={`flex-1 rounded-t ${bad ? "bg-rose-500" : "bg-emerald-500"}`}
                style={{ height: `${Math.max(4, (s.n_tickers / maxN) * 100)}%` }}
              />
            );
          })}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-500">
          <span>{stats[0]?.date ?? ""}</span>
          <span>{stats[stats.length - 1]?.date ?? ""}</span>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">Temuan kualitas data yang belum diselesaikan</h2>
        {flags.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Tidak ada temuan terbuka.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {sortFlags(flags as any).map((f: any) => (
              <li key={f.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <span className={`mr-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${SEV_CLS[f.severity as Severity]}`}>{SEV_LABEL[f.severity as Severity]}</span>
                  <span className="mr-2 text-xs text-slate-500">{f.date} · {f.type}</span>
                  {f.ticker && (
                    <Link href={`/stock/${f.ticker}`} className="mr-2 font-medium text-emerald-700 hover:underline">
                      {String(f.ticker).replace(".JK", "")}
                    </Link>
                  )}
                  <span className="text-slate-700">{f.message}</span>
                </div>
                <button onClick={() => resolve(f.id)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
                  Tandai selesai
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {stale.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-800">{stale.length} ticker dengan data lebih lama dari {latestDate}</summary>
          <p className="mt-2 text-xs text-slate-500">Tidak ikut diberi skor. Penyebab umum: suspensi, delisting, atau tidak ada di file terbaru.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {stale.slice(0, 120).map((s) => (
              <Link key={s.ticker} href={`/stock/${s.ticker}`} title={s.date} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700 hover:bg-slate-200">
                {s.ticker.replace(".JK", "")}
              </Link>
            ))}
            {stale.length > 120 && <span className="text-xs text-slate-500">… +{stale.length - 120}</span>}
          </div>
        </details>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">Skor tersimpan</h2>
        <p className="mt-1 text-xs text-slate-500">
          Skor harian dihitung server setiap selesai unggah dan disimpan sebagai riwayat (dasar log sinyal dan forward test). Gunakan tombol ini bila perlu menghitung ulang tanpa mengunggah data.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="text-sm text-slate-800">
            {scoreInfo
              ? `Terakhir: ${scoreInfo.date} · ${scoreInfo.n.toLocaleString("id-ID")} saham · ${scoreInfo.picks} Top Pick`
              : "Belum ada skor tersimpan (jalankan migrasi 005, lalu unggah data atau tekan tombol)."}
          </span>
          <button onClick={recomputeScores} disabled={scoring} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            {scoring ? "Menghitung…" : "Hitung ulang skor"}
          </button>
          <span className="text-xs text-slate-500">{scoreMsg}</span>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">Cadangan data harga</h2>
        <p className="mt-1 text-xs text-slate-500">
          Mengunduh tabel harga sebagai CSV dalam format yang sama dengan unggahan (bisa diunggah ulang untuk memulihkan). Kosongkan tanggal untuk mengunduh semuanya; pilih rentang untuk cadangan tambahan yang lebih kecil dan cepat.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col text-xs text-slate-600">
            Dari tanggal
            <input type="date" value={expFrom} onChange={(e) => setExpFrom(e.target.value)} disabled={exporting} className="mt-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <label className="flex flex-col text-xs text-slate-600">
            Sampai tanggal
            <input type="date" value={expTo} onChange={(e) => setExpTo(e.target.value)} disabled={exporting} className="mt-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              ["30 hari", 30],
              ["90 hari", 90],
              ["1 tahun", 365],
            ].map(([label, d]) => (
              <button key={String(label)} type="button" onClick={() => preset(Number(d))} disabled={exporting} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
                {label}
              </button>
            ))}
            {lastBackup && (
              <button
                type="button"
                onClick={() => {
                  setExpFrom(lastBackup);
                  setExpTo("");
                }}
                disabled={exporting}
                className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-xs text-emerald-800 hover:bg-emerald-50"
              >
                Sejak cadangan terakhir ({lastBackup})
              </button>
            )}
            <button type="button" onClick={() => preset(null)} disabled={exporting} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
              Semua
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button onClick={exportBackup} disabled={exporting} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">
            {exporting ? "Mengunduh…" : "Ekspor cadangan (CSV)"}
          </button>
          <span className="text-xs text-slate-500">
            {exportMsg || (expCount === null ? "Menghitung jumlah baris…" : `≈ ${expCount.toLocaleString("id-ID")} baris akan diunduh`)}
          </span>
        </div>
      </section>
    </div>
  );
}

function Card({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${warn ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}>
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-base font-semibold text-slate-900">{value}</div>
    </div>
  );
}

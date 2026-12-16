"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAdmin } from "@/lib/use-admin";
import { BACKTEST_REF, compareToBacktest, sinceDate, summarizeOutcomes, type Verdict } from "@/lib/forward-stats";
import AdminLoginCard from "./AdminLoginCard";

type Outcome = {
  ticker: string;
  signal_date: string;
  status: "WAITING" | "OPEN" | "DONE" | "SKIPPED";
  skipped_reason: string | null;
  signal_score: number;
  signal_close: number;
  entry_date: string | null;
  entry_price: number | null;
  exit_date: string | null;
  exit_price: number | null;
  exit_reason: string | null;
  pnl_pct: number | null;
  open_pnl_pct: number | null;
  pending_exit: string | null;
  partial_tp: boolean;
  holding_bars: number;
  last_close: number | null;
  mae: number | null;
  mfe: number | null;
};

const PERIODS: { label: string; days: number | null }[] = [
  { label: "30 hari", days: 30 },
  { label: "60 hari", days: 60 },
  { label: "90 hari", days: 90 },
  { label: "Semua", days: null },
];

const VERDICT_STYLE: Record<Verdict, { cls: string; label: string }> = {
  BELUM_CUKUP: { cls: "border-slate-200 bg-slate-50 text-slate-800", label: "Belum cukup data" },
  SESUAI: { cls: "border-emerald-200 bg-emerald-50 text-emerald-900", label: "Sesuai backtest" },
  DI_ATAS: { cls: "border-emerald-300 bg-emerald-100 text-emerald-900", label: "Di atas backtest" },
  DI_BAWAH: { cls: "border-amber-200 bg-amber-50 text-amber-900", label: "Di bawah backtest" },
  JAUH_DI_BAWAH: { cls: "border-rose-200 bg-rose-50 text-rose-900", label: "Jauh di bawah backtest" },
};

const STATUS_LABEL: Record<Outcome["status"], { cls: string; label: string }> = {
  WAITING: { cls: "bg-slate-100 text-slate-700", label: "Menunggu entry" },
  OPEN: { cls: "bg-sky-100 text-sky-800", label: "Terbuka" },
  DONE: { cls: "bg-emerald-100 text-emerald-800", label: "Selesai" },
  SKIPPED: { cls: "bg-amber-100 text-amber-800", label: "Dibatalkan" },
};

const SKIP_LABEL: Record<string, string> = {
  GAP_UP: "gap up melewati batas +1,5%",
  NO_TRADE: "tidak diperdagangkan",
  SL_AT_ENTRY: "harga beli ≤ SL",
  LOTS: "tidak cukup untuk 1 lot",
};

const EXIT_LABEL: Record<string, string> = {
  AUTO_SL_INTRADAY: "Auto-SL",
  BEARISH_FLIP: "Flip bearish",
  TIME_STOP: "Time-stop",
};

const fmtPct = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`);
const fmtNum = (v: number | null | undefined) => (v === null || v === undefined ? "–" : Number(v).toLocaleString("id-ID"));
const tone = (v: number | null | undefined) => (v === null || v === undefined ? "text-slate-700" : v > 0 ? "text-emerald-700" : v < 0 ? "text-rose-700" : "text-slate-700");

export default function ForwardClient() {
  const admin = useAdmin();
  const [rows, setRows] = useState<Outcome[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [period, setPeriod] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!admin.email) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const j = await admin.call("GET", "/api/forward?days=365");
      setRows((j.outcomes ?? []) as Outcome[]);
    } catch (e: any) {
      setErr(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [admin.email, admin.call]);

  useEffect(() => {
    load();
  }, [load]);

  async function refresh() {
    setBusy(true);
    setMsg("Mengevaluasi…");
    setErr(null);
    try {
      const r = await admin.call("POST", "/api/forward", {});
      setMsg(`${r.evaluated} sinyal dievaluasi: ${r.done} selesai, ${r.open} terbuka, ${r.skipped} dibatalkan, ${r.waiting} menunggu.`);
      await load();
    } catch (e: any) {
      setMsg("");
      setErr(e.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  const since = useMemo(() => (period === null ? null : new Date(Date.now() - period * 86_400_000).toISOString().slice(0, 10)), [period]);
  const filtered = useMemo(() => sinceDate(rows, since), [rows, since]);
  const sum = useMemo(() => summarizeOutcomes(filtered), [filtered]);
  const verdict = useMemo(() => compareToBacktest(sum), [sum]);
  const firstDate = rows.length ? rows[rows.length - 1].signal_date : null;

  if (!admin.ready) return <div className="py-10 text-center text-sm text-slate-500">Memeriksa sesi login…</div>;
  if (!admin.email) {
    return <AdminLoginCard login={admin.login} title="Forward test (privat)" description="Hasil sinyal harian hanya untuk admin." />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Forward test</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Hasil nyata ke depan dari Top Pick harian (aturan Skenario A + SL-7), dibandingkan dengan backtest. Setiap sinyal disimulasikan sendiri-sendiri
            tanpa batas modal/slot, dengan biaya beli 0,15% + jual 0,25%.
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/performance" className="text-slate-500 hover:text-slate-800">
            Performa nyata
          </Link>
          <Link href="/lab" className="text-slate-500 hover:text-slate-800">
            Lab strategi
          </Link>
          <Link href="/admin/upload" className="text-slate-500 hover:text-slate-800">
            ← Upload data
          </Link>
        </div>
      </div>

      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{err}</div>}

      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.label}
            onClick={() => setPeriod(p.days)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${period === p.days ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}
          >
            {p.label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-2 text-xs text-slate-500">
          {msg}
          <button onClick={refresh} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            {busy ? "Mengevaluasi…" : "Perbarui hasil"}
          </button>
        </span>
      </div>

      <div className={`rounded-xl border px-4 py-3 text-sm ${VERDICT_STYLE[verdict.verdict].cls}`}>
        <div className="font-semibold">{VERDICT_STYLE[verdict.verdict].label}</div>
        <div className="mt-0.5">{verdict.note}</div>
        <div className="mt-1 text-xs opacity-80">
          Acuan backtest SL-7: win rate {BACKTEST_REF.winRatePct}% · expectancy {fmtPct(BACKTEST_REF.expectancyPct)} per transaksi · profit factor {BACKTEST_REF.profitFactor}. Perbandingan
          ini kasar (z-score sederhana) dan hanya untuk peringatan dini.
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card label="Transaksi selesai" value={String(sum.n)} sub={`${sum.open} terbuka · ${sum.waiting} menunggu · ${sum.skipped} dibatalkan`} />
        <Card label="Win rate" value={sum.winRate === null ? "–" : `${sum.winRate.toFixed(1)}%`} sub={`acuan ${BACKTEST_REF.winRatePct}%`} />
        <Card label="Expectancy / transaksi" value={fmtPct(sum.avg)} tone={tone(sum.avg)} sub={`acuan ${fmtPct(BACKTEST_REF.expectancyPct)}`} />
        <Card label="Profit factor" value={sum.profitFactor === null ? "–" : sum.profitFactor === Infinity ? "∞" : sum.profitFactor.toFixed(2)} sub={`acuan ${BACKTEST_REF.profitFactor}`} />
        <Card label="Rata-rata menang" value={fmtPct(sum.avgWin)} tone="text-emerald-700" />
        <Card label="Rata-rata kalah" value={fmtPct(sum.avgLoss)} tone="text-rose-700" />
        <Card label="Tanpa 3 terbaik" value={fmtPct(sum.trimmedAvg)} tone={tone(sum.trimmedAvg)} sub="uji ketergantungan pada outlier" />
        <Card label="Terbaik / terburuk" value={`${fmtPct(sum.best, 1)} / ${fmtPct(sum.worst, 1)}`} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">
          Sinyal terbaru {firstDate ? <span className="font-normal text-slate-500">(tercatat sejak {firstDate})</span> : null}
        </div>
        {loading ? (
          <div className="px-4 py-6 text-sm text-slate-500">Memuat…</div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-6 text-sm text-slate-500">
            Belum ada sinyal pada periode ini. Sinyal tercatat setiap malam (Proses Malam di halaman unggah) sejak migrasi 005 dan 006 dijalankan; tekan "Perbarui hasil" bila baru saja mengunggah data.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Sinyal</th>
                  <th className="px-3 py-2">Saham</th>
                  <th className="px-3 py-2 text-right">Skor</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Entry</th>
                  <th className="px-3 py-2">Keluar</th>
                  <th className="px-3 py-2 text-right">Hari</th>
                  <th className="px-3 py-2 text-right">P&L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.slice(0, 150).map((o) => {
                  const pnl = o.status === "DONE" ? o.pnl_pct : o.status === "OPEN" ? o.open_pnl_pct : null;
                  return (
                    <tr key={`${o.ticker}-${o.signal_date}`} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 whitespace-nowrap text-slate-600">{o.signal_date}</td>
                      <td className="px-3 py-2">
                        <Link href={`/stock/${o.ticker}`} className="font-medium text-emerald-700 hover:underline">
                          {o.ticker.replace(".JK", "")}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{o.signal_score}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_LABEL[o.status].cls}`}>{STATUS_LABEL[o.status].label}</span>
                        {o.partial_tp && <span className="ml-1 rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800">TP parsial</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                        {o.entry_date ? `${o.entry_date} @ ${fmtNum(o.entry_price)}` : o.status === "SKIPPED" ? <span className="text-amber-800">{SKIP_LABEL[o.skipped_reason ?? ""] ?? o.skipped_reason}</span> : "–"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                        {o.status === "DONE"
                          ? `${o.exit_date} @ ${fmtNum(o.exit_price)} · ${EXIT_LABEL[o.exit_reason ?? ""] ?? o.exit_reason}`
                          : o.status === "OPEN"
                          ? o.pending_exit
                            ? `jual besok (${EXIT_LABEL[o.pending_exit] ?? o.pending_exit})`
                            : `harga ${fmtNum(o.last_close)}`
                          : "–"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{o.entry_date ? o.holding_bars : "–"}</td>
                      <td className={`px-3 py-2 text-right font-medium tabular-nums ${tone(pnl)}`}>{fmtPct(pnl)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-slate-500">
        Catatan: ini perbandingan per transaksi tanpa batas modal/slot (aturan sama dengan backtest, terbukti persis pada data uji), jadi tidak sama dengan kurva ekuitas portofolio. Sinyal yang
        dibatalkan (gap up di atas +1,5%) tidak dihitung sebagai transaksi. Posisi "Terbuka" dihitung bersih dari biaya jual pada harga penutupan terakhir.
      </p>
    </div>
  );
}

function Card({ label, value, sub, tone: t = "text-slate-900" }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold ${t}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}

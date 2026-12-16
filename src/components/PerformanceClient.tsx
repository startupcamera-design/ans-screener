"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ColorType, createChart } from "lightweight-charts";
import { useAdmin } from "@/lib/use-admin";
import { toPositionRow } from "@/lib/portfolio-api";
import { closedTrades, summarizeJournal, type JSim } from "@/lib/journal";
import { BACKTEST_REF, compareToBacktest, summarizeOutcomes, type Verdict } from "@/lib/forward-stats";
import AdminLoginCard from "./AdminLoginCard";

const PERIODS: { label: string; days: number | null }[] = [
  { label: "30 hari", days: 30 },
  { label: "90 hari", days: 90 },
  { label: "1 tahun", days: 365 },
  { label: "Semua", days: null },
];

const VERDICT_STYLE: Record<Verdict, { cls: string; label: string }> = {
  BELUM_CUKUP: { cls: "border-slate-200 bg-slate-50 text-slate-800", label: "Belum cukup data" },
  SESUAI: { cls: "border-emerald-200 bg-emerald-50 text-emerald-900", label: "Sesuai backtest" },
  DI_ATAS: { cls: "border-emerald-300 bg-emerald-100 text-emerald-900", label: "Di atas backtest" },
  DI_BAWAH: { cls: "border-amber-200 bg-amber-50 text-amber-900", label: "Di bawah backtest" },
  JAUH_DI_BAWAH: { cls: "border-rose-200 bg-rose-50 text-rose-900", label: "Jauh di bawah backtest" },
};

const REASON_LABEL: Record<string, string> = {
  AUTO_SL: "Auto-SL",
  SIGNAL_EXIT: "Sinyal keluar",
  TIME_STOP: "Time-stop",
  TAKE_PROFIT: "Take profit",
  MANUAL: "Manual",
};

const pct = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`);
const rp = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}Rp ${Math.abs(Math.round(v)).toLocaleString("id-ID")}`;
const tone = (v: number | null | undefined) => (v === null || v === undefined ? "text-slate-700" : v > 0 ? "text-emerald-700" : v < 0 ? "text-rose-700" : "text-slate-700");

export default function PerformanceClient() {
  const admin = useAdmin();
  const [positions, setPositions] = useState<any[]>([]);
  const [sims, setSims] = useState<JSim[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [period, setPeriod] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!admin.email) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const [pj, fj] = await Promise.all([
        admin.call("GET", "/api/portfolio"),
        admin.call("GET", "/api/forward?days=730").catch(() => ({ outcomes: [] })),
      ]);
      setPositions(((pj.positions ?? []) as any[]).map(toPositionRow));
      setSims(
        ((fj.outcomes ?? []) as any[]).map((o) => ({
          ticker: o.ticker, signal_date: o.signal_date, signal_score: Number(o.signal_score), status: o.status, entry_date: o.entry_date,
          entry_price: o.entry_price === null ? null : Number(o.entry_price), exit_date: o.exit_date, exit_price: o.exit_price === null ? null : Number(o.exit_price),
          exit_reason: o.exit_reason, pnl_pct: o.pnl_pct === null ? null : Number(o.pnl_pct),
        }))
      );
    } catch (e: any) {
      setErr(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [admin.email, admin.call]);

  useEffect(() => {
    load();
  }, [load]);

  const since = useMemo(() => (period === null ? null : new Date(Date.now() - period * 86_400_000).toISOString().slice(0, 10)), [period]);
  const all = useMemo(() => closedTrades(positions, sims), [positions, sims]);
  const trades = useMemo(() => (since ? all.filter((t) => t.sellDate >= since) : all), [all, since]);
  const sum = useMemo(() => summarizeJournal(trades), [trades]);
  const liveStats = useMemo(() => summarizeOutcomes(trades.map((t) => ({ status: "DONE", pnl_pct: t.pnlPct, signal_date: t.buyDate }))), [trades]);
  const verdict = useMemo(() => compareToBacktest(liveStats), [liveStats]);
  const pf = useMemo(() => {
    const w = trades.filter((t) => t.pnlRp > 0).reduce((s, t) => s + t.pnlRp, 0);
    const l = -trades.filter((t) => t.pnlRp <= 0).reduce((s, t) => s + t.pnlRp, 0);
    return l > 0 ? w / l : w > 0 ? Infinity : null;
  }, [trades]);
  const openCount = positions.filter((p) => p.status === "OPEN").length;

  if (!admin.ready) return <div className="py-10 text-center text-sm text-slate-500">Memeriksa sesi login…</div>;
  if (!admin.email) return <AdminLoginCard login={admin.login} title="Performa transaksi nyata (privat)" description="Hasil transaksimu hanya untuk admin." />;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Performa transaksi nyata</h1>
          <p className="mt-0.5 max-w-3xl text-sm text-slate-600">
            Hasil posisi yang sudah kamu tutup di Portofolio, dibandingkan dengan (a) simulasi sinyal yang sama dan (b) backtest. Selisih antara hasil nyata dan simulasi adalah biaya eksekusi dan disiplin:
            harga beli yang lebih mahal, SL yang tidak dipasang, atau keluar manual.
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/forward" className="text-slate-500 hover:text-slate-800">Forward test</Link>
          <Link href="/portfolio" className="text-slate-500 hover:text-slate-800">Portofolio</Link>
        </div>
      </div>

      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{err}</div>}

      <div className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <button key={p.label} onClick={() => setPeriod(p.days)} className={`rounded-full border px-3 py-1 text-xs font-medium ${period === p.days ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
            {p.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-slate-500">{openCount} posisi masih terbuka (tidak dihitung di sini)</span>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500">Memuat…</div>
      ) : trades.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600">
          Belum ada posisi yang ditutup pada periode ini. Tutup posisi di halaman Portofolio dengan harga jual dan alasan keluar; hasilnya muncul di sini.
        </div>
      ) : (
        <>
          <div className={`rounded-xl border px-4 py-3 text-sm ${VERDICT_STYLE[verdict.verdict].cls}`}>
            <div className="font-semibold">{VERDICT_STYLE[verdict.verdict].label}</div>
            <div className="mt-0.5">{verdict.note}</div>
            <div className="mt-1 text-xs opacity-80">
              Acuan backtest SL-7: win rate {BACKTEST_REF.winRatePct}% · expectancy {pct(BACKTEST_REF.expectancyPct)} per transaksi · profit factor {BACKTEST_REF.profitFactor}. Perbandingan kasar, hanya untuk peringatan dini.
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Card label="Transaksi tertutup" value={String(sum.n)} />
            <Card label="Win rate" value={liveStats.winRate === null ? "–" : `${liveStats.winRate.toFixed(1)}%`} sub={`acuan ${BACKTEST_REF.winRatePct}%`} />
            <Card label="Expectancy / transaksi" value={pct(liveStats.avg)} tone={tone(liveStats.avg)} sub={`acuan ${pct(BACKTEST_REF.expectancyPct)}`} />
            <Card label="Profit factor" value={pf === null ? "–" : pf === Infinity ? "∞" : pf.toFixed(2)} sub={`acuan ${BACKTEST_REF.profitFactor}`} />
            <Card label="Rata-rata R" value={sum.avgR === null ? "–" : `${sum.avgR > 0 ? "+" : ""}${sum.avgR.toFixed(2)}R`} sub="1R = stop keras −8%" tone={tone(sum.avgR)} />
            <Card label="Total P&L bersih" value={rp(sum.totalRp)} tone={tone(sum.totalRp)} />
          </div>

          <EquityLine points={sum.equity} />

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-800">Disiplin dan biaya eksekusi</h2>
            <div className="mt-3 grid gap-3 text-sm md:grid-cols-2 lg:grid-cols-3">
              <Fact label="Transaksi yang cocok dengan sinyal" value={`${sum.matched} dari ${sum.n}`} hint="Posisi tanpa sinyal tercatat (di luar Top Pick atau sebelum pencatatan dimulai) tidak bisa dibandingkan." />
              <Fact label="Selisih harga beli vs open simulasi" value={pct(sum.avgSlipPct)} hint="Positif = rata-rata kamu membeli lebih mahal daripada open hari entry." />
              <Fact label="Selisih hasil nyata − simulasi" value={sum.avgGapPct === null ? "–" : `${sum.avgGapPct > 0 ? "+" : ""}${sum.avgGapPct.toFixed(2)} poin`} hint={`Dihitung pada ${sum.withSimResult} transaksi yang simulasinya sudah selesai. Negatif = hasil nyata lebih buruk.`} />
              <Fact label="Keluar manual" value={sum.manualPct === null ? "–" : `${sum.manualPct.toFixed(0)}%`} hint="Keluar di luar aturan (auto-SL, sinyal 2 hari, time-stop, take profit) adalah sumber utama selisih terhadap backtest." />
              <Fact label="Posisi tanpa SL terpasang" value={String(sum.slMissingN)} hint="Aturan SOP: pasang auto-SL −8% begitu order match." bad={sum.slMissingN > 0} />
              <Fact label="SL lebih jauh dari −8%" value={String(sum.slTooWideN)} hint="Risiko per transaksi lebih besar daripada yang diuji di backtest." bad={sum.slTooWideN > 0} />
            </div>
            {sum.byReason.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Menurut alasan keluar</div>
                <div className="mt-1 flex flex-wrap gap-2">
                  {sum.byReason.map((r) => (
                    <span key={r.reason} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700">
                      {REASON_LABEL[r.reason] ?? r.reason}: {r.n}× · rata-rata <span className={tone(r.avgPct)}>{pct(r.avgPct)}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">Transaksi tertutup</div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Saham</th>
                    <th className="px-3 py-2">Beli</th>
                    <th className="px-3 py-2">Jual</th>
                    <th className="px-3 py-2">Alasan</th>
                    <th className="px-3 py-2 text-right">P&L %</th>
                    <th className="px-3 py-2 text-right">R</th>
                    <th className="px-3 py-2 text-right">P&L Rp</th>
                    <th className="px-3 py-2 text-right">Skor sinyal</th>
                    <th className="px-3 py-2 text-right">Simulasi</th>
                    <th className="px-3 py-2 text-right">Selisih</th>
                    <th className="px-3 py-2">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...trades].reverse().slice(0, 200).map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <Link href={`/stock/${t.ticker}`} className="font-medium text-emerald-700 hover:underline">{t.ticker.replace(".JK", "")}</Link>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-700">{t.buyDate} @ {t.buyPrice.toLocaleString("id-ID")}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-700">{t.sellDate} @ {t.sellPrice.toLocaleString("id-ID")}</td>
                      <td className="px-3 py-2 text-slate-700">{REASON_LABEL[t.reason ?? ""] ?? t.reason ?? "–"}</td>
                      <td className={`px-3 py-2 text-right font-medium tabular-nums ${tone(t.pnlPct)}`}>{pct(t.pnlPct)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${tone(t.r)}`}>{t.r > 0 ? "+" : ""}{t.r.toFixed(2)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${tone(t.pnlRp)}`}>{rp(t.pnlRp)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{t.sim ? t.sim.signal_score : "–"}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{pct(t.simPnlPct)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${tone(t.gapPct)}`}>{t.gapPct === null ? "–" : `${t.gapPct > 0 ? "+" : ""}${t.gapPct.toFixed(2)}`}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">
                        {[t.manualExit && "keluar manual", t.slMissing && "tanpa SL", t.slTooWide && "SL > −8%", t.entrySlipPct !== null && t.entrySlipPct > 0.5 && `beli +${t.entrySlipPct.toFixed(1)}% vs sim`].filter(Boolean).join(" · ") || "–"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="text-xs text-slate-500">
            P&L dihitung bersih dengan biaya beli 0,15% + jual 0,25% (sama dengan backtest). 1R = risiko stop keras awal (−8% dari harga beli). Simulasi = hasil aturan SOP pada sinyal yang sama (tanpa batas modal/slot).
            Dengan sampel kecil, angka ini sangat berisik; jangan menarik kesimpulan dari beberapa transaksi.
          </p>
        </>
      )}
    </div>
  );
}

function EquityLine({ points }: { points: [string, number][] }) {
  // Kontainer sebagai state (callback ref) agar grafik dibuat tepat saat kontainer terpasang
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!box || points.length < 2) return;
    const chart = createChart(box, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#ffffff" }, textColor: "#475569" },
      grid: { vertLines: { color: "#f1f5f9" }, horzLines: { color: "#f1f5f9" } },
      rightPriceScale: { borderColor: "#e2e8f0" },
      timeScale: { borderColor: "#e2e8f0" },
    });
    const s = chart.addLineSeries({
      color: "#059669", lineWidth: 2, title: "P&L kumulatif",
      priceFormat: { type: "custom", formatter: (v: number) => `${(v / 1_000_000).toFixed(1)} jt` },
    });
    s.setData(points.map(([d, v]) => ({ time: d, value: v })) as any);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [box, points]);
  if (points.length < 2) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">P&L bersih kumulatif (Rupiah, menurut tanggal jual)</h2>
      <div ref={setBox} className="mt-3 h-[260px] w-full" />
    </section>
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

function Fact({ label, value, hint, bad = false }: { label: string; value: string; hint: string; bad?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${bad ? "border-amber-200 bg-amber-50" : "border-slate-200"}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 text-base font-semibold text-slate-900">{value}</div>
      <div className="mt-0.5 text-[11px] text-slate-500">{hint}</div>
    </div>
  );
}

"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ColorType, LineStyle, createChart } from "lightweight-charts";
import { useAdmin } from "@/lib/use-admin";
import {
  PATTERN, ciOverlap, outcomesToTrades, patternStatus, periodBreakdown, regimeSplit, rollingStats, runMetrics, scorecard, validateRun,
  type LabRun, type RollPoint, type RunMetrics,
} from "@/lib/lab";
import { compareToBacktest, pairedDiff, summarizeOutcomes, type OutcomeSummary } from "@/lib/forward-stats";
import { CHAMPION, VARIANTS, getVariant } from "@/lib/variants";
import AdminLoginCard from "./AdminLoginCard";

type Tab = "backtest" | "pola" | "forward";
type StoredRun = LabRun & { id: string; importedAt: string };
type Out = { variant_id: string; ticker: string; signal_date: string; status: string; pnl_pct: number | null };

const COLORS = ["#0f172a", "#059669", "#2563eb", "#d97706", "#7c3aed", "#dc2626", "#0891b2", "#65a30d", "#db2777", "#475569", "#ca8a04", "#0d9488"];
const ROLE_CLS: Record<string, string> = {
  CHAMPION: "bg-emerald-100 text-emerald-800",
  CHALLENGER: "bg-sky-100 text-sky-800",
  ARCHIVE: "bg-slate-100 text-slate-600",
};
const f = (v: number | null | undefined, d = 2, sign = false) =>
  v === null || v === undefined || !Number.isFinite(v) ? "–" : `${sign && v > 0 ? "+" : ""}${v.toFixed(d)}`;

function fromDb(r: any): StoredRun {
  return {
    id: r.id, importedAt: r.imported_at, variantId: r.variant_id, label: r.label, dataFrom: r.data_from, dataTo: r.data_to,
    codeHash: r.code_hash, capital: Number(r.capital), params: r.params, trades: r.trades ?? [], equity: r.equity ?? [],
  };
}

export default function LabClient() {
  const admin = useAdmin();
  const [tab, setTab] = useState<Tab>("backtest");

  if (!admin.ready) return <div className="py-10 text-center text-sm text-slate-500">Memeriksa sesi login…</div>;
  if (!admin.email) return <AdminLoginCard login={admin.login} title="Lab strategi (privat)" description="Perbandingan aturan dan hasil backtest hanya untuk admin." />;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Lab strategi</h1>
          <p className="mt-0.5 max-w-3xl text-sm text-slate-600">
            Bandingkan aturan secara jujur: bukan "pilih return atau win rate tertinggi", melainkan ketahanan (tanpa outlier, konsistensi antar kuartal, rentang kepercayaan).
            Champion tetap SL-7; challenger hanya menggantikan champion setelah lolos scorecard dan forward test (lihat catatan di bawah).
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/performance" className="text-slate-500 hover:text-slate-800">Performa nyata</Link>
          <Link href="/forward" className="text-slate-500 hover:text-slate-800">Forward test</Link>
          <Link href="/admin/upload" className="text-slate-500 hover:text-slate-800">← Upload data</Link>
        </div>
      </div>

      <div className="flex gap-2">
        {([["backtest", "Backtest"], ["pola", "Pola"], ["forward", "Forward (per varian)"]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${tab === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
            {l}
          </button>
        ))}
      </div>

      {tab === "backtest" ? <BacktestTab /> : tab === "pola" ? <PolaTab /> : <ForwardTab />}

      <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">Syarat promosi challenger → champion</h2>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>Lolos scorecard backtest (semua kriteria), dan uji "dataran": varian tetangga (ambang skor ±4, breakeven ±2%, konfirmasi flip 1/2/3 hari) hasilnya mirip. Uji dataran belum otomatis; jalankan varian tetangga lewat <code>npm run lab</code>.</li>
          <li>Minimal 60 sinyal forward berpasangan (±2–3 bulan bursa); selisih berpasangan terhadap champion positif dan tidak lebih buruk pada drawdown.</li>
          <li>Keputusan dicatat di <code>docs/EXPERIMENTS.md</code> dan <code>docs/CORE.md</code>; promosi = mengubah peran di <code>src/lib/variants.ts</code> (jejak audit di git).</li>
        </ul>
      </section>
    </div>
  );
}

/* ====================================================================== Backtest */

function BacktestTab() {
  const admin = useAdmin();
  const [runs, setRuns] = useState<StoredRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const j = await admin.call("GET", "/api/backtests");
      setRuns(((j.runs ?? []) as any[]).map(fromDb));
    } catch (e: any) {
      setErr(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [admin.call]);
  useEffect(() => {
    load();
  }, [load]);

  async function importFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const out: string[] = [];
    for (const file of Array.from(files)) {
      try {
        const run = JSON.parse(await file.text());
        const chk = validateRun(run);
        if (!chk.ok) {
          out.push(`✗ ${file.name}: ${chk.error}`);
          continue;
        }
        const r = await admin.call("POST", "/api/backtests", { run });
        out.push(`✓ ${file.name}: ${run.label} (${r.trades} transaksi)`);
      } catch (e: any) {
        out.push(`✗ ${file.name}: ${e.message ?? e}`);
      }
    }
    setMsgs(out);
    await load();
  }

  async function remove(id: string) {
    try {
      await admin.call("DELETE", `/api/backtests?id=${encodeURIComponent(id)}`);
      setRuns((l) => l.filter((r) => r.id !== id));
    } catch (e: any) {
      setErr(e.message ?? String(e));
    }
  }

  // Terbaru per varian (kecuali "tampilkan semua versi")
  const shown = useMemo(() => {
    const seen = new Set<string>();
    const list = [...runs].sort((a, b) => (a.importedAt < b.importedAt ? 1 : -1));
    const filtered = showAll ? list : list.filter((r) => (seen.has(r.variantId) ? false : (seen.add(r.variantId), true)));
    const order = (id: string) => VARIANTS.findIndex((v) => v.id === id);
    return filtered.sort((a, b) => order(a.variantId) - order(b.variantId) || (a.importedAt < b.importedAt ? 1 : -1));
  }, [runs, showAll]);

  const metrics = useMemo(() => {
    const m = new Map<string, RunMetrics>();
    for (const r of shown) m.set(r.id, runMetrics(r, 400));
    return m;
  }, [shown]);

  useEffect(() => {
    // pilihan awal grafik: champion dan challenger yang ada
    if (sel.size === 0 && shown.length > 0) {
      setSel(new Set(shown.filter((r) => getVariant(r.variantId)?.role !== "ARCHIVE").map((r) => r.id)));
    }
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  const champ = shown.find((r) => r.variantId === CHAMPION.id);
  const champM = champ ? metrics.get(champ.id) : undefined;

  return (
    <div className="space-y-5">
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{err}</div>}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">Impor hasil backtest</h2>
        <p className="mt-1 text-xs text-slate-500">
          Di komputermu jalankan <code>npm run lab -- ./folder-csv-anda</code> (semua varian pada data yang sama; tambahkan <code>--variants sl7_two_day_flip,c1_minprice100</code> untuk memilih), lalu unggah berkas{" "}
          <code>lab-out/&lt;varian&gt;/backtest-run.json</code> di sini (boleh banyak sekaligus). Impor ulang hasil yang sama aman (idempoten).
        </p>
        <input type="file" accept="application/json,.json" multiple onChange={(e) => importFiles(e.target.files)} className="mt-3 block text-sm" />
        {msgs.length > 0 && <ul className="mt-2 space-y-0.5 text-xs text-slate-700">{msgs.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      </section>

      {loading ? (
        <div className="text-sm text-slate-500">Memuat…</div>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600">Belum ada hasil backtest. Impor berkas di atas (migrasi 009 harus sudah dijalankan).</div>
      ) : (
        <>
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-800">Perbandingan varian</h2>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> tampilkan semua versi impor
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Grafik</th>
                    <th className="px-3 py-2">Varian</th>
                    <th className="px-3 py-2 text-right">Trans.</th>
                    <th className="px-3 py-2 text-right">Win%</th>
                    <th className="px-3 py-2 text-right">Expectancy [95% CI]</th>
                    <th className="px-3 py-2 text-right">PF</th>
                    <th className="px-3 py-2 text-right">Exp. tanpa 3 terbaik</th>
                    <th className="px-3 py-2 text-right">CAGR</th>
                    <th className="px-3 py-2 text-right">Max DD</th>
                    <th className="px-3 py-2 text-right">Kuartal +</th>
                    <th className="px-3 py-2 text-right">Scorecard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((r, i) => {
                    const m = metrics.get(r.id)!;
                    const checks = scorecard(m);
                    const passed = checks.filter((c) => c.pass).length;
                    const role = getVariant(r.variantId)?.role ?? "?";
                    const same = champM && r.variantId !== CHAMPION.id && ciOverlap(m.expectancyCI, champM.expectancyCI);
                    return (
                      <Fragment key={r.id}>
                        <tr className="cursor-pointer hover:bg-slate-50/70" onClick={() => setOpen(open === r.id ? null : r.id)}>
                          <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={sel.has(r.id)}
                              onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })}
                              aria-label={`Tampilkan ${r.label} di grafik`}
                              style={{ accentColor: COLORS[i % COLORS.length] }}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${ROLE_CLS[role] ?? "bg-slate-100 text-slate-600"}`}>{role}</span>
                            <span className="font-medium text-slate-800">{r.label}</span>
                            <div className="text-[11px] text-slate-500">{r.dataFrom} s/d {r.dataTo}</div>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{m.n}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{f(m.winRate, 1)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {f(m.expectancy, 2, true)}%
                            <div className="text-[11px] text-slate-500">{m.expectancyCI ? `[${f(m.expectancyCI[0])}, ${f(m.expectancyCI[1])}]` : "–"}{same ? " ≈ champion" : ""}</div>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{f(m.profitFactor)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{f(m.expectancyEx3, 2, true)}%</td>
                          <td className="px-3 py-2 text-right tabular-nums">{f(m.cagrPct, 1, true)}%</td>
                          <td className="px-3 py-2 text-right tabular-nums text-rose-700">{f(m.maxDdPct, 1)}%</td>
                          <td className="px-3 py-2 text-right tabular-nums">{m.posQuarters}/{m.quarters.length}</td>
                          <td className="px-3 py-2 text-right">
                            <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${passed === checks.length ? "bg-emerald-100 text-emerald-800" : passed >= 3 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}`}>{passed}/{checks.length}</span>
                          </td>
                        </tr>
                        {open === r.id && (
                          <tr className="bg-slate-50">
                            <td colSpan={11} className="px-4 py-3">
                              <div className="grid gap-4 md:grid-cols-2">
                                <ul className="space-y-1 text-sm">
                                  {checks.map((c) => (
                                    <li key={c.key} className="flex items-start gap-2">
                                      <span className={c.pass ? "text-emerald-600" : "text-rose-600"}>{c.pass ? "✓" : "✗"}</span>
                                      <span className="text-slate-800">{c.label} <span className="text-slate-500">({c.value})</span></span>
                                    </li>
                                  ))}
                                  <li className="text-xs text-slate-500">Uji dataran (varian tetangga) belum otomatis.</li>
                                </ul>
                                <div className="space-y-1 text-xs text-slate-600">
                                  <div>Rata-rata menang {f(m.avgWin, 2, true)}% · rata-rata kalah {f(m.avgLoss, 2)}% · terbaik {f(m.best, 1, true)}% · terburuk {f(m.worst, 1)}%</div>
                                  <div>PF [95% CI]: {m.profitFactorCI ? `[${f(m.profitFactorCI[0])}, ${f(m.profitFactorCI[1])}]` : "–"} · PF tanpa 3 terbaik {f(m.profitFactorEx3)} · Calmar {f(m.calmar)}</div>
                                  <div>Diimpor {r.importedAt.slice(0, 16).replace("T", " ")} · hash konfigurasi {r.codeHash}</div>
                                  <button onClick={() => remove(r.id)} className="mt-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-white">Hapus hasil ini</button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="px-4 py-2 text-[11px] text-slate-500">
              "≈ champion" = rentang kepercayaan expectancy tumpang-tindih dengan champion, artinya selisihnya belum bisa dibedakan dari kebetulan. Klik baris untuk rincian scorecard.
              Semua hasil memakai data yang sama dan sebagian parameter dipilih dari data itu juga (in-sample); jumlah varian dibatasi supaya peluang "pemenang kebetulan" kecil.
            </p>
          </section>

          <EquityChart runs={shown} sel={sel} />
          <QuarterHeat runs={shown} metrics={metrics} />
        </>
      )}
    </div>
  );
}

function EquityChart({ runs, sel }: { runs: StoredRun[]; sel: Set<string> }) {
  // Kontainer sebagai state (callback ref) agar grafik dibuat tepat saat kontainer terpasang
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!box) return;
    const chart = createChart(box, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#ffffff" }, textColor: "#475569" },
      grid: { vertLines: { color: "#f1f5f9" }, horzLines: { color: "#f1f5f9" } },
      rightPriceScale: { borderColor: "#e2e8f0" },
      timeScale: { borderColor: "#e2e8f0" },
    });
    runs.forEach((r, i) => {
      if (!sel.has(r.id) || r.equity.length < 2) return;
      const base = r.equity[0][1];
      const s = chart.addLineSeries({ color: COLORS[i % COLORS.length], lineWidth: 2, title: r.label.split(":")[0], priceFormat: { type: "custom", formatter: (v: number) => `${v.toFixed(1)}%` } });
      s.setData(r.equity.map(([d, e]) => ({ time: d, value: (e / base - 1) * 100 })) as any);
    });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [box, runs, sel]);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">Pertumbuhan modal (% sejak awal)</h2>
      <p className="mt-0.5 text-xs text-slate-500">Pilih varian lewat kotak centang di tabel. Garis yang berdempetan menandakan aturan yang hasilnya hampir sama.</p>
      <div ref={setBox} className="mt-3 h-[340px] w-full" />
    </section>
  );
}

function QuarterHeat({ runs, metrics }: { runs: StoredRun[]; metrics: Map<string, RunMetrics> }) {
  const quarters = useMemo(() => [...new Set(runs.flatMap((r) => metrics.get(r.id)?.quarters.map((q) => q.key) ?? []))].sort(), [runs, metrics]);
  const color = (v: number) => {
    const a = Math.min(1, Math.abs(v) / 15);
    return v >= 0 ? `rgba(16,185,129,${0.12 + a * 0.6})` : `rgba(244,63,94,${0.12 + a * 0.6})`;
  };
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">Return per kuartal (dari kurva ekuitas)</h2>
      <p className="mt-0.5 text-xs text-slate-500">Menunjukkan apakah keunggulan konsisten atau hanya terkonsentrasi di satu periode (mis. 2025 vs 2026).</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1 pr-3">Varian</th>
              {quarters.map((q) => <th key={q} className="px-2 py-1 text-right font-medium">{q}</th>)}
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const m = metrics.get(r.id);
              return (
                <tr key={r.id}>
                  <td className="whitespace-nowrap py-0.5 pr-3 text-slate-700">{r.label.split(":")[0]}</td>
                  {quarters.map((q) => {
                    const v = m?.quarters.find((x) => x.key === q)?.retPct;
                    return (
                      <td key={q} className="px-2 py-0.5 text-right tabular-nums" style={v === undefined ? undefined : { background: color(v) }}>
                        {v === undefined ? "" : f(v, 1, true)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ====================================================================== Pola */

const LEVEL_STYLE: Record<string, string> = {
  HIJAU: "border-emerald-200 bg-emerald-50 text-emerald-900",
  KUNING: "border-amber-200 bg-amber-50 text-amber-900",
  MERAH: "border-rose-200 bg-rose-50 text-rose-900",
  BELUM_CUKUP: "border-slate-200 bg-slate-50 text-slate-800",
};

function PolaTab() {
  const admin = useAdmin();
  const [run, setRun] = useState<StoredRun | null>(null);
  const [outs, setOuts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [b, fw] = await Promise.all([
          admin.call("GET", "/api/backtests"),
          admin.call("GET", "/api/forward?days=365").catch(() => ({ outcomes: [] })),
        ]);
        if (!alive) return;
        const champs = ((b.runs ?? []) as any[]).map(fromDb).filter((r) => r.variantId === CHAMPION.id).sort((x, y) => (x.importedAt < y.importedAt ? 1 : -1));
        setRun(champs[0] ?? null);
        setOuts(fw.outcomes ?? []);
      } catch (e: any) {
        if (alive) setErr(e.message ?? String(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [admin.call]);

  const calc = useMemo(() => {
    if (!run) return null;
    const live = outcomesToTrades(outs, run.dataTo);
    const all = [...run.trades, ...live];
    const roll = rollingStats(all, PATTERN.window);
    const m = runMetrics(run, 400);
    const status = patternStatus(roll.length ? roll[roll.length - 1] : null, { expectancy: m.expectancy ?? 0, ciLow: m.expectancyCI ? m.expectancyCI[0] : null });
    return { all, live: live.length, roll, m, status, periods: periodBreakdown(all), regime: regimeSplit(run.trades) };
  }, [run, outs]);

  if (loading) return <div className="text-sm text-slate-500">Memuat…</div>;
  if (err) return <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{err}</div>;
  if (!run || !calc) {
    return <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600">Impor dulu hasil backtest champion (SL-7) di tab Backtest.</div>;
  }
  const { m, roll, status, periods, regime } = calc;

  return (
    <div className="space-y-5">
      <div className={`rounded-xl border px-4 py-3 text-sm ${LEVEL_STYLE[status.level]}`}>
        <div className="font-semibold">Status pola: {status.level.replace("_", " ")}</div>
        <div className="mt-0.5">{status.message}</div>
        <div className="mt-0.5">{status.action}</div>
        <div className="mt-1 text-xs opacity-80">
          Acuan: rata-rata backtest {f(m.expectancy, 2, true)}% per transaksi, batas bawah CI 95% {m.expectancyCI ? f(m.expectancyCI[0], 2, true) : "–"}%. Ambang adalah usulan awal dan hanya panduan: pada sistem dengan win rate ±37%,
          periode datar sepanjang beberapa bulan adalah hal yang wajar. {calc.live > 0 ? `Termasuk ${calc.live} transaksi forward setelah ${run.dataTo}.` : "Belum ada transaksi forward setelah akhir data backtest."}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">Expectancy bergulir ({PATTERN.window} transaksi terakhir, menurut tanggal jual)</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Abu-abu = backtest, hijau = forward. Garis putus-putus: rata-rata backtest dan batas bawah rentang kepercayaan. Titik di bawah garis bawah berarti periode itu lebih buruk dari yang wajar menurut backtest.
        </p>
        <RollChart roll={roll} dataTo={run.dataTo} mean={m.expectancy} ciLow={m.expectancyCI ? m.expectancyCI[0] : null} />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">Diagnosis per kuartal (menurut tanggal jual): apa yang berubah saat hasil melemah?</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Kuartal</th>
                <th className="px-3 py-2 text-right">Trans.</th>
                <th className="px-3 py-2 text-right">Win%</th>
                <th className="px-3 py-2 text-right">Expectancy</th>
                <th className="px-3 py-2 text-right">PF</th>
                <th className="px-3 py-2 text-right">Keluar SL</th>
                <th className="px-3 py-2 text-right">Keluar flip</th>
                <th className="px-3 py-2 text-right">Time-stop</th>
                <th className="px-3 py-2 text-right">TP parsial</th>
                <th className="px-3 py-2 text-right">Hari pegang</th>
                <th className="px-3 py-2 text-right">Skor rata-rata</th>
                <th className="px-3 py-2 text-right">IHSG bullish</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {periods.map((p) => (
                <tr key={p.key}>
                  <td className="px-3 py-2 font-medium text-slate-800">{p.key}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.n}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.winRate, 0)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${(p.expectancy ?? 0) < 0 ? "text-rose-700" : "text-emerald-700"}`}>{f(p.expectancy, 2, true)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.profitFactor === Infinity ? "∞" : f(p.profitFactor)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.stopPct, 0)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.flipPct, 0)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.timePct, 0)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.tpPct, 0)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.avgHold, 1)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.avgScore, 1)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f(p.bullishPct, 0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2 text-[11px] text-slate-500">
          Cara membaca: kuartal lemah dengan porsi "Keluar SL" naik dan "TP parsial" turun menandakan whipsaw/tren yang gagal lanjut; porsi "IHSG bullish" turun menandakan pasar lemah; skor rata-rata turun menandakan kualitas sinyal menurun.
          Satu kuartal dengan 30–60 transaksi masih sangat berisik, jadi jangan menarik kesimpulan dari satu kuartal saja.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">Hasil menurut rezim IHSG saat entry (backtest champion)</h2>
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-1">Rezim</th>
              <th className="py-1 text-right">Trans.</th>
              <th className="py-1 text-right">Win%</th>
              <th className="py-1 text-right">Expectancy</th>
              <th className="py-1 text-right">PF</th>
            </tr>
          </thead>
          <tbody>
            {([["Bullish", regime.bullish], ["Bearish", regime.bearish]] as const).map(([name, s]) => (
              <tr key={name} className="border-t border-slate-100">
                <td className="py-1.5 font-medium text-slate-800">{name}</td>
                <td className="py-1.5 text-right tabular-nums">{s.n}</td>
                <td className="py-1.5 text-right tabular-nums">{f(s.winRate, 1)}</td>
                <td className="py-1.5 text-right tabular-nums">{f(s.expectancy, 2, true)}%</td>
                <td className="py-1.5 text-right tabular-nums">{s.profitFactor === Infinity ? "∞" : f(s.profitFactor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-slate-500">
          Menjawab pertanyaan "apakah memangkas alokasi saat IHSG bearish berguna?" (varian C2). Bila expectancy bearish jauh lebih rendah, pemangkasan masuk akal; bila setara, pemangkasan hanya mengurangi return. Sampel bearish biasanya kecil; perhatikan jumlah transaksinya.
        </p>
      </section>
    </div>
  );
}

function RollChart({ roll, dataTo, mean, ciLow }: { roll: RollPoint[]; dataTo: string; mean: number | null; ciLow: number | null }) {
  // Kontainer sebagai state (callback ref) agar grafik dibuat tepat saat kontainer terpasang
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!box || roll.length === 0) return;
    const chart = createChart(box, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#ffffff" }, textColor: "#475569" },
      grid: { vertLines: { color: "#f1f5f9" }, horzLines: { color: "#f1f5f9" } },
      rightPriceScale: { borderColor: "#e2e8f0" },
      timeScale: { borderColor: "#e2e8f0" },
    });
    const fmt = { type: "custom" as const, formatter: (v: number) => `${v.toFixed(2)}%` };
    const back = roll.filter((p) => p.date <= dataTo);
    const live = roll.filter((p) => p.date > dataTo);
    const s1 = chart.addLineSeries({ color: "#475569", lineWidth: 2, priceFormat: fmt, title: "Backtest" });
    s1.setData(back.map((p) => ({ time: p.date, value: p.expectancy })) as any);
    if (live.length > 0) {
      const s2 = chart.addLineSeries({ color: "#059669", lineWidth: 2, priceFormat: fmt, title: "Forward" });
      const join = back.length ? [back[back.length - 1]] : [];
      s2.setData([...join, ...live].map((p) => ({ time: p.date, value: p.expectancy })) as any);
    }
    if (mean !== null) s1.createPriceLine({ price: mean, color: "#2563eb", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "rata-rata" });
    if (ciLow !== null) s1.createPriceLine({ price: ciLow, color: "#d97706", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "batas bawah CI" });
    s1.createPriceLine({ price: 0, color: "#dc2626", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [box, roll, dataTo, mean, ciLow]);
  if (roll.length === 0) return <div className="mt-3 text-sm text-slate-500">Belum cukup transaksi untuk statistik bergulir ({PATTERN.window}).</div>;
  return <div ref={setBox} className="mt-3 h-[300px] w-full" />;
}

/* ====================================================================== Forward */

function ForwardTab() {
  const admin = useAdmin();
  const [rows, setRows] = useState<Out[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const j = await admin.call("GET", "/api/forward?variant=all&days=365");
        if (alive) setRows((j.outcomes ?? []) as Out[]);
      } catch (e: any) {
        if (alive) setErr(e.message ?? String(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [admin.call]);

  const variants = VARIANTS.filter((v) => v.role !== "ARCHIVE");
  const by = useMemo(() => {
    const m = new Map<string, Out[]>();
    for (const r of rows) (m.get(r.variant_id) ?? m.set(r.variant_id, []).get(r.variant_id)!).push(r);
    return m;
  }, [rows]);
  const champRows = by.get(CHAMPION.id) ?? [];

  return (
    <div className="space-y-4">
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{err}</div>}
      {loading ? (
        <div className="text-sm text-slate-500">Memuat…</div>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">Hasil forward per varian (sinyal yang sama dievaluasi dengan aturan masing-masing)</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Varian</th>
                  <th className="px-3 py-2 text-right">Sinyal</th>
                  <th className="px-3 py-2 text-right">Selesai</th>
                  <th className="px-3 py-2 text-right">Terbuka</th>
                  <th className="px-3 py-2 text-right">Dibatalkan</th>
                  <th className="px-3 py-2 text-right">Win%</th>
                  <th className="px-3 py-2 text-right">Expectancy</th>
                  <th className="px-3 py-2 text-right">PF</th>
                  <th className="px-3 py-2 text-right">Tanpa 3 terbaik</th>
                  <th className="px-3 py-2">Vs backtest</th>
                  <th className="px-3 py-2">Selisih berpasangan vs champion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {variants.map((v) => {
                  const list = by.get(v.id) ?? [];
                  const s: OutcomeSummary = summarizeOutcomes(list);
                  const cmp = compareToBacktest(s);
                  const pd = v.id === CHAMPION.id ? null : pairedDiff(champRows, list);
                  return (
                    <tr key={v.id}>
                      <td className="px-3 py-2">
                        <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${ROLE_CLS[v.role]}`}>{v.role}</span>
                        <span className="font-medium text-slate-800">{v.label}</span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.signals}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.n}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.open}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.skipped}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{f(s.winRate, 1)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{f(s.avg, 2, true)}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.profitFactor === Infinity ? "∞" : f(s.profitFactor)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{f(s.trimmedAvg, 2, true)}%</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{cmp.verdict === "BELUM_CUKUP" ? `n=${s.n} (<30)` : cmp.verdict.replace(/_/g, " ").toLowerCase()}</td>
                      <td className="px-3 py-2 text-xs text-slate-700">
                        {pd === null ? "–" : pd.pairs === 0 ? "belum ada pasangan" : `${f(pd.meanDiff, 2, true)} poin % (${pd.pairs} pasang${pd.z !== null ? `, z ${f(pd.z, 1)}` : ""})${pd.onlyChallN || pd.onlyChampN ? ` · hanya champion ${pd.onlyChampN}, hanya varian ${pd.onlyChallN}` : ""}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2 text-[11px] text-slate-500">
            Selisih berpasangan membandingkan hasil pada <b>sinyal yang sama</b> (lebih peka daripada membandingkan dua rata-rata). C2 (alokasi saat IHSG bearish) tidak mengubah hasil per transaksi
            (hanya ukuran posisi), jadi efeknya hanya terlihat di ekuitas portofolio pada tab Backtest. Butuh ±60 sinyal berpasangan sebelum selisih bisa dipercaya.
          </p>
        </section>
      )}
    </div>
  );
}

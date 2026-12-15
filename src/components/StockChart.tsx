"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ColorType, CrosshairMode, LineStyle, createChart } from "lightweight-charts";
import type { SeriesMarker, Time } from "lightweight-charts";
import { fetchAll, supabaseBrowser, withRetry } from "@/lib/supabase-browser";
import { useAdmin } from "@/lib/use-admin";
import { toPositionRow } from "@/lib/portfolio-api";
import { INDEX_TICKER, MIN_AVG_VALUE, ST_MULT, ST_PERIOD } from "@/lib/config";
import { supertrend } from "@/lib/supertrend";
import { LEVEL_HEX, LEVEL_KEYS, LEVEL_LABEL, type Levels } from "@/lib/valuation";
import { detectBullishPatterns } from "@/lib/candles";
import { toWeekly } from "@/lib/timeframe";
import { metricsFromDb, VBar } from "@/lib/metrics";
import { percentileMap, scoreMetrics } from "@/lib/scoring";
import {
  computePositionSizing,
  DEFAULT_TRADING_PREFS,
  floorToIdxTick,
  loadTradingPrefs,
  type PositionRow,
  type TradingPrefs,
} from "@/lib/portfolio-advisor";
import { SCORE_VERSION, SOP_BENCHMARK_CONFIG, entryLimitPrice } from "@/lib/sop";
import ScoreBreakdown from "./ScoreBreakdown";

const GREEN = "#059669";
const RED = "#e11d48";
const SKY = "#0284c7";
const fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const fmtInt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const fmtCompact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

type Legend = { time: string; o: number; h: number; l: number; c: number; v?: number };

export default function StockChart({ ticker }: { ticker: string }) {
  const [daily, setDaily] = useState<VBar[]>([]);
  const [row, setRow] = useState<any>(null);
  const [rs, setRs] = useState<number | null>(null);
  const [ihsgBullish, setIhsgBullish] = useState<boolean | null>(null);
  const [prefs, setPrefs] = useState<TradingPrefs>(DEFAULT_TRADING_PREFS);
  const [openPos, setOpenPos] = useState<PositionRow[]>([]);
  const admin = useAdmin();
  const [stale, setStale] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const [tf, setTf] = useState<"D" | "W">("D");
  const [showST, setShowST] = useState(true);
  const [showVol, setShowVol] = useState(true);
  const [showPat, setShowPat] = useState(false);
  const [showVal, setShowVal] = useState(true);
const [levels, setLevels] = useState<Levels | null>(null);
  const [legend, setLegend] = useState<Legend | null>(null);
  // Kontainer grafik disimpan sebagai STATE (callback ref), bukan useRef: kontainer baru dirender setelah data selesai
  // dimuat, dan efek pembuat grafik harus berjalan ulang tepat saat kontainer itu ada. Dengan useRef, bila efek sempat
  // berjalan sebelum kontainer terpasang dan dependensinya tidak berubah lagi, grafik tidak pernah dibuat
  // (baru muncul setelah klik tab karena dependensi berubah).
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const isIndex = ticker === INDEX_TICKER;

  useEffect(() => {
    setPrefs(loadTradingPrefs());
  }, []);

  /* posisi OPEN saham ini = data privat: hanya bila admin login, lewat /api/portfolio */
  useEffect(() => {
    if (isIndex || !admin.email) {
      setOpenPos([]);
      return;
    }
    let alive = true;
    admin
      .call("GET", `/api/portfolio?status=OPEN&ticker=${encodeURIComponent(ticker)}`)
      .then(
        (j) =>
          alive &&
          setOpenPos(
            ((j.positions ?? []) as any[])
              .map(toPositionRow)
              .sort((a, b) => (a.buy_date < b.buy_date ? -1 : a.buy_date > b.buy_date ? 1 : 0))
          )
      )
      .catch(() => alive && setOpenPos([]));
    return () => {
      alive = false;
    };
  }, [admin.email, admin.call, ticker, isIndex]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const db = supabaseBrowser();
      let rowDate: string | null = null;

      // Tahap 1: harga (untuk grafik) dan ringkasan sinyal. Grafik tampil begitu harga ada;
      // gangguan pada ringkasan (mis. timeout) tidak lagi menggagalkan seluruh halaman.
      try {
        const [p, r] = await Promise.all([
          withRetry(() =>
            db
              .from("prices")
              .select("date,open,high,low,close,volume")
              .eq("ticker", ticker)
              .order("date", { ascending: false })
              .limit(700)
          ),
          withRetry(() => db.from("screener_latest").select("*").eq("ticker", ticker).maybeSingle()),
        ]);
        if (!alive) return;
        if (p.error) throw new Error(p.error.message);
        setDaily(
          (p.data ?? []).reverse().map((d: any) => ({
            date: d.date,
            open: +d.open,
            high: +d.high,
            low: +d.low,
            close: +d.close,
            volume: +d.volume,
          }))
        );
        if (r.error) {
          setNotice(`Skor dan ringkasan sinyal belum bisa dimuat (${r.error.message}). Grafik tetap ditampilkan; muat ulang halaman untuk mencoba lagi.`);
        } else {
          setRow(r.data);
          rowDate = r.data ? (r.data.date as string) : null;
        }
      } catch (e: any) {
        if (alive) setErr(e.message ?? String(e));
      } finally {
        if (alive) setLoading(false);
      }
      if (!alive) return;

      // Tahap 2 (tidak memblokir grafik): rezim IHSG + peringkat kekuatan relatif dari skor tersimpan (1-2 baris).
      // Sebelum Proses Malam pertama setelah migrasi 005, dipakai cara lama (menarik seluruh screener_latest).
      try {
        const [idxRes, lastScore] = await Promise.all([
          withRetry(() => db.from("screener_latest").select("trend").eq("ticker", INDEX_TICKER).maybeSingle()),
          db.from("daily_scores").select("date").eq("score_version", SCORE_VERSION).order("date", { ascending: false }).limit(1).maybeSingle(),
        ]);
        if (!alive) return;
        if (idxRes.data && idxRes.data.trend !== null && idxRes.data.trend !== undefined) {
          setIhsgBullish(Number(idxRes.data.trend) === 1);
        }
        let latest = "";
        let rsVal: number | null = null;
        if (!lastScore.error && lastScore.data) {
          latest = lastScore.data.date as string;
          const mine = await db
            .from("daily_scores")
            .select("rs")
            .eq("ticker", ticker)
            .eq("date", latest)
            .eq("score_version", SCORE_VERSION)
            .maybeSingle();
          rsVal = mine.data && mine.data.rs !== null && mine.data.rs !== undefined ? Number(mine.data.rs) : null;
        } else {
          const all = await fetchAll<any>((from, to) => db.from("screener_latest").select("ticker,date,ret60,trend").range(from, to));
          const list = all.filter((x) => x.ticker !== INDEX_TICKER);
          latest = list.reduce((mx, x) => (x.date > mx ? x.date : mx), "");
          const pm = percentileMap(
            list.map((x) => ({
              key: x.ticker,
              value: x.date === latest && x.ret60 !== null ? Number(x.ret60) : null,
            }))
          );
          rsVal = pm.get(ticker) ?? null;
        }
        if (!alive) return;
        setRs(rsVal);
        setStale(rowDate !== null && rowDate < latest);
      } catch {
        /* konteks pasar hanya pelengkap; abaikan */
      }
    })();
    return () => {
      alive = false;
    };
  }, [ticker, isIndex]);
useEffect(() => {
  let off = false;
  supabaseBrowser()
    .from("watchlist")
    .select("v_very_under,v_under,v_fair,v_over,v_very_over")
    .eq("ticker", ticker)
    .maybeSingle()
    .then(({ data }) => {
      if (off || !data) return;
      const d = data as any;
      setLevels({ veryUnder: +d.v_very_under, under: +d.v_under, fair: +d.v_fair, over: +d.v_over, veryOver: +d.v_very_over });
    });
  return () => { off = true; };
}, [ticker]);
  const bars = useMemo(() => (tf === "W" ? toWeekly(daily) : daily), [daily, tf]);
  const st = useMemo(() => supertrend(bars, ST_PERIOD, ST_MULT), [bars]);
  const dailySt = useMemo(() => supertrend(daily, ST_PERIOD, ST_MULT), [daily]);
  const patterns = useMemo(() => detectBullishPatterns(bars), [bars]);

  const metrics = useMemo(() => (isIndex || stale ? null : metricsFromDb(row)), [row, isIndex, stale]);
  const result = useMemo(() => (metrics ? scoreMetrics(metrics, rs) : null), [metrics, rs]);

  // Kalkulasi rencana eksekusi EOD + Position Sizing otomatis (selaras dengan Screener & PortfolioAdvisor)
  const tradePlan = useMemo(() => {
    if (isIndex || daily.length === 0 || dailySt.length === 0) return null;
    const lastBar = daily[daily.length - 1];
    const lastSt = dailySt[dailySt.length - 1];
    const bullish = lastSt.trend === 1;
    const stLine = bullish ? lastSt.up : lastSt.dn;
    const orderSl = bullish ? floorToIdxTick(lastSt.up, 1) : null;
    const slRiskPct =
      orderSl !== null && lastBar.close > 0 ? ((orderSl - lastBar.close) / lastBar.close) * 100 : null;
    const maxBuyLimit = entryLimitPrice(lastBar.close);

    const sizing =
      bullish && orderSl !== null
        ? computePositionSizing({
            entryPrice: lastBar.close,
            stopLossPrice: orderSl,
            prefs,
            ihsgBullish,
          })
        : null;

    return {
      bullish,
      close: lastBar.close,
      stLine,
      orderSl,
      slRiskPct,
      maxBuyLimit,
      safeRisk: slRiskPct !== null && slRiskPct >= SOP_BENCHMARK_CONFIG.maxInitialSlRiskPct,
      sizing,
    };
  }, [isIndex, daily, dailySt, prefs, ihsgBullish]);

  // Ringkasan posisi aktif jika saham ini sudah ada di Portofolio
  const heldSummary = useMemo(() => {
    if (openPos.length === 0 || daily.length === 0) return null;
    const lastClose = daily[daily.length - 1].close;
    const totalLots = openPos.reduce((s, p) => s + p.lots, 0);
    const totalShares = totalLots * 100;
    const totalCost = openPos.reduce((s, p) => s + p.buy_price * p.lots * 100, 0);
    const avgBuy = totalShares > 0 ? totalCost / totalShares : 0;
    const pnlRp = lastClose * totalShares - totalCost;
    const pnlPct = totalCost > 0 ? (pnlRp / totalCost) * 100 : 0;
    const latestSlInstalled = openPos[openPos.length - 1].sl_installed;
    return { totalLots, avgBuy, pnlRp, pnlPct, latestSlInstalled };
  }, [openPos, daily]);

  useEffect(() => {
    if (!box || bars.length === 0) return;

    const chart = createChart(box, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#ffffff" }, textColor: "#475569" },
      grid: { vertLines: { color: "#f1f5f9" }, horzLines: { color: "#f1f5f9" } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#e2e8f0", scaleMargins: { top: 0.06, bottom: showVol ? 0.25 : 0.06 } },
      timeScale: { borderColor: "#e2e8f0", rightOffset: 6 },
    });

    const candle = chart.addCandlestickSeries({
      upColor: GREEN,
      downColor: RED,
      borderVisible: false,
      wickUpColor: GREEN,
      wickDownColor: RED,
    });
    candle.setData(
      bars.map((b) => ({ time: b.date as Time, open: b.open, high: b.high, low: b.low, close: b.close }))
    );

    if (showVol) {
      const vol = chart.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol" });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      vol.setData(
        bars.map((b) => ({
          time: b.date as Time,
          value: b.volume,
          color: b.close >= b.open ? "rgba(5,150,105,0.45)" : "rgba(225,29,72,0.45)",
        }))
      );
    }
if (levels && showVal) {
  for (const k of LEVEL_KEYS) {
    candle.createPriceLine({
      price: levels[k], color: LEVEL_HEX[k], lineWidth: k === "fair" ? 2 : 1, lineStyle: k === "fair" ? 0 : 2,
      axisLabelVisible: true, title: LEVEL_LABEL[k],
    });
  }
}
    const markers: SeriesMarker<Time>[] = [];
    if (showST && st.length > 0) {
      const lineOpts = {
        lineWidth: 2 as const,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      };

      // Pecah garis Supertrend menjadi segmen per arah tren agar tidak menarik garis diagonal melintasi area kosong
      type Segment = { trend: 1 | -1; points: { time: Time; value: number }[] };
      const segments: Segment[] = [];
      let current: Segment | null = null;

      for (const p of st) {
        const val = p.trend === 1 ? p.up : p.dn;
        if (!current || current.trend !== p.trend) {
          current = { trend: p.trend, points: [] };
          segments.push(current);
        }
        current.points.push({ time: p.date as Time, value: val });
      }

      for (const seg of segments) {
        const series = chart.addLineSeries({
          ...lineOpts,
          color: seg.trend === 1 ? GREEN : RED,
        });
        series.setData(seg.points);
      }

      // Garis acuan Order SL (fraksi BEI) di chart harian saat tren bullish
      const lastStPoint = st[st.length - 1];
      if (tf === "D" && !isIndex && lastStPoint && lastStPoint.trend === 1) {
        candle.createPriceLine({
          price: floorToIdxTick(lastStPoint.up, 1),
          color: RED,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "Order SL",
        });
      }

      // Garis harga beli rata-rata jika saham ini sedang dipegang di Portofolio
      if (!isIndex && heldSummary && heldSummary.avgBuy > 0) {
        candle.createPriceLine({
          price: heldSummary.avgBuy,
          color: SKY,
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `Avg Beli (${heldSummary.totalLots}L)`,
        });
      }

      for (const p of st) {
        if (!p.signal) continue;
        const buy = p.signal === "BUY";
        markers.push({
          time: p.date as Time,
          position: buy ? "belowBar" : "aboveBar",
          color: buy ? GREEN : RED,
          shape: buy ? "arrowUp" : "arrowDown",
          text: p.signal,
        });
      }
    }

    if (showPat) {
      const from = bars.length - 150;
      for (const pt of patterns) {
        if (pt.index < from) continue;
        markers.push({
          time: bars[pt.index].date as Time,
          position: "belowBar",
          color: "#d97706",
          shape: "circle",
          text: pt.short,
        });
      }
    }

    markers.sort((a, b) => String(a.time).localeCompare(String(b.time)));
    candle.setMarkers(markers);

    chart.subscribeCrosshairMove((param) => {
      const d = param.seriesData.get(candle) as any;
      if (!param.time || !d) return setLegend(null);
      const b = bars.find((x) => x.date === String(param.time));
      setLegend({ time: String(param.time), o: d.open, h: d.high, l: d.low, c: d.close, v: b?.volume });
    });

    // Atur rentang tampilan sekarang dan sekali lagi setelah tata letak selesai (ukuran kontainer final)
    let disposed = false;
    const applyRange = () => {
      if (!disposed) chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - 150), to: bars.length + 5 });
    };
    applyRange();
    const raf = requestAnimationFrame(applyRange);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      chart.remove();
    };
  }, [box, bars, st, patterns, showST, showVol, showPat, tf, isIndex, heldSummary]);

  function handleCopyPlan() {
    if (!tradePlan || !tradePlan.bullish || tradePlan.orderSl === null) return;
    const clean = ticker.replace(/\.JK$/, "");
    const scoreTxt = result ? ` · Skor ${result.total}` : "";
    const sizingLines =
      tradePlan.sizing && tradePlan.sizing.lots > 0
        ? [
            `- Lot Ideal  : ${tradePlan.sizing.lots} Lot (~Rp ${fmtInt.format(tradePlan.sizing.estimatedCostRp)} / ${tradePlan.sizing.allocationPct.toFixed(1)}% modal)`,
            `- Risiko SL  : ~Rp ${fmtInt.format(tradePlan.sizing.actualRiskRp)} (${ihsgBullish === false ? "Porsi 50% IHSG Bearish" : "Porsi 100%"})`,
          ]
        : [];

    const text = [
      `PLAN EOD [${clean}]${scoreTxt}`,
      `- Close      : Rp ${fmtInt.format(tradePlan.close)}`,
      `- Beli Maks  : Rp ${fmtInt.format(tradePlan.maxBuyLimit)} (+1,5%)`,
      `- Order SL   : Rp ${fmtInt.format(tradePlan.orderSl)} (${tradePlan.slRiskPct?.toFixed(1)}%)`,
      ...sizingLines,
    ].join("\n");
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const last = bars[bars.length - 1];
  const shown: Legend | null =
    legend ?? (last ? { time: last.date, o: last.open, h: last.high, l: last.low, c: last.close, v: last.volume } : null);

  if (loading) return <p className="py-20 text-center text-slate-500">Memuat grafik…</p>;
  if (err) return <p className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat: {err}</p>;
  if (daily.length < 2) return <p className="py-20 text-center text-slate-500">Data {ticker} belum tersedia.</p>;

  return (
    <div className="space-y-4">
      {notice && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{notice}</div>}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link href="/" className="rounded-lg py-1 pr-2 text-sm text-slate-500 hover:text-slate-800">
            ← Screener
          </Link>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            {isIndex ? "IHSG" : ticker.replace(/\.JK$/, "")}
          </h1>
          {isIndex && <span className="text-sm text-slate-500">Indeks Harga Saham Gabungan</span>}
          {row && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                Number(row.trend) === 1 ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
              }`}
            >
              {Number(row.trend) === 1 ? "Bullish" : "Bearish"}
            </span>
          )}
          {!isIndex && rs !== null && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              RS {Math.round(rs * 100)}%
            </span>
          )}
          {heldSummary && (
            <Link
              href="/portfolio"
              className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-800 hover:bg-sky-200"
            >
              Dipegang · {heldSummary.totalLots} Lot
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <div className="inline-flex shrink-0 overflow-hidden rounded-xl border border-slate-300">
            {(["D", "W"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setTf(k)}
                aria-pressed={tf === k}
                className={`px-3.5 py-2 ${tf === k ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
              >
                {k === "D" ? "Harian" : "Mingguan"}
              </button>
            ))}
          </div>
          <Chip on={showST} set={setShowST}>Supertrend</Chip>
          <Chip on={showVol} set={setShowVol}>Volume</Chip>
          <Chip on={showPat} set={setShowPat}>Pola candle</Chip>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_330px]">
        <div className="rounded-2xl border border-slate-200 bg-white p-2">
          {shown && (
            <div className="flex flex-wrap gap-x-2 px-2 pb-1 text-[11px] tabular-nums text-slate-600 sm:text-xs">
              <span className="mr-1 font-medium text-slate-800">{shown.time}</span>
              <span>O {fmt.format(shown.o)}</span>
              <span>H {fmt.format(shown.h)}</span>
              <span>L {fmt.format(shown.l)}</span>
              <span className={shown.c >= shown.o ? "text-emerald-600" : "text-rose-600"}>C {fmt.format(shown.c)}</span>
              {shown.v !== undefined && <span>Vol {fmtCompact.format(shown.v)}</span>}
            </div>
          )}
          <div ref={setBox} className="h-[340px] w-full sm:h-[460px] lg:h-[540px]" />
          <p className="px-2 pt-1 text-[11px] text-slate-500">
            Supertrend ATR {ST_PERIOD}, multiplier {ST_MULT.toFixed(1)}, source (H+L)/2. Garis putus-putus merah = Order SL (1 tick BEI
            di bawah garis). Scroll untuk zoom, seret untuk menggeser.
          </p>
        </div>

        <div className="space-y-4">
          {/* Kartu Posisi Aktif (muncul otomatis jika saham ini sudah dipegang di Portofolio) */}
          {!isIndex && heldSummary && (
            <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 text-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-sky-950">Posisi Aktif Anda</h2>
                <Link href="/portfolio" className="text-xs font-semibold text-sky-700 hover:underline">
                  Kelola di Portofolio →
                </Link>
              </div>
              <dl className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Jumlah & Avg Beli</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">
                    {heldSummary.totalLots} Lot @ Rp {fmtInt.format(heldSummary.avgBuy)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Floating P/L</dt>
                  <dd
                    className={`font-bold tabular-nums ${
                      heldSummary.pnlRp >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {heldSummary.pnlRp >= 0 ? "+" : ""}
                    {heldSummary.pnlPct.toFixed(1)}% ({heldSummary.pnlRp >= 0 ? "+" : ""}
                    Rp {fmtInt.format(heldSummary.pnlRp)})
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">SL Terpasang di Sekuritas</dt>
                  <dd className="font-semibold tabular-nums text-slate-800">
                    {heldSummary.latestSlInstalled ? `Rp ${fmtInt.format(heldSummary.latestSlInstalled)}` : "Belum dicatat"}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* Panduan Order EOD + Kalkulator Position Sizing */}
          {!isIndex && tradePlan && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-800">Rencana order EOD</h2>
                {tradePlan.bullish && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      tradePlan.safeRisk ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {tradePlan.safeRisk ? "Risiko SL Ideal" : "Risiko SL Lebar"}
                  </span>
                )}
              </div>

              {tradePlan.bullish && tradePlan.orderSl !== null ? (
                <>
                  <dl className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Harga close terakhir</dt>
                      <dd className="font-semibold tabular-nums text-slate-800">Rp {fmtInt.format(tradePlan.close)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Batas beli maks (+1,5%)</dt>
                      <dd className="font-semibold tabular-nums text-emerald-700">Rp {fmtInt.format(tradePlan.maxBuyLimit)}</dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-100 pt-2">
                      <dt className="text-slate-500">Order SL (1 tick BEI)</dt>
                      <dd className="font-bold tabular-nums text-rose-600">Rp {fmtInt.format(tradePlan.orderSl)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Jarak risiko SL</dt>
                      <dd
                        className={`font-semibold tabular-nums ${
                          tradePlan.safeRisk ? "text-slate-700" : "text-rose-600"
                        }`}
                      >
                        {tradePlan.slRiskPct === null ? "–" : `${tradePlan.slRiskPct.toFixed(1)}%`} (maks ideal -8%)
                      </dd>
                    </div>

                    {/* Position Sizing Otomatis */}
                    {tradePlan.sizing && (
                      <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700">Position Sizing Otomatis</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              ihsgBullish === false
                                ? "bg-rose-100 text-rose-700"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {ihsgBullish === false ? "IHSG Bearish · 50%" : "IHSG Bullish · 100%"}
                          </span>
                        </div>
                        <div className="mt-2 flex items-baseline justify-between">
                          <span className="text-slate-500">Lot Ideal</span>
                          <span className="text-sm font-bold tabular-nums text-slate-900">
                            {tradePlan.sizing.lots} Lot{" "}
                            <span className="text-xs font-normal text-slate-500">
                              (~Rp {fmtInt.format(tradePlan.sizing.estimatedCostRp)})
                            </span>
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                          <span>Alokasi: {tradePlan.sizing.allocationPct.toFixed(1)}% modal</span>
                          <span>
                            Risiko SL: <b className="text-slate-700">Rp {fmtInt.format(tradePlan.sizing.actualRiskRp)}</b>
                          </span>
                        </div>
                      </div>
                    )}

                    {metrics && (
                      <div className="flex justify-between border-t border-slate-100 pt-2">
                        <dt className="text-slate-500">Likuiditas (rata2 20h)</dt>
                        <dd
                          className={`font-medium tabular-nums ${
                            metrics.avgValue20 >= MIN_AVG_VALUE ? "text-slate-700" : "text-rose-600"
                          }`}
                        >
                          Rp {fmtCompact.format(metrics.avgValue20)}/hari
                        </dd>
                      </div>
                    )}
                  </dl>

                  <button
                    onClick={handleCopyPlan}
                    className="mt-3 w-full rounded-xl border border-slate-300 bg-slate-50 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copied ? "✓ Rencana Order Disalin" : "Salin Rencana Order"}
                  </button>
                </>
              ) : (
                <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  Tren sedang <b>Bearish</b> (di bawah garis {fmtInt.format(tradePlan.stLine)}). Tidak disarankan untuk posisi beli baru.
                </p>
              )}
            </div>
          )}

          {isIndex ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              <h2 className="mb-1 text-sm font-semibold text-slate-700">Tentang grafik IHSG</h2>
              IHSG dipakai sebagai penentu rezim pasar. Garis hijau berarti harga di atas Supertrend (bullish), garis merah di
              bawahnya (bearish).
            </div>
          ) : stale ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              Data emiten ini tidak ikut pembaruan terakhir (tidak diperdagangkan / belum ada di file terbaru), sehingga skor tidak
              dihitung.
            </div>
          ) : result ? (
            <ScoreBreakdown result={result} />
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
              Skor belum tersedia. Jalankan upload dengan “Rebuild riwayat” agar metrik dihitung.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Chip({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      onClick={() => set(!on)}
      aria-pressed={on}
      className={`shrink-0 rounded-full border px-3.5 py-2 ${
        on ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-white text-slate-500"
      }`}
    >
      {on ? "✓ " : ""}
      {children}
    </button>
  );
}
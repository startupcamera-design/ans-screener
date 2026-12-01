// Simulasi portofolio sesuai SOP Trading Harian ANS Screener.
//
// Pakai:  npm run sop -- ./data-csv [opsi]
//   --capital 1000000000   saldo awal (Rp)            --size 10000000   nilai beli per saham (Rp)
//   --min-score 86         skor minimal               --max-sl 8        batas risiko SL (% di bawah close)
//   --gap 0.015            batal beli bila open > close sinyal * (1+gap)   (aturan "Beli Maks +1,5%")
//   --cost 0.004           biaya round-trip (dibagi dua: beli dan jual)
//   --time-days 20 --time-profit 0.04    time-stop: dipegang >= 20 bar dan profit < 4% -> jual besok
//   --max-pos-b 5          maksimal posisi aktif pada skenario B (SOP)
//   --min-age 5 --max-age 40             rentang umur tren pada skenario B
//   --no-partial           matikan TP bertahap (50% saat lonjakan >= 12% sehari atau profit >= 15%)
//   --from 2025-06-01 --to 2026-11-16    batasi tanggal sinyal
//   --only A|B             jalankan satu skenario saja       --out sop-out
//
// Skenario A = permintaanmu: SEMUA sinyal skor >= min-score dan risiko SL <= max-sl dibeli masing-masing Rp 10 jt
//              (tanpa batas jumlah posisi, selama kas cukup).
// Skenario B = SOP lengkap: A + umur tren 5-40 bar + maksimal 5 posisi aktif + ukuran 50% saat IHSG bearish.
//
// Urutan kejadian tiap hari bursa (tanpa look-ahead):
//  1. OPEN   : jalankan keputusan semalam (jual besok / time-stop / TP bertahap).
//  2. OPEN   : beli sinyal semalam di harga open bila open <= close sinyal * (1+gap), kas cukup, slot tersedia.
//  3. INTRADAY: bila low <= SL -> keluar di SL (atau di open bila gap turun menembus SL).
//  4. CLOSE  : Supertrend berbalik -> jual besok; garis naik -> SL dinaikkan (tidak pernah turun);
//              TP bertahap / time-stop diputuskan untuk besok.
// SL = 1 tick BEI di bawah garis Supertrend. Skor dihitung dengan scoreMetrics() di src/lib persis seperti aplikasi.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkHeaders, dedupe, validateRow, type PriceRow } from "../src/lib/csv";
import { supertrend, type STPoint } from "../src/lib/supertrend";
import * as MET from "../src/lib/metrics";
import { percentileMap, scoreMetrics } from "../src/lib/scoring";
import { INDEX_TICKER, MIN_AVG_VALUE, ST_MULT, ST_PERIOD } from "../src/lib/config";

type VBar = MET.VBar;

/* ---------------- argumen ---------------- */
const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", default: "sop-out" },
    capital: { type: "string", default: "1000000000" },
    size: { type: "string", default: "10000000" },
    "min-score": { type: "string", default: "86" },
    "max-sl": { type: "string", default: "8" },
    gap: { type: "string", default: "0.015" },
    cost: { type: "string", default: "0.004" },
    "time-days": { type: "string", default: "20" },
    "time-profit": { type: "string", default: "0.04" },
    "max-pos-b": { type: "string", default: "5" },
    "min-age": { type: "string", default: "5" },
    "max-age": { type: "string", default: "40" },
    "min-value": { type: "string", default: String(MIN_AVG_VALUE) },
    warmup: { type: "string", default: "100" },
    from: { type: "string", default: "" },
    to: { type: "string", default: "" },
    only: { type: "string", default: "" },
    "no-partial": { type: "boolean", default: false },
  },
});
if (positionals.length === 0) {
  console.error("Pakai: npm run sop -- <folder-atau-file.csv> [--capital 1e9] [--size 1e7] [--min-score 86] [--max-sl 8] [--gap 0.015] [--cost 0.004]\n       [--max-pos-b 5] [--min-age 5] [--max-age 40] [--no-partial] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--only A|B] [--out sop-out]");
  process.exit(1);
}
const num = (k: string) => Number(opt[k as keyof typeof opt]);
const CAPITAL = num("capital"), SIZE = num("size"), MIN_SCORE = num("min-score"), MAX_SL = num("max-sl");
const GAP = num("gap"), COST = num("cost"), TIME_DAYS = num("time-days"), TIME_PROFIT = num("time-profit");
const MAX_POS_B = num("max-pos-b"), MIN_AGE = num("min-age"), MAX_AGE = num("max-age");
const MIN_VALUE = num("min-value"), WARMUP = Math.max(70, Math.floor(num("warmup")));
const FROM = String(opt.from), TO = String(opt.to), ONLY = String(opt.only).toUpperCase();
const PARTIAL = !opt["no-partial"];
const HALF = COST / 2;

/* ---------------- baca CSV ---------------- */
function listCsv(p: string): string[] {
  if (statSync(p).isFile()) return [p];
  return readdirSync(p).filter((f) => f.toLowerCase().endsWith(".csv")).sort().map((f) => join(p, f));
}
const files = positionals.flatMap((p) => listCsv(resolve(p)));
if (files.length === 0) {
  console.error("Tidak ada file .csv ditemukan.");
  process.exit(1);
}
const all: PriceRow[] = [];
for (const f of files) {
  const lines = readFileSync(f, "utf8").replace(/^﻿/, "").split(/\r?\n/);
  const head = (lines[0] ?? "").split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const bad = checkHeaders(head);
  if (bad) {
    console.error(`! ${f}: ${bad} (dilewati)`);
    continue;
  }
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cells = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const rec: Record<string, string> = {};
    head.forEach((h, k) => (rec[h] = cells[k]));
    const r = validateRow(rec);
    if (r.status === "ok") all.push(r.row);
  }
}
const uniq = dedupe(all);
console.error(`Membaca ${files.length} file: ${uniq.length} baris unik`);
const series = new Map<string, VBar[]>();
for (const r of uniq) {
  const a = series.get(r.ticker) ?? [];
  a.push({ date: r.date, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume });
  series.set(r.ticker, a);
}
for (const a of series.values()) a.sort((x, y) => x.date.localeCompare(y.date));

/* ---------------- util ---------------- */
const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const median = (a: number[]) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const sd = (a: number[]) => {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};
const pct = (x: number, d = 2) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)}%` : "–");
const rp = (x: number) => (Number.isFinite(x) ? `${x < 0 ? "-" : ""}Rp ${Math.round(Math.abs(x)).toLocaleString("id-ID")}` : "–");
const rpM = (x: number) => (Number.isFinite(x) ? `${x < 0 ? "-" : ""}Rp ${(Math.abs(x) / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt` : "–");

// fraksi harga BEI
const tickOf = (p: number) => (p < 200 ? 1 : p < 500 ? 2 : p < 2000 ? 5 : p < 5000 ? 10 : 25);
// SL = 1 tick di bawah garis (garis dibulatkan ke bawah ke kelipatan tick)
const slFromLine = (line: number) => {
  const t = tickOf(line);
  return Math.max(0, Math.floor(line / t) * t - t);
};

/* ---------------- struktur data ---------------- */
type T = { ticker: string; bars: VBar[]; st: STPoint[]; off: number; idx: Map<string, number> };
const tk = new Map<string, T>();
const ret60ByDate = new Map<string, { ticker: string; value: number }[]>();
type Cand = { t: T; e: number; m: NonNullable<ReturnType<typeof MET.computeMetrics>> };
const cands: Cand[] = [];

// rezim IHSG (Supertrend yang sama)
const regimeByDate = new Map<string, 1 | -1>();
const idxBars = series.get(INDEX_TICKER);
const idxClose = new Map<string, number>();
if (idxBars && idxBars.length >= 30) {
  const ist = supertrend(idxBars, ST_PERIOD, ST_MULT);
  const o = idxBars.length - ist.length;
  for (let i = 0; i < ist.length; i++) regimeByDate.set(idxBars[i + o].date, ist[i].trend);
  for (const b of idxBars) idxClose.set(b.date, b.close);
}

/* ---------------- pass 1: seri + kandidat ---------------- */
let done = 0;
const weeklyFn = (MET as any).weeklyTrendSeries as undefined | ((b: VBar[]) => unknown);
for (const [ticker, bars] of series) {
  done++;
  if (done % 100 === 0) console.error(`  ${done}/${series.size} ticker…`);
  if (ticker === INDEX_TICKER || bars.length < WARMUP + 30) continue;
  const st = supertrend(bars, ST_PERIOD, ST_MULT);
  const off = bars.length - st.length;
  const idx = new Map<string, number>();
  bars.forEach((b, i) => idx.set(b.date, i));
  const t: T = { ticker, bars, st, off, idx };
  tk.set(ticker, t);

  for (let e = 60; e < bars.length; e++) {
    const base = bars[e - 60].close;
    if (base > 0) {
      const arr = ret60ByDate.get(bars[e].date) ?? [];
      arr.push({ ticker, value: bars[e].close / base - 1 });
      ret60ByDate.set(bars[e].date, arr);
    }
  }

  const wk = weeklyFn ? weeklyFn(bars) : undefined;
  for (let e = Math.max(WARMUP, off); e < bars.length - 1; e++) {
    if (st[e - off].trend !== 1 || bars[e].volume <= 0) continue;
    if (FROM && bars[e].date < FROM) continue;
    if (TO && bars[e].date > TO) continue;
    if (dayNum(bars[e + 1].date) - dayNum(bars[e].date) > 7) continue; // celah suspensi
    const m = (MET.computeMetrics as any)(bars, st, e, wk);
    if (!m || m.trend !== 1 || m.avgValue20 < MIN_VALUE) continue;
    cands.push({ t, e, m });
  }
}

/* ---------------- pass 2: skor produksi -> sinyal ---------------- */
const rsByDate = new Map<string, Map<string, number>>();
for (const [d, arr] of ret60ByDate) rsByDate.set(d, percentileMap(arr.map((x) => ({ key: x.ticker, value: x.value }))));

type Signal = {
  ticker: string; sigDate: string; entryDate: string; e: number;
  score: number; slRisk: number; slPrice: number; age: number; avgValue: number; close: number; regime: 1 | -1 | null;
};
const entriesByDate = new Map<string, Signal[]>();
let nSignals = 0, nScored = 0, nSlReject = 0;
for (const c of cands) {
  const { t, e, m } = c;
  const res = scoreMetrics(m, rsByDate.get(t.bars[e].date)?.get(t.ticker) ?? null, MIN_VALUE);
  if (!res.eligible) continue;
  nScored++;
  if (res.total < MIN_SCORE) continue;
  const close = t.bars[e].close;
  const line = t.st[e - t.off].up;
  const slPrice = slFromLine(line);
  const own = (slPrice / close - 1) * 100;
  const lib = (m as any).slRiskPct;
  const risk = Math.abs(typeof lib === "number" && Number.isFinite(lib) ? lib : own); // % di bawah close
  if (risk > MAX_SL) {
    nSlReject++;
    continue;
  }
  let age = 0;
  for (let j = e - t.off; j >= 0 && t.st[j].trend === 1 && age < 500; j--) age++;
  const sig: Signal = {
    ticker: t.ticker, sigDate: t.bars[e].date, entryDate: t.bars[e + 1].date, e,
    score: res.total, slRisk: risk, slPrice, age, avgValue: m.avgValue20, close,
    regime: regimeByDate.get(t.bars[e].date) ?? null,
  };
  (entriesByDate.get(sig.entryDate) ?? entriesByDate.set(sig.entryDate, []).get(sig.entryDate)!).push(sig);
  nSignals++;
}
console.error(`Kandidat bullish likuid: ${cands.length}; terskor: ${nScored}; skor ≥ ${MIN_SCORE}: ${nSignals + nSlReject}; lolos SL ≤ ${MAX_SL}%: ${nSignals}`);

const dateSet = new Set<string>();
for (const t of tk.values()) for (const b of t.bars) dateSet.add(b.date);
let dates = [...dateSet].sort();
if (FROM) dates = dates.filter((d) => d >= FROM);
if (TO) dates = dates.filter((d) => d <= TO);
if (dates.length < 20 || nSignals === 0) {
  console.error(`Tidak cukup data/sinyal (tanggal: ${dates.length}, sinyal: ${nSignals}). Coba turunkan --min-score atau perpanjang data.`);
  process.exit(2);
}

/* ---------------- simulasi ---------------- */
type Cfg = { id: string; label: string; maxPos: number; minAge: number; maxAge: number; ihsgHalf: boolean };
type Pending = { type: "flip" | "time" | "partial"; newSl?: number };
type Pos = {
  t: T; score: number; age: number; regime: 1 | -1 | null; avgValue: number; slRisk: number;
  sigDate: string; entryDate: string; entryPrice: number; shares0: number; shares: number; sl: number; held: number;
  partial: boolean; pending: Pending | null; invested: number; proceeds: number; grossSold: number;
  lastClose: number; maxHigh: number; minLow: number; slRaised: number;
};
type Trade = {
  ticker: string; sigDate: string; entryDate: string; exitDate: string; entryPrice: number; avgExit: number; shares: number;
  invested: number; pnl: number; ret: number; days: number; reason: string; partial: boolean; open: boolean;
  score: number; age: number; regime: 1 | -1 | null; avgValue: number; slRisk: number; mfe: number; mae: number;
};
type EqPt = { date: string; eq: number; cash: number; n: number; exposure: number };

function simulate(cfg: Cfg) {
  let cash = CAPITAL;
  let pos: Pos[] = [];
  const trades: Trade[] = [];
  const equity: EqPt[] = [];
  const skip = { gap: 0, cash: 0, slots: 0, lot: 0, noTrade: 0, held: 0, age: 0 };
  let nEntered = 0, maxN = 0;

  const sellPart = (p: Pos, sh: number, price: number) => {
    const gross = sh * price;
    const net = gross * (1 - HALF);
    cash += net;
    p.proceeds += net;
    p.grossSold += gross;
    p.shares -= sh;
  };
  const finalize = (p: Pos, d: string, price: number, reason: string, open = false) => {
    sellPart(p, p.shares, price);
    const pnl = p.proceeds - p.invested;
    trades.push({
      ticker: p.t.ticker, sigDate: p.sigDate, entryDate: p.entryDate, exitDate: d, entryPrice: p.entryPrice,
      avgExit: p.grossSold / p.shares0, shares: p.shares0, invested: p.invested, pnl, ret: pnl / p.invested,
      days: p.held, reason, partial: p.partial, open, score: p.score, age: p.age, regime: p.regime,
      avgValue: p.avgValue, slRisk: p.slRisk, mfe: p.maxHigh / p.entryPrice - 1, mae: p.minLow / p.entryPrice - 1,
    });
  };

  for (const d of dates) {
    const closed = new Set<Pos>();

    // 1) OPEN: jalankan keputusan semalam
    for (const p of pos) {
      const i = p.t.idx.get(d);
      if (i === undefined || !p.pending) continue;
      const open = p.t.bars[i].open;
      const pd = p.pending;
      p.pending = null;
      if (pd.type === "partial") {
        const sellLots = Math.floor(p.shares / 100 / 2);
        if (sellLots >= 1) sellPart(p, sellLots * 100, open);
        p.partial = true;
        if (pd.newSl !== undefined && pd.newSl > p.sl) p.sl = pd.newSl;
      } else {
        finalize(p, d, open, pd.type === "flip" ? "Sinyal balik (JUAL BESOK)" : "Time-stop");
        closed.add(p);
      }
    }
    if (closed.size) pos = pos.filter((p) => !closed.has(p));
    closed.clear();

    // 2) OPEN: beli sinyal semalam
    const list = entriesByDate.get(d);
    if (list) {
      const sorted = [...list].sort((a, b) => b.score - a.score || b.avgValue - a.avgValue);
      for (const s of sorted) {
        if (cfg.minAge > 0 && s.age < cfg.minAge) { skip.age++; continue; }
        if (cfg.maxAge > 0 && s.age > cfg.maxAge) { skip.age++; continue; }
        if (pos.some((p) => p.t.ticker === s.ticker)) { skip.held++; continue; }
        if (cfg.maxPos > 0 && pos.length >= cfg.maxPos) { skip.slots++; continue; }
        const t = tk.get(s.ticker)!;
        const bar = t.bars[s.e + 1];
        if (!(bar.open > 0) || bar.volume <= 0) { skip.noTrade++; continue; }
        if (bar.open > s.close * (1 + GAP)) { skip.gap++; continue; }
        const size = SIZE * (cfg.ihsgHalf && s.regime === -1 ? 0.5 : 1);
        const lots = Math.floor(size / (bar.open * 100));
        if (lots < 1) { skip.lot++; continue; }
        const shares = lots * 100;
        const cost = shares * bar.open * (1 + HALF);
        if (cost > cash) { skip.cash++; continue; }
        cash -= cost;
        nEntered++;
        pos.push({
          t, score: s.score, age: s.age, regime: s.regime, avgValue: s.avgValue, slRisk: s.slRisk,
          sigDate: s.sigDate, entryDate: d, entryPrice: bar.open, shares0: shares, shares, sl: s.slPrice, held: 0,
          partial: false, pending: null, invested: cost, proceeds: 0, grossSold: 0, lastClose: bar.open,
          maxHigh: bar.open, minLow: bar.open, slRaised: 0,
        });
      }
    }

    // 3) INTRADAY: stop loss
    for (const p of pos) {
      const i = p.t.idx.get(d);
      if (i === undefined) continue;
      const b = p.t.bars[i];
      p.held++;
      if (b.high > p.maxHigh) p.maxHigh = b.high;
      if (b.low < p.minLow) p.minLow = b.low;
      if (b.low <= p.sl) {
        finalize(p, d, b.open <= p.sl ? b.open : p.sl, "Stop loss");
        closed.add(p);
      }
    }
    if (closed.size) pos = pos.filter((p) => !closed.has(p));

    // 4) CLOSE: evaluasi untuk besok
    for (const p of pos) {
      const i = p.t.idx.get(d);
      if (i === undefined) continue;
      const bars = p.t.bars;
      const close = bars[i].close;
      p.lastClose = close;
      const pt = p.t.st[i - p.t.off];
      if (pt && pt.trend === -1) {
        p.pending = { type: "flip" };
        continue;
      }
      if (pt) {
        const ns = slFromLine(pt.up);
        if (ns > p.sl) {
          p.sl = ns;
          p.slRaised++;
        }
      }
      const gain = close / p.entryPrice - 1;
      if (PARTIAL && !p.partial) {
        const prev = i > 0 ? bars[i - 1].close : NaN;
        const jump = prev > 0 ? close / prev - 1 : 0;
        if (jump >= 0.12 || gain >= 0.15) {
          const low3 = Math.min(...bars.slice(Math.max(0, i - 2), i + 1).map((b) => b.low));
          p.pending = { type: "partial", newSl: Math.max(0, Math.floor(low3 / tickOf(low3)) * tickOf(low3) - tickOf(low3)) };
          continue;
        }
      }
      if (p.held >= TIME_DAYS && gain < TIME_PROFIT) p.pending = { type: "time" };
    }

    // 5) ekuitas akhir hari
    let mv = 0;
    for (const p of pos) mv += p.shares * p.lastClose;
    const eq = cash + mv;
    maxN = Math.max(maxN, pos.length);
    equity.push({ date: d, eq, cash, n: pos.length, exposure: mv / eq });
  }

  const lastDate = dates[dates.length - 1];
  for (const p of pos) finalize(p, lastDate, p.lastClose, "Masih terbuka (nilai akhir)", true);
  trades.sort((a, b) => a.exitDate.localeCompare(b.exitDate) || a.ticker.localeCompare(b.ticker));
  return { cfg, trades, equity, skip, nEntered, maxN };
}

const CFGS: Cfg[] = [
  { id: "A", label: "A. Semua sinyal lolos (skor ≥ " + MIN_SCORE + " & SL ≤ " + MAX_SL + "%), Rp " + (SIZE / 1e6) + " jt per saham, tanpa batas posisi", maxPos: 0, minAge: 0, maxAge: 0, ihsgHalf: false },
  { id: "B", label: `B. SOP lengkap: A + umur tren ${MIN_AGE}–${MAX_AGE} bar, maks ${MAX_POS_B} posisi, 50% ukuran saat IHSG bearish`, maxPos: MAX_POS_B, minAge: MIN_AGE, maxAge: MAX_AGE, ihsgHalf: true },
];
const results = CFGS.filter((c) => !ONLY || c.id === ONLY).map(simulate);

/* ---------------- statistik ---------------- */
function wilson(k: number, n: number) {
  if (!n) return [NaN, NaN];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [c - h, c + h];
}

function tradeStats(tr: Trade[]) {
  const n = tr.length;
  const wins = tr.filter((t) => t.pnl > 0);
  const losses = tr.filter((t) => t.pnl <= 0);
  const gw = wins.reduce((s, t) => s + t.pnl, 0);
  const gl = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const best = tr.reduce<Trade | null>((b, t) => (!b || t.ret > b.ret ? t : b), null);
  const worst = tr.reduce<Trade | null>((b, t) => (!b || t.ret < b.ret ? t : b), null);
  let streak = 0, maxStreak = 0;
  for (const t of tr) {
    streak = t.pnl <= 0 ? streak + 1 : 0;
    maxStreak = Math.max(maxStreak, streak);
  }
  const avgWin = mean(wins.map((t) => t.ret)), avgLoss = mean(losses.map((t) => t.ret));
  const rets = tr.map((t) => t.ret);
  const [wl, wh] = wilson(wins.length, n);
  return {
    n, wins: wins.length, win: n ? wins.length / n : NaN, winLo: wl, winHi: wh,
    avgRet: mean(rets), medRet: median(rets), avgWin, avgLoss, payoff: Math.abs(avgWin / avgLoss),
    pf: gl > 0 ? gw / gl : NaN, expectancy: mean(tr.map((t) => t.pnl)), totalPnl: tr.reduce((s, t) => s + t.pnl, 0),
    best, worst, maxStreak, avgDays: mean(tr.map((t) => t.days)), medDays: median(tr.map((t) => t.days)),
    seRet: sd(rets) / Math.sqrt(Math.max(1, n)),
    avgMfe: mean(tr.map((t) => t.mfe)), avgMae: mean(tr.map((t) => t.mae)),
  };
}

function equityStats(eq: EqPt[]) {
  const start = CAPITAL, end = eq[eq.length - 1].eq;
  const cal = dayNum(eq[eq.length - 1].date) - dayNum(eq[0].date) + 1;
  let peak = -Infinity, peakDate = eq[0].date, maxDD = 0, ddPeak = eq[0].date, ddTrough = eq[0].date;
  const dd: number[] = [];
  for (const p of eq) {
    if (p.eq > peak) { peak = p.eq; peakDate = p.date; }
    const x = p.eq / peak - 1;
    dd.push(x);
    if (x < maxDD) { maxDD = x; ddPeak = peakDate; ddTrough = p.date; }
  }
  // lama pemulihan dari drawdown terdalam
  let recover: string | null = null;
  const pk = eq.find((p) => p.date === ddPeak)!.eq;
  for (const p of eq) if (p.date > ddTrough && p.eq >= pk) { recover = p.date; break; }
  const rets: number[] = [];
  for (let i = 1; i < eq.length; i++) rets.push(eq[i].eq / eq[i - 1].eq - 1);
  const sharpe = sd(rets) > 0 ? (mean(rets) / sd(rets)) * Math.sqrt(252) : NaN;
  const total = end / start - 1;
  const cagr = cal >= 60 ? Math.pow(end / start, 365 / cal) - 1 : NaN;
  const worstDay = Math.min(...rets);
  const bestDay = Math.max(...rets);
  return {
    start, end, total, cagr, maxDD, ddPeak, ddTrough, recover, sharpe, dd, cal, worstDay, bestDay,
    avgExposure: mean(eq.map((p) => p.exposure)), avgN: mean(eq.map((p) => p.n)),
    calmar: maxDD < 0 && Number.isFinite(cagr) ? cagr / Math.abs(maxDD) : NaN,
  };
}

function monthly(eq: EqPt[], tr: Trade[]) {
  const months = [...new Set(eq.map((p) => p.date.slice(0, 7)))];
  let prev = CAPITAL;
  return months.map((m) => {
    const pts = eq.filter((p) => p.date.startsWith(m));
    const end = pts[pts.length - 1].eq;
    const closed = tr.filter((t) => t.exitDate.startsWith(m));
    const row = {
      m, ret: end / prev - 1, end, n: closed.length,
      win: closed.length ? closed.filter((t) => t.pnl > 0).length / closed.length : NaN,
      pnl: closed.reduce((s, t) => s + t.pnl, 0),
      maxN: Math.max(...pts.map((p) => p.n)),
    };
    prev = end;
    return row;
  });
}

function groupTable(tr: Trade[], title: string, keys: { label: string; f: (t: Trade) => boolean }[]) {
  const out = [`**${title}**`, "", "| Kelompok | Trade | Menang | Rata-rata | Median | Total P/L |", "|---|---:|---:|---:|---:|---:|"];
  for (const k of keys) {
    const g = tr.filter(k.f);
    if (!g.length) { out.push(`| ${k.label} | 0 | – | – | – | – |`); continue; }
    out.push(`| ${k.label} | ${g.length} | ${pct(g.filter((t) => t.pnl > 0).length / g.length, 1)} | ${pct(mean(g.map((t) => t.ret)))} | ${pct(median(g.map((t) => t.ret)))} | ${rpM(g.reduce((s, t) => s + t.pnl, 0))} |`);
  }
  out.push("");
  return out;
}

/* ---------------- benchmark IHSG ---------------- */
const firstD = dates[0], lastD = dates[dates.length - 1];
const ihsgPts = dates.filter((d) => idxClose.has(d));
const ihsgRet = ihsgPts.length >= 2 ? idxClose.get(ihsgPts[ihsgPts.length - 1])! / idxClose.get(ihsgPts[0])! - 1 : NaN;

/* ---------------- laporan ---------------- */
const L: string[] = [];
const w = (s = "") => L.push(s);
w("# Simulasi Portofolio SOP — ANS Screener");
w();
w(`- **Data:** ${files.length} file, ${tk.size} ticker, ${firstD} s/d ${lastD} (${dates.length} hari bursa)`);
w(`- **Sinyal:** skor ≥ ${MIN_SCORE} (dari \`scoreMetrics\` aplikasi) dan risiko SL ≤ ${MAX_SL}% → **${nSignals} sinyal** (${nSlReject} lainnya gugur karena SL lebih dalam dari ${MAX_SL}%)`);
w(`- **Modal awal:** ${rp(CAPITAL)}; **beli per saham:** ${rp(SIZE)} (dibulatkan ke lot 100 lembar ke bawah)`);
w(`- **Biaya round-trip:** ${pct(COST)}; **batal beli bila gap up:** open > close sinyal × ${(1 + GAP).toFixed(3)}`);
w(`- **Keluar:** SL 1 tick di bawah garis Supertrend dan dinaikkan mengikuti garis; jual besok bila close di bawah garis; time-stop ≥ ${TIME_DAYS} bar dengan profit < ${pct(TIME_PROFIT, 0)}; TP bertahap 50% ${PARTIAL ? "aktif" : "nonaktif"} (lonjakan ≥ 12% sehari atau profit ≥ 15%)`);
if (Number.isFinite(ihsgRet)) w(`- **Pembanding:** IHSG (${INDEX_TICKER}) pada periode yang sama ${pct(ihsgRet)}`);
w();

// ringkasan perbandingan
const sums = results.map((r) => ({ r, ts: tradeStats(r.trades), es: equityStats(r.equity) }));
w("## Ringkasan");
w();
w("| Ukuran | " + sums.map((s) => s.r.cfg.id).join(" | ") + " |");
w("|---|" + sums.map(() => "---:").join("|") + "|");
const rowS = (label: string, f: (s: (typeof sums)[number]) => string) => w(`| ${label} | ${sums.map(f).join(" | ")} |`);
rowS("Saldo akhir", (s) => rpM(s.es.end));
rowS("Kenaikan modal", (s) => pct(s.es.total));
rowS("Setahun (CAGR)", (s) => pct(s.es.cagr));
rowS("Drawdown maksimum", (s) => pct(s.es.maxDD));
rowS("Jumlah trade", (s) => String(s.ts.n));
rowS("Win rate", (s) => pct(s.ts.win, 1));
rowS("Rata-rata / median per trade", (s) => `${pct(s.ts.avgRet)} / ${pct(s.ts.medRet)}`);
rowS("Profit factor", (s) => (Number.isFinite(s.ts.pf) ? s.ts.pf.toFixed(2) : "–"));
rowS("Gain terbesar", (s) => (s.ts.best ? `${pct(s.ts.best.ret)} (${s.ts.best.ticker})` : "–"));
rowS("Loss terbesar", (s) => (s.ts.worst ? `${pct(s.ts.worst.ret)} (${s.ts.worst.ticker})` : "–"));
rowS("Rata-rata posisi aktif / maks", (s) => `${s.es.avgN.toFixed(1)} / ${s.r.maxN}`);
rowS("Rata-rata dana terpakai", (s) => pct(s.es.avgExposure, 1));
w();
w("Catatan: \"Kenaikan modal\" dihitung terhadap **seluruh** modal Rp " + (CAPITAL / 1e9).toLocaleString("id-ID") + " M, sedangkan dana yang benar-benar terpakai hanya sebagian (baris \"dana terpakai\"). Untuk membandingkan kualitas strategi, lihat win rate, profit factor, dan rata-rata per trade.");
w();

for (const { r, ts, es } of sums) {
  const tr = r.trades;
  w(`## ${r.cfg.label}`);
  w();
  w("### Hasil per trade");
  w();
  w("| Ukuran | Nilai |");
  w("|---|---:|");
  w(`| Jumlah trade (selesai + terbuka) | ${ts.n} (${tr.filter((t) => t.open).length} masih terbuka) |`);
  w(`| **Win rate** | **${pct(ts.win, 1)}** (rentang 95%: ${pct(ts.winLo, 1)} – ${pct(ts.winHi, 1)}) |`);
  w(`| Rata-rata return per trade | ${pct(ts.avgRet)} (± ${pct(ts.seRet)} galat baku) |`);
  w(`| Median return per trade | ${pct(ts.medRet)} |`);
  w(`| Rata-rata menang / rata-rata kalah | ${pct(ts.avgWin)} / ${pct(ts.avgLoss)} (payoff ${Number.isFinite(ts.payoff) ? ts.payoff.toFixed(2) : "–"}) |`);
  w(`| Profit factor | ${Number.isFinite(ts.pf) ? ts.pf.toFixed(2) : "–"} |`);
  w(`| Ekspektasi per trade | ${rp(ts.expectancy)} |`);
  w(`| Total laba/rugi bersih | ${rp(ts.totalPnl)} |`);
  w(`| **Gain terbesar** | ${ts.best ? `${pct(ts.best.ret)} = ${rp(ts.best.pnl)} (${ts.best.ticker}, beli ${ts.best.entryDate}, ${ts.best.reason})` : "–"} |`);
  w(`| **Loss terbesar** | ${ts.worst ? `${pct(ts.worst.ret)} = ${rp(ts.worst.pnl)} (${ts.worst.ticker}, beli ${ts.worst.entryDate}, ${ts.worst.reason})` : "–"} |`);
  w(`| Rugi beruntun terpanjang | ${ts.maxStreak} trade |`);
  w(`| Lama memegang (rata-rata / median) | ${ts.avgDays.toFixed(1)} / ${ts.medDays.toFixed(0)} hari bursa |`);
  w(`| Rata-rata kenaikan tertinggi (MFE) / penurunan terdalam (MAE) selama dipegang | ${pct(ts.avgMfe)} / ${pct(ts.avgMae)} |`);
  w();

  // konsentrasi laba
  const byPnl = [...tr].sort((a, b) => b.pnl - a.pnl);
  const top5 = byPnl.slice(0, 5).reduce((s, t) => s + t.pnl, 0);
  w("**Ketergantungan pada trade terbaik**");
  w();
  w(`- Total laba/rugi bersih: ${rp(ts.totalPnl)}; 5 trade terbaik menyumbang ${rp(top5)}; **tanpa 5 trade terbaik: ${rp(ts.totalPnl - top5)}**.`);
  w(`- Bila angka tanpa 5 trade terbaik jauh lebih kecil atau negatif, hasil bergantung pada segelintir lonjakan (khas saham BEI), bukan pada keunggulan yang merata.`);
  w();

  w("### Perkembangan modal");
  w();
  w("| Ukuran | Nilai |");
  w("|---|---:|");
  w(`| Saldo awal → akhir | ${rpM(es.start)} → ${rpM(es.end)} |`);
  w(`| **Kenaikan modal total** | **${pct(es.total)}** dalam ${es.cal} hari kalender |`);
  w(`| Setahun (CAGR) | ${pct(es.cagr)} |`);
  w(`| **Drawdown maksimum** | **${pct(es.maxDD)}** (puncak ${es.ddPeak}, dasar ${es.ddTrough}, ${es.recover ? `pulih ${es.recover}` : "belum pulih"}) |`);
  w(`| Hari terbaik / terburuk | ${pct(es.bestDay)} / ${pct(es.worstDay)} |`);
  w(`| Sharpe (harian, tanpa bunga bebas risiko) | ${Number.isFinite(es.sharpe) ? es.sharpe.toFixed(2) : "–"} |`);
  w(`| Calmar (CAGR / drawdown) | ${Number.isFinite(es.calmar) ? es.calmar.toFixed(2) : "–"} |`);
  w(`| Posisi aktif rata-rata / maksimum | ${es.avgN.toFixed(1)} / ${r.maxN} |`);
  w(`| Dana terpakai rata-rata | ${pct(es.avgExposure, 1)} dari ekuitas |`);
  w(`| Laba terhadap dana terpakai rata-rata | ${pct(es.avgExposure > 0 ? es.total / es.avgExposure : NaN)} |`);
  w();

  w("**Per bulan**");
  w();
  w("| Bulan | Return modal | Saldo akhir | Trade selesai | Menang | Laba/rugi | Posisi maks |");
  w("|---|---:|---:|---:|---:|---:|---:|");
  for (const m of monthly(r.equity, tr)) w(`| ${m.m} | ${pct(m.ret)} | ${rpM(m.end)} | ${m.n} | ${pct(m.win, 0)} | ${rpM(m.pnl)} | ${m.maxN} |`);
  w();

  w("### Rincian");
  w();
  const reasons = [...new Set(tr.map((t) => t.reason))];
  L.push(...groupTable(tr, "Alasan keluar", reasons.map((x) => ({ label: x, f: (t: Trade) => t.reason === x }))));
  L.push(...groupTable(tr, "Distribusi return per trade", [
    { label: "≤ −8%", f: (t) => t.ret <= -0.08 },
    { label: "−8% … −4%", f: (t) => t.ret > -0.08 && t.ret <= -0.04 },
    { label: "−4% … 0%", f: (t) => t.ret > -0.04 && t.ret <= 0 },
    { label: "0% … 4%", f: (t) => t.ret > 0 && t.ret <= 0.04 },
    { label: "4% … 8%", f: (t) => t.ret > 0.04 && t.ret <= 0.08 },
    { label: "8% … 15%", f: (t) => t.ret > 0.08 && t.ret <= 0.15 },
    { label: "> 15%", f: (t) => t.ret > 0.15 },
  ]));
  L.push(...groupTable(tr, "Menurut skor saat sinyal", [
    { label: "86 – 89", f: (t) => t.score >= 86 && t.score < 90 },
    { label: "90 – 94", f: (t) => t.score >= 90 && t.score < 95 },
    { label: "95 – 100", f: (t) => t.score >= 95 },
  ]));
  L.push(...groupTable(tr, "Menurut umur tren saat sinyal", [
    { label: "1 – 4 bar", f: (t) => t.age < 5 },
    { label: "5 – 10 bar", f: (t) => t.age >= 5 && t.age <= 10 },
    { label: "11 – 25 bar", f: (t) => t.age > 10 && t.age <= 25 },
    { label: "26 – 40 bar", f: (t) => t.age > 25 && t.age <= 40 },
    { label: "> 40 bar", f: (t) => t.age > 40 },
  ]));
  L.push(...groupTable(tr, "Menurut rezim IHSG saat sinyal", [
    { label: "IHSG bullish", f: (t) => t.regime === 1 },
    { label: "IHSG bearish", f: (t) => t.regime === -1 },
    { label: "Tidak diketahui", f: (t) => t.regime === null },
  ]));
  L.push(...groupTable(tr, "Menurut likuiditas (rata-rata nilai transaksi 20 hari)", [
    { label: "< Rp 50 jt", f: (t) => t.avgValue < 5e7 },
    { label: "Rp 50 – 200 jt", f: (t) => t.avgValue >= 5e7 && t.avgValue < 2e8 },
    { label: "Rp 200 jt – 1 M", f: (t) => t.avgValue >= 2e8 && t.avgValue < 1e9 },
    { label: "≥ Rp 1 M", f: (t) => t.avgValue >= 1e9 },
  ]));
  L.push(...groupTable(tr, "Menurut semester sinyal (konsistensi antar periode)", (() => {
    const ds = [...new Set(tr.map((t) => t.entryDate))].sort();
    const mid = ds[Math.floor(ds.length / 2)] ?? "";
    return [
      { label: `Paruh awal (< ${mid})`, f: (t: Trade) => t.entryDate < mid },
      { label: `Paruh akhir (≥ ${mid})`, f: (t: Trade) => t.entryDate >= mid },
    ];
  })()));

  w("**10 trade terbaik**");
  w();
  w("| Ticker | Beli | Keluar | Return | Laba/rugi | Hari | Alasan |");
  w("|---|---|---|---:|---:|---:|---|");
  for (const t of byPnl.slice(0, 10)) w(`| ${t.ticker} | ${t.entryDate} | ${t.exitDate} | ${pct(t.ret)} | ${rpM(t.pnl)} | ${t.days} | ${t.reason} |`);
  w();
  w("**10 trade terburuk**");
  w();
  w("| Ticker | Beli | Keluar | Return | Laba/rugi | Hari | Alasan |");
  w("|---|---|---|---:|---:|---:|---|");
  for (const t of byPnl.slice(-10).reverse()) w(`| ${t.ticker} | ${t.entryDate} | ${t.exitDate} | ${pct(t.ret)} | ${rpM(t.pnl)} | ${t.days} | ${t.reason} |`);
  w();

  const k = r.skip;
  w("**Sinyal yang tidak jadi dibeli**");
  w();
  w(`Dieksekusi ${r.nEntered}; dilewati: umur tren di luar rentang ${k.age}, sudah memegang ticker itu ${k.held}, slot penuh ${k.slots}, gap up melewati batas ${k.gap}, kas tidak cukup ${k.cash}, harga per lot melebihi ukuran beli ${k.lot}, tidak ada transaksi ${k.noTrade}.`);
  w();
}

w("## Cara membaca dan batasan");
w();
w("- **Bobot skor dipilih dari data yang sama** dengan yang diuji di sini, jadi hasil ini hampir pasti lebih bagus daripada hasil nyata ke depan (bias in-sample). Bandingkan \"paruh awal\" dan \"paruh akhir\" di tiap skenario: bila paruh akhir jauh lebih lemah, keunggulannya belum stabil.");
w("- Win rate bukan ukuran tunggal: strategi trend-following wajar menang 35–45% asal rata-rata menang jauh lebih besar dari rata-rata kalah. Lihat payoff, profit factor, dan ketergantungan pada trade terbaik.");
w("- Tidak dimodelkan: batas ARA/ARB, antrean order (limit order di open belum tentu terisi), slippage pada saham tipis, corporate action, pajak, dan saham yang disuspensi saat posisi dipegang.");
w("- Stop di garis diasumsikan terisi di harga stop (atau di open bila gap turun menembus). Pada saham tipis, isian nyata bisa lebih buruk.");
w("- Bila dua kejadian mungkin terjadi di hari yang sama, simulasi mengambil yang lebih merugikan (SL dicek sebelum kenaikan harga).");
w("- Aturan TP bertahap ditafsirkan sebagai: close hari ini naik ≥ 12% dari kemarin atau profit ≥ 15% dari harga beli → jual 50% lot di open besok, SL sisa dipindah 1 tick di bawah low terendah 3 hari terakhir.");
w("- Periode data hanya mencakup satu-dua rezim pasar. Alat bantu analisis, bukan rekomendasi investasi.");
w();

/* ---------------- grafik HTML ---------------- */
function svgLines(title: string, series: { name: string; color: string; pts: [number, number][] }[], fmtY: (v: number) => string, xs: string[]) {
  const W = 900, H = 320, pl = 70, pr = 16, pt = 16, pb = 30;
  const all = series.flatMap((s) => s.pts.map((p) => p[1]));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const padv = (hi - lo) * 0.06;
  lo -= padv; hi += padv;
  const n = xs.length;
  const X = (i: number) => pl + (i / Math.max(1, n - 1)) * (W - pl - pr);
  const Y = (v: number) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  const g: string[] = [];
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4;
    g.push(`<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 8}" y="${Y(v) + 4}" text-anchor="end">${fmtY(v)}</text>`);
  }
  let lastM = "";
  xs.forEach((d, i) => {
    const m = d.slice(0, 7);
    if (m !== lastM && (+m.slice(5) - 1) % 3 === 0) g.push(`<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${m}</text>`);
    lastM = m;
  });
  const lines = series.map((s) => `<polyline fill="none" stroke="${s.color}" stroke-width="1.8" points="${s.pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ")}"/>`);
  const legend = series.map((s) => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join("");
  return `<section><h2>${title}</h2><div class="legend">${legend}</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${g.join("")}${lines.join("")}</svg></section>`;
}
const COLORS = ["#2563eb", "#d97706", "#64748b"];
const xs = dates;
const eqSeries = results.map((r, k) => ({
  name: `Skenario ${r.cfg.id}`, color: COLORS[k],
  pts: r.equity.map((p, i) => [i, p.eq / 1e6] as [number, number]),
}));
if (Number.isFinite(ihsgRet)) {
  const base = idxClose.get(ihsgPts[0])!;
  let last = base;
  eqSeries.push({
    name: "IHSG (diskalakan ke modal awal)", color: COLORS[2],
    pts: dates.map((d, i) => { last = idxClose.get(d) ?? last; return [i, (last / base) * (CAPITAL / 1e6)] as [number, number]; }),
  });
}
const ddSeries = results.map((r, k) => ({ name: `Skenario ${r.cfg.id}`, color: COLORS[k], pts: equityStats(r.equity).dd.map((v, i) => [i, v * 100] as [number, number]) }));
const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Simulasi SOP ANS</title>
<style>
:root{--bg:#fff;--fg:#0f172a;--mut:#64748b;--grid:#e2e8f0}
@media (prefers-color-scheme:dark){:root{--bg:#0f172a;--fg:#e2e8f0;--mut:#94a3b8;--grid:#1e293b}}
body{margin:0;padding:16px;background:var(--bg);color:var(--fg);font:14px system-ui,sans-serif;max-width:960px;margin-inline:auto}
h1{font-size:20px}h2{font-size:15px;margin:24px 0 6px}svg{width:100%;height:auto}svg text{fill:var(--mut);font-size:11px}.grid{stroke:var(--grid)}
.legend{display:flex;gap:16px;flex-wrap:wrap;color:var(--mut);font-size:12px}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}
</style></head><body><h1>Simulasi SOP: perkembangan modal</h1>
<p style="color:var(--mut)">${firstD} s/d ${lastD}. Modal awal ${rpM(CAPITAL)}. Detail angka ada di sop-report.md.</p>
${svgLines("Saldo (juta Rp)", eqSeries, (v) => v.toLocaleString("id-ID", { maximumFractionDigits: 0 }), xs)}
${svgLines("Drawdown dari puncak (%)", ddSeries, (v) => `${v.toFixed(1)}%`, xs)}
</body></html>`;

/* ---------------- tulis file ---------------- */
const outDir = resolve(String(opt.out));
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "sop-report.md"), L.join("\n") + "\n");
writeFileSync(join(outDir, "sop-equity.html"), html);

const tcsv = ["skenario,ticker,tanggal_sinyal,tanggal_beli,tanggal_keluar,harga_beli,harga_keluar_rata2,lembar,modal,laba_rugi,return,hari,alasan,tp_bertahap,terbuka,skor,umur_tren,rezim_ihsg,nilai_transaksi_20h,risiko_sl_pct,mfe,mae"];
for (const r of results)
  for (const t of r.trades)
    tcsv.push([r.cfg.id, t.ticker, t.sigDate, t.entryDate, t.exitDate, t.entryPrice, t.avgExit.toFixed(2), t.shares, t.invested.toFixed(0), t.pnl.toFixed(0), t.ret.toFixed(5), t.days, `"${t.reason}"`, t.partial ? 1 : 0, t.open ? 1 : 0, t.score, t.age, t.regime ?? "", Math.round(t.avgValue), t.slRisk.toFixed(2), t.mfe.toFixed(4), t.mae.toFixed(4)].join(","));
writeFileSync(join(outDir, "sop-trades.csv"), tcsv.join("\n") + "\n");

const head = ["tanggal", ...results.flatMap((r) => [`saldo_${r.cfg.id}`, `kas_${r.cfg.id}`, `posisi_${r.cfg.id}`, `dana_terpakai_${r.cfg.id}`, `drawdown_${r.cfg.id}`]), "ihsg"];
const ecsv = [head.join(",")];
const ddBy = results.map((r) => equityStats(r.equity).dd);
dates.forEach((d, i) => {
  const cells: (string | number)[] = [d];
  results.forEach((r, k) => {
    const p = r.equity[i];
    cells.push(p.eq.toFixed(0), p.cash.toFixed(0), p.n, p.exposure.toFixed(4), ddBy[k][i].toFixed(5));
  });
  cells.push(idxClose.get(d) ?? "");
  ecsv.push(cells.join(","));
});
writeFileSync(join(outDir, "sop-equity.csv"), ecsv.join("\n") + "\n");

console.log(L.join("\n"));
console.error(`\nLaporan: ${join(outDir, "sop-report.md")}\nGrafik : ${join(outDir, "sop-equity.html")}\nTrade  : ${join(outDir, "sop-trades.csv")}\nEkuitas: ${join(outDir, "sop-equity.csv")}`);

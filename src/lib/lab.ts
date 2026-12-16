// Lab Strategi: statistik pembanding antar hasil backtest (fungsi murni, diuji di tests/lab.test.ts).
// Definisi metrik SAMA dengan scripts/backtest-sop.ts (CAGR = tahun = jumlah hari simulasi / 245; profit factor dalam Rp;
// win/loss menurut P&L bersih), sehingga angka di sini cocok dengan sop-report.md.

export type LabTrade = {
  ticker: string;
  buyDate: string;
  sellDate: string;
  pnlPct: number; // bersih setelah biaya
  pnlRp: number;
  investedRp: number;
  holdBars: number;
  reason: string;
  partialTp: boolean;
  entryScore: number;
  ihsgBullish: boolean;
};

export type LabRun = {
  variantId: string;
  label: string;
  dataFrom: string;
  dataTo: string;
  codeHash: string;
  capital: number;
  params: unknown;
  trades: LabTrade[];
  equity: [string, number][]; // [tanggal, ekuitas] per hari simulasi
};

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/* ---------------- membaca keluaran backtest-sop (--dump) ---------------- */

function csvRecords(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return [];
  const head = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const c = l.split(",");
    const o: Record<string, string> = {};
    head.forEach((h, i) => (o[h] = (c[i] ?? "").trim()));
    return o;
  });
}

export function parseTradesCsv(text: string): LabTrade[] {
  return csvRecords(text).map((r) => ({
    ticker: r.ticker,
    buyDate: r.buy_date,
    sellDate: r.sell_date,
    pnlPct: Number(r.net_pnl_pct),
    pnlRp: Number(r.net_pnl_rp),
    investedRp: Number(r.invested_rp),
    holdBars: Number(r.hold_bars),
    reason: r.exit_reason,
    partialTp: r.partial_tp === "1",
    entryScore: Number(r.entry_score),
    ihsgBullish: r.ihsg_bullish === "1",
  }));
}

export function parseEquityCsv(text: string): [string, number][] {
  return csvRecords(text).map((r) => [r.date, Number(r.equity)] as [string, number]);
}

/* ---------------- validasi impor ---------------- */

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export const MAX_TRADES = 5000;
export const MAX_EQUITY_POINTS = 2000;

/** Validasi berkas hasil backtest yang diunggah (jangan percaya klien). */
export function validateRun(x: unknown): Checked<LabRun> {
  const o = x as any;
  if (!o || typeof o !== "object") return { ok: false, error: "Berkas bukan objek JSON" };
  if (typeof o.variantId !== "string" || !/^[a-z0-9_]{1,60}$/i.test(o.variantId)) return { ok: false, error: "variantId tidak valid" };
  if (typeof o.label !== "string" || o.label.length > 200) return { ok: false, error: "label tidak valid" };
  if (!isDate(o.dataFrom) || !isDate(o.dataTo) || o.dataFrom > o.dataTo) return { ok: false, error: "dataFrom/dataTo tidak valid" };
  if (typeof o.codeHash !== "string" || !/^[a-f0-9]{8,64}$/i.test(o.codeHash)) return { ok: false, error: "codeHash tidak valid" };
  if (!fin(o.capital) || o.capital <= 0) return { ok: false, error: "capital tidak valid" };
  if (!Array.isArray(o.trades) || o.trades.length > MAX_TRADES) return { ok: false, error: `trades harus array (maks ${MAX_TRADES})` };
  if (!Array.isArray(o.equity) || o.equity.length < 2 || o.equity.length > MAX_EQUITY_POINTS) return { ok: false, error: `equity harus array 2–${MAX_EQUITY_POINTS} titik` };
  const trades: LabTrade[] = [];
  for (const t of o.trades) {
    if (!t || typeof t.ticker !== "string" || t.ticker.length > 20 || !isDate(t.buyDate) || !isDate(t.sellDate)) return { ok: false, error: "transaksi tidak valid" };
    if (![t.pnlPct, t.pnlRp, t.investedRp, t.holdBars, t.entryScore].every(fin)) return { ok: false, error: "angka transaksi tidak valid" };
    trades.push({
      ticker: t.ticker, buyDate: t.buyDate, sellDate: t.sellDate, pnlPct: t.pnlPct, pnlRp: t.pnlRp, investedRp: t.investedRp,
      holdBars: t.holdBars, reason: String(t.reason ?? "").slice(0, 40), partialTp: !!t.partialTp, entryScore: t.entryScore, ihsgBullish: !!t.ihsgBullish,
    });
  }
  const equity: [string, number][] = [];
  for (const e of o.equity) {
    if (!Array.isArray(e) || !isDate(e[0]) || !fin(e[1]) || e[1] <= 0) return { ok: false, error: "titik ekuitas tidak valid" };
    equity.push([e[0], e[1]]);
  }
  return {
    ok: true,
    value: { variantId: o.variantId, label: o.label, dataFrom: o.dataFrom, dataTo: o.dataTo, codeHash: o.codeHash, capital: o.capital, params: o.params ?? null, trades, equity },
  };
}

/* ---------------- statistik ---------------- */

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

export function quarterKey(date: string): string {
  return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pctile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];

function profitFactor(rp: number[]): number | null {
  let w = 0;
  let l = 0;
  for (const x of rp) (x > 0 ? (w += x) : (l -= x));
  return l > 0 ? w / l : w > 0 ? Infinity : null;
}

/** Rentang kepercayaan 95% (bootstrap, seed tetap agar hasil bisa diulang). */
export function bootstrapCI(
  trades: LabTrade[],
  iters = 1000,
  seed = 20261215
): { expectancy: [number, number] | null; profitFactor: [number, number] | null } {
  const n = trades.length;
  if (n < 10) return { expectancy: null, profitFactor: null };
  const rnd = mulberry32(seed);
  const exps: number[] = [];
  const pfs: number[] = [];
  for (let it = 0; it < iters; it++) {
    let sp = 0;
    let w = 0;
    let l = 0;
    for (let i = 0; i < n; i++) {
      const t = trades[Math.floor(rnd() * n)];
      sp += t.pnlPct;
      if (t.pnlRp > 0) w += t.pnlRp;
      else l -= t.pnlRp;
    }
    exps.push(sp / n);
    if (l > 0) pfs.push(w / l);
  }
  exps.sort((a, b) => a - b);
  pfs.sort((a, b) => a - b);
  return {
    expectancy: [pctile(exps, 0.025), pctile(exps, 0.975)],
    profitFactor: pfs.length > iters * 0.9 ? [pctile(pfs, 0.025), pctile(pfs, 0.975)] : null,
  };
}

export type RunMetrics = {
  n: number;
  winRate: number | null;
  expectancy: number | null;
  profitFactor: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  best: number | null;
  worst: number | null;
  expectancyEx3: number | null; // tanpa 3 transaksi terbaik (menurut P&L Rp)
  profitFactorEx3: number | null;
  expectancyEx5: number | null;
  totalReturnPct: number;
  cagrPct: number;
  maxDdPct: number; // ≤ 0
  calmar: number | null;
  quarters: { key: string; retPct: number }[];
  posQuarters: number;
  expectancyCI: [number, number] | null;
  profitFactorCI: [number, number] | null;
};

export function runMetrics(run: LabRun, bootIters = 1000): RunMetrics {
  const tr = run.trades;
  const pct = tr.map((t) => t.pnlPct);
  const wins = tr.filter((t) => t.pnlRp > 0);
  const losses = tr.filter((t) => t.pnlRp <= 0);
  const byRpDesc = [...tr].sort((a, b) => b.pnlRp - a.pnlRp);
  const ex = (k: number) => byRpDesc.slice(k);
  const expOf = (a: LabTrade[]) => (a.length ? mean(a.map((t) => t.pnlPct)) : null);

  const eq = run.equity;
  const first = eq[0][1];
  const last = eq[eq.length - 1][1];
  const years = Math.max(0.1, eq.length / 245);
  const cagrPct = (Math.pow(last / first, 1 / years) - 1) * 100;
  let peak = first;
  let maxDd = 0;
  for (const [, e] of eq) {
    if (e > peak) peak = e;
    maxDd = Math.min(maxDd, ((e - peak) / peak) * 100);
  }

  // Return per kuartal dari kurva ekuitas (akhir kuartal terhadap akhir kuartal sebelumnya; kuartal pertama terhadap titik awal)
  const lastOfQ = new Map<string, number>();
  const order: string[] = [];
  for (const [d, e] of eq) {
    const k = quarterKey(d);
    if (!lastOfQ.has(k)) order.push(k);
    lastOfQ.set(k, e);
  }
  const quarters = order.map((k, i) => ({ key: k, retPct: ((lastOfQ.get(k)! / (i === 0 ? first : lastOfQ.get(order[i - 1])!)) - 1) * 100 }));

  const ci = bootstrapCI(tr, bootIters);
  return {
    n: tr.length,
    winRate: tr.length ? (wins.length / tr.length) * 100 : null,
    expectancy: tr.length ? mean(pct) : null,
    profitFactor: profitFactor(tr.map((t) => t.pnlRp)),
    avgWin: wins.length ? mean(wins.map((t) => t.pnlPct)) : null,
    avgLoss: losses.length ? mean(losses.map((t) => t.pnlPct)) : null,
    best: tr.length ? Math.max(...pct) : null,
    worst: tr.length ? Math.min(...pct) : null,
    expectancyEx3: expOf(ex(3)),
    profitFactorEx3: profitFactor(ex(3).map((t) => t.pnlRp)),
    expectancyEx5: expOf(ex(5)),
    totalReturnPct: (last / first - 1) * 100,
    cagrPct,
    maxDdPct: maxDd,
    calmar: maxDd < 0 ? cagrPct / Math.abs(maxDd) : null,
    quarters,
    posQuarters: quarters.filter((q) => q.retPct > 0).length,
    expectancyCI: ci.expectancy,
    profitFactorCI: ci.profitFactor,
  };
}

/* ---------------- scorecard ketahanan ---------------- */

export type Check = { key: string; label: string; pass: boolean; value: string };

const f2 = (v: number | null, d = 2) => (v === null || !Number.isFinite(v) ? "–" : v.toFixed(d));

/** Daftar lulus/gagal (bukan satu angka gabungan). Uji "dataran" (tetangga parameter) belum otomatis. */
export function scorecard(m: RunMetrics): Check[] {
  const nQ = m.quarters.length;
  return [
    { key: "n", label: "Jumlah transaksi ≥ 300", pass: m.n >= 300, value: String(m.n) },
    {
      key: "ex3", label: "Tanpa 3 transaksi terbaik: expectancy > 0 dan PF > 1,2",
      pass: (m.expectancyEx3 ?? -1) > 0 && (m.profitFactorEx3 ?? 0) > 1.2, value: `${f2(m.expectancyEx3)}% · PF ${f2(m.profitFactorEx3)}`,
    },
    { key: "quarters", label: "Positif di ≥ separuh kuartal", pass: nQ > 0 && m.posQuarters >= Math.ceil(nQ / 2), value: `${m.posQuarters}/${nQ}` },
    { key: "dd", label: "Max drawdown ≤ 10%", pass: m.maxDdPct >= -10, value: `${f2(m.maxDdPct)}%` },
    {
      key: "ci", label: "Rentang kepercayaan expectancy tidak melewati nol",
      pass: !!m.expectancyCI && m.expectancyCI[0] > 0, value: m.expectancyCI ? `[${f2(m.expectancyCI[0])}, ${f2(m.expectancyCI[1])}]%` : "–",
    },
  ];
}

/** Dua rentang kepercayaan saling tumpang-tindih = selisihnya belum bisa dibedakan dari kebetulan. */
export function ciOverlap(a: [number, number] | null, b: [number, number] | null): boolean {
  if (!a || !b) return true;
  return a[0] <= b[1] && b[0] <= a[1];
}

/* ====================================================================== Pola (pemantau perubahan pola) */

export type Stat = { n: number; winRate: number | null; expectancy: number | null; profitFactor: number | null };

function statOf(tr: LabTrade[]): Stat {
  return {
    n: tr.length,
    winRate: tr.length ? (tr.filter((t) => t.pnlRp > 0).length / tr.length) * 100 : null,
    expectancy: tr.length ? mean(tr.map((t) => t.pnlPct)) : null,
    profitFactor: profitFactor(tr.map((t) => t.pnlRp)),
  };
}

export type Period = Stat & {
  key: string;
  avgHold: number | null;
  stopPct: number; // % keluar lewat auto-SL
  flipPct: number; // % keluar lewat flip bearish
  timePct: number; // % keluar lewat time-stop
  tpPct: number; // % memakai TP parsial
  avgScore: number | null;
  bullishPct: number; // % entry saat IHSG bullish
};

/** Diagnosis per periode (mis. kuartal menurut tanggal jual): apa yang berubah ketika hasil melemah? */
export function periodBreakdown(trades: LabTrade[], keyOf: (t: LabTrade) => string = (t) => quarterKey(t.sellDate)): Period[] {
  const groups = new Map<string, LabTrade[]>();
  for (const t of trades) {
    const k = keyOf(t);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(t);
  }
  const share = (g: LabTrade[], f: (t: LabTrade) => boolean) => (g.length ? (g.filter(f).length / g.length) * 100 : 0);
  return [...groups.keys()].sort().map((k) => {
    const g = groups.get(k)!;
    return {
      key: k,
      ...statOf(g),
      avgHold: mean(g.map((t) => t.holdBars)),
      stopPct: share(g, (t) => t.reason === "AUTO_SL_INTRADAY"),
      flipPct: share(g, (t) => t.reason === "BEARISH_FLIP"),
      timePct: share(g, (t) => t.reason === "TIME_STOP"),
      tpPct: share(g, (t) => t.partialTp),
      avgScore: mean(g.map((t) => t.entryScore)),
      bullishPct: share(g, (t) => t.ihsgBullish),
    };
  });
}

/** Hasil per rezim IHSG saat entry (menjawab: apakah pemangkasan alokasi saat bearish berguna?). */
export function regimeSplit(trades: LabTrade[]): { bullish: Stat; bearish: Stat } {
  return { bullish: statOf(trades.filter((t) => t.ihsgBullish)), bearish: statOf(trades.filter((t) => !t.ihsgBullish)) };
}

export type RollPoint = { date: string; n: number; expectancy: number; profitFactor: number | null; winRate: number };

/** Statistik bergulir atas `window` transaksi terakhir (urut tanggal jual), satu titik per tanggal (nilai terakhir hari itu). */
export function rollingStats(trades: LabTrade[], window = 40): RollPoint[] {
  const s = [...trades].sort((a, b) => (a.sellDate < b.sellDate ? -1 : a.sellDate > b.sellDate ? 1 : a.ticker < b.ticker ? -1 : 1));
  const out = new Map<string, RollPoint>();
  for (let i = window - 1; i < s.length; i++) {
    const w = s.slice(i - window + 1, i + 1);
    out.set(s[i].sellDate, {
      date: s[i].sellDate,
      n: window,
      expectancy: mean(w.map((t) => t.pnlPct)),
      profitFactor: profitFactor(w.map((t) => t.pnlRp)),
      winRate: (w.filter((t) => t.pnlRp > 0).length / window) * 100,
    });
  }
  return [...out.values()];
}

/** Ambang peringatan dini (usulan awal; dapat disetel). */
export const PATTERN = { window: 40 } as const;

export type PatternStatus = { level: "HIJAU" | "KUNING" | "MERAH" | "BELUM_CUKUP"; message: string; action: string };

/**
 * Status dari titik bergulir terakhir terhadap acuan backtest (rata-rata seluruh periode + batas bawah CI 95%).
 * MERAH: expectancy < 0 dan PF < 1 · KUNING: expectancy di bawah batas bawah CI backtest · selain itu HIJAU.
 * Ini PANDUAN, bukan perintah: ukuran sampel kecil dan banyak periode datar adalah hal yang wajar pada sistem dengan win rate ~37%.
 */
export function patternStatus(last: RollPoint | null, ref: { expectancy: number; ciLow: number | null }): PatternStatus {
  if (!last) return { level: "BELUM_CUKUP", message: `Butuh minimal ${PATTERN.window} transaksi selesai.`, action: "Belum ada tindakan." };
  const e = last.expectancy.toFixed(2);
  if (last.expectancy < 0 && (last.profitFactor ?? 0) < 1) {
    return {
      level: "MERAH",
      message: `Expectancy ${PATTERN.window} transaksi terakhir ${e}% dan profit factor < 1 (${last.date}).`,
      action: "Pertimbangkan menahan entry baru sampai pulih; tinjau kondisi pasar dan kepatuhan pada aturan.",
    };
  }
  if (ref.ciLow !== null && last.expectancy < ref.ciLow) {
    return {
      level: "KUNING",
      message: `Expectancy ${PATTERN.window} transaksi terakhir ${e}% di bawah batas bawah rentang backtest (${ref.ciLow.toFixed(2)}%) (${last.date}).`,
      action: "Waspada: pertimbangkan memperkecil ukuran posisi dan pantau; belum tentu perubahan pola.",
    };
  }
  return {
    level: "HIJAU",
    message: `Expectancy ${PATTERN.window} transaksi terakhir ${e}% masih di atas batas bawah backtest (${ref.ciLow === null ? "–" : ref.ciLow.toFixed(2)}%) (${last.date}).`,
    action: "Lanjut seperti biasa.",
  };
}

/** Ubah hasil forward (DONE) menjadi bentuk LabTrade agar bisa digabung ke deret bergulir. Hanya yang selesai setelah `after`. */
export function outcomesToTrades(
  rows: { ticker: string; entry_date: string | null; exit_date: string | null; exit_reason: string | null; pnl_pct: number | null; holding_bars: number; partial_tp: boolean; signal_score: number; status: string }[],
  after: string,
  investedRp = 40_000_000
): LabTrade[] {
  return rows
    .filter((r) => r.status === "DONE" && r.pnl_pct !== null && r.exit_date !== null && r.entry_date !== null && r.exit_date > after)
    .map((r) => ({
      ticker: r.ticker, buyDate: r.entry_date as string, sellDate: r.exit_date as string, pnlPct: Number(r.pnl_pct), pnlRp: (Number(r.pnl_pct) / 100) * investedRp,
      investedRp, holdBars: r.holding_bars, reason: r.exit_reason ?? "", partialTp: r.partial_tp, entryScore: r.signal_score, ihsgBullish: true,
    }));
}

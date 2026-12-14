// Ringkasan hasil forward test dan perbandingan dengan hasil acuan backtest (fungsi murni, diuji di tests/forward.test.ts).

export type OutcomeLite = { status: string; pnl_pct: number | null; signal_date: string; open_pnl_pct?: number | null };

export type OutcomeSummary = {
  signals: number; // semua sinyal yang dievaluasi
  skipped: number; // dibatalkan (gap up, dll.)
  waiting: number;
  open: number;
  n: number; // transaksi selesai
  wins: number;
  winRate: number | null; // %
  avg: number | null; // expectancy % per transaksi
  median: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  profitFactor: number | null;
  best: number | null;
  worst: number | null;
  trimmedAvg: number | null; // rata-rata tanpa 3 transaksi terbaik (uji ketergantungan pada outlier)
  sd: number | null;
};

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

export function summarizeOutcomes(rows: OutcomeLite[]): OutcomeSummary {
  const done = rows.filter((r) => r.status === "DONE" && r.pnl_pct !== null).map((r) => Number(r.pnl_pct));
  const wins = done.filter((x) => x > 0);
  const losses = done.filter((x) => x <= 0);
  const sorted = [...done].sort((a, b) => a - b);
  const grossWin = wins.reduce((s, x) => s + x, 0);
  const grossLoss = -losses.reduce((s, x) => s + x, 0);
  const avg = done.length ? mean(done) : null;
  const sd = done.length > 1 ? Math.sqrt(done.reduce((s, x) => s + (x - (avg as number)) ** 2, 0) / (done.length - 1)) : null;
  const trimmed = sorted.length > 3 ? sorted.slice(0, sorted.length - 3) : [];
  return {
    signals: rows.length,
    skipped: rows.filter((r) => r.status === "SKIPPED").length,
    waiting: rows.filter((r) => r.status === "WAITING").length,
    open: rows.filter((r) => r.status === "OPEN").length,
    n: done.length,
    wins: wins.length,
    winRate: done.length ? (wins.length / done.length) * 100 : null,
    avg,
    median: done.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null,
    avgWin: wins.length ? mean(wins) : null,
    avgLoss: losses.length ? mean(losses) : null,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null,
    best: done.length ? sorted[sorted.length - 1] : null,
    worst: done.length ? sorted[0] : null,
    trimmedAvg: trimmed.length ? mean(trimmed) : null,
    sd,
  };
}

/** Hasil acuan backtest SL-7 (docs/CORE.md). */
export const BACKTEST_REF = { winRatePct: 37.38, expectancyPct: 3.0, profitFactor: 1.81 } as const;

export type Verdict = "BELUM_CUKUP" | "SESUAI" | "DI_ATAS" | "DI_BAWAH" | "JAUH_DI_BAWAH";

/** Bandingkan expectancy live dengan backtest. Kasar (z-score sederhana), hanya untuk peringatan dini; butuh n ≥ 30. */
export function compareToBacktest(s: OutcomeSummary, ref: { expectancyPct: number } = BACKTEST_REF): { verdict: Verdict; z: number | null; note: string } {
  if (s.n < 30 || s.avg === null || s.sd === null || s.sd === 0) {
    return { verdict: "BELUM_CUKUP", z: null, note: `Baru ${s.n} transaksi selesai; butuh minimal 30 untuk perbandingan yang berarti.` };
  }
  const z = (s.avg - ref.expectancyPct) / (s.sd / Math.sqrt(s.n));
  if (z <= -2) return { verdict: "JAUH_DI_BAWAH", z, note: "Expectancy live jauh di bawah backtest (z ≤ −2). Tinjau kondisi pasar dan kepatuhan aturan." };
  if (z <= -1) return { verdict: "DI_BAWAH", z, note: "Expectancy live di bawah backtest (z ≤ −1); belum tentu bermakna, pantau terus." };
  if (z >= 2) return { verdict: "DI_ATAS", z, note: "Expectancy live di atas backtest (z ≥ 2)." };
  return { verdict: "SESUAI", z, note: "Expectancy live masih dalam rentang wajar terhadap backtest." };
}

/** Filter sinyal yang tanggalnya ≥ `since` (yyyy-mm-dd). */
export function sinceDate<T extends { signal_date: string }>(rows: T[], since: string | null): T[] {
  return since ? rows.filter((r) => r.signal_date >= since) : rows;
}

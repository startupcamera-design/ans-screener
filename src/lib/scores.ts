// Skor harian untuk disimpan (daily_scores). Fungsi murni: memakai metricsFromDb + percentileMap + scoreMetrics + isTopPick
// persis seperti yang dipakai UI dan backtest. Diuji di tests/scores.test.ts.
import { INDEX_TICKER } from "./config";
import { metricsFromDb } from "./metrics";
import { percentileMap, scoreMetrics } from "./scoring";
import { SCORE_VERSION, isTopPick, stDistance } from "./sop";

export type ScreenerRow = Record<string, any>;

export type DailyScoreRow = {
  ticker: string;
  date: string;
  score_version: string;
  total: number;
  raw_total: number;
  penalty_mult: number;
  rs: number | null;
  top_pick: boolean;
  sl_risk_pct: number | null;
  bars_in_trend: number | null;
  close: number;
  st_line: number | null;
  avg_value20: number | null;
  ihsg_trend: 1 | -1 | null;
};

const r = (v: number, n: number) => Math.round(v * 10 ** n) / 10 ** n;

/** Hitung skor semua saham pada tanggal data terbaru dari baris view screener_latest. Hanya yang lolos filter keras (eligible) dikembalikan. */
export function computeDailyScores(
  rows: ScreenerRow[],
  version: string = SCORE_VERSION
): { date: string | null; ihsgTrend: 1 | -1 | null; fresh: number; scores: DailyScoreRow[] } {
  const idx = rows.find((x) => x.ticker === INDEX_TICKER);
  const ihsgTrend = idx && idx.trend !== null && idx.trend !== undefined ? (Number(idx.trend) === 1 ? 1 : -1) : null;

  const data = rows.filter((x) => x.ticker !== INDEX_TICKER);
  const date = data.reduce<string | null>((mx, x) => (x.date && (!mx || x.date > mx) ? x.date : mx), null);
  if (!date) return { date: null, ihsgTrend, fresh: 0, scores: [] };

  const metrics = data.map((x) => metricsFromDb(x));
  // Persentil kekuatan relatif hanya di antara saham pada tanggal terbaru (sama dengan Screener)
  const rs = percentileMap(data.map((x, i) => ({ key: x.ticker, value: x.date === date ? metrics[i]?.ret60 ?? null : null })));

  const scores: DailyScoreRow[] = [];
  let fresh = 0;
  data.forEach((x, i) => {
    if (x.date !== date) return;
    fresh++;
    const m = metrics[i];
    if (!m) return;
    const rsVal = rs.get(x.ticker) ?? null;
    const res = scoreMetrics(m, rsVal);
    if (!res.eligible) return;
    const close = Number(x.close);
    const d = m.stLine !== null ? stDistance(close, m.stLine) : null;
    const top = isTopPick({
      volume: Number(x.volume), eligible: res.eligible, trend: m.trend, hasMetrics: true, stLine: m.stLine,
      score: res.total, slRiskPct: d ? d.riskPct : null, barsInTrend: m.barsInTrend,
    });
    scores.push({
      ticker: x.ticker,
      date,
      score_version: version,
      total: res.total,
      raw_total: res.rawTotal,
      penalty_mult: res.penaltyMultiplier,
      rs: rsVal === null ? null : r(rsVal, 5),
      top_pick: top,
      sl_risk_pct: d && d.riskPct !== null ? r(d.riskPct, 4) : null,
      bars_in_trend: m.barsInTrend,
      close,
      st_line: m.stLine,
      avg_value20: Number.isFinite(m.avgValue20) ? r(m.avgValue20, 2) : null,
      ihsg_trend: ihsgTrend,
    });
  });
  return { date, ihsgTrend, fresh, scores };
}

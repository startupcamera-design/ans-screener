// Ringkasan "Proses Malam": menghitung Top Pick dan posisi dekat SL setelah data baru masuk (fungsi murni, diuji).
// Langkah server tambahan (skor tersimpan, log sinyal, evaluasi hasil) ditambahkan di Fase 5/6.
import { INDEX_TICKER } from "./config";
import { metricsFromDb } from "./metrics";
import { percentileMap, scoreMetrics } from "./scoring";
import { isTopPick, stDistance } from "./sop";
import type { QualityFlag } from "./quality";
import { summarizeFlags } from "./quality";

export type ScreenerRow = Record<string, any>;

export type TopPick = { ticker: string; score: number };

/** Top Pick (aturan SOP champion) dari baris view screener_latest pada tanggal terbaru. Memakai skor yang sama dengan aplikasi. */
export function topPicksFromRows(rows: ScreenerRow[]): { date: string | null; picks: TopPick[] } {
  const data = rows.filter((r) => r.ticker !== INDEX_TICKER);
  const date = data.reduce<string | null>((mx, r) => (r.date && (!mx || r.date > mx) ? r.date : mx), null);
  const fresh = data.filter((r) => r.date === date);
  const withM = fresh.map((r) => ({ r, m: metricsFromDb(r) }));
  const rs = percentileMap(withM.map(({ r, m }) => ({ key: r.ticker, value: m ? m.ret60 : null })));
  const picks: TopPick[] = [];
  for (const { r, m } of withM) {
    if (!m) continue;
    const s = scoreMetrics(m, rs.get(r.ticker) ?? null);
    const d = m.stLine !== null ? stDistance(Number(r.close), m.stLine) : null;
    const ok = isTopPick({
      volume: Number(r.volume), eligible: s.eligible, trend: m.trend, hasMetrics: true, stLine: m.stLine,
      score: s.total, slRiskPct: d ? d.riskPct : null, barsInTrend: m.barsInTrend,
    });
    if (ok) picks.push({ ticker: r.ticker, score: s.total });
  }
  picks.sort((a, b) => b.score - a.score || (a.ticker < b.ticker ? -1 : 1));
  return { date, picks };
}

export type OpenPos = { ticker: string; sl_installed: number | null; buy_price: number };

/** Posisi terbuka yang close terakhirnya sudah di bawah atau dalam `nearPct`% di atas SL terpasang. */
export function positionsNearSl(
  positions: OpenPos[],
  closeByTicker: Map<string, number>,
  nearPct = 3
): { ticker: string; close: number; sl: number; distPct: number; hit: boolean }[] {
  const out: { ticker: string; close: number; sl: number; distPct: number; hit: boolean }[] = [];
  for (const p of positions) {
    const close = closeByTicker.get(p.ticker);
    if (close === undefined || p.sl_installed === null || p.sl_installed <= 0) continue;
    const distPct = ((close - p.sl_installed) / p.sl_installed) * 100;
    if (distPct <= nearPct) out.push({ ticker: p.ticker, close, sl: p.sl_installed, distPct, hit: close <= p.sl_installed });
  }
  return out.sort((a, b) => a.distPct - b.distPct);
}

export type NightSummary = { lines: string[]; level: "ok" | "warn" | "high" };

export function summarizeNight(input: {
  date: string | null;
  tickers: number;
  picks: TopPick[];
  flags: QualityFlag[];
  nearSl: { ticker: string; hit: boolean }[] | null; // null = tidak diketahui (belum login / gagal memuat)
}): NightSummary {
  const f = summarizeFlags(input.flags);
  const lines: string[] = [];
  lines.push(`Data terbaru: ${input.date ?? "–"} · ${input.tickers} ticker`);
  lines.push(
    input.picks.length
      ? `${input.picks.length} Top Pick: ${input.picks.slice(0, 8).map((p) => `${p.ticker.replace(".JK", "")} (${p.score})`).join(", ")}${input.picks.length > 8 ? " …" : ""}`
      : "Tidak ada Top Pick malam ini"
  );
  if (input.nearSl !== null) {
    const hit = input.nearSl.filter((p) => p.hit);
    lines.push(
      input.nearSl.length
        ? `${input.nearSl.length} posisi dekat/di bawah SL${hit.length ? ` (${hit.length} sudah di bawah: ${hit.map((p) => p.ticker.replace(".JK", "")).join(", ")})` : ""}`
        : "Tidak ada posisi dekat SL"
    );
  }
  lines.push(f.total ? `Kualitas data: ${f.high} tinggi · ${f.warn} peringatan · ${f.info} info` : "Kualitas data: tidak ada temuan");
  const level = f.high > 0 || (input.nearSl ?? []).some((p) => p.hit) ? "high" : f.warn > 0 ? "warn" : "ok";
  return { lines, level };
}

// Simulasi hasil SATU sinyal (forward test), memakai aturan SOP yang persis sama dengan backtest (sop.ts + variants.ts).
// Tanpa batas modal/slot: setiap sinyal dievaluasi sendiri-sendiri (perbandingan per transaksi). Fungsi murni, tanpa I/O.
// Dijaga tests/forward.test.ts: setiap transaksi backtest-sop direproduksi persis oleh simulateTrade.
import {
  allocationRp, entryLimitPrice, evaluateEod, initialSl, partialTpTriggered, tightSlAfterPartial,
} from "./sop";
import { CHAMPION, type VariantParams } from "./variants";

export const FEE_BUY = 0.0015;
export const FEE_SELL = 0.0025;
export const BASE_ALLOC_RP = 40_000_000; // Rp 1 miliar × 4% per slot (Skenario A)

export type FwdBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  trend: 1 | -1 | null; // arah Supertrend pada bar ini
  stLine: number | null; // garis Supertrend pada bar ini (bawah bila bullish, atas bila bearish)
};

export type FwdSignal = { close: number; stLine: number; ihsgBullish: boolean };

export type SimOptions = { feeBuy?: number; feeSell?: number; baseAllocRp?: number };

export type SkipReason = "GAP_UP" | "NO_TRADE" | "SL_AT_ENTRY" | "LOTS";

export type SimResult = {
  status: "WAITING" | "SKIPPED" | "OPEN" | "DONE";
  skippedReason: SkipReason | null;
  entryDate: string | null;
  entryPrice: number | null;
  lots: number | null;
  exitDate: string | null;
  exitPrice: number | null; // rata-rata harga jual (termasuk TP parsial), setelah biaya jual dikembalikan
  exitReason: string | null; // AUTO_SL_INTRADAY | BEARISH_FLIP | TIME_STOP
  pnlPct: number | null; // bersih setelah biaya; DONE saja
  partialTp: boolean;
  holdingBars: number;
  lastDate: string | null;
  lastClose: number | null;
  openPnlPct: number | null; // posisi masih terbuka: nilai pasar bersih terhadap modal beli
  pendingExit: string | null; // posisi terbuka: rencana jual di open bar berikutnya
  activeSl: number | null;
  mae: number | null; // % terburuk (low) terhadap harga beli selama memegang
  mfe: number | null; // % terbaik (high) terhadap harga beli selama memegang
  r5: number | null; // % close bar ke-5/10/20 sejak entry (entry = bar ke-1) terhadap harga beli, tanpa aturan keluar
  r10: number | null;
  r20: number | null;
};

const blank = (): SimResult => ({
  status: "WAITING", skippedReason: null, entryDate: null, entryPrice: null, lots: null, exitDate: null, exitPrice: null,
  exitReason: null, pnlPct: null, partialTp: false, holdingBars: 0, lastDate: null, lastClose: null, openPnlPct: null,
  pendingExit: null, activeSl: null, mae: null, mfe: null, r5: null, r10: null, r20: null,
});

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/**
 * Simulasikan satu sinyal Top Pick.
 *  sig   : close dan garis Supertrend pada HARI SINYAL (penilaian di close hari t), serta rezim IHSG hari itu
 *  prior : bar sampai dan termasuk hari sinyal (cukup 2 bar terakhir; untuk "Low 3 hari" setelah TP parsial)
 *  bars  : bar SETELAH hari sinyal, berurutan (bar pertama = hari entry: beli di open bila ≤ batas anti-FOMO)
 */
export function simulateTrade(
  sig: FwdSignal,
  prior: FwdBar[],
  bars: FwdBar[],
  p: VariantParams = CHAMPION.params,
  o: SimOptions = {}
): SimResult {
  const feeBuy = o.feeBuy ?? FEE_BUY;
  const feeSell = o.feeSell ?? FEE_SELL;
  const out = blank();
  if (bars.length === 0) return out; // belum ada bar entry

  // ---- Entri (bar pertama)
  const b0 = bars[0];
  const skip = (reason: SkipReason): SimResult => ({ ...out, status: "SKIPPED", skippedReason: reason, lastDate: b0.date, lastClose: b0.close });
  if (!(b0.volume > 0)) return skip("NO_TRADE");
  if (b0.open > entryLimitPrice(sig.close, p)) return skip("GAP_UP"); // anti-FOMO
  const exec = b0.open;
  const sl0 = initialSl(sig.stLine, exec, 0, p);
  if (exec <= sl0) return skip("SL_AT_ENTRY");
  const lots = Math.floor(allocationRp(o.baseAllocRp ?? BASE_ALLOC_RP, sig.ihsgBullish, p) / (exec * 100));
  if (lots < 1) return skip("LOTS");

  const totalBuyCost = lots * 100 * exec * (1 + feeBuy);
  const pos = {
    highestClose: exec, belowStStreak: 0, remainingLots: lots, realizedNet: 0, activeSl: sl0, partialTpDone: false, holdingBars: 0,
  };
  const all = [...prior, ...bars];
  const offset = prior.length;
  let pendingExit: string | null = null;
  let mae = 0;
  let mfe = 0;

  const res: SimResult = { ...out, entryDate: b0.date, entryPrice: exec, lots };
  for (const [h, key] of [[5, "r5"], [10, "r10"], [20, "r20"]] as const) {
    if (bars.length >= h) res[key] = r4((bars[h - 1].close / exec - 1) * 100);
  }

  const closeAll = (price: number, date: string, reason: string): SimResult => {
    const netSell = pos.remainingLots * 100 * price * (1 - feeSell);
    const totalNet = pos.realizedNet + netSell;
    return {
      ...res, status: "DONE", exitDate: date, exitReason: reason, exitPrice: r4(totalNet / (1 - feeSell) / (lots * 100)),
      pnlPct: r4(((totalNet - totalBuyCost) / totalBuyCost) * 100), partialTp: pos.partialTpDone, holdingBars: pos.holdingBars,
      lastDate: date, lastClose: price, mae: r4(mae), mfe: r4(mfe), activeSl: null, pendingExit: null,
    };
  };

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];

    // 1. Jual paksa dari sinyal EOD kemarin, di open (dibatalkan bila bar tidak ada/volume 0, sama dengan backtest)
    if (pendingExit) {
      if (bar.volume > 0) return closeAll(bar.open, bar.date, pendingExit);
      pendingExit = null;
    }

    pos.holdingBars += 1;
    if (bar.close > pos.highestClose) pos.highestClose = bar.close;
    mae = Math.min(mae, (bar.low / exec - 1) * 100);
    mfe = Math.max(mfe, (bar.high / exec - 1) * 100);

    // 3a. Auto-SL intraday
    if (bar.volume > 0 && bar.low <= pos.activeSl) return closeAll(Math.min(bar.open, pos.activeSl), bar.date, "AUTO_SL_INTRADAY");

    const prevClose = i === 0 ? sig.close : bars[i - 1].close;
    const dailyJumpPct = prevClose > 0 ? ((bar.close - prevClose) / prevClose) * 100 : 0;
    const floatingPct = ((bar.close - exec) / exec) * 100;

    // 3b. TP parsial 50%
    if (!pos.partialTpDone && pos.remainingLots >= 2 && partialTpTriggered(dailyJumpPct, floatingPct, p)) {
      const sellLots = Math.floor(pos.remainingLots / 2);
      pos.realizedNet += sellLots * 100 * bar.close * (1 - feeSell);
      pos.remainingLots -= sellLots;
      pos.partialTpDone = true;
      let low3 = Infinity;
      for (let k = Math.max(0, offset + i - 2); k <= offset + i; k++) low3 = Math.min(low3, all[k].low);
      const tight = tightSlAfterPartial(low3);
      if (tight > pos.activeSl) pos.activeSl = tight;
    }

    // 3c. Evaluasi EOD: sinyal keluar besok + geser SL
    const eod = evaluateEod(
      { buyPrice: exec, activeSl: pos.activeSl, holdingBars: pos.holdingBars, belowStStreak: pos.belowStStreak, highestClose: pos.highestClose },
      { close: bar.close, trend: bar.trend, stLine: bar.stLine, atrPct: null },
      p
    );
    pos.belowStStreak = eod.belowStStreak;
    if (eod.exit) pendingExit = eod.exit;
    else pos.activeSl = eod.newActiveSl;
  }

  // Masih terbuka
  const last = bars[bars.length - 1];
  const mtm = pos.realizedNet + pos.remainingLots * 100 * last.close * (1 - feeSell);
  return {
    ...res, status: "OPEN", partialTp: pos.partialTpDone, holdingBars: pos.holdingBars, lastDate: last.date, lastClose: last.close,
    openPnlPct: r4(((mtm - totalBuyCost) / totalBuyCost) * 100), pendingExit, activeSl: pos.activeSl, mae: r4(mae), mfe: r4(mfe),
  };
}

/** Baris tabel signal_outcomes dari hasil simulasi. */
export function outcomeRow(
  sig: { ticker: string; signalDate: string; scoreVersion: string; score: number; close: number },
  variantId: string,
  ruleVersion: string,
  r: SimResult
) {
  return {
    ticker: sig.ticker, signal_date: sig.signalDate, score_version: sig.scoreVersion, variant_id: variantId, rule_version: ruleVersion,
    status: r.status, skipped_reason: r.skippedReason, entry_date: r.entryDate, entry_price: r.entryPrice, lots: r.lots,
    exit_date: r.exitDate, exit_price: r.exitPrice, exit_reason: r.exitReason, pnl_pct: r.pnlPct, partial_tp: r.partialTp,
    holding_bars: r.holdingBars, last_date: r.lastDate, last_close: r.lastClose, open_pnl_pct: r.openPnlPct,
    pending_exit: r.pendingExit, active_sl: r.activeSl, mae: r.mae, mfe: r.mfe, r5: r.r5, r10: r.r10, r20: r.r20,
    signal_score: sig.score, signal_close: sig.close, evaluated_at: new Date().toISOString(),
  };
}

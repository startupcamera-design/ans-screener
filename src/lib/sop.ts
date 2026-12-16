// SOP ANS Screener: SATU-SATUNYA sumber aturan entry/exit/ukuran posisi (fungsi murni, tanpa I/O).
// Dipakai oleh: scripts/backtest-sop.ts, src/lib/portfolio-advisor.ts (re-export), dan komponen UI.
// Parameter ada di src/lib/variants.ts (champion = SL-7). Detail aturan: docs/CORE.md.
import { CHAMPION, type ExitMode, type VariantParams } from "./variants";

export const SCORE_VERSION = "v1";
export const RULE_VERSION = "SOP-A-SL7-v1";

/* ---------------- fraksi harga BEI ---------------- */

/** Aturan fraksi harga saham reguler BEI */
export function getIdxTick(price: number): number {
  if (price < 200) return 1;
  if (price < 500) return 2;
  if (price < 2000) return 5;
  if (price < 5000) return 10;
  return 25;
}

/** Bulatkan ke fraksi BEI sah terdekat ke bawah; subtractTicks = mundur N tick (sadar batas fraksi). Dipakai UI. */
export function floorToIdxTick(price: number, subtractTicks = 0): number {
  if (price <= 0) return 0;
  let p = price;
  for (let i = 0; i <= subtractTicks; i++) {
    const tick = getIdxTick(p);
    if (i === 0) {
      p = Math.floor(p / tick) * tick;
    } else {
      const prevTick = getIdxTick(p - 1);
      p = p - prevTick;
    }
  }
  return Math.max(1, p);
}

/** Bulatkan ke fraksi BEI sah terdekat ke atas */
export function ceilToIdxTick(price: number): number {
  if (price <= 0) return 0;
  const tick = getIdxTick(price);
  return Math.ceil(price / tick) * tick;
}

/**
- Versi pembulatan yang dipakai backtest (hasil acuan di docs/CORE.md dihitung dengan ini).
- Beda dengan floorToIdxTick hanya saat mundur ≥ 1 tick melewati batas fraksi (mis. 200 − 1 tick:
- di sini 198, di BEI sebenarnya 199). Pada extraTicks = 0 keduanya identik.
- TODO (Fase 8, tugas 8.3): uji dampak memakai versi BEI-benar di backtest lewat Gerbang Adopsi.
 */
export function floorToIdxTickBt(price: number, extraTicks = 0): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const tick = getIdxTick(price);
  const base = Math.floor(price / tick) * tick;
  return Math.max(tick, base - extraTicks * tick);
}

/* ---------------- parameter champion untuk UI ---------------- */

const C = CHAMPION.params;

/** Patokan resmi (Skenario A + SL-7), diturunkan dari varian champion. Dipakai UI. */
export const SOP_BENCHMARK_CONFIG = {
  strategyName: "SOP ANS Screener · Skenario A + SL-7 (2-Day Flip Confirm)",
  periodLabel: "2025-06-13 s/d 2026-11-23 (352 hari bursa)",
  initialCapitalRp: 1_000_000_000,
  maxPositions: C.alloc.slots,
  allocBullishRp: (1_000_000_000 * C.alloc.perSlotPct) / 100,
  allocBearishRp: (1_000_000_000 * C.alloc.perSlotPct * C.alloc.bearishFactor) / 100,
  minEntryScore: C.entry.minScore,
  maxInitialSlRiskPct: -C.entry.maxStDistPct,
  idealTrendAgeRange: [C.entry.ageMin, C.entry.ageMax] as const,
  antiFomoMaxGapPct: C.entry.maxGapUpPct,
  hardStopLossPct: -C.exit.hardSlPct,
  breakevenLockTriggerPct: C.exit.beTriggerPct ?? 0,
  breakevenLockTargetPct: C.exit.beLockPct,
  bearishFlipConfirmDays: C.exit.flipConfirmDays,
  bearishFlipImmediateLossPct: C.exit.flipImmediateLossPct,
  partialTpDailyJumpPct: C.exit.tpDailyPct,
  partialTpFloatingPct: C.exit.tpTotalPct,
  timeStopBars: C.exit.timeStopBars,
  timeStopMinProfitPct: C.exit.timeStopMinPct,
  backtestMetrics: {
    cagrPct: 25.94,
    totalReturnPct: 39.29,
    maxDrawdownPct: -7.9,
    winRatePct: 37.38,
    profitFactor: 1.81,
    expectancyPct: 3.0,
    avgWinPct: 17.52,
    avgLossPct: -5.66,
  },
} as const;

/** Harga Hard Auto-SL awal (−8% dari harga beli, dibulatkan ke fraksi BEI) */
export function calcHardSlPrice(buyPrice: number): number {
  return floorToIdxTick(buyPrice * (1 + SOP_BENCHMARK_CONFIG.hardStopLossPct / 100), 0);
}

/** Harga Breakeven Lock (harga beli + 0,5%, dibulatkan ke atas) */
export function calcBreakevenLockPrice(buyPrice: number): number {
  return ceilToIdxTick(buyPrice * (1 + SOP_BENCHMARK_CONFIG.breakevenLockTargetPct / 100));
}

/* ---------------- ENTRY ---------------- */

/** Jarak close → garis Supertrend (filter entry). slTick = garis ST dibulatkan 1 tick ke bawah. */
export function stDistance(close: number, stLine: number): { slTick: number; riskPct: number | null } {
  const slTick = floorToIdxTickBt(stLine, 1);
  return { slTick, riskPct: close > 0 ? ((slTick - close) / close) * 100 : null };
}

export type TopPickInput = {
  volume: number;
  eligible: boolean; // lolos filter likuiditas/trend dari scoreMetrics
  trend: 1 | -1 | null;
  hasMetrics: boolean;
  stLine: number | null;
  score: number | null;
  slRiskPct: number | null; // hasil stDistance().riskPct
  barsInTrend: number | null;
  close?: number; // untuk filter harga minimal (varian dengan entry.minPrice > 0)
};

/** Syarat Top Pick (entry SOP): skor, bullish, usia tren, jarak ST. Cek "sudah punya posisi" dilakukan pemanggil. */
export function isTopPick(c: TopPickInput, p: VariantParams = C): boolean {
  if (c.volume <= 0 || !c.eligible || c.trend !== 1 || !c.hasMetrics || c.stLine === null) return false;
  if ((c.score ?? 0) < p.entry.minScore) return false;
  if (c.slRiskPct === null || c.slRiskPct < -p.entry.maxStDistPct) return false;
  if (p.entry.minPrice > 0 && c.close !== undefined && c.close < p.entry.minPrice) return false;
  const age = c.barsInTrend ?? 0;
  if (age < p.entry.ageMin || age > p.entry.ageMax) return false;
  return true;
}

/** Batas harga beli maksimal (anti-FOMO): close kemarin × (1 + 1,5%), dibulatkan ke bawah ke fraksi BEI */
export function entryLimitPrice(close: number, p: VariantParams = C): number {
  return floorToIdxTickBt(close * ((100 + p.entry.maxGapUpPct) / 100), 0);
}

/** Ukuran posisi per slot (Rp): penuh saat IHSG bullish, dipangkas saat bearish */
export function allocationRp(baseAllocRp: number, ihsgBullish: boolean, p: VariantParams = C): number {
  return ihsgBullish ? baseAllocRp : baseAllocRp * p.alloc.bearishFactor;
}

/** SL awal sesaat setelah order beli match (refPrice = harga beli) */
export function initialSl(stLine: number, refPrice: number, atrVal = 0, p: VariantParams = C): number {
  const x = p.exit;
  switch (x.mode) {
    case "buf1":
    case "buf15": {
      const raw = floorToIdxTickBt(stLine * ((100 - x.stBufferPct) / 100), 1);
      const floorCap = floorToIdxTickBt(refPrice * ((100 - (x.stMaxRiskPct ?? 100)) / 100), 0);
      return Math.max(raw, floorCap);
    }
    case "atr_chandelier": {
      const hardFloor = refPrice * ((100 - x.hardSlPct) / 100);
      const atrStop = atrVal > 0 ? refPrice - x.atrInitMult * atrVal : hardFloor;
      return floorToIdxTickBt(Math.max(atrStop, hardFloor), 0);
    }
    case "eod_hybrid":
    case "early_be6":
    case "ratchet_lock":
    case "two_day_flip":
      return floorToIdxTickBt(refPrice * ((100 - x.hardSlPct) / 100), 0);
    default:
      return floorToIdxTickBt(stLine, 1);
  }
}

export type EntryPlan = {
  maxBuyPrice: number; // limit order beli
  hardSlAtMaxBuy: number; // SL keras bila terbeli di harga limit
  allocRp: number;
  lotsAtMaxBuy: number;
  stDistancePct: number | null; // jarak ke garis ST (filter entry)
};

/** Rencana entry ringkas untuk satu kandidat (dipakai kartu rencana beli). */
export function buildEntryPlan(
  input: { close: number; stLine: number; ihsgBullish: boolean; baseAllocRp: number },
  p: VariantParams = C
): EntryPlan {
  const maxBuyPrice = entryLimitPrice(input.close, p);
  const allocRp = allocationRp(input.baseAllocRp, input.ihsgBullish, p);
  const lots = maxBuyPrice > 0 ? Math.floor(allocRp / (maxBuyPrice * 100)) : 0;
  return {
    maxBuyPrice,
    hardSlAtMaxBuy: initialSl(input.stLine, maxBuyPrice, 0, p),
    allocRp,
    lotsAtMaxBuy: lots,
    stDistancePct: stDistance(input.close, input.stLine).riskPct,
  };
}

/* ---------------- EXIT ---------------- */

export type PositionState = {
  buyPrice: number;
  activeSl: number;
  holdingBars: number; // sudah termasuk hari ini
  belowStStreak: number; // streak SEBELUM evaluasi hari ini
  highestClose: number; // sudah termasuk hari ini
};

export type EodBar = { close: number; trend: 1 | -1 | null; stLine: number | null; atrPct: number | null };

export type EodDecision = {
  belowStStreak: number; // streak baru
  exit: "BEARISH_FLIP" | "TIME_STOP" | null; // jual besok pagi di open
  newActiveSl: number; // SL aktif setelah evaluasi (tidak pernah turun)
  floatingPct: number;
};

const HYBRID_MODES: ReadonlySet<ExitMode> = new Set<ExitMode>(["eod_hybrid", "two_day_flip", "early_be6"]);
const ST_TRAIL_MODES: ReadonlySet<ExitMode> = new Set<ExitMode>(["baseline", "buf1", "buf15"]);

/** Evaluasi akhir hari (EOD) untuk satu posisi terbuka: sinyal keluar besok + geser SL. */
export function evaluateEod(pos: PositionState, bar: EodBar, p: VariantParams = C): EodDecision {
  const x = p.exit;
  const floatingPct = ((bar.close - pos.buyPrice) / pos.buyPrice) * 100;

  const rawBearishFlip = bar.trend === -1 || (bar.stLine !== null && bar.close < bar.stLine);
  const belowStStreak = rawBearishFlip ? pos.belowStStreak + 1 : 0;

  const isBearishFlip =
    x.flipConfirmDays >= 2 ? belowStStreak >= 2 || (rawBearishFlip && floatingPct <= x.flipImmediateLossPct) : rawBearishFlip;
  const isTimeStop = pos.holdingBars >= x.timeStopBars && floatingPct < x.timeStopMinPct;

  if (isBearishFlip) return { belowStStreak, exit: "BEARISH_FLIP", newActiveSl: pos.activeSl, floatingPct };
  if (isTimeStop) return { belowStStreak, exit: "TIME_STOP", newActiveSl: pos.activeSl, floatingPct };

  let candidateSl = pos.activeSl;
  if (bar.stLine !== null) {
    if (ST_TRAIL_MODES.has(x.mode)) {
      candidateSl = initialSl(bar.stLine, pos.buyPrice, 0, p);
    } else if (HYBRID_MODES.has(x.mode)) {
      if (x.beTriggerPct !== null && floatingPct >= x.beTriggerPct) {
        candidateSl = Math.max(candidateSl, floorToIdxTickBt(pos.buyPrice * ((100 + x.beLockPct) / 100), 0));
      }
    } else if (x.mode === "ratchet_lock") {
      const step = x.ratchet.find((r) => floatingPct >= r.atPct);
      if (step) candidateSl = Math.max(candidateSl, floorToIdxTickBt(pos.buyPrice * ((100 + step.lockPct) / 100), 0));
    } else if (x.mode === "atr_chandelier") {
      const curAtr = bar.atrPct !== null ? (bar.atrPct / 100) * bar.close : 0;
      if (curAtr > 0) {
        candidateSl = Math.max(candidateSl, floorToIdxTickBt(pos.highestClose - x.atrTrailMult * curAtr, 0));
      }
    }
  }
  return {
    belowStStreak,
    exit: null,
    newActiveSl: candidateSl > pos.activeSl ? candidateSl : pos.activeSl,
    floatingPct,
  };
}

/** Pemicu TP parsial 50%: lonjakan harian ≥ 12% atau floating profit ≥ 15% */
export function partialTpTriggered(dailyJumpPct: number, floatingPct: number, p: VariantParams = C): boolean {
  return dailyJumpPct >= p.exit.tpDailyPct || floatingPct >= p.exit.tpTotalPct;
}

/** Cek apakah tahap TP bertingkat berikutnya terpicu berdasarkan floating profit (%) */
export function nextTpTierTriggered(
  tpStage: number,
  floatingPct: number,
  p: VariantParams = C
): { tierIndex: number; sellRemainingPct: number; tightenSlLow3: boolean } | null {
  const tier = p.exit.tpTiers[tpStage];
  if (!tier) return null;
  if (floatingPct >= tier.atPct) {
    return {
      tierIndex: tpStage,
      sellRemainingPct: tier.sellRemainingPct,
      tightenSlLow3: tier.tightenSlLow3 ?? false,
    };
  }
  return null;
}

/** SL sisa lot setelah TP parsial: 1 tick di bawah low 3 hari terakhir */
export function tightSlAfterPartial(low3: number): number {
  return floorToIdxTickBt(low3, 1);
}
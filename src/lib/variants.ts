// Registry varian aturan SOP (satu-satunya tempat parameter aturan entry/exit/alokasi).
// Dipakai oleh: scripts/backtest-sop.ts, src/lib/sop.ts, dan (Fase 6/6B) forward test + halaman /lab.
// Perilaku mode SL berasal dari scripts/backtest-sop.ts versi Fase 0 dan DIJAGA oleh tests/golden.test.ts.
// Menambah varian baru = menambah entri di bawah (role CHALLENGER), bukan menyalin konstanta ke tempat lain.

export type ExitMode =
  | "baseline"
  | "buf1"
  | "buf15"
  | "eod_hybrid"
  | "atr_chandelier"
  | "early_be6"
  | "ratchet_lock"
  | "two_day_flip";

export type VariantRole = "CHAMPION" | "CHALLENGER" | "ARCHIVE";

export type TpTier = {
  atPct: number;
  sellRemainingPct: number;
  tightenSlLow3?: boolean;
};

export type VariantParams = {
  entry: {
    minScore: number; // skor minimal
    maxStDistPct: number; // jarak maks close → garis Supertrend (%), filter entry (BUKAN stop-loss)
    ageMin: number; // usia tren minimal (bar)
    ageMax: number; // usia tren maksimal (bar)
    maxGapUpPct: number; // anti-FOMO: batal bila open > close kemarin × (1 + x%)
    minPrice: number; // harga close minimal (Rp); 0 = tanpa batas. Menyaring saham "gocap" yang sering tak bergerak
  };
  exit: {
    mode: ExitMode;
    hardSlPct: number; // SL keras awal dari harga beli (%): mode hybrid & batas chandelier
    stBufferPct: number; // mode baseline/buf: buffer di bawah garis ST (%)
    stMaxRiskPct: number | null; // mode buf: batas risiko dari harga acuan (%); null = tanpa batas
    beTriggerPct: number | null; // breakeven lock aktif bila profit ≥ x% (mode hybrid)
    beLockPct: number; // SL dikunci di harga beli + x%
    ratchet: { atPct: number; lockPct: number }[]; // mode ratchet_lock (urut menurun)
    atrInitMult: number; // mode chandelier: SL awal = harga − mult × ATR
    atrTrailMult: number; // mode chandelier: trailing = highestClose − mult × ATR
    flipConfirmDays: 1 | 2; // jumlah hari close < ST untuk exit
    flipImmediateLossPct: number; // bila confirm 2 hari: exit langsung bila rugi ≤ x% (negatif)
    tpDailyPct: number; // TP parsial: lonjakan harian ≥ x%
    tpTotalPct: number; // TP parsial: floating profit ≥ x%
    tpTiers: TpTier[]; // TP bertingkat opsional; kosong = pakai aturan TP parsial tunggal lama
    timeStopBars: number;
    timeStopMinPct: number; // time-stop bila profit < x%
  };
  alloc: {
    slots: number;
    perSlotPct: number; // % modal per slot saat IHSG bullish
    bearishFactor: number; // pengali ukuran beli saat IHSG bearish
  };
};

export type Variant = {
  id: string;
  label: string;
  role: VariantRole;
  notes: string;
  params: VariantParams;
};

const ENTRY: VariantParams["entry"] = { minScore: 86, maxStDistPct: 8, ageMin: 5, ageMax: 40, maxGapUpPct: 1.5, minPrice: 0 };
const ALLOC: VariantParams["alloc"] = { slots: 25, perSlotPct: 4, bearishFactor: 0.5 };
const EXIT_BASE: VariantParams["exit"] = {
  mode: "baseline",
  hardSlPct: 8,
  stBufferPct: 0,
  stMaxRiskPct: null,
  beTriggerPct: null,
  beLockPct: 0.5,
  ratchet: [],
  atrInitMult: 2.5,
  atrTrailMult: 3.0,
  flipConfirmDays: 1,
  flipImmediateLossPct: -5,
  tpDailyPct: 12,
  tpTotalPct: 15,
  tpTiers: [],
  timeStopBars: 20,
  timeStopMinPct: 4,
};

function variant(
  id: string,
  label: string,
  role: VariantRole,
  notes: string,
  exit: Partial<VariantParams["exit"]>,
  over: { entry?: Partial<VariantParams["entry"]>; alloc?: Partial<VariantParams["alloc"]> } = {}
): Variant {
  return {
    id,
    label,
    role,
    notes,
    params: {
      entry: { ...ENTRY, ...over.entry },
      exit: { ...EXIT_BASE, ...exit },
      alloc: { ...ALLOC, ...over.alloc },
    },
  };
}

// Aturan SL-7 (champion) — dipakai ulang oleh challenger agar hanya SATU hal yang berbeda
const SL7_EXIT: Partial<VariantParams["exit"]> = { mode: "two_day_flip", beTriggerPct: 8, flipConfirmDays: 2 };

export const VARIANTS: Variant[] = [
  variant("sl0_baseline", "SL-0: Baseline (Supertrend - 1 tick)", "ARCHIVE", "SL mengikuti garis ST", { mode: "baseline" }),
  variant("sl1_buf1", "SL-1: Buffer ST -1.0% (Max Risk ~8.5%)", "ARCHIVE", "", {
    mode: "buf1",
    stBufferPct: 1.0,
    stMaxRiskPct: 8.5,
  }),
  variant("sl2_buf15", "SL-2: Buffer ST -1.5% (Max Risk ~9.0%)", "ARCHIVE", "", {
    mode: "buf15",
    stBufferPct: 1.5,
    stMaxRiskPct: 9.0,
  }),
  variant("sl3_eod_hybrid", "SL-3: Hybrid (Hard -8% + BE +10% + EOD Flip)", "ARCHIVE", "Dugaan awal SOP; ternyata bukan aturan final", {
    mode: "eod_hybrid",
    beTriggerPct: 10,
  }),
  variant("sl4_atr_chandelier", "SL-4: Chandelier ATR (2.5x Entry / 3.0x High)", "ARCHIVE", "", { mode: "atr_chandelier" }),
  variant("sl5_early_be6", "SL-5: Hybrid + Early Breakeven (+6%)", "ARCHIVE", "", { mode: "early_be6", beTriggerPct: 6 }),
  variant("sl6_ratchet_lock", "SL-6: Hybrid + Ratchet Lock (+6%/+12%/+20%)", "ARCHIVE", "", {
    mode: "ratchet_lock",
    ratchet: [
      { atPct: 20, lockPct: 12 },
      { atPct: 12, lockPct: 6 },
      { atPct: 6, lockPct: 0.5 },
    ],
  }),
  variant("sl7_two_day_flip", "SL-7: Hybrid + 2-Day Bearish Flip Confirm", "CHAMPION", "SOP final Skenario A (docs/CORE.md)", {
    ...SL7_EXIT,
  }),
  // ---- Challenger (Fase 6B): tiap varian hanya mengubah SATU hal dari champion. Maks 4 agar peluang "pemenang kebetulan" kecil.
  variant("c1_minprice100", "C1: SL-7 + harga minimal Rp 100", "CHALLENGER", "Menyaring saham gocap (median −0,40% = sinyal tak bergerak)", SL7_EXIT, {
    entry: { minPrice: 100 },
  }),
  variant("c2_flatalloc", "C2: SL-7 + alokasi 100% juga saat IHSG bearish", "CHALLENGER", "Top Pick tampak sama bagusnya di dua rezim", SL7_EXIT, {
    alloc: { bearishFactor: 1 },
  }),
  variant("c3_wideage", "C3: SL-7 + usia tren 3–60 bar", "CHALLENGER", "Sensitivitas terhadap batas usia tren", SL7_EXIT, {
    entry: { ageMin: 3, ageMax: 60 },
  }),
  variant(
    "c4_tiered_tp_5_10",
    "C4: SL-7 + TP Bertingkat (+5% jual 25%, +10% jual 50% sisa)",
    "CHALLENGER",
    "SL-7 dengan TP bertahap +5% (25% posisi) dan +10% (50% sisa), lanjut 2-day bearish flip",
    {
      ...SL7_EXIT,
      tpTiers: [
        { atPct: 5, sellRemainingPct: 25, tightenSlLow3: false },
        { atPct: 10, sellRemainingPct: 50, tightenSlLow3: false },
      ],
    }
  ),
];

export const CHAMPION: Variant = VARIANTS.find((v) => v.role === "CHAMPION")!;

export function getVariant(id: string): Variant | undefined {
  return VARIANTS.find((v) => v.id === id);
}

/** Cari varian berdasarkan nama mode (untuk opsi --sl-mode lama di CLI backtest). */
export function variantByMode(mode: string): Variant | undefined {
  return VARIANTS.find((v) => v.params.exit.mode === mode);
}
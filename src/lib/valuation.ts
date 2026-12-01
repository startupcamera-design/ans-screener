// Logika murni untuk pantauan nilai wajar (tanpa React/DB, diuji di tests/valuation.test.ts).
//
// Lima level harga (urut naik): sangat under < under < wajar < over < sangat over.
// Harga sekarang jatuh ke salah satu dari 6 zona, dibaca dari level yang baru dilewati:
//   0  harga <= sangat under        -> "Sangat under value"
//   1  sangat under < harga <= under -> "Under value"
//   2  under < harga <= wajar        -> "Di bawah nilai wajar"
//   3  wajar < harga <= over         -> "Di atas nilai wajar"
//   4  over  < harga <= sangat over  -> "Over value"
//   5  harga > sangat over           -> "Sangat over value"

export type LevelKey = "veryUnder" | "under" | "fair" | "over" | "veryOver";
export type Levels = Record<LevelKey, number>;

export const LEVEL_KEYS: LevelKey[] = ["veryUnder", "under", "fair", "over", "veryOver"];
export const LEVEL_LABEL: Record<LevelKey, string> = {
  veryUnder: "Sangat under value",
  under: "Under value",
  fair: "Nilai wajar",
  over: "Over value",
  veryOver: "Sangat over value",
};
export const DB_COL: Record<LevelKey, string> = {
  veryUnder: "v_very_under",
  under: "v_under",
  fair: "v_fair",
  over: "v_over",
  veryOver: "v_very_over",
};

export const STALE_DAYS = 120; // nilai wajar lebih tua dari ini ditandai "perlu ditinjau"

// Kelas Tailwind ditulis utuh agar ikut terbaca oleh pemindai Tailwind.
export const ZONES = [
  { label: "Sangat under value", badge: "bg-emerald-700 text-white", dot: "bg-emerald-700", ring: "border-emerald-300", hex: "#15803d" },
  { label: "Under value", badge: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500", ring: "border-emerald-200", hex: "#22c55e" },
  { label: "Di bawah nilai wajar", badge: "bg-lime-100 text-lime-800", dot: "bg-lime-500", ring: "border-lime-200", hex: "#84cc16" },
  { label: "Di atas nilai wajar", badge: "bg-yellow-100 text-yellow-800", dot: "bg-yellow-400", ring: "border-yellow-200", hex: "#eab308" },
  { label: "Over value", badge: "bg-orange-100 text-orange-800", dot: "bg-orange-500", ring: "border-orange-200", hex: "#f97316" },
  { label: "Sangat over value", badge: "bg-red-100 text-red-700", dot: "bg-red-600", ring: "border-red-200", hex: "#dc2626" },
] as const;

// warna garis level di grafik / penanda
export const LEVEL_HEX: Record<LevelKey, string> = {
  veryUnder: "#15803d",
  under: "#22c55e",
  fair: "#2563eb",
  over: "#f97316",
  veryOver: "#dc2626",
};

// fraksi harga BEI
export const tickOf = (p: number) => (p < 200 ? 1 : p < 500 ? 2 : p < 2000 ? 5 : p < 5000 ? 10 : 25);
export const roundTick = (p: number) => {
  const t = tickOf(p);
  return Math.max(t, Math.round(p / t) * t);
};

// "1.250", "1250,5", "Rp 1.250" -> angka; kosong/tidak valid -> null
export function parsePrice(s: string): number | null {
  const t = String(s ?? "").replace(/rp/gi, "").replace(/\s/g, "");
  if (t === "") return null;
  const v = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function validateLevels(l: Partial<Record<LevelKey, number | null>>): string | null {
  for (const k of LEVEL_KEYS) {
    const v = l[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return `${LEVEL_LABEL[k]} harus berupa angka lebih dari 0`;
  }
  for (let i = 1; i < LEVEL_KEYS.length; i++) {
    const a = LEVEL_KEYS[i - 1], b = LEVEL_KEYS[i];
    if (!((l[a] as number) < (l[b] as number))) {
      return `${LEVEL_LABEL[a]} (${l[a]}) harus lebih kecil dari ${LEVEL_LABEL[b]} (${l[b]})`;
    }
  }
  return null;
}

export function zoneOf(p: number, l: Levels): 0 | 1 | 2 | 3 | 4 | 5 {
  if (p <= l.veryUnder) return 0;
  if (p <= l.under) return 1;
  if (p <= l.fair) return 2;
  if (p <= l.over) return 3;
  if (p <= l.veryOver) return 4;
  return 5;
}

export type Neighbor = { key: LevelKey; label: string; price: number; pct: number }; // pct = harga / level - 1

export type Position = {
  zone: 0 | 1 | 2 | 3 | 4 | 5;
  label: string;
  below: Neighbor | null; // level terdekat di bawah harga
  above: Neighbor | null; // level terdekat di atas (atau tepat di) harga
  vsFair: number; // harga / wajar - 1 (negatif = di bawah wajar)
  mos: number; // margin of safety = 1 - harga / wajar (positif = diskon)
  toFair: number; // potensi ke nilai wajar = wajar / harga - 1
  text: string;
  x: number; // posisi 0..100 di bar (level jatuh di 10/30/50/70/90)
};

const nf1 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const fmtPct = (v: number) => `${nf1.format(Math.abs(v) * 100)}%`;
export const fmtSignedPct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmtPct(v)}`;
const nf0 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
export const fmtPrice = (v: number) => nf0.format(v);

export function barX(p: number, l: Levels): number {
  const pts = LEVEL_KEYS.map((k) => l[k]);
  if (p <= pts[0]) return Math.max(1, 10 - ((pts[0] - p) / pts[0]) * 40);
  if (p >= pts[4]) return Math.min(99, 90 + ((p - pts[4]) / pts[4]) * 40);
  for (let i = 1; i < 5; i++) {
    if (p <= pts[i]) return 10 + (i - 1) * 20 + ((p - pts[i - 1]) / (pts[i] - pts[i - 1])) * 20;
  }
  return 99;
}

export function describe(p: number, l: Levels): Position {
  const zone = zoneOf(p, l);
  const nb = (k: LevelKey): Neighbor => ({ key: k, label: LEVEL_LABEL[k], price: l[k], pct: p / l[k] - 1 });
  let above: Neighbor | null = null;
  let below: Neighbor | null = null;
  for (const k of LEVEL_KEYS) {
    if (l[k] >= p) { above = nb(k); break; }
  }
  for (const k of [...LEVEL_KEYS].reverse()) {
    if (l[k] < p) { below = nb(k); break; }
  }
  const lc = (s: string) => s.toLowerCase();
  const parts: string[] = [];
  if (above) parts.push(`${fmtPct(above.pct)} di bawah ${lc(above.label)}`);
  if (below) parts.push(`${fmtPct(below.pct)} di atas ${lc(below.label)}`);
  return {
    zone,
    label: ZONES[zone].label,
    below,
    above,
    vsFair: p / l.fair - 1,
    mos: 1 - p / l.fair,
    toFair: l.fair / p - 1,
    text: parts.join(" · "),
    x: barX(p, l),
  };
}

export function daysSince(date: string, now: Date = new Date()): number {
  const d = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
  const n = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.floor((n - d) / 86400000);
}

// Deteksi masalah kualitas data harian (fungsi murni, diuji di tests/quality.test.ts).
// Dipakai halaman unggah (pemeriksaan sebelum menyimpan) dan /api/quality (validasi flag sebelum disimpan).
import { normalizeTicker, type PriceRow } from "./csv";
import { getIdxTick } from "./sop";

export const FLAG_TYPES = ["GAP_HARI", "AKHIR_PEKAN", "DATA_LAMA", "LONJAKAN", "SPLIT_DICURIGAI", "TICKER_HILANG"] as const;
export type QualityFlagType = (typeof FLAG_TYPES)[number];
export type Severity = "info" | "warn" | "high";

export type QualityFlag = {
  ticker: string | null; // null = masalah tingkat file/tanggal
  date: string; // yyyy-mm-dd
  type: QualityFlagType;
  severity: Severity;
  message: string;
  detail: Record<string, string | number>;
};

const SEV_RANK: Record<Severity, number> = { high: 3, warn: 2, info: 1 };

/* ---------------- tanggal ---------------- */

const dayMs = 86_400_000;
const toUtc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));

export function isWeekend(date: string): boolean {
  const dow = new Date(toUtc(date)).getUTCDay();
  return dow === 0 || dow === 6;
}

/** Jumlah hari kerja (Sen–Jum) yang TERLEWAT di antara dua tanggal. 0 = berurutan (Jum → Sen juga 0). Libur bursa tidak diketahui. */
export function weekdayGap(prev: string, next: string): number {
  const a = toUtc(prev);
  const b = toUtc(next);
  if (!(b > a)) return 0;
  let missing = 0;
  for (let t = a + dayMs; t < b; t += dayMs) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) missing++;
  }
  return missing;
}

/** Periksa tanggal pada unggahan terhadap tanggal terakhir di database. */
export function checkDates(uploadDates: string[], lastDbDate: string | null): QualityFlag[] {
  const flags: QualityFlag[] = [];
  const dates = [...new Set(uploadDates)].sort();
  if (dates.length === 0) return flags;

  for (const d of dates) {
    if (isWeekend(d)) {
      flags.push({
        ticker: null, date: d, type: "AKHIR_PEKAN", severity: "warn",
        message: `${d} jatuh pada akhir pekan (bursa tutup). Periksa format tanggal di file.`, detail: {},
      });
    }
  }
  if (lastDbDate && dates[dates.length - 1] <= lastDbDate) {
    flags.push({
      ticker: null, date: dates[dates.length - 1], type: "DATA_LAMA", severity: "info",
      message: `Semua tanggal di file ≤ tanggal terakhir di database (${lastDbDate}): data akan menimpa (upsert).`,
      detail: { lastDbDate },
    });
  }
  const chain = lastDbDate && lastDbDate < dates[0] ? [lastDbDate, ...dates] : dates;
  for (let i = 1; i < chain.length; i++) {
    const missing = weekdayGap(chain[i - 1], chain[i]);
    if (missing >= 1) {
      flags.push({
        ticker: null, date: chain[i], type: "GAP_HARI", severity: missing >= 3 ? "warn" : "info",
        message: `${missing} hari kerja terlewat antara ${chain[i - 1]} dan ${chain[i]} (abaikan bila itu libur bursa).`,
        detail: { from: chain[i - 1], to: chain[i], missing },
      });
    }
  }
  return flags;
}

/* ---------------- cakupan ticker ---------------- */

/** Bandingkan jumlah ticker per tanggal; turun tajam = file tidak lengkap. prev = hari terakhir di database (opsional). */
export function checkCoverage(
  counts: { date: string; n: number }[],
  prev: { date: string; n: number } | null = null,
  missingSample: string[] = []
): QualityFlag[] {
  const flags: QualityFlag[] = [];
  const sorted = [...counts].sort((a, b) => (a.date < b.date ? -1 : 1));
  let before = prev;
  for (const c of sorted) {
    if (before && before.n >= 50 && c.date > before.date) {
      const drop = 1 - c.n / before.n;
      if (drop > 0.15) {
        flags.push({
          ticker: null, date: c.date, type: "TICKER_HILANG", severity: drop >= 0.3 ? "high" : "warn",
          message: `Jumlah ticker turun ${(drop * 100).toFixed(0)}% (${before.n} → ${c.n}) dibanding ${before.date}. File mungkin tidak lengkap.`,
          detail: { before: before.n, after: c.n, ...(missingSample.length ? { contoh: missingSample.slice(0, 10).join(",") } : {}) },
        });
      }
    }
    before = c;
  }
  return flags;
}

/* ---------------- lonjakan harga / split ---------------- */

// Rasio harga yang khas untuk stock split / reverse split / rights (toleransi ±4%)
const SPLIT_RATIOS = [1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 8, 1 / 10, 2, 3, 4, 5, 10];
const isSplitLike = (r: number) => SPLIT_RATIOS.some((k) => Math.abs(r / k - 1) <= 0.04);

/**
 * Bandingkan close tiap baris dengan close sebelumnya (hari sebelumnya dalam file, atau close terakhir di database
 * bila tanggal baris lebih baru). Perubahan > 35% (batas ARA/ARB terlebar) = tinggi; 25–35% = peringatan.
 * Perubahan sebesar ≤ 3 fraksi harga diabaikan: pada saham harga rendah satu tick sudah puluhan persen
 * (mis. Rp 1 → Rp 2 = +100%, tetapi itu satu tick dan normal).
 */
export function findPriceAnomalies(
  rows: PriceRow[],
  last: Map<string, { date: string; close: number }> = new Map()
): QualityFlag[] {
  const flags: QualityFlag[] = [];
  const by = new Map<string, PriceRow[]>();
  for (const r of rows) {
    const a = by.get(r.ticker);
    if (a) a.push(r);
    else by.set(r.ticker, [r]);
  }
  for (const [ticker, arr] of by) {
    arr.sort((a, b) => (a.date < b.date ? -1 : 1));
    let prev: { date: string; close: number } | null = null;
    const l = last.get(ticker);
    if (l && arr[0].date > l.date) prev = l;
    for (const r of arr) {
      if (prev && prev.close > 0 && r.date > prev.date) {
        const ratio = r.close / prev.close;
        const chg = Math.abs(ratio - 1);
        const withinTicks = Math.abs(r.close - prev.close) <= 3 * getIdxTick(Math.min(prev.close, r.close));
        if (chg > 0.25 && !withinTicks) {
          const split = isSplitLike(ratio);
          const high = chg > 0.35;
          flags.push({
            ticker, date: r.date, type: split && high ? "SPLIT_DICURIGAI" : "LONJAKAN",
            severity: high ? "high" : "warn",
            message: `${ticker} ${prev.date} → ${r.date}: close ${prev.close} → ${r.close} (${((ratio - 1) * 100).toFixed(1)}%)${split && high ? ", pola mirip stock split/rights" : ""}.`,
            detail: { prevClose: prev.close, close: r.close, ratio: Math.round(ratio * 1000) / 1000 },
          });
        }
      }
      prev = { date: r.date, close: r.close };
    }
  }
  return flags;
}

/* ---------------- util ---------------- */

export function sortFlags(flags: QualityFlag[]): QualityFlag[] {
  return [...flags].sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity] || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function summarizeFlags(flags: { severity: Severity }[]): { high: number; warn: number; info: number; total: number } {
  const s = { high: 0, warn: 0, info: 0, total: flags.length };
  for (const f of flags) s[f.severity]++;
  return s;
}

/** Validasi flag yang dikirim klien ke /api/quality (jangan percaya klien). Maks 500 flag. */
export function validateFlags(body: unknown): { ok: true; value: QualityFlag[] } | { ok: false; error: string } {
  const arr = (body as { flags?: unknown })?.flags;
  if (!Array.isArray(arr)) return { ok: false, error: "flags harus berupa array" };
  if (arr.length > 500) return { ok: false, error: "Maksimal 500 flag per request" };
  const out: QualityFlag[] = [];
  for (const f of arr as any[]) {
    if (!f || typeof f !== "object") return { ok: false, error: "Flag tidak valid" };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.date)) || Number.isNaN(Date.parse(f.date))) return { ok: false, error: "Tanggal flag tidak valid" };
    if (!(FLAG_TYPES as readonly string[]).includes(f.type)) return { ok: false, error: "Tipe flag tidak valid" };
    if (!["info", "warn", "high"].includes(f.severity)) return { ok: false, error: "Severity tidak valid" };
    let ticker: string | null = null;
    if (f.ticker !== null && f.ticker !== undefined && f.ticker !== "") {
      ticker = normalizeTicker(String(f.ticker));
      if (!ticker) return { ok: false, error: "Ticker flag tidak valid" };
    }
    const detail: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(f.detail ?? {})) {
      if (typeof v === "number" && Number.isFinite(v)) detail[String(k).slice(0, 40)] = v;
      else if (typeof v === "string") detail[String(k).slice(0, 40)] = v.slice(0, 200);
    }
    out.push({ ticker, date: f.date, type: f.type, severity: f.severity, message: String(f.message ?? "").slice(0, 300), detail });
  }
  return { ok: true, value: out };
}

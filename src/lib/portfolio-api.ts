// Validasi masukan untuk /api/portfolio (fungsi murni, diuji di tests/portfolio-api.test.ts) dan pemetaan baris DB → PositionRow.
import { normalizeTicker } from "./csv";
import type { PositionRow } from "./portfolio-advisor";

export const EXIT_REASONS = ["AUTO_SL", "SIGNAL_EXIT", "TIME_STOP", "TAKE_PROFIT", "MANUAL"] as const;

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const bad = (error: string): { ok: false; error: string } => ({ ok: false, error });

export const isUuid = (s: unknown): s is string =>
  typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function toNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

// Tanggal transaksi tidak boleh lebih dari 2 hari ke depan (selisih zona waktu WIB/UTC) dan tidak sebelum 2000.
function dateWindowError(date: string, now: Date): string | null {
  const max = new Date(now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
  if (date > max) return "Tanggal tidak boleh di masa depan.";
  if (date < "2000-01-01") return "Tanggal tidak wajar.";
  return null;
}

const MAX_PRICE = 10_000_000;

export type NewPositionRow = {
  ticker: string;
  buy_date: string;
  buy_price: number;
  lots: number;
  sl_installed: number | null;
  notes: string | null;
  status: "OPEN";
};

export function validateNewPosition(b: any, now: Date = new Date()): Checked<NewPositionRow> {
  if (!b || typeof b !== "object") return bad("Body tidak valid");
  const ticker = normalizeTicker(String(b.ticker ?? ""));
  if (!ticker) return bad("Ticker tidak valid");
  if (!isIsoDate(b.buyDate)) return bad("Tanggal beli tidak valid (format yyyy-mm-dd)");
  const dErr = dateWindowError(b.buyDate, now);
  if (dErr) return bad(dErr);
  const price = toNum(b.buyPrice);
  if (price === null || price <= 0 || price > MAX_PRICE) return bad("Harga beli tidak valid");
  const lots = toNum(b.lots);
  if (lots === null || !Number.isInteger(lots) || lots < 1 || lots > 1_000_000) return bad("Jumlah lot tidak valid");
  let sl: number | null = null;
  if (b.slInstalled !== undefined && b.slInstalled !== null && b.slInstalled !== "") {
    sl = toNum(b.slInstalled);
    if (sl === null || sl <= 0 || sl > MAX_PRICE) return bad("Harga SL terpasang tidak valid");
  }
  const notes = typeof b.notes === "string" && b.notes.trim() !== "" ? b.notes.trim().slice(0, 500) : null;
  return { ok: true, value: { ticker, buy_date: b.buyDate, buy_price: price, lots, sl_installed: sl, notes, status: "OPEN" } };
}

export function validateSlUpdate(b: any): Checked<{ id: string; sl_installed: number }> {
  if (!b || typeof b !== "object") return bad("Body tidak valid");
  if (!isUuid(b.id)) return bad("ID posisi tidak valid");
  const sl = toNum(b.slInstalled);
  if (sl === null || sl <= 0 || sl > MAX_PRICE) return bad("Harga SL tidak valid");
  return { ok: true, value: { id: b.id, sl_installed: sl } };
}

export type ClosePatch = { status: "CLOSED"; sell_date: string; sell_price: number; exit_reason: (typeof EXIT_REASONS)[number] };

export function validateClose(b: any, buyDate: string, now: Date = new Date()): Checked<ClosePatch> {
  if (!b || typeof b !== "object") return bad("Data penutupan tidak valid");
  if (!isIsoDate(b.sellDate)) return bad("Tanggal jual tidak valid (format yyyy-mm-dd)");
  const dErr = dateWindowError(b.sellDate, now);
  if (dErr) return bad(dErr);
  if (b.sellDate < buyDate) return bad(`Tanggal jual tidak boleh lebih awal dari tanggal beli (${buyDate}).`);
  const price = toNum(b.sellPrice);
  if (price === null || price <= 0 || price > MAX_PRICE) return bad("Harga jual tidak valid");
  if (!(EXIT_REASONS as readonly string[]).includes(b.exitReason)) return bad("Alasan keluar tidak valid");
  return { ok: true, value: { status: "CLOSED", sell_date: b.sellDate, sell_price: price, exit_reason: b.exitReason } };
}

export function toPositionRow(d: any): PositionRow {
  return {
    id: d.id,
    ticker: d.ticker,
    buy_date: d.buy_date,
    buy_price: Number(d.buy_price),
    lots: Number(d.lots),
    sl_installed: d.sl_installed === null || d.sl_installed === undefined ? null : Number(d.sl_installed),
    notes: d.notes ?? null,
    status: d.status,
    sell_date: d.sell_date ?? null,
    sell_price: d.sell_price === null || d.sell_price === undefined ? null : Number(d.sell_price),
    exit_reason: d.exit_reason ?? null,
  };
}

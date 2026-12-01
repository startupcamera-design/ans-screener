import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, supabaseAdmin } from "@/lib/supabase-server";
import { normalizeTicker } from "@/lib/csv";
import { DB_COL, LEVEL_KEYS, validateLevels, type LevelKey } from "@/lib/valuation";

export const runtime = "nodejs";

const text = (v: unknown, max: number) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s.slice(0, max);
};

// Tambah / ubah satu saham pantauan.
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 401 });

  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });

  const ticker = normalizeTicker(String(b.ticker ?? ""));
  if (!ticker) return NextResponse.json({ error: "Ticker tidak valid" }, { status: 400 });

  const levels: Partial<Record<LevelKey, number>> = {};
  for (const k of LEVEL_KEYS) levels[k] = Number(b.levels?.[k]);
  const bad = validateLevels(levels);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });

  const valuedAt = typeof b.valuedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.valuedAt) ? b.valuedAt : null;
  const row: Record<string, unknown> = {
    ticker,
    name: text(b.name, 80),
    method: text(b.method, 40),
    note: text(b.note, 600),
    updated_at: new Date().toISOString(),
  };
  if (valuedAt) row.valued_at = valuedAt;
  for (const k of LEVEL_KEYS) row[DB_COL[k]] = levels[k];

  const { data, error } = await supabaseAdmin().from("watchlist").upsert(row, { onConflict: "ticker" }).select().single();
  if (error) {
    const hint = /relation .*watchlist|schema cache/i.test(error.message) ? " (jalankan migrasi 004_watchlist.sql di Supabase)" : "";
    return NextResponse.json({ error: error.message + hint }, { status: 500 });
  }
  return NextResponse.json({ ok: true, item: data });
}

// Hapus satu saham dari pantauan: DELETE /api/watchlist?ticker=BBCA.JK
export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 401 });

  const ticker = normalizeTicker(req.nextUrl.searchParams.get("ticker") ?? "");
  if (!ticker) return NextResponse.json({ error: "Ticker tidak valid" }, { status: 400 });

  const { error } = await supabaseAdmin().from("watchlist").delete().eq("ticker", ticker);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

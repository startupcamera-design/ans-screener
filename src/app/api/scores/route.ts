import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, supabaseAdmin } from "@/lib/supabase-server";
import { computeDailyScores } from "@/lib/scores";

export const runtime = "nodejs";
export const maxDuration = 60;

const BATCH = 500;

// POST /api/scores: hitung skor semua saham pada tanggal terbaru dan simpan ke daily_scores (idempoten; aman diulang).
// Dipanggil setelah /api/recompute selesai (Proses Malam) atau lewat tombol di /admin/health.
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 401 });

  const db = supabaseAdmin();

  // Baca seluruh view screener_latest (berhalaman; urut ticker agar stabil)
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("screener_latest").select("*").order("ticker").range(from, from + 999);
    if (error) return NextResponse.json({ error: `screener_latest: ${error.message}` }, { status: 500 });
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
  }

  const { date, ihsgTrend, fresh, scores } = computeDailyScores(rows);
  if (!date) return NextResponse.json({ ok: true, date: null, fresh: 0, scored: 0, topPicks: [] });

  for (let i = 0; i < scores.length; i += BATCH) {
    const { error } = await db.from("daily_scores").upsert(scores.slice(i, i + BATCH), { onConflict: "ticker,date,score_version" });
    if (error) {
      const hint = /does not exist|schema cache/i.test(error.message) ? " (sudah jalankan migrasi 005?)" : "";
      return NextResponse.json({ error: `daily_scores: ${error.message}${hint}` }, { status: 500 });
    }
  }

  // Bersihkan baris tanggal ini yang tidak lagi lolos (mis. setelah unggah ulang yang mengubah data)
  const version = scores[0]?.score_version;
  if (version) {
    const keep = new Set(scores.map((s) => s.ticker));
    const existing = await db.from("daily_scores").select("ticker").eq("date", date).eq("score_version", version);
    const stale = (existing.data ?? []).map((x: any) => x.ticker as string).filter((t) => !keep.has(t));
    for (let i = 0; i < stale.length; i += 200) {
      await db.from("daily_scores").delete().eq("date", date).eq("score_version", version).in("ticker", stale.slice(i, i + 200));
    }
  }

  const topPicks = scores
    .filter((s) => s.top_pick)
    .map((s) => ({ ticker: s.ticker, score: s.total }))
    .sort((a, b) => b.score - a.score || (a.ticker < b.ticker ? -1 : 1));
  return NextResponse.json({ ok: true, date, ihsgTrend, fresh, scored: scores.length, topPicks });
}

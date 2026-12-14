import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, supabaseAdmin } from "@/lib/supabase-server";
import { RULE_VERSION, SCORE_VERSION, isTopPick } from "@/lib/sop";
import { CHAMPION } from "@/lib/variants";
import { outcomeRow, simulateTrade, type FwdBar } from "@/lib/forward";

export const runtime = "nodejs";
export const maxDuration = 60;

const LOOKBACK_DAYS = 75; // posisi paling lama ±20 hari bursa; sinyal lebih tua dari ini tidak dievaluasi ulang
const BATCH = 200;
const unauthorized = (msg: string) => NextResponse.json({ error: msg }, { status: 401 });

const isoDaysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

async function pageAll(build: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: { message: string } | null }>) {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < 1000) break;
  }
  return all;
}

// Daftar hasil: GET /api/forward?days=180
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);
  const days = Math.min(730, Math.max(7, Number(req.nextUrl.searchParams.get("days")) || 180));
  const { data, error } = await supabaseAdmin()
    .from("signal_outcomes")
    .select("*")
    .eq("variant_id", CHAMPION.id)
    .gte("signal_date", isoDaysAgo(days))
    .order("signal_date", { ascending: false })
    .order("signal_score", { ascending: false })
    .limit(1000);
  if (error) {
    const hint = /does not exist|schema cache/i.test(error.message) ? " (sudah jalankan migrasi 006?)" : "";
    return NextResponse.json({ error: error.message + hint }, { status: 500 });
  }
  return NextResponse.json({ variantId: CHAMPION.id, ruleVersion: RULE_VERSION, outcomes: data ?? [] });
}

// POST /api/forward: evaluasi semua sinyal champion yang belum final (idempoten; aman diulang)
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const db = supabaseAdmin();
  const variant = CHAMPION;
  const p = variant.params;
  const since = isoDaysAgo(LOOKBACK_DAYS);

  try {
    // 1) Sinyal yang lolos aturan entry varian (dari skor tersimpan)
    const scored = await pageAll((from, to) =>
      db.from("daily_scores").select("ticker,date,total,close,st_line,sl_risk_pct,bars_in_trend,ihsg_trend")
        .eq("score_version", SCORE_VERSION).gte("date", since).gte("total", p.entry.minScore)
        .order("date").order("ticker").range(from, to)
    );
    const signals = scored.filter((r) =>
      r.st_line !== null &&
      isTopPick({
        volume: 1, eligible: true, trend: 1, hasMetrics: true, stLine: Number(r.st_line), score: Number(r.total),
        slRiskPct: r.sl_risk_pct === null ? null : Number(r.sl_risk_pct), barsInTrend: r.bars_in_trend,
      }, p)
    );

    // 2) Yang sudah final (DONE/SKIPPED) tidak dihitung ulang
    const existing = await pageAll((from, to) =>
      db.from("signal_outcomes").select("ticker,signal_date,status").eq("variant_id", variant.id).gte("signal_date", since).order("signal_date").order("ticker").range(from, to)
    );
    const final = new Set(existing.filter((e) => e.status === "DONE" || e.status === "SKIPPED").map((e) => `${e.ticker}|${e.signal_date}`));
    const pending = signals.filter((s) => !final.has(`${s.ticker}|${s.date}`));
    if (pending.length === 0) {
      return NextResponse.json({ ok: true, candidates: signals.length, evaluated: 0, done: 0, open: 0, skipped: 0, waiting: 0, missingBars: 0 });
    }

    // 3) Harga + Supertrend untuk ticker terkait, mulai sedikit sebelum sinyal tertua (untuk 2 bar "prior")
    const tickers = [...new Set(pending.map((s) => s.ticker as string))];
    const minDate = new Date(Date.parse(`${pending.reduce((m, s) => (s.date < m ? s.date : m), pending[0].date)}T00:00:00Z`) - 10 * 86_400_000).toISOString().slice(0, 10);
    const series = new Map<string, FwdBar[]>();
    for (let i = 0; i < tickers.length; i += 40) {
      const chunk = tickers.slice(i, i + 40);
      const [prices, sts] = await Promise.all([
        pageAll((from, to) => db.from("prices").select("ticker,date,open,high,low,close,volume").in("ticker", chunk).gte("date", minDate).order("ticker").order("date").range(from, to)),
        pageAll((from, to) => db.from("supertrend_daily").select("ticker,date,trend,lower,upper").in("ticker", chunk).gte("date", minDate).order("ticker").order("date").range(from, to)),
      ]);
      const stBy = new Map<string, { trend: number; lower: number; upper: number }>();
      for (const s of sts) stBy.set(`${s.ticker}|${s.date}`, { trend: Number(s.trend), lower: Number(s.lower), upper: Number(s.upper) });
      for (const r of prices) {
        const st = stBy.get(`${r.ticker}|${r.date}`);
        const trend = st ? (st.trend === 1 ? 1 : -1) : null;
        const bar: FwdBar = {
          date: r.date, open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close), volume: Number(r.volume),
          trend, stLine: st ? (st.trend === 1 ? st.lower : st.upper) : null,
        };
        const arr = series.get(r.ticker);
        if (arr) arr.push(bar);
        else series.set(r.ticker, [bar]);
      }
    }

    // 4) Simulasi per sinyal
    const rows: ReturnType<typeof outcomeRow>[] = [];
    const tally = { done: 0, open: 0, skipped: 0, waiting: 0, missingBars: 0 };
    for (const s of pending) {
      const bars = series.get(s.ticker) ?? [];
      const idx = bars.findIndex((b) => b.date === s.date);
      if (idx < 0) {
        tally.missingBars++;
        continue;
      }
      const res = simulateTrade(
        { close: Number(s.close), stLine: Number(s.st_line), ihsgBullish: s.ihsg_trend !== -1 },
        bars.slice(Math.max(0, idx - 1), idx + 1),
        bars.slice(idx + 1),
        p
      );
      rows.push(outcomeRow({ ticker: s.ticker, signalDate: s.date, scoreVersion: SCORE_VERSION, score: Number(s.total), close: Number(s.close) }, variant.id, RULE_VERSION, res));
      if (res.status === "DONE") tally.done++;
      else if (res.status === "OPEN") tally.open++;
      else if (res.status === "SKIPPED") tally.skipped++;
      else tally.waiting++;
    }

    // 5) Simpan (upsert; DONE/SKIPPED sebelumnya tidak ikut karena sudah disaring)
    for (let i = 0; i < rows.length; i += BATCH) {
      const { error } = await db.from("signal_outcomes").upsert(rows.slice(i, i + BATCH), { onConflict: "ticker,signal_date,score_version,variant_id" });
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ ok: true, candidates: signals.length, evaluated: rows.length, ...tally });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    const hint = /does not exist|schema cache/i.test(msg) ? " (sudah jalankan migrasi 005 dan 006?)" : "";
    return NextResponse.json({ error: msg + hint }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, supabaseAdmin } from "@/lib/supabase-server";
import { RULE_VERSION, SCORE_VERSION, isTopPick } from "@/lib/sop";
import { CHAMPION, VARIANTS } from "@/lib/variants";
import { outcomeRow, simulateTrade, type FwdBar } from "@/lib/forward";

export const runtime = "nodejs";
export const maxDuration = 60;

const LOOKBACK_DAYS = 75; // posisi paling lama ±20 hari bursa; sinyal lebih tua dari ini tidak dievaluasi ulang
const BATCH = 200;
const unauthorized = (msg: string) => NextResponse.json({ error: msg }, { status: 401 });

// Varian yang dievaluasi forward: champion + challenger. Mode chandelier tidak didukung (tidak ada ATR tersimpan).
const ACTIVE = VARIANTS.filter((v) => v.role !== "ARCHIVE" && v.params.exit.mode !== "atr_chandelier");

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

// Daftar hasil: GET /api/forward?days=180&variant=<id>|all   (default champion)
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);
  const days = Math.min(730, Math.max(7, Number(req.nextUrl.searchParams.get("days")) || 180));
  const want = req.nextUrl.searchParams.get("variant") ?? CHAMPION.id;
  const db = supabaseAdmin();
  try {
    const rows = await pageAll((from, to) => {
      let q = db.from("signal_outcomes").select("*").gte("signal_date", isoDaysAgo(days));
      if (want !== "all") q = q.eq("variant_id", want);
      return q.order("signal_date", { ascending: false }).order("signal_score", { ascending: false }).order("ticker").order("variant_id").range(from, to);
    });
    return NextResponse.json({ variantId: want, ruleVersion: RULE_VERSION, champion: CHAMPION.id, outcomes: rows.slice(0, 6000) });
  } catch (e: any) {
    const m = String(e?.message ?? e);
    return NextResponse.json({ error: m + (/does not exist|schema cache/i.test(m) ? " (sudah jalankan migrasi 006?)" : "") }, { status: 500 });
  }
}

// POST /api/forward: evaluasi semua sinyal yang belum final untuk champion dan challenger (idempoten; aman diulang)
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const db = supabaseAdmin();
  const since = isoDaysAgo(LOOKBACK_DAYS);

  try {
    // 1) Skor tersimpan; tiap varian menyaring sinyalnya sendiri (skor, usia tren, jarak ST, harga minimal)
    const minScore = Math.min(...ACTIVE.map((v) => v.params.entry.minScore));
    const scored = await pageAll((from, to) =>
      db.from("daily_scores").select("ticker,date,total,close,st_line,sl_risk_pct,bars_in_trend,ihsg_trend")
        .eq("score_version", SCORE_VERSION).gte("date", since).gte("total", minScore)
        .order("date").order("ticker").range(from, to)
    );
    const signalsOf = (v: (typeof ACTIVE)[number]) =>
      scored.filter((r) =>
        r.st_line !== null &&
        isTopPick({
          volume: 1, eligible: true, trend: 1, hasMetrics: true, stLine: Number(r.st_line), score: Number(r.total),
          slRiskPct: r.sl_risk_pct === null ? null : Number(r.sl_risk_pct), barsInTrend: r.bars_in_trend, close: Number(r.close),
        }, v.params)
      );

    // 2) Yang sudah final (DONE/SKIPPED) tidak dihitung ulang
    const existing = await pageAll((from, to) =>
      db.from("signal_outcomes").select("variant_id,ticker,signal_date,status").gte("signal_date", since).order("signal_date").order("ticker").order("variant_id").range(from, to)
    );
    const final = new Set(existing.filter((e) => e.status === "DONE" || e.status === "SKIPPED").map((e) => `${e.variant_id}|${e.ticker}|${e.signal_date}`));
    const pendingBy = new Map(ACTIVE.map((v) => [v.id, signalsOf(v).filter((s) => !final.has(`${v.id}|${s.ticker}|${s.date}`))]));
    const allPending = [...pendingBy.values()].flat();
    const out: Record<string, { candidates: number; evaluated: number; done: number; open: number; skipped: number; waiting: number; missingBars: number }> = {};
    for (const v of ACTIVE) out[v.id] = { candidates: signalsOf(v).length, evaluated: 0, done: 0, open: 0, skipped: 0, waiting: 0, missingBars: 0 };
    const champ = out[CHAMPION.id];
    if (allPending.length === 0) return NextResponse.json({ ok: true, ...champ, byVariant: out });

    // 3) Harga + Supertrend untuk ticker terkait (satu kali untuk semua varian)
    const tickers = [...new Set(allPending.map((s) => s.ticker as string))];
    const oldest = allPending.reduce((m, s) => (s.date < m ? s.date : m), allPending[0].date);
    const minDate = new Date(Date.parse(`${oldest}T00:00:00Z`) - 10 * 86_400_000).toISOString().slice(0, 10);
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
        const bar: FwdBar = {
          date: r.date, open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close), volume: Number(r.volume),
          trend: st ? (st.trend === 1 ? 1 : -1) : null, stLine: st ? (st.trend === 1 ? st.lower : st.upper) : null,
        };
        const arr = series.get(r.ticker);
        if (arr) arr.push(bar);
        else series.set(r.ticker, [bar]);
      }
    }

    // 4) Simulasi per varian per sinyal
    const rows: ReturnType<typeof outcomeRow>[] = [];
    for (const v of ACTIVE) {
      const tally = out[v.id];
      for (const s of pendingBy.get(v.id) ?? []) {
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
          v.params
        );
        rows.push(outcomeRow({ ticker: s.ticker, signalDate: s.date, scoreVersion: SCORE_VERSION, score: Number(s.total), close: Number(s.close) }, v.id, RULE_VERSION, res));
        tally.evaluated++;
        if (res.status === "DONE") tally.done++;
        else if (res.status === "OPEN") tally.open++;
        else if (res.status === "SKIPPED") tally.skipped++;
        else tally.waiting++;
      }
    }

    // 5) Simpan (upsert; DONE/SKIPPED sebelumnya tidak ikut karena sudah disaring)
    for (let i = 0; i < rows.length; i += BATCH) {
      const { error } = await db.from("signal_outcomes").upsert(rows.slice(i, i + BATCH), { onConflict: "ticker,signal_date,score_version,variant_id" });
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ ok: true, ...champ, byVariant: out });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    const hint = /does not exist|schema cache/i.test(msg) ? " (sudah jalankan migrasi 005 dan 006?)" : "";
    return NextResponse.json({ error: msg + hint }, { status: 500 });
  }
}

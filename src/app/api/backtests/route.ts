import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, supabaseAdmin } from "@/lib/supabase-server";
import { validateRun } from "@/lib/lab";
import { isUuid } from "@/lib/portfolio-api";

export const runtime = "nodejs";

const MAX_BODY = 4_000_000; // byte; batas fungsi serverless ± 4,5 MB
const unauthorized = (msg: string) => NextResponse.json({ error: msg }, { status: 401 });
const hint = (m: string) => (/does not exist|schema cache/i.test(m) ? " (sudah jalankan migrasi 009?)" : "");

// GET: semua hasil backtest yang pernah diimpor (terbaru dulu)
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);
  const { data, error } = await supabaseAdmin().from("backtest_runs").select("*").order("imported_at", { ascending: false }).limit(60);
  if (error) return NextResponse.json({ error: error.message + hint(error.message) }, { status: 500 });
  return NextResponse.json({ runs: data ?? [] });
}

// POST { run }: impor satu hasil backtest (idempoten menurut variant_id + data_to + code_hash)
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "Berkas terlalu besar" }, { status: 413 });
  let body: any;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bukan JSON yang valid" }, { status: 400 });
  }
  const v = validateRun(body?.run);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const r = v.value;

  const { error } = await supabaseAdmin().from("backtest_runs").upsert(
    {
      variant_id: r.variantId, label: r.label, params: r.params, data_from: r.dataFrom, data_to: r.dataTo, code_hash: r.codeHash,
      capital: r.capital, trades: r.trades, equity: r.equity, imported_at: new Date().toISOString(),
    },
    { onConflict: "variant_id,data_to,code_hash" }
  );
  if (error) return NextResponse.json({ error: error.message + hint(error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, variantId: r.variantId, trades: r.trades.length });
}

// DELETE ?id=<uuid>
export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);
  const id = req.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return NextResponse.json({ error: "id tidak valid" }, { status: 400 });
  const { error } = await supabaseAdmin().from("backtest_runs").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

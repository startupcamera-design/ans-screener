import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, supabaseAdmin } from "@/lib/supabase-server";
import { validateFlags } from "@/lib/quality";

export const runtime = "nodejs";

const unauthorized = (msg: string) => NextResponse.json({ error: msg }, { status: 401 });

// Daftar temuan: GET /api/quality?status=open|all&limit=200
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const all = req.nextUrl.searchParams.get("status") === "all";
  const limit = Math.min(300, Math.max(1, Number(req.nextUrl.searchParams.get("limit")) || 200));
  let q = supabaseAdmin().from("data_quality_flags").select("*");
  if (!all) q = q.eq("resolved", false);
  const { data, error } = await q.order("date", { ascending: false }).order("id", { ascending: false }).limit(limit);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ flags: data ?? [] });
}

// Simpan temuan dari pemeriksaan unggah (idempoten: temuan yang sama pada tanggal/ticker/tipe yang sama tidak digandakan)
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const v = validateFlags(await req.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  if (v.value.length === 0) return NextResponse.json({ ok: true, sent: 0 });

  const { error } = await supabaseAdmin()
    .from("data_quality_flags")
    .upsert(v.value, { onConflict: "ticker_key,date,type", ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, sent: v.value.length });
}

// Tandai selesai / buka kembali: PATCH { id, resolved }
export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const b = await req.json().catch(() => null);
  const id = Number(b?.id);
  if (!Number.isInteger(id) || id < 1 || typeof b?.resolved !== "boolean") {
    return NextResponse.json({ error: "id dan resolved wajib diisi" }, { status: 400 });
  }
  const { error } = await supabaseAdmin()
    .from("data_quality_flags")
    .update({ resolved: b.resolved, resolved_at: b.resolved ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, supabaseAdmin } from "@/lib/supabase-server";
import { normalizeTicker } from "@/lib/csv";
import { isUuid, validateClose, validateNewPosition, validateSlUpdate } from "@/lib/portfolio-api";

export const runtime = "nodejs";

// Semua akses tabel portfolio_positions lewat sini (hanya admin). Browser tidak lagi punya hak langsung ke tabel ini.
const unauthorized = (msg: string) => NextResponse.json({ error: msg }, { status: 401 });

function dbError(error: { code?: string; message: string }) {
  let msg = error.message;
  let status = 500;
  if (error.code === "23503") {
    status = 400;
    msg = "Ticker belum ada di database. Unggah data CSV yang memuat ticker ini terlebih dahulu.";
  } else if (error.code === "42501" || /permission denied/i.test(error.message)) {
    msg += " (jalankan migrasi 003: service_role perlu hak pada portfolio_positions)";
  }
  return NextResponse.json({ error: msg }, { status });
}

// Daftar posisi: GET /api/portfolio?status=OPEN&ticker=BBCA.JK (keduanya opsional)
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  let q = supabaseAdmin().from("portfolio_positions").select("*");
  const status = req.nextUrl.searchParams.get("status");
  if (status === "OPEN" || status === "CLOSED") q = q.eq("status", status);
  const rawTicker = req.nextUrl.searchParams.get("ticker");
  if (rawTicker) {
    const t = normalizeTicker(rawTicker);
    if (!t) return NextResponse.json({ error: "Ticker tidak valid" }, { status: 400 });
    q = q.eq("ticker", t);
  }
  const { data, error } = await q.order("status", { ascending: false }).order("buy_date", { ascending: false });
  if (error) return dbError(error);
  return NextResponse.json({ positions: data ?? [] });
}

// Tambah posisi baru (status OPEN)
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const body = await req.json().catch(() => null);
  const v = validateNewPosition(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  const { data, error } = await supabaseAdmin().from("portfolio_positions").insert(v.value).select().single();
  if (error) return dbError(error);
  return NextResponse.json({ ok: true, position: data });
}

// Ubah posisi OPEN: { id, slInstalled } atau tutup posisi: { id, close: { sellDate, sellPrice, exitReason } }
export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });
  const db = supabaseAdmin();

  if (body.close !== undefined) {
    if (!isUuid(body.id)) return NextResponse.json({ error: "ID posisi tidak valid" }, { status: 400 });
    const cur = await db.from("portfolio_positions").select("id,status,buy_date").eq("id", body.id).maybeSingle();
    if (cur.error) return dbError(cur.error);
    if (!cur.data) return NextResponse.json({ error: "Posisi tidak ditemukan" }, { status: 404 });
    if (cur.data.status !== "OPEN") return NextResponse.json({ error: "Posisi sudah ditutup" }, { status: 409 });
    const v = validateClose(body.close, String(cur.data.buy_date));
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const { data, error } = await db
      .from("portfolio_positions").update(v.value).eq("id", body.id).eq("status", "OPEN").select().maybeSingle();
    if (error) return dbError(error);
    if (!data) return NextResponse.json({ error: "Posisi sudah ditutup" }, { status: 409 });
    return NextResponse.json({ ok: true, position: data });
  }

  const v = validateSlUpdate(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const { data, error } = await db
    .from("portfolio_positions").update({ sl_installed: v.value.sl_installed }).eq("id", v.value.id).eq("status", "OPEN").select().maybeSingle();
  if (error) return dbError(error);
  if (!data) return NextResponse.json({ error: "Posisi OPEN tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ ok: true, position: data });
}

// Hapus posisi: DELETE /api/portfolio?id=<uuid>
export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return unauthorized(denied);

  const id = req.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return NextResponse.json({ error: "ID posisi tidak valid" }, { status: 400 });
  const { error } = await supabaseAdmin().from("portfolio_positions").delete().eq("id", id);
  if (error) return dbError(error);
  return NextResponse.json({ ok: true });
}

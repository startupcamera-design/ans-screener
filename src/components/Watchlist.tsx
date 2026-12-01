"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { normalizeTicker } from "@/lib/csv";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { useAdmin } from "@/lib/use-admin";
import { useWatchlist, type WatchItem } from "@/lib/use-watchlist";
import {
  LEVEL_HEX, LEVEL_KEYS, LEVEL_LABEL, STALE_DAYS, ZONES, describe, fmtPct, fmtPrice,
  fmtSignedPct, parsePrice, validateLevels, type LevelKey,
} from "@/lib/valuation";
import ValueBar from "./ValueBar";

type SortId = "cheap" | "mos" | "old" | "az";
const SORTS: { id: SortId; label: string }[] = [
  { id: "cheap", label: "Paling murah dulu" },
  { id: "mos", label: "Diskon ke nilai wajar terbesar" },
  { id: "old", label: "Valuasi terlama" },
  { id: "az", label: "Ticker A–Z" },
];
const METHODS = ["PER", "PBV", "DCF", "DDM", "EV/EBITDA", "Gabungan"];

const fmtDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const today = () => new Date().toISOString().slice(0, 10);

export default function Watchlist() {
  const wl = useWatchlist();
  const admin = useAdmin();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortId>("cheap");
  const [zoneF, setZoneF] = useState<number | null>(null);
  const [form, setForm] = useState<{ item: WatchItem | null } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = [0, 0, 0, 0, 0, 0];
    let none = 0;
    for (const i of wl.items) i.pos ? c[i.pos.zone]++ : none++;
    return { c, none };
  }, [wl.items]);

  const list = useMemo(() => {
    const s = q.trim().toUpperCase();
    const a = wl.items.filter(
      (i) =>
        (!s || i.ticker.includes(s) || (i.name ?? "").toUpperCase().includes(s)) &&
        (zoneF === null || i.pos?.zone === zoneF)
    );
    const inf = Number.POSITIVE_INFINITY;
    a.sort((x, y) => {
      if (sort === "az") return x.ticker.localeCompare(y.ticker);
      if (sort === "old") return y.ageDays - x.ageDays;
      if (sort === "mos") return (y.pos?.mos ?? -inf) - (x.pos?.mos ?? -inf);
      return (x.pos?.zone ?? 9) - (y.pos?.zone ?? 9) || (y.pos?.mos ?? -inf) - (x.pos?.mos ?? -inf);
    });
    return a;
  }, [wl.items, q, sort, zoneF]);

  async function remove(i: WatchItem) {
    if (!window.confirm(`Hapus ${i.ticker} dari pantauan?`)) return;
    try {
      await admin.call("DELETE", `/api/watchlist?ticker=${encodeURIComponent(i.ticker)}`);
      setMsg(`${i.ticker} dihapus.`);
      wl.reload();
    } catch (e: any) {
      setMsg(`✗ ${e.message}`);
    }
  }

  const canEdit = !!admin.email;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">Pantauan nilai wajar</h1>
          <p className="text-xs text-slate-500 md:text-sm">
            {wl.items.length} saham dipantau
            {wl.latestDate && <> · harga per {fmtDate(wl.latestDate)}</>}
          </p>
        </div>
        {canEdit ? (
          <div className="flex items-center gap-2">
            <button
              onClick={() => { wl.loadTickers(); setForm({ item: null }); }}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              + Tambah saham
            </button>
            <button onClick={() => admin.logout()} className="rounded-xl px-3 py-2.5 text-xs text-slate-500 hover:bg-slate-100">
              Keluar
            </button>
          </div>
        ) : (
          admin.ready && <LoginBox login={admin.login} />
        )}
      </div>

      {msg && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)} aria-label="Tutup pesan" className="text-slate-400 hover:text-slate-700">×</button>
        </div>
      )}

      {wl.error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="font-semibold">Gagal memuat pantauan</div>
          <div className="mt-1">{wl.error}</div>
        </div>
      )}

      {!wl.error && !wl.loading && wl.items.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">
          Belum ada saham pantauan.{" "}
          {canEdit ? "Klik “Tambah saham” dan isi lima level harga sesuai valuasimu." : "Masuk sebagai admin untuk menambah saham."}
        </div>
      )}

      {wl.items.length > 0 && (
        <>
          {/* ringkasan zona (bisa diklik untuk memfilter) */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter menurut zona">
            {ZONES.map((z, k) => (
              <button
                key={z.label}
                onClick={() => setZoneF(zoneF === k ? null : k)}
                aria-pressed={zoneF === k}
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${zoneF === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
              >
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${z.dot}`} />
                {z.label}
                <b className="tabular-nums">{counts.c[k]}</b>
              </button>
            ))}
            {counts.none > 0 && (
              <span className="rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-xs text-slate-500">
                Belum ada harga: <b>{counts.none}</b>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari ticker / nama…"
              aria-label="Cari saham pantauan"
              className="min-w-[10rem] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 sm:max-w-xs"
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortId)}
              aria-label="Urutkan"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>

          {list.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Tidak ada saham yang cocok dengan filter.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((i) => (
                <ItemCard
                  key={i.ticker}
                  i={i}
                  canEdit={canEdit}
                  onEdit={() => { wl.loadTickers(); setForm({ item: i }); }}
                  onDelete={() => remove(i)}
                />
              ))}
            </ul>
          )}
        </>
      )}

      <p className="text-[11px] text-slate-500">
        Zona dibaca dari lima level harga yang kamu isi sendiri. Nilai wajar bergantung pada asumsi, jadi tinjau ulang setelah laporan keuangan baru
        (ditandai bila lebih dari {STALE_DAYS} hari). Alat bantu analisis, bukan rekomendasi investasi.
      </p>

      {form && (
        <WatchForm
          item={form.item}
          tickers={wl.tickers}
          onClose={() => setForm(null)}
          onSave={async (payload) => {
            await admin.call("POST", "/api/watchlist", payload);
            setForm(null);
            setMsg(`${payload.ticker} disimpan.`);
            wl.reload();
          }}
        />
      )}
    </div>
  );
}

/* ---------------- kartu ---------------- */
function ItemCard({ i, canEdit, onEdit, onDelete }: { i: WatchItem; canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  const p = i.pos;
  const z = p ? ZONES[p.zone] : null;
  const stale = i.ageDays > STALE_DAYS;
  const combo = !!p && p.zone <= 2 && i.trend === 1;
  return (
    <li className={`flex flex-col rounded-xl border bg-white p-3.5 ${z ? z.ring : "border-slate-200"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/stock/${encodeURIComponent(i.ticker)}`} className="text-lg font-bold hover:underline">
            {i.ticker.replace(/\.JK$/, "")}
          </Link>
          {i.name && <div className="truncate text-xs text-slate-500">{i.name}</div>}
        </div>
        {z && p ? (
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${z.badge}`}>{p.label}</span>
        ) : (
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500">Belum ada harga</span>
        )}
      </div>

      {i.price !== null && p ? (
        <>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
            <span className="text-lg font-semibold">Rp {fmtPrice(i.price)}</span>
            {i.changePct !== null && (
              <span className={i.changePct >= 0 ? "text-emerald-600" : "text-rose-600"}>
                {i.changePct >= 0 ? "+" : "−"}{Math.abs(i.changePct).toFixed(2)}%
              </span>
            )}
            {i.trend !== null && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${i.trend === 1 ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                Supertrend {i.trend === 1 ? "bullish" : "bearish"}
              </span>
            )}
          </div>

          <div className="mt-3">
            <ValueBar levels={i.levels} pos={p} showLabels />
          </div>

          <p className="mt-1 text-sm font-medium text-slate-800">{p.text}</p>
          <p className="text-xs text-slate-600">
            {p.vsFair <= 0 ? "Diskon" : "Premi"} {fmtPct(p.vsFair)} terhadap nilai wajar · potensi ke nilai wajar {fmtSignedPct(p.toFair)}
          </p>
          {combo && (
            <p className="mt-1 inline-block self-start rounded-full border border-emerald-300 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
              Murah secara fundamental dan tren teknikal naik
            </p>
          )}
        </>
      ) : (
        <p className="mt-2 text-xs text-slate-500">
          Data harga {i.ticker} belum ada di database. Unggah data harian yang memuat ticker ini.
        </p>
      )}

      <div className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
        <div className="flex flex-wrap items-center gap-x-2">
          {i.method && <span className="font-medium text-slate-600">{i.method}</span>}
          <span>Nilai wajar Rp {fmtPrice(i.levels.fair)} · dihitung {fmtDate(i.valuedAt)}</span>
          {stale && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-700">
              {Math.round(i.ageDays / 30)} bln lalu, perlu ditinjau
            </span>
          )}
        </div>
        {i.priceDate && <div className="mt-0.5">Harga per {fmtDate(i.priceDate)}</div>}
        {i.note && <p className="mt-1 whitespace-pre-line text-slate-600">{i.note}</p>}
      </div>

      {canEdit && (
        <div className="mt-2 flex gap-2 pt-1">
          <button onClick={onEdit} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50">Ubah</button>
          <button onClick={onDelete} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50">Hapus</button>
        </div>
      )}
    </li>
  );
}
/* ---------------- login ---------------- */
function LoginBox({ login }: { login: (e: string, p: string) => Promise<string | null> }) {
  const [open, setOpen] = useState(false);
  const [em, setEm] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm hover:bg-slate-50">
        Masuk untuk mengubah daftar
      </button>
    );
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(await login(em, pw));
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <input type="email" required value={em} onChange={(e) => setEm(e.target.value)} placeholder="Email admin" aria-label="Email admin"
        className="w-44 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
      <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" aria-label="Password"
        className="w-36 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
      <button className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white">Masuk</button>
      {err && <span className="text-xs text-rose-600">{err}</span>}
    </form>
  );
}

/* ---------------- form tambah / ubah ---------------- */
type Payload = {
  ticker: string; name: string; method: string; note: string; valuedAt: string;
  levels: Record<LevelKey, number>;
};

function WatchForm({
  item, tickers, onClose, onSave,
}: {
  item: WatchItem | null;
  tickers: string[];
  onClose: () => void;
  onSave: (p: Payload) => Promise<void>;
}) {
  const editing = !!item;
  const [ticker, setTicker] = useState(item?.ticker.replace(/\.JK$/, "") ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [method, setMethod] = useState(item?.method ?? "");
  const [note, setNote] = useState(item?.note ?? "");
  const [valuedAt, setValuedAt] = useState(item?.valuedAt ?? today());
  const [lv, setLv] = useState<Record<LevelKey, string>>(() =>
    Object.fromEntries(LEVEL_KEYS.map((k) => [k, item ? String(item.levels[k]).replace(".", ",") : ""])) as Record<LevelKey, string>
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [price, setPrice] = useState<{ close: number; date: string } | null>(null);

  const norm = normalizeTicker(ticker);

  // harga terakhir untuk pratinjau zona
  useEffect(() => {
    setPrice(null);
    if (!norm) return;
    let off = false;
    supabaseBrowser()
      .from("screener_latest")
      .select("close,date")
      .eq("ticker", norm)
      .maybeSingle()
      .then(({ data }) => {
        if (!off && data) setPrice({ close: +(data as any).close, date: (data as any).date });
      });
    return () => { off = true; };
  }, [norm]);

  const nums = Object.fromEntries(LEVEL_KEYS.map((k) => [k, parsePrice(lv[k])])) as Record<LevelKey, number | null>;
  const problem = LEVEL_KEYS.every((k) => nums[k] !== null) ? validateLevels(nums) : null;
  const complete = LEVEL_KEYS.every((k) => nums[k] !== null);
  const preview = complete && !problem && price ? describe(price.close, nums as Record<LevelKey, number>) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!norm) return setErr("Ticker tidak valid (contoh: BBCA atau BBCA.JK).");
    if (!complete) return setErr("Lengkapi kelima level harga.");
    if (problem) return setErr(problem);
    setBusy(true);
    setErr(null);
    try {
      await onSave({ ticker: norm, name, method, note, valuedAt, levels: nums as Record<LevelKey, number> });
    } catch (e: any) {
      setErr(e.message ?? String(e));
      setBusy(false);
    }
  }

  const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500";
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/40 sm:items-center" role="dialog" aria-modal="true" aria-label={editing ? "Ubah saham pantauan" : "Tambah saham pantauan"}>
      <form onSubmit={submit} className="max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{editing ? `Ubah ${item!.ticker}` : "Tambah saham pantauan"}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:text-slate-700">×</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Ticker
            <input value={ticker} onChange={(e) => setTicker(e.target.value)} disabled={editing} list="wl-tickers" required
              placeholder="BBCA" autoCapitalize="characters" className={`${input} mt-1 uppercase disabled:bg-slate-100`} />
            <datalist id="wl-tickers">{tickers.map((t) => <option key={t} value={t.replace(/\.JK$/, "")} />)}</datalist>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Nama (opsional)
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Bank Central Asia" className={`${input} mt-1`} />
          </label>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-slate-600">Lima level harga (Rp), dari termurah ke termahal</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {LEVEL_KEYS.map((k) => (
              <label key={k} className="block text-[11px] font-medium text-slate-600">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: LEVEL_HEX[k] }} />
                  {LEVEL_LABEL[k]}
                </span>
                <input
                  value={lv[k]}
                  inputMode="decimal"
                  onChange={(e) => setLv({ ...lv, [k]: e.target.value })}
                  className={`${input} mt-1 tabular-nums`}
                  aria-label={`${LEVEL_LABEL[k]} (Rp)`}
                />
              </label>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">Isi manual sesuai hasil valuasi laporan keuangan. Format: 1.250 atau 1250,5.</p>
        </fieldset>

        {problem && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{problem}</p>}
        {preview && price && (
          <div className="rounded-lg border border-slate-200 p-3 text-sm">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">Pratinjau · harga Rp {fmtPrice(price.close)} ({fmtDate(price.date)})</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ZONES[preview.zone].badge}`}>{preview.label}</span>
            </div>
            <ValueBar levels={nums as Record<LevelKey, number>} pos={preview} />
            <p className="mt-1 text-xs text-slate-600">{preview.text}</p>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Metode valuasi (opsional)
            <input value={method} onChange={(e) => setMethod(e.target.value)} list="wl-methods" maxLength={40} placeholder="PER, PBV, DCF…" className={`${input} mt-1`} />
            <datalist id="wl-methods">{METHODS.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Tanggal nilai wajar dihitung
            <input type="date" value={valuedAt} max={today()} onChange={(e) => setValuedAt(e.target.value)} required className={`${input} mt-1`} />
          </label>
        </div>
        <label className="block text-xs font-medium text-slate-600">
          Catatan / asumsi (opsional)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} rows={3} placeholder="Mis. EPS 2026e × PER 12, pertumbuhan laba 8%…" className={`${input} mt-1`} />
        </label>

        {err && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-100">Batal</button>
          <button disabled={busy} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            {busy ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </form>
    </div>
  );
}

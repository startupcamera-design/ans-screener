"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useWatchlist, type WatchItem } from "@/lib/use-watchlist";
import { ZONES, fmtPrice, fmtSignedPct } from "@/lib/valuation";
import ValueBar from "./ValueBar";

// Di halaman utama: saham pantauan yang harganya sudah di bawah nilai wajar.
export default function WatchlistPanel() {
  const { items, loading, error } = useWatchlist();

  const cheap = useMemo(
    () =>
      items
        .filter((i) => i.pos && i.pos.zone <= 2)
        .sort((a, b) => a.pos!.zone - b.pos!.zone || b.pos!.mos - a.pos!.mos),
    [items]
  );

  if (loading || error) return null; // jangan ganggu screener bila tabel belum ada
  if (items.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        Punya saham incaran berdasarkan nilai wajar?{" "}
        <Link href="/watchlist" className="font-medium text-emerald-700 underline">
          Pantau di sini
        </Link>
        .
      </p>
    );
  }

  return (
    <section aria-labelledby="wl-title" className="rounded-xl border border-slate-200 bg-white p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="wl-title" className="text-base font-bold tracking-tight">
            Pantauan nilai wajar: di bawah nilai wajar
          </h2>
          <p className="text-xs text-slate-500">
            {cheap.length} dari {items.length} saham pantauan · urut dari yang paling murah
          </p>
        </div>
        <Link href="/watchlist" className="rounded-lg px-2 py-1 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
          Kelola pantauan →
        </Link>
      </div>

      {cheap.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Belum ada saham pantauan yang harganya di bawah nilai wajar.
        </p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cheap.map((i) => (
            <Card key={i.ticker} i={i} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Card({ i }: { i: WatchItem }) {
  const p = i.pos!;
  const z = ZONES[p.zone];

  return (
    <li className={`flex flex-col justify-between rounded-lg border bg-white p-2.5 transition hover:shadow-sm ${z.ring}`}>
      {/* Baris 1: Ticker, Harga & Badge Zona */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-1.5 truncate">
          <Link href={`/stock/${encodeURIComponent(i.ticker)}`} className="text-sm font-bold hover:underline">
            {i.ticker.replace(/\.JK$/, "")}
          </Link>
          <span className="text-xs font-semibold tabular-nums text-slate-800">
            Rp {fmtPrice(i.price!)}
          </span>
          {i.changePct !== null && (
            <span className={`text-[11px] tabular-nums ${i.changePct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
              {i.changePct >= 0 ? "+" : "−"}
              {Math.abs(i.changePct).toFixed(1)}%
            </span>
          )}
        </div>

        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${z.badge}`}>
          {p.label}
        </span>
      </div>

      {/* Baris 2: Visualisasi Posisi Harga */}
      <div className="my-1.5">
        <ValueBar levels={i.levels} pos={p} />
      </div>

      {/* Baris 3: Nilai Wajar, Potensi & Sinyal */}
      <div className="flex items-center justify-between gap-1 text-[11px] text-slate-600">
        <div className="truncate tabular-nums">
          Wajar <span className="font-medium text-slate-800">Rp {fmtPrice(i.levels.fair)}</span>{" "}
          <span className="font-semibold text-emerald-700">({fmtSignedPct(p.toFair)})</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {i.trend === 1 && (
            <span
              title="Supertrend bullish"
              className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
            >
              ↗ Bullish
            </span>
          )}
          {i.ageDays > 120 && (
            <span
              title={`Valuasi ${Math.round(i.ageDays / 30)} bulan lalu, tinjau ulang`}
              className="font-medium text-amber-600"
            >
              ⚠ {Math.round(i.ageDays / 30)}bln
            </span>
          )}
        </div>
      </div>
    </li>
  );
}
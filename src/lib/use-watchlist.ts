"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchAll, supabaseBrowser } from "./supabase-browser";
import { daysSince, describe, type Levels, type Position } from "./valuation";

export type WatchItem = {
  ticker: string;
  name: string | null;
  levels: Levels;
  method: string | null;
  note: string | null;
  valuedAt: string;
  ageDays: number; // umur nilai wajar (hari)
  price: number | null; // close terakhir (null = belum ada data harga)
  priceDate: string | null;
  changePct: number | null;
  trend: 1 | -1 | null; // Supertrend
  pos: Position | null;
};

export function useWatchlist() {
  const [items, setItems] = useState<WatchItem[]>([]);
  const [tickers, setTickers] = useState<string[]>([]);
  const [latestDate, setLatestDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const db = supabaseBrowser();
      const wl = await db.from("watchlist").select("*").order("ticker");
      if (wl.error) throw new Error(wl.error.message);
      const rows = wl.data ?? [];

      const syms = rows.map((r: any) => r.ticker as string);
      const px = new Map<string, any>();
      if (syms.length > 0) {
        const { data, error: e2 } = await db
          .from("screener_latest")
          .select("ticker,date,close,change_pct,trend")
          .in("ticker", syms);
        if (e2) throw new Error(e2.message);
        for (const r of data ?? []) px.set((r as any).ticker, r);
      }
      // tanggal data terbaru di seluruh pasar (untuk menandai harga yang tertinggal)
      const { data: lastRow } = await db.from("prices").select("date").order("date", { ascending: false }).limit(1);
      setLatestDate(lastRow?.[0]?.date ?? null);

      setItems(
        rows.map((r: any): WatchItem => {
          const levels: Levels = {
            veryUnder: +r.v_very_under, under: +r.v_under, fair: +r.v_fair, over: +r.v_over, veryOver: +r.v_very_over,
          };
          const p = px.get(r.ticker);
          const price = p ? +p.close : null;
          return {
            ticker: r.ticker,
            name: r.name,
            levels,
            method: r.method,
            note: r.note,
            valuedAt: r.valued_at,
            ageDays: daysSince(r.valued_at),
            price,
            priceDate: p?.date ?? null,
            changePct: p?.change_pct == null ? null : +p.change_pct,
            trend: p ? (Number(p.trend) === 1 ? 1 : -1) : null,
            pos: price === null ? null : describe(price, levels),
          };
        })
      );
      setError(null);
    } catch (e: any) {
      const m = String(e?.message ?? e);
      setError(/watchlist/i.test(m) && /schema cache|does not exist|relation/i.test(m) ? "Tabel watchlist belum ada. Jalankan migrasi supabase/migrations/004_watchlist.sql." : m);
    } finally {
      setLoading(false);
    }
  }, []);

  // daftar ticker untuk saran pengisian form
  const loadTickers = useCallback(async () => {
    try {
      const db = supabaseBrowser();
      const all = await fetchAll<{ ticker: string }>((from, to) => db.from("stocks").select("ticker").order("ticker").range(from, to));
      setTickers(all.map((x) => x.ticker));
    } catch {
      /* saran saja: abaikan */
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { items, tickers, loadTickers, latestDate, loading, error, reload };
}

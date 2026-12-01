# Perubahan: hanya file baru + 4 edit kecil

## A. File baru (salin apa adanya, tidak menyentuh file lamamu)
- supabase/migrations/004_watchlist.sql   (jalankan di Supabase SQL Editor)
- src/lib/valuation.ts, use-admin.ts, use-watchlist.ts
- src/components/ValueBar.tsx, Watchlist.tsx, WatchlistPanel.tsx
- src/app/watchlist/page.tsx
- src/app/api/watchlist/route.ts
- tests/valuation.test.ts
- scripts/portfolio-sim.ts   (simulasi SOP; hanya memakai csv, supertrend, metrics.computeMetrics, scoring.scoreMetrics, config)

File baru hanya bergantung pada: `normalizeTicker` (src/lib/csv), `supabaseBrowser` dan `fetchAll` (src/lib/supabase-browser),
`requireAdmin` dan `supabaseAdmin` (src/lib/supabase-server). Pastikan nama itu masih sama di kodemu.

## B. Edit file yang sudah ada

### 1) package.json  (bagian "scripts")
```json
"sop": "tsx scripts/portfolio-sim.ts",
"sop:node": "node --experimental-strip-types --import ./tests/register.mjs scripts/portfolio-sim.ts"
```
Dan tambahkan di akhir string "test":  ` && node --experimental-strip-types --import ./tests/register.mjs tests/valuation.test.ts`

### 2) src/app/layout.tsx  (di dalam <nav>, sebelum link Upload data)
```tsx
<Link href="/watchlist" className="rounded-lg px-3 py-2 hover:bg-slate-100 hover:text-slate-900">Nilai wajar</Link>
```

### 3) src/components/Screener.tsx
Tambah import:
```tsx
import WatchlistPanel from "./WatchlistPanel";
```
Letakkan tepat setelah `<MarketBanner bull={summary.bull} total={summary.bull + summary.bear} />` pada return utama:
```tsx
<WatchlistPanel />
```

### 4) src/components/StockChart.tsx  (garis level di grafik)
a. Import:
```tsx
import { LEVEL_HEX, LEVEL_KEYS, LEVEL_LABEL, type Levels } from "@/lib/valuation";
```
b. State (dekat `showPat`):
```tsx
const [showVal, setShowVal] = useState(true);
const [levels, setLevels] = useState<Levels | null>(null);
```
c. Effect baru (sebelum `const bars = useMemo(`):
```tsx
useEffect(() => {
  let off = false;
  supabaseBrowser()
    .from("watchlist")
    .select("v_very_under,v_under,v_fair,v_over,v_very_over")
    .eq("ticker", ticker)
    .maybeSingle()
    .then(({ data }) => {
      if (off || !data) return;
      const d = data as any;
      setLevels({ veryUnder: +d.v_very_under, under: +d.v_under, fair: +d.v_fair, over: +d.v_over, veryOver: +d.v_very_over });
    });
  return () => { off = true; };
}, [ticker]);
```
d. Di effect pembuat chart, tepat sebelum `const markers: SeriesMarker<Time>[] = [];`:
```tsx
if (levels && showVal) {
  for (const k of LEVEL_KEYS) {
    candle.createPriceLine({
      price: levels[k], color: LEVEL_HEX[k], lineWidth: k === "fair" ? 2 : 1, lineStyle: k === "fair" ? 0 : 2,
      axisLabelVisible: true, title: LEVEL_LABEL[k],
    });
  }
}
```
e. Dependency effect itu: tambahkan `levels, showVal`.
f. Di deretan Chip: `{levels && <Chip on={showVal} set={setShowVal}>Nilai wajar</Chip>}`

import { LEVEL_KEYS, LEVEL_HEX, fmtPrice, type Levels, type Position } from "@/lib/valuation";

const SHORT = ["Sangat under", "Under", "Wajar", "Over", "Sangat over"];
// hijau (murah) di kiri -> kuning -> merah (mahal) di kanan; titik henti sejajar dengan posisi level (10/30/50/70/90%)
const TRACK = "linear-gradient(to right,#15803d 0%,#22c55e 10%,#84cc16 30%,#eab308 50%,#f97316 70%,#dc2626 90%,#991b1b 100%)";

// Bar posisi harga di antara lima level. showLabels=true menampilkan nama + harga tiap level.
export default function ValueBar({ levels, pos, showLabels = false }: { levels: Levels; pos: Position | null; showLabels?: boolean }) {
  return (
    <div className="w-full">
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full" style={{ background: TRACK }} />
        {LEVEL_KEYS.map((k, i) => (
          <span
            key={k}
            className="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-white/90 mix-blend-normal"
            style={{ left: `${10 + i * 20}%` }}
            aria-hidden
          />
        ))}
        {pos && (
          <span
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow ring-1 ring-slate-900/30"
            style={{ left: `${pos.x}%` }}
            title={`Harga sekarang: ${pos.label}`}
            role="img"
            aria-label={`Harga sekarang berada di zona ${pos.label}`}
          />
        )}
      </div>
      {showLabels && (
        <div className="relative mt-1 h-7">
          {LEVEL_KEYS.map((k, i) => (
            <div key={k} className="absolute top-0 w-[20%] -translate-x-1/2 text-center leading-tight" style={{ left: `${10 + i * 20}%` }}>
              <div className="text-[10px] font-medium" style={{ color: LEVEL_HEX[k] }}>{SHORT[i]}</div>
              <div className="text-[10px] tabular-nums text-slate-500">{fmtPrice(levels[k])}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

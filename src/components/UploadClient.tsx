"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import { fetchAll, supabaseBrowser } from "@/lib/supabase-browser";
import { INDEX_TICKER } from "@/lib/config";
import { checkHeaders, dedupe, PriceRow, validateRow } from "@/lib/csv";
import { checkCoverage, checkDates, findPriceAnomalies, sortFlags, summarizeFlags, type QualityFlag } from "@/lib/quality";
import { positionsNearSl, summarizeNight, topPicksFromRows, type NightSummary } from "@/lib/pipeline";

const CHUNK = 3000; // baris per request ke /api/upload

export default function UploadClient() {
  const db = supabaseBrowser();
  const [email, setEmail] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [authErr, setAuthErr] = useState<string | null>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [rebuild, setRebuild] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [progress, setProgress] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [summary, setSummary] = useState<NightSummary | null>(null);
  const [review, setReview] = useState<{ flags: QualityFlag[]; decide: (ok: boolean) => void } | null>(null);

  // Tampilkan rincian temuan di modal dan tunggu keputusan pengguna (true = lanjut simpan, false = batal)
  const askReview = (flags: QualityFlag[]) =>
    new Promise<boolean>((resolve) =>
      setReview({
        flags,
        decide: (ok) => {
          setReview(null);
          resolve(ok);
        },
      })
    );
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    db.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null));
    const { data: sub } = db.auth.onAuthStateChange((_e, s) => setEmail(s?.user.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, [db]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log]);

  const say = (m: string) => setLog((l) => [...l, m]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr(null);
    const { error } = await db.auth.signInWithPassword({ email: loginEmail, password: loginPass });
    if (error) setAuthErr(error.message);
  }

  async function token(): Promise<string> {
    const { data } = await db.auth.getSession();
    if (!data.session) throw new Error("Sesi login berakhir, silakan login ulang.");
    return data.session.access_token;
  }

  async function post(url: string, body: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
    return json;
  }

  function parseFile(file: File) {
    return new Promise<Papa.ParseResult<Record<string, string>>>((resolve, reject) => {
      Papa.parse<Record<string, string>>(file, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (h) => h.replace(/^\uFEFF/, "").trim(),
        complete: resolve,
        error: reject,
      });
    });
  }

  async function get(url: string) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await token()}` } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
    return json;
  }

  async function run() {
    if (files.length === 0) return;
    setBusy(true);
    setDone(false);
    setLog([]);
    setSummary(null);
    setProgress(0);
    let totalSaved = 0;

    try {
      // ---- 1) Baca + validasi semua file (belum menyimpan apa pun)
      type Parsed = { f: File; total: number; rows: PriceRow[]; errors: number };
      const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
      const parsedFiles: Parsed[] = [];
      for (const f of sorted) {
        const parsed = await parseFile(f);
        const hdr = checkHeaders(parsed.meta.fields);
        if (hdr) {
          say(`✗ ${f.name}: ${hdr}. File dilewati.`);
          continue;
        }
        const ok: PriceRow[] = [];
        let skipped = 0, errors = 0;
        const errSample: string[] = [];
        for (const rec of parsed.data) {
          const r = validateRow(rec);
          if (r.status === "ok") ok.push(r.row);
          else if (r.status === "skipped") skipped++;
          else {
            errors++;
            if (errSample.length < 5) errSample.push(r.reason);
          }
        }
        const rows = dedupe(ok);
        say(`${f.name}: ${parsed.data.length} baris → ${rows.length} valid, ${skipped} dilewati (OHLC kosong), ${errors} error`);
        errSample.forEach((m) => say(`   ! ${m}`));
        parsedFiles.push({ f, total: parsed.data.length, rows, errors });
      }
      const allRows = parsedFiles.flatMap((p) => p.rows);
      if (allRows.length === 0) {
        say("✗ Tidak ada baris valid untuk disimpan.");
        return;
      }
      const maxDate = allRows.reduce((m, r) => (r.date > m ? r.date : m), "");
      const hasIndex = allRows.some((r) => r.ticker === INDEX_TICKER);
      setProgress(8);

      // ---- 2) Pemeriksaan kualitas data terhadap isi database (hari terlewat, ticker hilang, lonjakan harga/split)
      say("Memeriksa kualitas data…");
      let lastDbDate: string | null = null;
      const lastClose = new Map<string, { date: string; close: number }>();
      const prevTickers = new Set<string>();
      try {
        const latest = await fetchAll<any>((from, to) => db.from("screener_latest").select("ticker,date,close").range(from, to));
        for (const r of latest) {
          lastClose.set(r.ticker, { date: r.date, close: Number(r.close) });
          if (!lastDbDate || r.date > lastDbDate) lastDbDate = r.date;
        }
        for (const r of latest) if (r.date === lastDbDate) prevTickers.add(r.ticker);
      } catch (e: any) {
        say(`! Pembanding dengan database dilewati: ${e.message ?? e}`);
      }
      const perDate = new Map<string, Set<string>>();
      for (const r of allRows) {
        let set = perDate.get(r.date);
        if (!set) perDate.set(r.date, (set = new Set()));
        set.add(r.ticker);
      }
      const counts = [...perDate].map(([date, set]) => ({ date, n: set.size }));
      const firstNew = [...perDate.keys()].filter((d) => lastDbDate === null || d > lastDbDate).sort()[0];
      const missing = firstNew ? [...prevTickers].filter((t) => !perDate.get(firstNew)!.has(t)) : [];
      const flags = [
        ...checkDates(allRows.map((r) => r.date), lastDbDate),
        ...checkCoverage(counts, lastDbDate ? { date: lastDbDate, n: prevTickers.size } : null, missing),
        ...findPriceAnomalies(allRows, lastClose),
      ];
      const fsum = summarizeFlags(flags);
      if (fsum.total === 0) say("✓ Tidak ada temuan kualitas data.");
      else {
        say(`Temuan: ${fsum.high} tinggi · ${fsum.warn} peringatan · ${fsum.info} info`);
        sortFlags(flags)
          .filter((f) => f.severity !== "info")
          .slice(0, 15)
          .forEach((f) => say(`   ${f.severity === "high" ? "‼" : "!"} ${f.message}`));
      }
      if (fsum.high > 0) {
        say(`Menunggu keputusan: ${fsum.high} temuan tinggi perlu diperiksa…`);
        if (!(await askReview(sortFlags(flags)))) {
          say("Dibatalkan: tidak ada data yang disimpan.");
          return;
        }
        say("Dilanjutkan setelah pemeriksaan.");
      }

      // ---- 3) Simpan, file demi file
      for (let fi = 0; fi < parsedFiles.length; fi++) {
        const { f, total, rows, errors } = parsedFiles[fi];
        const dates = rows.map((r) => r.date).sort();
        for (let i = 0; i < rows.length; i += CHUNK) {
          const chunk = rows.slice(i, i + CHUNK);
          const last = i + CHUNK >= rows.length;
          const res = await post("/api/upload", {
            rows: chunk,
            log: last
              ? {
                  filename: f.name,
                  rows_total: total,
                  rows_ok: rows.length,
                  rows_failed: errors,
                  date_min: dates[0] ?? null,
                  date_max: dates[dates.length - 1] ?? null,
                }
              : undefined,
          });
          totalSaved += res.saved ?? 0;
        }
        setProgress(8 + ((fi + 1) / parsedFiles.length) * 42);
      }

      say(`✓ Tersimpan ${totalSaved} baris harga${maxDate ? ` (tanggal terbaru: ${maxDate})` : ""}.`);
      if (!hasIndex) {
        say(`! Catatan: Data ${INDEX_TICKER} (IHSG) tidak ditemukan di batch ini — pastikan ikut diunggah agar rezim pasar sinkron.`);
      }

      // ---- 4) Hitung ulang Supertrend, bertahap
      say(`Menghitung Supertrend (${rebuild ? "rebuild riwayat 120 bar" : "15 bar terakhir"})…`);
      let offset: number | null = 0;
      let insufficient = 0;
      while (offset !== null) {
        const res: any = await post("/api/recompute", { offset, limit: 40, keep: rebuild ? 120 : 15 });
        insufficient += res.insufficient ?? 0;
        offset = res.nextOffset;
        const doneCount = offset === null ? res.total : offset;
        setProgress(50 + (res.total ? (doneCount / res.total) * 45 : 45));
      }
      say(`✓ Selesai.${insufficient ? ` ${insufficient} ticker punya <10 bar sehingga belum dihitung.` : ""}`);

      // ---- 4b) Hitung dan simpan skor harian di server (daily_scores); gagal tidak menghentikan proses
      say("Menghitung dan menyimpan skor…");
      let scored: { date: string | null; scored: number; topPicks: { ticker: string; score: number }[] } | null = null;
      try {
        scored = await post("/api/scores", {});
        say(`✓ Skor tersimpan: ${scored!.scored} saham (${scored!.topPicks.length} Top Pick) untuk ${scored!.date}.`);
      } catch (e: any) {
        scored = null;
        say(`! Skor belum tersimpan (sudah jalankan migrasi 005?): ${e.message ?? e}`);
      }
      setProgress(96);

      // ---- 4c) Forward test: evaluasi hasil sinyal (simulasi aturan SOP); gagal tidak menghentikan proses
      say("Mengevaluasi hasil sinyal (forward test)…");
      try {
        const fw = await post("/api/forward", {});
        say(`✓ Forward test: ${fw.evaluated} sinyal dievaluasi (${fw.done} selesai, ${fw.open} terbuka, ${fw.skipped} dibatalkan, ${fw.waiting} menunggu).`);
      } catch (e: any) {
        say(`! Forward test belum diperbarui (sudah jalankan migrasi 006?): ${e.message ?? e}`);
      }
      setProgress(97);

      // ---- 5) Simpan temuan kualitas (tidak menggagalkan proses bila gagal)
      if (flags.length > 0) {
        try {
          await post("/api/quality", { flags: sortFlags(flags).slice(0, 500) });
        } catch (e: any) {
          say(`! Temuan kualitas belum tersimpan (sudah jalankan migrasi 008?): ${e.message ?? e}`);
        }
      }

      // ---- 6) Ringkasan malam: Top Pick, posisi dekat SL, kualitas data
      say("Menyusun ringkasan…");
      let night: NightSummary | null = null;
      try {
        // Bila skor tersimpan berhasil, cukup kolom ringan; bila tidak, hitung Top Pick di browser (cara lama)
        const rows = await fetchAll<any>((from, to) =>
          db.from("screener_latest").select(scored ? "ticker,date,close" : "*").range(from, to)
        );
        const { date, picks } = scored ? { date: scored.date, picks: scored.topPicks } : topPicksFromRows(rows);
        const closeByTicker = new Map<string, number>(rows.filter((r) => r.date === date).map((r): [string, number] => [r.ticker as string, Number(r.close)]));
        let nearSl: { ticker: string; hit: boolean }[] | null = null;
        try {
          const pj = await get("/api/portfolio?status=OPEN");
          nearSl = positionsNearSl(
            ((pj.positions ?? []) as any[]).map((p) => ({ ticker: p.ticker, sl_installed: p.sl_installed === null ? null : Number(p.sl_installed), buy_price: Number(p.buy_price) })),
            closeByTicker
          );
        } catch {
          nearSl = null;
        }
        night = summarizeNight({ date, tickers: closeByTicker.size, picks, flags, nearSl });
      } catch (e: any) {
        say(`! Ringkasan tidak dapat disusun: ${e.message ?? e}`);
      }
      setSummary(night);
      setProgress(100);
      setDone(true);
    } catch (e: any) {
      say(`✗ Gagal: ${e.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  if (email === null) {
    return (
      <form onSubmit={login} className="mx-auto max-w-sm space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold">Login admin</h1>
        <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="Email" className={inputCls} />
        <input type="password" required value={loginPass} onChange={(e) => setLoginPass(e.target.value)} placeholder="Password" className={inputCls} />
        {authErr && <p className="text-sm text-rose-600">{authErr}</p>}
        <button className="w-full rounded-lg bg-slate-900 py-2 text-sm font-medium text-white hover:bg-slate-800">Masuk</button>
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Upload data harian</h1>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/performance" className="text-slate-500 hover:text-slate-800">
            Performa
          </Link>
          <Link href="/lab" className="text-slate-500 hover:text-slate-800">
            Lab
          </Link>
          <Link href="/forward" className="text-slate-500 hover:text-slate-800">
            Forward test
          </Link>
          <Link href="/admin/health" className="text-slate-500 hover:text-slate-800">
            Kesehatan data
          </Link>
          <button onClick={() => db.auth.signOut()} className="text-slate-500 hover:text-slate-800">
            Keluar ({email})
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        Format kolom: <code className="rounded bg-slate-100 px-1">Ticker, Date/Time, Open, High, Low, Close, Volume(Unit)</code>.
        Tanggal <code className="rounded bg-slate-100 px-1">dd/mm/yyyy</code> atau <code className="rounded bg-slate-100 px-1">yyyy-mm-dd</code>.
        Ticker otomatis menjadi <code className="rounded bg-slate-100 px-1">XXXX.JK</code>. Anda boleh memilih banyak file sekaligus;
        mengunggah ulang data yang sama aman (di-upsert).
      </div>

      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-white p-8 text-center hover:border-emerald-500">
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          disabled={busy}
          className="hidden"
          onChange={(e) => {
            setFiles(Array.from(e.target.files ?? []));
            setDone(false);
          }}
        />
        <div className="text-slate-700">
          {files.length ? `${files.length} file dipilih` : "Klik untuk memilih file CSV (boleh banyak)"}
        </div>
        {files.length > 0 && (
          <div className="mt-2 text-xs text-slate-500">
            {files.slice(0, 5).map((f) => f.name).join(", ")}
            {files.length > 5 ? ` … +${files.length - 5}` : ""}
          </div>
        )}
      </label>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={rebuild} onChange={(e) => setRebuild(e.target.checked)} disabled={busy} />
        Rebuild riwayat Supertrend 120 bar (centang untuk backfill awal; tidak perlu untuk upload harian)
      </label>

      <button
        onClick={run}
        disabled={busy || files.length === 0}
        className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Memproses…" : "Upload & hitung Supertrend"}
      </button>

      {done && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span className="font-medium">Data EOD siap dianalisis.</span>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/portfolio"
              className="rounded-lg border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Cek Portofolio →
            </Link>
            <Link
              href="/"
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Buka Screener EOD →
            </Link>
          </div>
        </div>
      )}

      {summary && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            summary.level === "high"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : summary.level === "warn"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <div className="font-semibold">Ringkasan malam</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {summary.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}

      {review && <ReviewModal flags={review.flags} onDecide={review.decide} />}

      {(busy || log.length > 0) && (
        <div className="space-y-2">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <div ref={logRef} className="max-h-72 overflow-y-auto rounded-lg bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">
            {log.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewModal({ flags, onDecide }: { flags: QualityFlag[]; onDecide: (ok: boolean) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDecide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDecide]);

  const high = flags.filter((f) => f.severity === "high");
  const warn = flags.filter((f) => f.severity === "warn");
  const info = flags.filter((f) => f.severity === "info");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="review-title">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 id="review-title" className="text-lg font-semibold text-slate-900">
            Periksa temuan sebelum menyimpan
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Belum ada data yang disimpan. Periksa daftar di bawah; bila wajar (mis. pergerakan besar yang memang terjadi), pilih Lanjutkan simpan. Klik kode saham untuk membuka grafiknya di tab baru.
          </p>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <FlagSection title={`Perlu diperiksa (${high.length})`} flags={high} tone="high" open />
          {warn.length > 0 && <FlagSection title={`Peringatan (${warn.length})`} flags={warn} tone="warn" />}
          {info.length > 0 && <FlagSection title={`Info (${info.length})`} flags={info} tone="info" />}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button onClick={() => onDecide(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Batal (jangan simpan)
          </button>
          <button onClick={() => onDecide(true)} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Lanjutkan simpan
          </button>
        </div>
      </div>
    </div>
  );
}

function FlagSection({ title, flags, tone, open = false }: { title: string; flags: QualityFlag[]; tone: "high" | "warn" | "info"; open?: boolean }) {
  const cls = tone === "high" ? "border-rose-200 bg-rose-50/50" : tone === "warn" ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-slate-50";
  return (
    <details open={open} className={`rounded-xl border px-3 py-2 ${cls}`}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-800">{title}</summary>
      <ul className="mt-1 divide-y divide-slate-200/70">
        {flags.map((f, i) => (
          <FlagRow key={`${f.ticker}-${f.date}-${f.type}-${i}`} f={f} />
        ))}
      </ul>
    </details>
  );
}

function FlagRow({ f }: { f: QualityFlag }) {
  const prev = Number(f.detail.prevClose);
  const now = Number(f.detail.close);
  const hasPrice = Number.isFinite(prev) && Number.isFinite(now) && prev > 0;
  const pct = hasPrice ? ((now / prev - 1) * 100).toFixed(1) : null;
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5">
      {f.ticker ? (
        <a href={`/stock/${f.ticker}`} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 hover:underline">
          {f.ticker.replace(".JK", "")}
        </a>
      ) : (
        <span className="font-semibold text-slate-700">Umum</span>
      )}
      <span className="text-xs text-slate-500">
        {f.date} · {f.type}
      </span>
      {hasPrice ? (
        <span className="tabular-nums text-slate-800">
          {prev.toLocaleString("id-ID")} → {now.toLocaleString("id-ID")} ({Number(pct) > 0 ? "+" : ""}
          {pct}%){f.type === "SPLIT_DICURIGAI" ? " · mirip split/rights" : ""}
        </span>
      ) : (
        <span className="text-slate-700">{f.message}</span>
      )}
    </li>
  );
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500";
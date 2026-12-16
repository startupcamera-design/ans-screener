// Pembacaan Supabase yang tahan gangguan: ambil semua halaman + ulangi otomatis bila timeout/jaringan.
// Dipisah dari supabase-browser.ts agar bisa diuji tanpa klien Supabase (tests/paging.test.ts).

type PgErr = { message: string; code?: string };

/** Kesalahan sementara yang pantas dicoba lagi (statement timeout, gateway, jaringan). */
export function isTransient(e: PgErr | null | undefined): boolean {
  if (!e) return false;
  if (e.code === "57014") return true; // statement timeout (PostgreSQL)
  return /timeout|timed out|failed to fetch|fetch failed|network|econn|socket|\b50[234]\b|gateway/i.test(e.message);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Jalankan permintaan; ulangi (maks `tries` kali) bila hasilnya kesalahan sementara. Kesalahan lain dikembalikan apa adanya. */
export async function withRetry<T extends { error: PgErr | null }>(fn: () => PromiseLike<T>, tries = 3, delayMs = 700): Promise<T> {
  let last: T | undefined;
  for (let i = 0; i < tries; i++) {
    try {
      last = await fn();
    } catch (e: any) {
      if (i === tries - 1) throw e;
      await sleep(delayMs * (i + 1));
      continue;
    }
    if (!isTransient(last.error)) return last;
    if (i < tries - 1) await sleep(delayMs * (i + 1));
  }
  return last as T;
}

// Supabase membatasi 1000 baris per request: ambil semua halaman (tiap halaman diulang bila timeout).
export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PgErr | null }>,
  pageSize = 1000,
  retry: { tries?: number; delayMs?: number } = {}
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => build(from, from + pageSize - 1), retry.tries ?? 3, retry.delayMs ?? 700);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
  }
  return all;
}

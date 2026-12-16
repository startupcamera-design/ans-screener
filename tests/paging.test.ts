// Pembacaan berhalaman + ulang otomatis (src/lib/paging.ts).
import assert from "node:assert/strict";
import { fetchAll, isTransient, withRetry } from "../src/lib/paging.ts";

/* ---- kesalahan sementara */
assert.equal(isTransient(null), false);
assert.equal(isTransient({ message: "canceling statement due to statement timeout" }), true);
assert.equal(isTransient({ message: "x", code: "57014" }), true);
assert.equal(isTransient({ message: "TypeError: Failed to fetch" }), true);
assert.equal(isTransient({ message: "504 Gateway Timeout" }), true);
assert.equal(isTransient({ message: 'permission denied for table "x"', code: "42501" }), false);
assert.equal(isTransient({ message: 'column "x" does not exist', code: "42703" }), false);

/* ---- withRetry */
type R = { error: { message: string; code?: string } | null; data: number | null };
let calls = 0;
let r: R = await withRetry(async (): Promise<R> => (++calls < 3 ? { error: { message: "statement timeout" }, data: null } : { error: null, data: 1 }), 3, 1);
assert.equal(calls, 3);
assert.equal(r.data, 1);
calls = 0;
r = await withRetry(async (): Promise<R> => (calls++, { error: { message: "permission denied", code: "42501" }, data: null }), 3, 1);
assert.equal(calls, 1); // kesalahan non-sementara tidak diulang
assert.equal(r.error?.code, "42501");
calls = 0;
r = await withRetry(async (): Promise<R> => (calls++, { error: { message: "statement timeout" }, data: null }), 3, 1);
assert.equal(calls, 3); // menyerah setelah 3 kali dan mengembalikan kesalahan terakhir
assert.match(r.error!.message, /timeout/);
calls = 0;
r = await withRetry(async (): Promise<R> => { if (++calls < 2) throw new Error("jaringan putus"); return { error: null, data: 2 }; }, 3, 1);
assert.equal(r.data, 2); // pengecualian dilempar (bukan objek error) juga diulang
await assert.rejects(() => withRetry(async () => { throw new Error("selalu gagal"); }, 2, 1), /selalu gagal/);

/* ---- fetchAll */
const rows = Array.from({ length: 2500 }, (_, i) => i);
const page = (from: number, to: number) => Promise.resolve({ data: rows.slice(from, to + 1), error: null });
assert.deepEqual(await fetchAll(page), rows);
assert.deepEqual(await fetchAll(page, 500), rows);
assert.deepEqual(await fetchAll((f, t) => Promise.resolve({ data: [], error: null })), []);
assert.deepEqual(await fetchAll((f, t) => Promise.resolve({ data: null, error: null })), []);
assert.equal((await fetchAll(page, 2500)).length, 2500); // halaman pas penuh → satu permintaan tambahan kosong lalu berhenti

// satu halaman timeout dua kali lalu berhasil: hasil tetap lengkap
const seen: number[] = [];
let failLeft = 2;
const flaky = (from: number, to: number) => {
  seen.push(from);
  if (from === 1000 && failLeft-- > 0) return Promise.resolve({ data: null, error: { message: "canceling statement due to statement timeout", code: "57014" } });
  return page(from, to);
};
assert.deepEqual(await fetchAll(flaky, 1000, { delayMs: 1 }), rows);
assert.equal(seen.filter((x) => x === 1000).length, 3);

// kesalahan permanen langsung dilempar (tanpa mengulang)
let n = 0;
await assert.rejects(
  () => fetchAll(() => (n++, Promise.resolve({ data: null, error: { message: "permission denied", code: "42501" } })), 1000, { delayMs: 1 }),
  /permission denied/
);
assert.equal(n, 1);
// timeout terus-menerus: dilempar setelah percobaan habis
await assert.rejects(() => fetchAll(() => Promise.resolve({ data: null, error: { message: "statement timeout" } }), 1000, { tries: 2, delayMs: 1 }), /timeout/);
console.log("paging OK");

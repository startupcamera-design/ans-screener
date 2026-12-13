// Menjalankan semua tests/*.test.ts (tanpa perlu mendaftar satu per satu). Lintas-platform (Windows/Linux/macOS).
//   npm test                 → semua tes (golden terakhir)
//   npm test -- scoring csv  → hanya tes yang namanya memuat kata tersebut
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const register = pathToFileURL(join(dir, "register.mjs")).href;
const filters = process.argv.slice(2);

let files = readdirSync(dir).filter((f) => f.endsWith(".test.ts")).sort();
files = [...files.filter((f) => f !== "golden.test.ts"), ...files.filter((f) => f === "golden.test.ts")]; // golden paling lambat → terakhir
if (filters.length) files = files.filter((f) => filters.some((x) => f.includes(x)));
if (files.length === 0) {
  console.error("Tidak ada file tes yang cocok.");
  process.exit(1);
}

const t0 = Date.now();
for (const f of files) {
  console.log(`\n▶ ${f}`);
  const t = Date.now();
  const r = spawnSync(
    process.execPath,
    ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--experimental-strip-types", "--import", register, join(dir, f)],
    { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  );
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.status === 0 && !(r.stdout ?? "").trim()) {
    // Setiap tes mencetak baris "... OK" di akhir. Tanpa keluaran berarti tes tidak sampai ke baris penutupnya.
    console.warn(`  ⚠ ${f} selesai (kode 0) tetapi TIDAK mencetak apa pun; periksa dengan: node --experimental-strip-types --import ./tests/register.mjs tests/${f}`);
  }
  if (r.status !== 0) {
    console.error(`\n✗ GAGAL: ${f} (kode ${r.status ?? r.signal})`);
    process.exit(r.status ?? 1);
  }
  console.log(`  (${((Date.now() - t) / 1000).toFixed(1)} dtk)`);
}
console.log(`\n✓ ${files.length} file tes lulus dalam ${((Date.now() - t0) / 1000).toFixed(1)} dtk`);

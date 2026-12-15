// Menjalankan backtest-sop untuk beberapa varian pada data yang SAMA lalu mengekspor backtest-run.json tiap varian.
//   npm run lab -- <folder-csv> [--variants id1,id2,...] [--out lab-out]
// Tanpa --variants: seluruh varian di src/lib/variants.ts (SL-0..SL-7 + challenger).
// Hasilnya diunggah lewat halaman /lab (Impor hasil backtest).
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { VARIANTS } from "../src/lib/variants";
import { exportRun } from "./lab-export";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const csvDir = args.find((a, i) => !a.startsWith("--") && (i === 0 || !args[i - 1].startsWith("--")));
if (!csvDir) {
  console.error("Pemakaian: npm run lab -- <folder-csv> [--variants id1,id2] [--out lab-out]");
  process.exit(2);
}
const outRoot = resolve(opt("--out") ?? "lab-out");
const ids = opt("--variants") ? String(opt("--variants")).split(",").map((s) => s.trim()).filter(Boolean) : VARIANTS.map((v) => v.id);
for (const id of ids) if (!VARIANTS.some((v) => v.id === id)) {
  console.error(`Varian tidak dikenal: ${id}. Pilihan: ${VARIANTS.map((v) => v.id).join(", ")}`);
  process.exit(2);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const register = pathToFileURL(join(root, "tests", "register.mjs")).href;
mkdirSync(outRoot, { recursive: true });
const t0 = Date.now();
let ok = 0;
for (const [i, id] of ids.entries()) {
  const out = join(outRoot, id);
  const t = Date.now();
  process.stdout.write(`[${i + 1}/${ids.length}] ${id} … `);
  const r = spawnSync(
    process.execPath,
    ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--experimental-strip-types", "--import", register, join(root, "scripts", "backtest-sop.ts"), resolve(csvDir), "--variant", id, "--out", out, "--dump"],
    { stdio: ["ignore", "ignore", "inherit"], cwd: root }
  );
  if (r.status !== 0) {
    console.log(`GAGAL (kode ${r.status})`);
    continue;
  }
  const run = exportRun(out, id);
  console.log(`selesai (${((Date.now() - t) / 1000).toFixed(0)} dtk): ${run.trades.length} transaksi`);
  ok++;
}
console.log(`\n${ok}/${ids.length} varian berhasil dalam ${((Date.now() - t0) / 60000).toFixed(1)} menit.`);
console.log(`Unggah berkas ${join(outRoot, "<varian>", "backtest-run.json")} lewat halaman /lab (Impor hasil backtest).`);
process.exit(ok === ids.length ? 0 : 1);

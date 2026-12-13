// Pembaca .env.local sederhana untuk skrip CLI (tanpa dependensi).
import { existsSync, readFileSync } from "node:fs";

export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || m[1].startsWith("#")) continue;
    out[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
  return out;
}

/** Nilai dari environment, lalu .env.local */
export function loadEnv(): Record<string, string | undefined> {
  const fromFile = existsSync(".env.local") ? parseEnvFile(readFileSync(".env.local", "utf8")) : {};
  return { ...fromFile, ...(process.env as Record<string, string | undefined>) };
}

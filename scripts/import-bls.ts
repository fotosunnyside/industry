/**
 * Imports BLS OEWS wages as Industry reference labor rates.
 *
 *   npm run data:bls -- --file ~/Downloads/oesm24st.zip [--year 2024]
 *   npm run data:bls -- --download --year 2024      (national + state + metro files)
 *
 * BLS blocks automated downloads that don't identify a contact, so --download needs
 * BLS_CONTACT_EMAIL (an address BLS can reach about the traffic). Downloading in a
 * browser from https://www.bls.gov/oes/tables.htm and using --file works without it.
 * Runs with `--conditions=react-server` so server-only modules can be imported.
 */
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

import fs from "node:fs";
import path from "node:path";
import { createSql } from "@/lib/db";
import { importOewsWages, readOewsFile } from "@/lib/bls/import";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function download(year: number): Promise<{ name: string; data: Buffer }[]> {
  const contact = process.env.BLS_CONTACT_EMAIL;
  if (!contact) throw new Error("Set BLS_CONTACT_EMAIL to download from BLS, or download the files in a browser and pass --file.");
  const yy = String(year).slice(2);
  const out: { name: string; data: Buffer }[] = [];
  for (const kind of ["nat", "st", "ma"]) {
    const name = `oesm${yy}${kind}.zip`;
    const url = `https://www.bls.gov/oes/special-requests/${name}`;
    process.stdout.write(`Downloading ${url}… `);
    const res = await fetch(url, { headers: { "User-Agent": `IndustryEstimating/1.0 (${contact})` } });
    if (!res.ok) throw new Error(`BLS returned ${res.status} for ${name}. Check the year, or download it in a browser.`);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.subarray(0, 2).toString("latin1") !== "PK") throw new Error(`BLS did not return a zip for ${name} (access may have been refused).`);
    console.log(`${(data.length / 1e6).toFixed(1)} MB`);
    out.push({ name, data });
  }
  return out;
}

async function main() {
  const yearArg = arg("year") ? Number(arg("year")) : null;
  const files: { name: string; data: Buffer }[] = [];
  if (process.argv.includes("--download")) {
    if (!yearArg) throw new Error("--download needs --year (e.g. --year 2024).");
    files.push(...(await download(yearArg)));
  } else {
    const file = arg("file");
    if (!file) throw new Error("Pass --file <path> or --download --year <yyyy>.");
    files.push({ name: path.basename(file), data: fs.readFileSync(file) });
  }
  const sql = createSql();
  try {
    for (const f of files) {
      const parsed = await readOewsFile(f.data, f.name);
      const summary = await sql.begin((tx) => importOewsWages(tx, parsed, { userId: null, fileName: f.name, year: yearArg, format: f.name.endsWith(".csv") ? "CSV" : "XLSX" }));
      console.log(
        `${f.name}: ${summary.inserted} rates imported (${Object.entries(summary.byAreaType).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(", ") || "none new"}), ` +
          `${summary.alreadyPresent} already present, ${summary.regionsCreated} regions created, ${summary.skipped} rows without a published wage.`,
      );
    }
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

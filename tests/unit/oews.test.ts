import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/imports";
import { parseOewsNumber, parseOewsTable, referenceWage, SOC_BY_ROLE, yearFromFileName } from "@/lib/bls/oews";
import { readOewsFile } from "@/lib/bls/import";

// Test fixture in the official OEWS column layout. Values are made up for tests, not BLS data.
const csv = fs.readFileSync(path.join(import.meta.dirname, "../fixtures/oews-sample.csv"), "utf8");

describe("BLS OEWS parsing", () => {
  const t = parseCsv(csv);
  const result = parseOewsTable(t.headers, t.rows, { fileName: "state_M2024_dl.csv" });

  it("keeps only mapped construction occupations, cross-industry rows", () => {
    expect(result.wages.map((w) => `${w.areaType}:${w.roleCode}`)).toEqual(["NATIONAL:CARPENTER", "STATE:CARPENTER", "STATE:ROOFER", "STATE:SUPERVISOR", "METRO:CARPENTER"]);
  });

  it("reads area, state and wage percentiles", () => {
    const tampa = result.wages.find((w) => w.areaType === "METRO")!;
    expect(tampa).toMatchObject({ areaCode: "45300", state: "FL", hourlyMedian: 23, hourlyP25: 19.5, hourlyP75: 28, employment: 8000 });
    expect(referenceWage(tampa)).toBe(23);
  });

  it("falls back to the mean when the median is above the BLS reporting cap", () => {
    const sup = result.wages.find((w) => w.roleCode === "SUPERVISOR")!;
    expect(sup.hourlyMedian).toBeNull();
    expect(sup.topCoded).toBe(true);
    expect(referenceWage(sup)).toBe(40);
  });

  it("skips rows with no published wage instead of guessing", () => {
    expect(result.wages.some((w) => w.roleCode === "FENCE-INSTALLER")).toBe(false);
    expect(result.skipped).toHaveLength(1);
  });

  it("detects the survey year from BLS file names", () => {
    expect(result.year).toBe(2024);
    expect(yearFromFileName("oesm23ma.zip")).toBe(2023);
    expect(yearFromFileName("wages.csv")).toBeNull();
  });

  it("understands BLS markers", () => {
    expect(parseOewsNumber("#")).toEqual({ value: null, topCoded: true });
    expect(parseOewsNumber("**")).toEqual({ value: null, topCoded: false });
    expect(parseOewsNumber("1,234.5")).toEqual({ value: 1234.5, topCoded: false });
  });

  it("rejects files that aren't OEWS", () => {
    expect(() => parseOewsTable(["Name", "Price"], [])).toThrow(/OEWS/);
  });

  it("maps every Industry labor role to a SOC code", () => {
    expect(Object.keys(SOC_BY_ROLE)).toHaveLength(16);
    expect(new Set(Object.values(SOC_BY_ROLE).map((v) => v.soc)).size).toBe(16);
  });

  it("reads the data file inside a BLS zip", async () => {
    const zip = zipSync({ "oesm24st/state_M2024_dl.csv": new TextEncoder().encode(csv), "oesm24st/field_descriptions.csv": new TextEncoder().encode("x") });
    const r = await readOewsFile(Buffer.from(zip), "oesm24st.zip");
    expect(r.wages).toHaveLength(5);
    expect(r.year).toBe(2024);
  });
});

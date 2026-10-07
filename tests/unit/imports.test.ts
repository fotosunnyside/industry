import { describe, expect, it } from "vitest";
import { detectFormat, flagPriceOutliers, parseCsv, parseJson, sheetToTable, suggestMapping, validateRows } from "@/lib/imports";

describe("import parsing", () => {
  it("detects formats by extension", () => {
    expect(detectFormat("prices.CSV")).toBe("CSV");
    expect(detectFormat("data.json")).toBe("JSON");
    expect(detectFormat("book.xlsx")).toBe("XLSX");
    expect(detectFormat("macro.xlsm")).toBeNull();
  });

  it("parses CSV with quotes, BOM and blank lines", () => {
    const t = parseCsv('﻿Name,Price\n"Shingles, arch",36.5\n\nOSB,14\n');
    expect(t.headers).toEqual(["Name", "Price"]);
    expect(t.rows).toEqual([["Shingles, arch", "36.5"], ["OSB", "14"]]);
  });

  it("parses JSON arrays and { rows } objects", () => {
    expect(parseJson('[{"a":1,"b":"x"},{"a":2}]')).toMatchObject({ headers: ["a", "b"], rows: [["1", "x"], ["2", ""]] });
    expect(parseJson('{"rows":[{"a":1}]}').rows).toEqual([["1"]]);
    expect(() => parseJson('{"a":1}')).toThrow();
  });

  it("normalizes spreadsheet rows", () => {
    const t = sheetToTable([["Code", "Price"], [null, null], ["A", 5], ["B"]]);
    expect(t.rows).toEqual([["A", "5"], ["B", ""]]);
  });
});

describe("column mapping", () => {
  it("maps known headers and leaves unknown fields unmapped", () => {
    const m = suggestMapping(["Item Code", "Description", "Unit Price", "UOM", "Weird"], "PRICE_OBSERVATIONS");
    expect(m).toMatchObject({ itemCode: 0, name: 1, price: 2, unit: 3, observedAt: null });
  });
});

describe("row validation", () => {
  const map = { itemCode: 0, name: null, price: 1, unit: 2, observedAt: 3 };
  const now = new Date("2026-10-01");

  it("accepts clean rows and normalizes units and currency", () => {
    const [r] = validateRows("PRICE_OBSERVATIONS", map, [["MT-1", "$1,234.50", "sq ft", "2026-09-01"]], now);
    expect(r.status).toBe("VALID");
    expect(r.values.price).toBe(1234.5);
    expect(r.values.unit).toBe("SF");
  });

  it("rejects missing or invalid required values instead of guessing", () => {
    const rows = validateRows("PRICE_OBSERVATIONS", map, [["MT-1", "abc", "EA", ""], ["MT-1", "-3", "EA", ""], ["MT-1", "", "EA", ""]], now);
    expect(rows.map((r) => r.status)).toEqual(["ERROR", "ERROR", "ERROR"]);
  });

  it("sends uncertain rows to review", () => {
    const rows = validateRows("PRICE_OBSERVATIONS", map, [["MT-1", "5", "glorps", ""], ["MT-1", "5", "EA", "2027-06-01"], ["MT-1", "0", "EA", ""]], now);
    expect(rows.map((r) => r.status)).toEqual(["REVIEW", "REVIEW", "REVIEW"]);
  });

  it("requires an item code or name for prices", () => {
    const [r] = validateRows("PRICE_OBSERVATIONS", { itemCode: null, name: null, price: 0, unit: 1 }, [["5", "EA"]], now);
    expect(r.status).toBe("ERROR");
  });

  it("validates cost types for catalog items", () => {
    const m = { itemCode: 0, name: 1, costType: 2, unit: 3 };
    const rows = validateRows("COST_ITEMS", m, [["MT-1", "Board", "material", "EA"], ["MT-2", "Thing", "magic", "EA"]], now);
    expect(rows[0].values.costType).toBe("MATERIAL");
    expect(rows[1].status).toBe("ERROR");
  });

  it("flags batch price outliers for review", () => {
    const rows = validateRows("PRICE_OBSERVATIONS", map, [["A", "10", "EA", ""], ["A", "11", "EA", ""], ["A", "9", "EA", ""], ["A", "1000", "EA", ""]], now);
    const flagged = flagPriceOutliers(rows);
    expect(flagged.map((r) => r.status)).toEqual(["VALID", "VALID", "VALID", "REVIEW"]);
  });
});

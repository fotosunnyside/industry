/** Regions with 3-digit ZIP prefixes. Additional regions are data — no schema change required. */
function range(a: number, b: number): string[] {
  const out: string[] = [];
  for (let i = a; i <= b; i++) out.push(String(i).padStart(3, "0"));
  return out;
}

export const REGIONS: { code: string; name: string; kind: "NATIONAL" | "STATE"; prefixes: string[] }[] = [
  { code: "US", name: "United States (national)", kind: "NATIONAL", prefixes: [] },
  { code: "US-FL", name: "Florida", kind: "STATE", prefixes: range(320, 349) },
  { code: "US-TX", name: "Texas", kind: "STATE", prefixes: [...range(750, 799), "885"] },
  { code: "US-CA", name: "California", kind: "STATE", prefixes: range(900, 961) },
  { code: "US-NY", name: "New York", kind: "STATE", prefixes: range(100, 149) },
  { code: "US-GA", name: "Georgia", kind: "STATE", prefixes: [...range(300, 319), "398", "399"] },
  { code: "US-NC", name: "North Carolina", kind: "STATE", prefixes: range(270, 289) },
  { code: "US-AZ", name: "Arizona", kind: "STATE", prefixes: range(850, 865) },
  { code: "US-CO", name: "Colorado", kind: "STATE", prefixes: range(800, 816) },
  { code: "US-IL", name: "Illinois", kind: "STATE", prefixes: range(600, 629) },
  { code: "US-OH", name: "Ohio", kind: "STATE", prefixes: range(430, 459) },
  { code: "US-PA", name: "Pennsylvania", kind: "STATE", prefixes: range(150, 196) },
  { code: "US-WA", name: "Washington", kind: "STATE", prefixes: range(980, 994) },
  { code: "US-TN", name: "Tennessee", kind: "STATE", prefixes: range(370, 385) },
  { code: "US-MI", name: "Michigan", kind: "STATE", prefixes: range(480, 499) },
  { code: "US-VA", name: "Virginia", kind: "STATE", prefixes: [...range(220, 246), "201"] },
];

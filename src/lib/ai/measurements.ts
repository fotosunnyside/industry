/**
 * Deterministic measurement extraction from contractor language.
 * Only values actually present in the text are returned — nothing is guessed.
 */

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  single: 1,
  two: 2,
  pair: 2,
  couple: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  eighteen: 18,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};

/** Lowercases and turns number words into digits so patterns can be numeric ("six-foot" → "6-foot"). */
export function normalizeText(text: string): string {
  let t = ` ${text.toLowerCase()} `
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/×/g, "x")
    .replace(/\s+/g, " ");
  t = t.replace(/(\d),(\d{3})/g, "$1$2");
  for (const [w, n] of Object.entries(NUMBER_WORDS)) {
    if (w === "a" || w === "an") continue;
    t = t.replace(new RegExp(`\\b${w}\\b(?=[\\s-])`, "g"), String(n));
  }
  return t;
}

export interface ExtractedMeasurements {
  areaSf: number | null;
  roofSquares: number | null;
  linearFt: number | null;
  heightFt: number | null;
  roomDims: { length: number; width: number } | null;
  thicknessIn: number | null;
  sheets: number | null;
  amps: number | null;
  tons: number | null;
}

function num(s: string | undefined): number | null {
  if (!s) return null;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function extractMeasurements(raw: string): ExtractedMeasurements {
  const t = normalizeText(raw);
  const area = t.match(/(\d+(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|square\s*f(?:ee|oo)t|sf\b|sqft|ft2|ft²)/);
  const squares = t.match(/(\d+(?:\.\d+)?)\s*(?:roofing\s+)?squares?\b/);
  // Length: a number followed by LF/feet/ft/' that is NOT hyphenated (hyphenated = an adjective like "6-foot fence").
  const lengthMatch = t.match(/(?<![\d.-])(\d+(?:\.\d+)?)\s*(?:lf\b|lin(?:ear)?\.?\s*f(?:ee|oo)?t\b|linear\s+feet|feet\b|ft\b(?!\s*(?:tall|high|wide))|foot\b(?!\s*(?:tall|high|wide)))/);
  const height = t.match(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:foot|ft|')\s*(?:-\s*)?(?:tall|high)?\s*(?:white\s+|black\s+|tan\s+|wood\s+|cedar\s+)?(?:vinyl|wood|privacy|fence|cedar|aluminum|chain)/);
  const hyphenHeight = t.match(/(\d+(?:\.\d+)?)\s*-\s*(?:foot|ft)\b/);
  const dims = t.match(/(\d+(?:\.\d+)?)\s*(?:'|ft|feet)?\s*x\s*(\d+(?:\.\d+)?)/);
  const thickness = t.match(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:inch|in\b|")/);
  const sheets = t.match(/(\d+)\s*(?:sheets?|pieces?\s+of\s+(?:plywood|osb|decking))/);
  const amps = t.match(/(\d+)\s*(?:-\s*)?amps?\b/);
  const tons = t.match(/(\d+(?:\.\d+)?)\s*(?:-\s*)?ton\b/);

  let linearFt = num(lengthMatch?.[1]);
  // "8x10" style dims must not be read as lengths.
  if (dims && lengthMatch && (lengthMatch[1] === dims[1] || lengthMatch[1] === dims[2]) && !/\d\s*(lf|linear)/.test(lengthMatch[0])) {
    linearFt = null;
  }
  return {
    areaSf: num(area?.[1]),
    roofSquares: num(squares?.[1]),
    linearFt,
    heightFt: num(height?.[1]) ?? num(hyphenHeight?.[1]),
    roomDims: dims ? { length: Number(dims[1]), width: Number(dims[2]) } : null,
    thicknessIn: num(thickness?.[1]),
    sheets: num(sheets?.[1]),
    amps: num(amps?.[1]),
    tons: num(tons?.[1]),
  };
}

/** Finds a count directly attached to a noun, e.g. "4 recessed lights", "two gates". */
export function countOf(raw: string, noun: string): number | null {
  const t = normalizeText(raw);
  const re = new RegExp(`(\\d+)\\s+(?:[a-z0-9-]+\\s+){0,3}?${noun}`);
  const m = t.match(re);
  return m ? Number(m[1]) : null;
}

/** Width/size attached to a noun with a hyphenated unit, e.g. "4-foot gate". */
export function sizeBefore(raw: string, noun: string): number | null {
  const t = normalizeText(raw);
  const m = t.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*-\\s*(?:foot|ft)\\s+(?:[a-z]+\\s+){0,2}${noun}`));
  return m ? Number(m[1]) : null;
}

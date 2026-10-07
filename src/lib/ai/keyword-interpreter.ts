/**
 * Deterministic scope interpretation (works without any AI credentials).
 *
 * Maps contractor language to catalog assembly codes and extracts only the
 * measurements actually stated. Anything not stated is left null so the
 * contractor is asked for it ("MEASUREMENT REQUIRED") — never guessed.
 */
import { countOf, extractMeasurements, normalizeText, sizeBefore, type ExtractedMeasurements } from "./measurements";
import type { ScopeCandidate, ScopeInputGuess, ScopeInterpretation } from "./schema";

interface Ctx {
  text: string;
  m: ExtractedMeasurements;
  has: (re: RegExp) => boolean;
  dims: { floor: number; perimeter: number; wall: number } | null;
}

interface Rule {
  code: string;
  trade: string;
  when: (c: Ctx) => boolean;
  /** Assembly codes that make this rule redundant (e.g. underlayment is inside the full roof assembly). */
  suppressedBy?: string[];
  reason: string;
  confidence?: ScopeCandidate["confidence"];
  inputs?: (c: Ctx) => ScopeInputGuess[];
  selected?: boolean;
}

const d = (key: string, value: number | null | undefined, note?: string): ScopeInputGuess =>
  value === null || value === undefined
    ? { key, value: null, source: "REQUIRED", note }
    : { key, value, source: "DESCRIPTION", note };
const derived = (key: string, value: number, note: string): ScopeInputGuess => ({ key, value, source: "DERIVED", note });

const count = (c: Ctx, noun: string, fallbackSingular = true): ScopeInputGuess => {
  const n = countOf(c.text, noun);
  if (n !== null) return d("count", n);
  return fallbackSingular ? { key: "count", value: 1, source: "DESCRIPTION", note: "Singular in description" } : d("count", null);
};

const isBath = (c: Ctx) => c.has(/\bbath(room)?\b/);
const isKitchen = (c: Ctx) => c.has(/\bkitchen\b/);
const roomArea = (c: Ctx, note = "From room dimensions") => (c.dims ? derived("area_sf", c.dims.floor, note) : d("area_sf", c.m.areaSf));

const RULES: Rule[] = [
  // ── Roofing ──
  {
    code: "RF-ARCH-REPL",
    trade: "roofing",
    when: (c) => c.has(/roof/) && (c.has(/architectural|dimensional|shingle/) || c.has(/re-?roof|replace.*roof|roof replacement|tear[- ]?off/)) && !c.has(/3[- ]?tab|metal roof|tile roof|flat roof|tpo/),
    reason: "Shingle roof replacement",
    inputs: (c) => [
      d("roof_area_sf", c.m.areaSf ?? (c.m.roofSquares ? c.m.roofSquares * 100 : null), c.m.roofSquares && !c.m.areaSf ? "Converted from squares" : undefined),
      d("eave_lf", null, "Needed for starter strip"),
      d("ridge_lf", null, "Needed for ridge cap"),
      ...(c.m.sheets !== null && c.has(/deck|plywood|osb/) ? [d("decking_sheets", c.m.sheets)] : []),
      ...(c.has(/2 layers|two layers|double layer/) ? [d("layers", 2)] : []),
    ],
  },
  {
    code: "RF-3TAB-REPL",
    trade: "roofing",
    when: (c) => c.has(/3[- ]?tab/) && c.has(/roof|shingle/),
    reason: "3-tab shingle roof",
    inputs: (c) => [d("roof_area_sf", c.m.areaSf ?? (c.m.roofSquares ? c.m.roofSquares * 100 : null)), d("eave_lf", null), d("ridge_lf", null)],
  },
  { code: "RF-METAL-SS", trade: "roofing", when: (c) => c.has(/standing seam|metal roof/), reason: "Metal roof", inputs: (c) => [d("roof_area_sf", c.m.areaSf)] },
  { code: "RF-FLAT-TPO", trade: "roofing", when: (c) => c.has(/\btpo\b|flat roof|low[- ]slope/), reason: "Low-slope / flat roof", inputs: (c) => [d("roof_area_sf", c.m.areaSf)] },
  { code: "RF-TILE-REPL", trade: "roofing", when: (c) => c.has(/tile roof|clay tile|concrete tile roof/), reason: "Tile roof", inputs: (c) => [d("roof_area_sf", c.m.areaSf)] },
  { code: "RF-DRIP", trade: "roofing", when: (c) => c.has(/drip edge/), reason: '"drip edge"', inputs: () => [d("length_lf", null, "Eave + rake length")] },
  { code: "RF-RIDGE-VENT", trade: "roofing", when: (c) => c.has(/ridge vent/), reason: '"ridge vent"', inputs: () => [d("length_lf", null)] },
  { code: "RF-UNDERLAYMENT", trade: "roofing", when: (c) => c.has(/underlayment/), suppressedBy: ["RF-ARCH-REPL", "RF-3TAB-REPL", "RF-METAL-SS"], reason: '"underlayment"', inputs: (c) => [d("roof_area_sf", c.m.areaSf)] },
  { code: "RF-DECKING", trade: "roofing", when: (c) => c.has(/decking|sheathing/) && c.has(/roof/), suppressedBy: ["RF-ARCH-REPL", "RF-3TAB-REPL"], reason: "Decking replacement", inputs: (c) => [d("sheets", c.m.sheets)] },
  { code: "RF-STEP-FLASH", trade: "roofing", when: (c) => c.has(/step flashing|flashing/) && c.has(/roof/), reason: '"flashing"', inputs: () => [d("length_lf", null)] },
  { code: "RF-GUTTER", trade: "roofing", when: (c) => c.has(/gutter/) && !c.has(/gutter removal|remove (the )?gutters/), reason: '"gutters"', inputs: () => [d("length_lf", null)] },
  { code: "RF-GUTTER-REMOVE", trade: "roofing", when: (c) => c.has(/gutter removal|remove (the |existing )?gutters/), reason: "Gutter removal", inputs: () => [d("length_lf", null)] },
  { code: "CP-FASCIA", trade: "carpentry", when: (c) => c.has(/fascia/), reason: '"fascia"', inputs: () => [d("length_lf", null)] },
  { code: "CP-SOFFIT", trade: "carpentry", when: (c) => c.has(/soffit/), reason: '"soffit"', inputs: () => [d("area_sf", null)] },

  // ── General ──
  { code: "GC-PERMIT", trade: "general", when: (c) => c.has(/permit/), reason: '"permit"', inputs: () => [{ key: "permit_count", value: 1, source: "DESCRIPTION" }] },
  { code: "GC-DUMPSTER", trade: "general", when: (c) => c.has(/dumpster|roll[- ]?off|debris container/), reason: '"dumpster"', inputs: () => [{ key: "hauls", value: 1, source: "DESCRIPTION" }] },
  { code: "GC-CLEANUP", trade: "general", when: (c) => c.has(/clean[- ]?up|final clean/), reason: '"cleanup"', inputs: (c) => [roomArea(c)].map((i) => ({ ...i, key: "area_sf" })) },

  // ── Demolition ──
  {
    code: "DM-BATH",
    trade: "demolition",
    when: (c) => isBath(c) && c.has(/remodel|gut|demo|renovat|redo/),
    reason: "Bathroom remodel demolition",
    inputs: (c) => [c.dims ? derived("floor_area_sf", c.dims.floor, `${c.dims.floor} SF from room dimensions`) : d("floor_area_sf", c.m.areaSf)],
  },
  {
    code: "DM-KITCHEN",
    trade: "demolition",
    when: (c) => isKitchen(c) && c.has(/remodel|gut|demo|renovat/),
    reason: "Kitchen remodel demolition",
    inputs: (c) => [c.dims ? derived("floor_area_sf", c.dims.floor, "From room dimensions") : d("floor_area_sf", c.m.areaSf)],
  },
  { code: "DM-TUB", trade: "demolition", when: (c) => c.has(/remove (the |existing |old )?(bath)?tub|tub (removal|out)|tear out (the )?tub|tub[- ]to[- ]shower/), reason: "Tub removal", inputs: (c) => [count(c, "tubs?")] },
  { code: "DM-CONCRETE", trade: "demolition", when: (c) => c.has(/concrete|driveway|slab|patio/) && c.has(/tear out|remove|break out|demo|replace/), reason: "Existing concrete removal", inputs: (c) => [d("area_sf", c.m.areaSf)] },
  { code: "DM-CABINETS", trade: "demolition", when: (c) => c.has(/remove (the |existing |old )?cabinets/), reason: "Cabinet removal", inputs: () => [d("length_lf", null)] },
  { code: "DM-DECK", trade: "demolition", when: (c) => c.has(/remove (the |existing |old )?deck|deck removal|tear (out|off) (the )?deck/), reason: "Deck removal", inputs: (c) => [d("area_sf", c.m.areaSf)] },

  // ── Fencing ──
  {
    code: "FN-VINYL-6",
    trade: "fencing",
    when: (c) => c.has(/vinyl|pvc/) && c.has(/fence|privacy/),
    reason: "Vinyl privacy fence",
    inputs: (c) => {
      const gates = countOf(c.text, "gates?");
      const out: ScopeInputGuess[] = [d("fence_length_lf", c.m.linearFt), d("fence_height_ft", c.m.heightFt ?? null)];
      if (gates !== null) out.push(d("gate_count", gates));
      else if (c.has(/\bgate\b/)) out.push({ key: "gate_count", value: 1, source: "DESCRIPTION", note: "Singular gate in description" });
      else out.push({ key: "gate_count", value: 0, source: "DEFAULT", note: "No gates mentioned" });
      const width = sizeBefore(c.text, "gates?");
      if (width !== null) out.push(d("gate_width_ft", width));
      return out;
    },
  },
  {
    code: "FN-WOOD-6",
    trade: "fencing",
    when: (c) => c.has(/fence/) && c.has(/wood|cedar|pine|picket|board on board/) && !c.has(/vinyl|pvc|chain|aluminum/) && c.has(/build|install|new|replace/),
    reason: "Wood privacy fence",
    inputs: (c) => [d("fence_length_lf", c.m.linearFt), ...(countOf(c.text, "gates?") !== null ? [d("gate_count", countOf(c.text, "gates?"))] : [])],
  },
  { code: "FN-CHAINLINK", trade: "fencing", when: (c) => c.has(/chain[- ]?link/), reason: "Chain-link fence", inputs: (c) => [d("fence_length_lf", c.m.linearFt)] },
  { code: "FN-ALUMINUM", trade: "fencing", when: (c) => c.has(/aluminum fence|ornamental fence/), reason: "Aluminum fence", inputs: (c) => [d("fence_length_lf", c.m.linearFt)] },
  {
    code: "FN-REMOVE",
    trade: "fencing",
    when: (c) => c.has(/fence/) && c.has(/remove|tear out|tear down|demo|haul|replac/),
    reason: "Existing fence removal & haul-away",
    inputs: (c) => [c.m.linearFt !== null ? { key: "fence_length_lf", value: c.m.linearFt, source: "DESCRIPTION", note: "Same length as new fence — confirm" } : d("fence_length_lf", null)],
  },

  // ── Concrete ──
  {
    code: "CN-DRIVEWAY",
    trade: "concrete",
    when: (c) => c.has(/driveway/) && c.has(/concrete|pour|replace|new/),
    reason: "Concrete driveway",
    inputs: (c) => [d("area_sf", c.m.areaSf), d("perimeter_lf", null, "Formed edges")],
  },
  { code: "SW-GRAVEL-BASE", trade: "sitework", when: (c) => c.has(/gravel|crushed stone|base rock|#57/), reason: "Gravel base", inputs: (c) => [d("area_sf", c.m.areaSf), ...(c.m.thicknessIn ? [d("depth_in", c.m.thicknessIn)] : [])] },
  { code: "CN-SIDEWALK", trade: "concrete", when: (c) => c.has(/sidewalk|walkway/) && c.has(/concrete/), reason: "Concrete sidewalk", inputs: (c) => [d("length_lf", c.m.linearFt)] },
  { code: "CN-STAMPED", trade: "concrete", when: (c) => c.has(/stamped/), reason: "Stamped concrete", inputs: (c) => [d("area_sf", c.m.areaSf), d("perimeter_lf", null)] },
  {
    code: "CN-SLAB-4",
    trade: "concrete",
    when: (c) => c.has(/slab|patio|pad/) && c.has(/concrete|pour|inch|"/) && !c.has(/driveway|stamped|paver/) && (c.m.thicknessIn === null || c.m.thicknessIn < 5),
    reason: "Concrete slab",
    inputs: (c) => [d("area_sf", c.m.areaSf), d("perimeter_lf", null), ...(c.m.thicknessIn ? [d("thickness_in", c.m.thicknessIn)] : [])],
  },
  {
    code: "CN-SLAB-6",
    trade: "concrete",
    when: (c) => c.has(/slab/) && c.m.thicknessIn !== null && c.m.thicknessIn >= 5,
    reason: "Thick concrete slab",
    inputs: (c) => [d("area_sf", c.m.areaSf), d("perimeter_lf", null), d("thickness_in", c.m.thicknessIn)],
  },
  { code: "CN-FOOTING", trade: "concrete", when: (c) => c.has(/footing|footer/), reason: "Footing", inputs: (c) => [d("length_lf", c.m.linearFt)] },
  { code: "MS-PAVERS", trade: "masonry", when: (c) => c.has(/paver/), reason: "Pavers", inputs: (c) => [d("area_sf", c.m.areaSf)] },

  // ── Flooring ──
  { code: "FL-REMOVE", trade: "flooring", when: (c) => c.has(/remove (the |existing |old )?(carpet|flooring|floor|laminate|vinyl)|tear out (the )?(carpet|floor)|rip up/), reason: "Existing floor removal", inputs: (c) => [roomArea(c)] },
  {
    code: "FL-LVP",
    trade: "flooring",
    when: (c) => c.has(/\blvp\b|\blvt\b|vinyl plank|luxury vinyl/),
    reason: "Luxury vinyl plank",
    inputs: (c) => [roomArea(c), c.dims ? derived("perimeter_lf", c.dims.perimeter, "From room dimensions") : d("perimeter_lf", null)],
  },
  { code: "FL-LAMINATE", trade: "flooring", when: (c) => c.has(/laminate/) && !c.has(/countertop/), reason: "Laminate flooring", inputs: (c) => [roomArea(c), d("perimeter_lf", c.dims?.perimeter)] },
  { code: "FL-HARDWOOD", trade: "flooring", when: (c) => c.has(/hardwood/) && !c.has(/refinish|sand/), reason: "Hardwood flooring", inputs: (c) => [roomArea(c)] },
  { code: "FL-REFINISH", trade: "flooring", when: (c) => c.has(/refinish|sand and (re)?finish/) && c.has(/floor|hardwood/), reason: "Refinish hardwood", inputs: (c) => [roomArea(c)] },
  { code: "FL-CARPET", trade: "flooring", when: (c) => c.has(/install (new )?carpet|new carpet|carpet (the )?(bedrooms|rooms|stairs)/), reason: "Carpet", inputs: (c) => [roomArea(c)] },
  { code: "FL-BASEBOARD", trade: "flooring", when: (c) => c.has(/baseboard|base trim/) && c.has(/floor|lvp|laminate|hardwood|carpet/), reason: '"baseboard"', inputs: (c) => [d("length_lf", c.dims?.perimeter ?? null)] },
  { code: "CP-BASEBOARD", trade: "carpentry", when: (c) => c.has(/baseboard|base trim/) && !c.has(/floor|lvp|laminate|hardwood|carpet/), reason: '"baseboard"', inputs: (c) => [d("length_lf", c.dims?.perimeter ?? null)] },
  { code: "FL-TRANSITIONS", trade: "flooring", when: (c) => c.has(/transition/), reason: '"transitions"', inputs: (c) => [count(c, "transitions?", false)] },

  // ── Tile ──
  {
    code: "TL-FLOOR",
    trade: "tile",
    when: (c) => c.has(/tile (the )?floor|floor tile|tile floor|tiled floor|porcelain floor/) || (c.has(/\btile\b/) && c.has(/floor/) && isBath(c)),
    reason: "Floor tile",
    inputs: (c) => [roomArea(c, "Floor area from room dimensions")],
  },
  {
    code: "TL-SHOWER-WALLS",
    trade: "tile",
    when: (c) => c.has(/shower/) && (c.has(/tile/) || c.has(/walk[- ]?in shower|tub[- ]to[- ]shower/)),
    reason: "Shower wall tile",
    inputs: () => [d("shower_wall_sf", null, "We need the approximate shower wall area.")],
  },
  {
    code: "TL-SHOWER-FLOOR",
    trade: "tile",
    when: (c) => c.has(/walk[- ]?in shower|shower (floor|pan)|tub[- ]to[- ]shower/),
    reason: "Shower floor",
    inputs: () => [d("shower_floor_sf", null, "Shower floor area (e.g. 3×5 = 15 SF)")],
  },
  { code: "TL-BACKSPLASH", trade: "tile", when: (c) => c.has(/backsplash/), reason: '"backsplash"', inputs: (c) => [d("area_sf", isKitchen(c) ? null : c.m.areaSf)] },
  { code: "TL-NICHE", trade: "tile", when: (c) => c.has(/niche/), reason: "Shower niche", inputs: (c) => [count(c, "niches?")] },

  // ── Plumbing ──
  { code: "PL-TUB-TO-SHOWER", trade: "plumbing", when: (c) => c.has(/walk[- ]?in shower|tub[- ]to[- ]shower|convert (the )?tub/), reason: "Tub-to-shower conversion", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "PL-TOILET", trade: "plumbing", when: (c) => c.has(/toilet|commode/), reason: '"toilet"', inputs: (c) => [count(c, "toilets?")] },
  { code: "CB-VANITY", trade: "cabinetry", when: (c) => c.has(/vanity|vanities/), reason: '"vanity"', inputs: (c) => [count(c, "vanit(?:y|ies)")] },
  { code: "PL-VANITY", trade: "plumbing", when: (c) => c.has(/vanity|vanities/), reason: "Vanity plumbing hookup", inputs: (c) => [count(c, "vanit(?:y|ies)")] },
  { code: "PL-WATER-HEATER", trade: "plumbing", when: (c) => c.has(/water heater/) && !c.has(/tankless/), reason: '"water heater"', inputs: (c) => [count(c, "water heaters?")] },
  { code: "PL-TANKLESS", trade: "plumbing", when: (c) => c.has(/tankless/), reason: '"tankless"', inputs: (c) => [count(c, "tankless")] },
  { code: "PL-FAUCET-KITCHEN", trade: "plumbing", when: (c) => c.has(/faucet/) && isKitchen(c), reason: "Kitchen faucet", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "PL-FAUCET-LAV", trade: "plumbing", when: (c) => c.has(/faucet/) && !isKitchen(c) && !c.has(/vanity/), reason: '"faucet"', inputs: (c) => [count(c, "faucets?")] },
  { code: "PL-SINK", trade: "plumbing", when: (c) => c.has(/kitchen sink|new sink|replace (the )?sink/) && !c.has(/vanity/), reason: '"sink"', inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "PL-DISPOSAL", trade: "plumbing", when: (c) => c.has(/disposal|disposer/), reason: "Garbage disposal", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "PL-SHOWER-VALVE", trade: "plumbing", when: (c) => c.has(/shower valve|mixing valve/), suppressedBy: ["PL-TUB-TO-SHOWER"], reason: "Shower valve", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },

  // ── Electrical ──
  { code: "EL-RECESSED", trade: "electrical", when: (c) => c.has(/recessed|can lights?|pot lights?|wafer lights?/), reason: "Recessed lights", inputs: (c) => [count(c, "(?:recessed|can|pot|wafer)\\s*(?:led\\s*)?lights?", false)] },
  { code: "EL-RECEPTACLE", trade: "electrical", when: (c) => c.has(/outlet|receptacle/) && !c.has(/gfci/), reason: "Receptacles", inputs: (c) => [count(c, "(?:outlets?|receptacles?)", false)] },
  { code: "EL-GFCI", trade: "electrical", when: (c) => c.has(/gfci|gfi/), reason: "GFCI", inputs: (c) => [count(c, "gfci", true)] },
  { code: "EL-CEILING-FAN", trade: "electrical", when: (c) => c.has(/ceiling fan/), reason: "Ceiling fan", inputs: (c) => [count(c, "ceiling fans?")] },
  { code: "EL-EXHAUST-FAN", trade: "electrical", when: (c) => c.has(/exhaust fan|bath fan|vent fan/), reason: "Exhaust fan", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "EL-PANEL-200", trade: "electrical", when: (c) => c.has(/panel/) && (c.m.amps === 200 || c.has(/panel (upgrade|replacement)|replace (the )?(main |electrical )?panel|service upgrade/)), reason: "Panel replacement", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "EL-EV-CHARGER", trade: "electrical", when: (c) => c.has(/ev charger|electric vehicle|tesla charger|level 2 charger/), reason: "EV charger", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "EL-SMOKE", trade: "electrical", when: (c) => c.has(/smoke detector|smoke alarm|co detector/), reason: "Smoke detectors", inputs: (c) => [count(c, "(?:smoke|co)\\s*(?:detectors?|alarms?)", false)] },
  { code: "EL-FIXTURE", trade: "electrical", when: (c) => c.has(/light fixture|vanity light|chandelier|pendant/), reason: "Light fixtures", inputs: (c) => [count(c, "(?:light fixtures?|vanity lights?|pendants?|chandeliers?)")] },
  { code: "EL-CIRCUIT", trade: "electrical", when: (c) => c.has(/dedicated circuit|new circuit|20 ?amp circuit/), reason: "Dedicated circuit", inputs: (c) => [count(c, "(?:dedicated\\s+)?circuits?")] },
  { code: "EL-UNDERCABINET", trade: "electrical", when: (c) => c.has(/under[- ]?cabinet light/), reason: "Under-cabinet lighting", inputs: () => [d("length_lf", null)] },

  // ── HVAC ──
  { code: "HV-SYSTEM", trade: "hvac", when: (c) => c.has(/\bac\b|a\/c|air condition|hvac system|heat pump|split system/) && c.has(/replace|new|install/) && !c.has(/mini[- ]?split/), reason: "HVAC system", inputs: (c) => [d("tons", c.m.tons)] },
  { code: "HV-MINI-SPLIT", trade: "hvac", when: (c) => c.has(/mini[- ]?split|ductless/), reason: "Mini split", inputs: (c) => [count(c, "(?:mini[- ]?splits?|zones?|heads?)")] },
  { code: "HV-THERMOSTAT", trade: "hvac", when: (c) => c.has(/thermostat/), reason: "Thermostat", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "HV-DUCT-RUN", trade: "hvac", when: (c) => c.has(/duct/) && !c.has(/exhaust/), reason: "Ductwork", inputs: (c) => [{ ...d("runs", countOf(c.text, "(?:duct\\s*)?runs?")) }] },

  // ── Windows & doors ──
  { code: "WD-WINDOW-IMPACT", trade: "windows_doors", when: (c) => c.has(/impact|hurricane/) && c.has(/window/), reason: "Impact windows", inputs: (c) => [count(c, "(?:impact\\s+|hurricane\\s+)?windows?", false)] },
  { code: "WD-WINDOW-STD", trade: "windows_doors", when: (c) => c.has(/window/) && c.has(/replace|new|install/) && !c.has(/impact|hurricane/), reason: "Replacement windows", inputs: (c) => [count(c, "(?:[a-z-]+\\s+)?windows?", false)] },
  { code: "WD-DOOR-EXT", trade: "windows_doors", when: (c) => c.has(/front door|entry door|exterior door/), reason: "Exterior door", inputs: (c) => [count(c, "(?:front|entry|exterior)\\s+doors?")] },
  { code: "WD-DOOR-INT", trade: "windows_doors", when: (c) => c.has(/interior door/), reason: "Interior doors", inputs: (c) => [count(c, "interior doors?", false)] },
  { code: "WD-SLIDER", trade: "windows_doors", when: (c) => c.has(/slid(ing|er) (glass |patio )?door/), reason: "Sliding door", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "WD-FRENCH", trade: "windows_doors", when: (c) => c.has(/french door/), reason: "French door", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },
  { code: "WD-GARAGE", trade: "windows_doors", when: (c) => c.has(/garage door/), reason: "Garage door", inputs: () => [{ key: "count", value: 1, source: "DESCRIPTION" }] },

  // ── Drywall & painting ──
  {
    code: "DW-REPAIR-AREA",
    trade: "drywall",
    when: (c) => c.has(/drywall (repair|patch)|repair (the )?drywall|patch (the )?(walls|drywall)/) || (isBath(c) && c.has(/remove (the |existing |old )?(bath)?tub|walk[- ]?in shower|tub[- ]to[- ]shower/)),
    reason: "Drywall repair",
    confidence: "medium",
    inputs: () => [d("area_sf", null, "Drywall repair area (tub/shower removal usually disturbs adjacent walls)")],
  },
  { code: "DW-HANG-FINISH", trade: "drywall", when: (c) => c.has(/hang (and finish )?drywall|new drywall|sheetrock/) && !c.has(/repair|patch/), reason: "Hang & finish drywall", inputs: (c) => [d("area_sf", c.m.areaSf)] },
  { code: "DW-TEXTURE", trade: "drywall", when: (c) => c.has(/knockdown|orange peel|texture/), reason: "Texture", inputs: (c) => [d("area_sf", c.m.areaSf)] },
  {
    code: "PT-INT-WALLS",
    trade: "painting",
    when: (c) => c.has(/\b(re)?paint/) && !c.has(/exterior|outside of the house|siding/) && !c.has(/paint (the )?(cabinets|trim only|doors only)/),
    reason: "Interior painting",
    inputs: (c) =>
      c.dims
        ? [derived("wall_area_sf", c.dims.wall, `${c.dims.perimeter} LF perimeter × 8 ft walls — confirm ceiling height and openings`)]
        : [d("wall_area_sf", c.has(/wall/) ? c.m.areaSf : null)],
  },
  {
    code: "PT-CEILINGS",
    trade: "painting",
    when: (c) => c.has(/\b(re)?paint/) && c.has(/ceiling/),
    reason: "Ceiling painting",
    inputs: (c) => [c.dims ? derived("ceiling_area_sf", c.dims.floor, "Ceiling = floor area") : d("ceiling_area_sf", null)],
  },
  { code: "PT-EXT-WALLS", trade: "painting", when: (c) => c.has(/paint/) && c.has(/exterior|outside of the house|siding|stucco/), reason: "Exterior painting", inputs: (c) => [d("wall_area_sf", c.m.areaSf)] },
  { code: "PT-TRIM", trade: "painting", when: (c) => c.has(/paint/) && c.has(/trim/), reason: "Trim painting", inputs: (c) => [d("length_lf", c.m.linearFt)] },
  { code: "PT-DOORS", trade: "painting", when: (c) => c.has(/paint/) && c.has(/\bdoors?\b/) && !c.has(/garage door|front door|exterior door/), reason: "Door painting", inputs: (c) => [count(c, "doors?", false)] },
  { code: "PT-CABINETS", trade: "painting", when: (c) => c.has(/paint (the )?cabinets|cabinet painting|refinish cabinets/), reason: "Cabinet painting", inputs: (c) => [d("doors", countOf(c.text, "(?:cabinet\\s+)?doors?"))] },

  // ── Cabinets & tops ──
  { code: "CB-BASE", trade: "cabinetry", when: (c) => c.has(/cabinet/) && c.has(/new|install|replace/) && isKitchen(c), reason: "Base cabinets", inputs: () => [d("length_lf", null, "Base cabinet run")] },
  { code: "CB-WALL", trade: "cabinetry", when: (c) => c.has(/cabinet/) && c.has(/new|install|replace/) && isKitchen(c), reason: "Wall cabinets", inputs: () => [d("length_lf", null, "Wall cabinet run")] },
  { code: "CT-QUARTZ", trade: "countertops", when: (c) => c.has(/quartz/), reason: "Quartz countertops", inputs: () => [d("area_sf", null, "Countertop area")] },
  { code: "CT-GRANITE", trade: "countertops", when: (c) => c.has(/granite/), reason: "Granite countertops", inputs: () => [d("area_sf", null, "Countertop area")] },

  // ── Carpentry / exterior / landscaping ──
  { code: "CP-DECK", trade: "carpentry", when: (c) => c.has(/\bdeck\b/) && c.has(/build|new|composite/) && !c.has(/remove (the )?deck/), reason: "Deck", inputs: (c) => [c.dims ? derived("area_sf", c.dims.floor, "From deck dimensions") : d("area_sf", c.m.areaSf)] },
  { code: "CP-DECK-RAIL", trade: "carpentry", when: (c) => c.has(/\bdeck\b/) && c.has(/railing/), reason: "Deck railing", inputs: () => [d("length_lf", null)] },
  { code: "CP-WALL-INT", trade: "carpentry", when: (c) => c.has(/frame|framing|build (a )?wall/) && !c.has(/window|door frame/), reason: "Wall framing", inputs: (c) => [d("length_lf", c.m.linearFt)] },
  { code: "CP-SIDING-VINYL", trade: "carpentry", when: (c) => c.has(/vinyl siding/), reason: "Vinyl siding", inputs: (c) => [d("wall_area_sf", c.m.areaSf)] },
  { code: "CP-SIDING-FC", trade: "carpentry", when: (c) => c.has(/hardie|fiber cement/), reason: "Fiber cement siding", inputs: (c) => [d("wall_area_sf", c.m.areaSf)] },
  { code: "IN-BLOWN-ATTIC", trade: "insulation", when: (c) => c.has(/blown|attic insulation/), reason: "Attic insulation", inputs: (c) => [d("area_sf", c.m.areaSf)] },
  { code: "IN-BATT-WALL", trade: "insulation", when: (c) => c.has(/insulat/) && c.has(/wall/) && !c.has(/blown|spray/), reason: "Wall insulation", inputs: (c) => [d("area_sf", c.m.areaSf)] },
  { code: "IN-SPRAY-FOAM", trade: "insulation", when: (c) => c.has(/spray foam/), reason: "Spray foam", inputs: (c) => [d("area_sf", c.m.areaSf)] },
  { code: "LS-SOD", trade: "landscaping", when: (c) => c.has(/\bsod\b/), reason: "Sod", inputs: (c) => [d("area_sf", c.m.areaSf)] },
  { code: "LS-MULCH", trade: "landscaping", when: (c) => c.has(/mulch/), reason: "Mulch", inputs: (c) => [d("area_sf", null)] },
  { code: "EX-PRESSURE-WASH", trade: "exterior", when: (c) => c.has(/pressure wash|power wash/), reason: "Pressure washing", inputs: (c) => [d("area_sf", c.m.areaSf)] },
];

const PROJECT_TYPES: [RegExp, string][] = [
  [/bath(room)?/, "Bathroom remodel"],
  [/kitchen/, "Kitchen remodel"],
  [/roof/, "Roof replacement"],
  [/fence/, "Fence"],
  [/driveway/, "Driveway"],
  [/slab|patio|concrete/, "Concrete"],
  [/lvp|laminate|hardwood|floor|carpet/, "Flooring"],
  [/paint/, "Painting"],
  [/window/, "Windows"],
  [/deck/, "Deck"],
  [/panel|electrical|outlet/, "Electrical"],
  [/water heater|plumb|toilet/, "Plumbing"],
  [/hvac|\bac\b|mini[- ]?split/, "HVAC"],
];

export function interpretWithKeywords(description: string): ScopeInterpretation {
  const text = normalizeText(description);
  const m = extractMeasurements(description);
  const dims = m.roomDims
    ? {
        floor: m.roomDims.length * m.roomDims.width,
        perimeter: 2 * (m.roomDims.length + m.roomDims.width),
        wall: 2 * (m.roomDims.length + m.roomDims.width) * 8,
      }
    : null;
  const ctx: Ctx = { text, m, has: (re) => re.test(text), dims };
  const matched = RULES.filter((r) => r.when(ctx));
  const codes = new Set(matched.map((r) => r.code));
  const scopes: ScopeCandidate[] = matched
    .filter((r) => !(r.suppressedBy ?? []).some((s) => codes.has(s)))
    .map((r) => ({
      assemblyCode: r.code,
      trade: r.trade,
      reason: `Keyword match — ${r.reason}`,
      confidence: r.confidence ?? "high",
      selected: r.selected ?? true,
      inputs: (r.inputs?.(ctx) ?? []).filter((i, idx, arr) => arr.findIndex((x) => x.key === i.key) === idx),
    }));
  const projectType = PROJECT_TYPES.find(([re]) => re.test(text))?.[1] ?? "Construction project";
  const questions = scopes.flatMap((s) => s.inputs.filter((i) => i.source === "REQUIRED" && i.note?.startsWith("We need")).map((i) => i.note!));
  const notes: string[] = [];
  if (dims) notes.push(`Room dimensions ${m.roomDims!.length}×${m.roomDims!.width} → ${dims.floor} SF floor, ${dims.perimeter} LF perimeter.`);
  if (scopes.length === 0) notes.push("No catalog scopes matched. Try naming the work (e.g. \"replace 12 windows\") or start from a template.");
  return {
    provider: "keyword",
    projectType,
    summary: description.trim().slice(0, 600),
    trades: [...new Set(scopes.map((s) => s.trade))],
    scopes,
    questions,
    notes,
  };
}

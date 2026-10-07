/* Starter catalog part 3: Flooring, Cabinetry, Countertops, Tile, Plumbing, HVAC, Electrical, Fencing, Exterior, Landscaping. DEMO prices only. */
import { OCCUPIED, asm, der, eqp, inp, item, lab, laborModifier, mat, nest, oth, subc, wasteModifier, type SeedModifier } from "./dsl";

const DISPOSAL = item("OT-DISPOSAL-TON", "Landfill disposal fee", "general", "OTHER", "TON", 68);

// ───────── FLOORING ─────────
const LVP = item("MT-LVP-20MIL", "Luxury vinyl plank, 20 mil wear layer", "flooring", "MATERIAL", "SF", 2.79, { aliases: ["lvp", "vinyl plank", "luxury vinyl", "lvt"] });
const LAMINATE = item("MT-LAMINATE-12MM", "12 mm laminate flooring", "flooring", "MATERIAL", "SF", 2.15);
const HARDWOOD = item("MT-HARDWOOD-OAK", '3/4" solid oak strip flooring', "flooring", "MATERIAL", "SF", 5.4);
const ENGINEERED = item("MT-ENGINEERED-WOOD", "Engineered hardwood", "flooring", "MATERIAL", "SF", 4.6);
const CARPET = item("MT-CARPET", "Carpet (mid-grade)", "flooring", "MATERIAL", "SY", 24);
const PAD = item("MT-CARPET-PAD", "Carpet pad 7/16\" 8 lb", "flooring", "MATERIAL", "SY", 5.5);
const UNDERLAY = item("MT-FLOOR-UNDERLAY", "Foam underlayment with vapor barrier", "flooring", "MATERIAL", "SF", 0.38);
const LEVELER = item("MT-SELF-LEVELER", "Self-leveling underlayment (50 lb)", "flooring", "MATERIAL", "BAG", 42);
const TRANSITION = item("MT-TRANSITION", "Transition strip / T-mold", "flooring", "MATERIAL", "EA", 28);
const QUARTER = item("MT-QUARTER-ROUND", "Quarter round / shoe molding", "flooring", "MATERIAL", "LF", 0.85);
const BASE_MDF = item("MT-BASE-MDF", 'MDF baseboard 3-1/4"', "carpentry", "MATERIAL", "LF", 1.35);
const STAIR_TREAD = item("MT-LVP-STAIR-NOSE", "LVP stair nosing & tread kit", "flooring", "MATERIAL", "EA", 46);
const FINISH_POLY = item("MT-FLOOR-FINISH", "Polyurethane floor finish", "flooring", "MATERIAL", "GAL", 68);
const SANDER = item("EQ-DRUM-SANDER", "Drum & edger sander rental", "flooring", "EQUIPMENT", "DAY", 110);
const CARPET_SC = item("SC-CARPET-INSTALL", "Carpet installation (subcontract labor)", "flooring", "SUBCONTRACTOR", "SY", null);

const FURNITURE: SeedModifier = laborModifier("furniture", "Furniture moving", [["none", "Rooms empty", 1], ["light", "Some furniture to move", 1.1], ["heavy", "Fully furnished", 1.25]]);
const SUBFLOOR: SeedModifier = laborModifier("subfloor", "Subfloor condition", [["good", "Flat & sound", 1], ["minor", "Minor prep needed", 1.1], ["poor", "Significant leveling", 1.3]]);
const STAIRS_MOD: SeedModifier = laborModifier("stairs", "Stairs in scope", [["no", "No stairs", 1], ["yes", "Includes stairs / landings", 1.15]]);
const PATTERN: SeedModifier = {
  key: "pattern",
  label: "Pattern complexity",
  options: [
    { key: "straight", label: "Straight lay", isDefault: true, effects: [] },
    { key: "diagonal", label: "Diagonal", effects: [{ target: "WASTE_PERCENT", operation: "ADD", value: 5 }, { target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.15, componentKeys: ["install"] }] },
    { key: "herringbone", label: "Herringbone", effects: [{ target: "WASTE_PERCENT", operation: "ADD", value: 10 }, { target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.5, componentKeys: ["install"] }] },
  ],
};
const EXISTING_REMOVAL: SeedModifier = {
  key: "existing_floor",
  label: "Existing floor removal",
  description: "Adds removal labor to the install crew when existing flooring must come up.",
  options: [
    { key: "none", label: "No removal (subfloor ready)", isDefault: true, effects: [] },
    { key: "carpet", label: "Remove carpet & pad", effects: [{ target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.15, componentKeys: ["install"] }] },
    { key: "glued", label: "Remove glued-down / tile", effects: [{ target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.45, componentKeys: ["install"] }] },
  ],
};

asm({
  code: "FL-LVP", name: "Install LVP flooring", trade: "flooring", category: "Resilient", unit: "SF", primary: "area_sf",
  description: "Floating luxury vinyl plank with underlayment, transitions and quarter round.",
  inputs: [inp("area_sf", "Floor area", "SF"), inp("perimeter_lf", "Room perimeter", "LF"), inp("transitions", "Transitions", "EA", { defaultValue: 0 })],
  components: [
    mat("lvp", "LVP flooring", LVP, "area_sf", "SF", { waste: 10 }),
    mat("underlay", "Underlayment", UNDERLAY, "area_sf", "SF", { waste: 5, optional: true, enabled: false, notes: "Only if not pre-attached" }),
    mat("transitions", "Transitions", TRANSITION, "transitions", "EA"),
    mat("quarter", "Quarter round", QUARTER, "perimeter_lf", "LF", { waste: 10 }),
    lab("prep", "Floor prep", "FLOOR-INSTALLER", 0.008, "area_sf", "SF"),
    lab("install", "Installation labor", "FLOOR-INSTALLER", 0.035, "area_sf", "SF"),
    lab("trim", "Install quarter round", "FLOOR-INSTALLER", 0.03, "perimeter_lf", "LF"),
    lab("cleanup", "Cleanup", "GEN-LABORER", 0.004, "area_sf", "SF"),
  ],
  modifiers: [OCCUPIED, FURNITURE, EXISTING_REMOVAL, STAIRS_MOD, PATTERN, SUBFLOOR],
  tags: ["lvp", "vinyl plank", "flooring"],
});
asm({
  code: "FL-LAMINATE", name: "Install laminate flooring", trade: "flooring", category: "Laminate", unit: "SF", primary: "area_sf",
  description: "Floating laminate with underlayment.",
  inputs: [inp("area_sf", "Floor area", "SF"), inp("perimeter_lf", "Room perimeter", "LF")],
  components: [mat("laminate", "Laminate", LAMINATE, "area_sf", "SF", { waste: 10 }), mat("underlay", "Underlayment", UNDERLAY, "area_sf", "SF", { waste: 5 }), mat("quarter", "Quarter round", QUARTER, "perimeter_lf", "LF", { waste: 10 }), lab("install", "Installation labor", "FLOOR-INSTALLER", 0.035, "area_sf", "SF")],
  modifiers: [FURNITURE, EXISTING_REMOVAL, PATTERN],
});
asm({
  code: "FL-HARDWOOD", name: "Install solid hardwood", trade: "flooring", category: "Wood", unit: "SF", primary: "area_sf",
  description: "Nail-down 3/4\" solid hardwood, unfinished (finish separate).",
  inputs: [inp("area_sf", "Floor area", "SF")],
  components: [mat("wood", "Solid oak", HARDWOOD, "area_sf", "SF", { waste: 12 }), lab("install", "Nail-down install", "FLOOR-INSTALLER", 0.06, "area_sf", "SF")],
  modifiers: [FURNITURE, PATTERN],
  tags: ["hardwood"],
});
asm({
  code: "FL-ENGINEERED", name: "Install engineered hardwood", trade: "flooring", category: "Wood", unit: "SF", primary: "area_sf",
  description: "Engineered wood, floating or glue-down.",
  inputs: [inp("area_sf", "Floor area", "SF")],
  components: [mat("wood", "Engineered wood", ENGINEERED, "area_sf", "SF", { waste: 10 }), lab("install", "Installation", "FLOOR-INSTALLER", 0.045, "area_sf", "SF")],
  modifiers: [FURNITURE, PATTERN],
});
asm({
  code: "FL-CARPET", name: "Install carpet", trade: "flooring", category: "Carpet", unit: "SY", primary: "area_sf",
  description: "Carpet and pad; area converted SF → SY (÷ 9).",
  inputs: [inp("area_sf", "Floor area", "SF")],
  derived: [der("area_sy", "Area in square yards", "area_sf / 9", "SY")],
  components: [mat("carpet", "Carpet", CARPET, "area_sy", "SY", { waste: 12 }), mat("pad", "Pad", PAD, "area_sy", "SY", { waste: 8 }), subc("install", "Carpet installation", CARPET_SC, "area_sy", "SY")],
  modifiers: [FURNITURE],
  tags: ["carpet"],
});
asm({
  code: "FL-PREP", name: "Floor prep / leveling", trade: "flooring", category: "Prep", unit: "SF", primary: "area_sf",
  description: "Self-leveling underlayment where needed.",
  inputs: [inp("area_sf", "Area to level", "SF"), inp("depth_in", "Average depth", "IN", { defaultValue: 0.125 })],
  components: [mat("leveler", "Self-leveler (≈ 0.5 CF/bag)", LEVELER, "area_sf * depth_in / 12 / 0.5", "BAG", { waste: 10, roundUp: true }), lab("level", "Prime & pour", "FLOOR-INSTALLER", 0.02, "area_sf", "SF")],
});
asm({
  code: "FL-REMOVE", name: "Floor removal", trade: "flooring", category: "Removal", unit: "SF", primary: "area_sf",
  description: "Remove existing flooring and dispose.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [lab("remove", "Remove flooring", "GEN-LABORER", 0.02, "area_sf", "SF"), oth("disposal", "Disposal", DISPOSAL, "area_sf * 0.0015", "TON")],
  modifiers: [laborModifier("type", "Existing floor", [["carpet", "Carpet & pad", 1], ["floating", "Floating floor", 1], ["glued", "Glue-down", 2.2], ["tile", "Ceramic tile", 3]])],
  tags: ["floor removal", "remove carpet"],
});
asm({
  code: "FL-BASEBOARD", name: "Baseboard (flooring scope)", trade: "flooring", category: "Trim", unit: "LF", primary: "length_lf",
  description: "Remove and replace baseboard with flooring.",
  inputs: [inp("length_lf", "Baseboard length", "LF")],
  components: [mat("base", "MDF baseboard", BASE_MDF, "length_lf", "LF", { waste: 10 }), lab("install", "Install baseboard", "FLOOR-INSTALLER", 0.06, "length_lf", "LF")],
  tags: ["baseboard"],
});
asm({
  code: "FL-TRANSITIONS", name: "Floor transitions", trade: "flooring", category: "Trim", unit: "EA", primary: "count",
  description: "T-mold, reducers and thresholds.",
  inputs: [inp("count", "Transitions", "EA")],
  components: [mat("strip", "Transition strip", TRANSITION, "count", "EA"), lab("install", "Install", "FLOOR-INSTALLER", 0.5, "count", "EA")],
});
asm({
  code: "FL-UNDERLAYMENT", name: "Flooring underlayment", trade: "flooring", category: "Prep", unit: "SF", primary: "area_sf",
  description: "Foam underlayment with vapor barrier.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("underlay", "Underlayment", UNDERLAY, "area_sf", "SF", { waste: 5 }), lab("install", "Install", "FLOOR-INSTALLER", 0.004, "area_sf", "SF")],
});
asm({
  code: "FL-STAIRS-LVP", name: "LVP stair treads", trade: "flooring", category: "Stairs", unit: "EA", primary: "steps",
  description: "Cap stairs with LVP tread & nosing.",
  inputs: [inp("steps", "Steps", "EA")],
  components: [mat("kit", "Tread & nosing kit", STAIR_TREAD, "steps", "EA"), lab("install", "Install treads", "FLOOR-INSTALLER", 1.1, "steps", "EA")],
});
asm({
  code: "FL-REFINISH", name: "Hardwood sand & refinish", trade: "flooring", category: "Wood", unit: "SF", primary: "area_sf",
  description: "Sand to bare wood and apply 3 coats of finish.",
  inputs: [inp("area_sf", "Area", "SF"), inp("coats", "Coats", "EA", { defaultValue: 3 })],
  components: [mat("finish", "Polyurethane", FINISH_POLY, "area_sf / 500 * coats", "GAL", { roundUp: true }), eqp("sander", "Sanders", SANDER, "ceil(area_sf / 500)", "DAY"), lab("sand", "Sand & finish", "FLOOR-INSTALLER", 0.035, "area_sf", "SF")],
  tags: ["refinish", "sand floors"],
});

// ───────── CABINETRY & COUNTERTOPS ─────────
const BASE_CAB = item("MT-CABINET-BASE", "Base cabinets (stock, per LF)", "cabinetry", "MATERIAL", "LF", null);
const WALL_CAB = item("MT-CABINET-WALL", "Wall cabinets (stock, per LF)", "cabinetry", "MATERIAL", "LF", null);
const VANITY = item("MT-VANITY-36", '36" vanity with top', "cabinetry", "MATERIAL", "EA", 520, { aliases: ["vanity", "bathroom vanity"] });
const PULLS = item("MT-CABINET-PULL", "Cabinet pull / knob", "cabinetry", "MATERIAL", "EA", 4.5);
const QUARTZ = item("SC-QUARTZ-TOP", "Quartz countertop fabricated & installed", "countertops", "SUBCONTRACTOR", "SF", null);
const GRANITE = item("SC-GRANITE-TOP", "Granite countertop fabricated & installed", "countertops", "SUBCONTRACTOR", "SF", null);
const LAM_TOP = item("MT-LAMINATE-TOP", "Post-form laminate countertop", "countertops", "MATERIAL", "LF", 28);
const BUTCHER = item("MT-BUTCHER-BLOCK", "Butcher block countertop", "countertops", "MATERIAL", "LF", 62);

asm({
  code: "CB-BASE", name: "Base cabinets", trade: "cabinetry", category: "Kitchen cabinets", unit: "LF", primary: "length_lf",
  description: "Set, level and fasten base cabinets.",
  inputs: [inp("length_lf", "Cabinet run", "LF")],
  components: [mat("cabinets", "Base cabinets", BASE_CAB, "length_lf", "LF"), lab("install", "Install base cabinets", "CARPENTER", 0.9, "length_lf", "LF")],
});
asm({
  code: "CB-WALL", name: "Wall cabinets", trade: "cabinetry", category: "Kitchen cabinets", unit: "LF", primary: "length_lf",
  description: "Hang wall cabinets.",
  inputs: [inp("length_lf", "Cabinet run", "LF")],
  components: [mat("cabinets", "Wall cabinets", WALL_CAB, "length_lf", "LF"), lab("install", "Hang wall cabinets", "CARPENTER", 0.8, "length_lf", "LF")],
});
asm({
  code: "CB-VANITY", name: "Vanity", trade: "cabinetry", category: "Bath cabinets", unit: "EA", primary: "count",
  description: "Set vanity with top (plumbing hookup in plumbing scope).",
  inputs: [inp("count", "Vanities", "EA", { defaultValue: 1 })],
  components: [mat("vanity", '36" vanity with top', VANITY, "count", "EA"), lab("install", "Set & secure vanity", "CARPENTER", 2, "count", "EA")],
  tags: ["vanity"],
});
asm({
  code: "CB-HARDWARE", name: "Cabinet hardware", trade: "cabinetry", category: "Hardware", unit: "EA", primary: "count",
  description: "Drill and install pulls/knobs.",
  inputs: [inp("count", "Pieces", "EA")],
  components: [mat("pulls", "Pulls / knobs", PULLS, "count", "EA", { waste: 3, roundUp: true }), lab("install", "Install hardware", "CARPENTER", 0.15, "count", "EA")],
});
asm({
  code: "CT-QUARTZ", name: "Quartz countertop", trade: "countertops", category: "Stone", unit: "SF", primary: "area_sf",
  description: "Template, fabricate, install (enter fabricator quote).",
  inputs: [inp("area_sf", "Countertop area", "SF")],
  components: [subc("top", "Quartz countertop", QUARTZ, "area_sf", "SF")],
  tags: ["quartz"],
});
asm({
  code: "CT-GRANITE", name: "Granite countertop", trade: "countertops", category: "Stone", unit: "SF", primary: "area_sf",
  description: "Template, fabricate, install (enter fabricator quote).",
  inputs: [inp("area_sf", "Countertop area", "SF")],
  components: [subc("top", "Granite countertop", GRANITE, "area_sf", "SF")],
});
asm({
  code: "CT-LAMINATE", name: "Laminate countertop", trade: "countertops", category: "Laminate", unit: "LF", primary: "length_lf",
  description: "Post-form laminate tops.",
  inputs: [inp("length_lf", "Countertop length", "LF")],
  components: [mat("top", "Laminate countertop", LAM_TOP, "length_lf", "LF", { waste: 5 }), lab("install", "Install", "CARPENTER", 0.4, "length_lf", "LF")],
});
asm({
  code: "CT-BUTCHER", name: "Butcher block countertop", trade: "countertops", category: "Wood", unit: "LF", primary: "length_lf",
  description: "Butcher block, cut, finished and installed.",
  inputs: [inp("length_lf", "Countertop length", "LF")],
  components: [mat("top", "Butcher block", BUTCHER, "length_lf", "LF", { waste: 8 }), lab("install", "Cut, finish & install", "CARPENTER", 0.75, "length_lf", "LF")],
});

// ───────── TILE ─────────
const TILE_PORC = item("MT-TILE-PORCELAIN", "Porcelain floor tile 12x24", "tile", "MATERIAL", "SF", 3.25, { aliases: ["porcelain tile", "floor tile", "tile"] });
const TILE_WALL = item("MT-TILE-WALL", "Ceramic wall tile 3x12", "tile", "MATERIAL", "SF", 2.6, { aliases: ["subway tile", "wall tile"] });
const MOSAIC = item("MT-TILE-MOSAIC", "Mosaic tile (shower floor)", "tile", "MATERIAL", "SF", 9.5);
const THINSET = item("MT-THINSET", "Modified thinset (50 lb)", "tile", "MATERIAL", "BAG", 24, { aliases: ["thinset", "mortar"] });
const GROUT = item("MT-GROUT", "Sanded grout (25 lb)", "tile", "MATERIAL", "BAG", 22);
const BACKER = item("MT-CEMENT-BOARD", '1/2" cement backer board 3x5', "tile", "MATERIAL", "SHEET", 14.5, { coverageQuantity: 15, coverageUnit: "SF" });
const MEMBRANE = item("MT-WATERPROOF-MEMBRANE", "Liquid waterproofing membrane", "tile", "MATERIAL", "GAL", 72);
const MORTAR_BED = item("MT-DECK-MUD", "Floor mud / deck mix (60 lb)", "tile", "MATERIAL", "BAG", 9);
const PAN_LINER = item("MT-SHOWER-PAN-LINER", "Shower pan liner kit", "tile", "MATERIAL", "EA", 85);
const NICHE = item("MT-SHOWER-NICHE", "Prefab shower niche", "tile", "MATERIAL", "EA", 65);
const TRIM_SCHLUTER = item("MT-TILE-EDGE", "Tile edge trim (8 ft)", "tile", "MATERIAL", "EA", 18);
const SPACERS = item("MT-TILE-SUNDRIES", "Tile sundries (spacers, leveling clips)", "tile", "MATERIAL", "SF", 0.12);

const TILE_SIZE: SeedModifier = {
  key: "tile_size",
  label: "Tile format",
  options: [
    { key: "standard", label: "Standard (up to 12×24)", isDefault: true, effects: [] },
    { key: "large", label: "Large format (24×48+)", effects: [{ target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.3 }, { target: "WASTE_PERCENT", operation: "ADD", value: 3 }] },
    { key: "small", label: "Small / mosaic", effects: [{ target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.4 }] },
  ],
};

asm({
  code: "TL-FLOOR", name: "Floor tile", trade: "tile", category: "Floor tile", unit: "SF", primary: "area_sf",
  description: "Porcelain floor tile over prepared substrate.",
  inputs: [inp("area_sf", "Floor area", "SF")],
  components: [
    mat("tile", "Porcelain tile", TILE_PORC, "area_sf", "SF", { waste: 10 }),
    mat("thinset", "Thinset (≈ 50 SF/bag)", THINSET, "area_sf / 50", "BAG", { roundUp: true }),
    mat("grout", "Grout (≈ 100 SF/bag)", GROUT, "area_sf / 100", "BAG", { roundUp: true }),
    mat("sundries", "Spacers & clips", SPACERS, "area_sf", "SF"),
    lab("install", "Set & grout tile", "TILE-SETTER", 0.12, "area_sf", "SF"),
  ],
  modifiers: [TILE_SIZE, PATTERN],
  tags: ["floor tile", "tile floor"],
});
asm({
  code: "TL-WALL", name: "Wall tile", trade: "tile", category: "Wall tile", unit: "SF", primary: "area_sf",
  description: "Ceramic wall tile in dry areas.",
  inputs: [inp("area_sf", "Wall tile area", "SF")],
  components: [mat("tile", "Wall tile", TILE_WALL, "area_sf", "SF", { waste: 10 }), mat("thinset", "Thinset", THINSET, "area_sf / 60", "BAG", { roundUp: true }), mat("grout", "Grout", GROUT, "area_sf / 80", "BAG", { roundUp: true }), lab("install", "Set & grout", "TILE-SETTER", 0.15, "area_sf", "SF")],
  modifiers: [TILE_SIZE],
});
asm({
  code: "TL-SHOWER-WALLS", name: "Shower wall tile", trade: "tile", category: "Shower", unit: "SF", primary: "shower_wall_sf",
  description: "Cement board, waterproofing and wall tile for a shower. Requires the shower wall area.",
  inputs: [inp("shower_wall_sf", "Shower wall area", "SF", { help: "Sum of tiled shower wall surfaces" })],
  components: [
    mat("board", "Cement board (15 SF/sheet)", BACKER, "shower_wall_sf / 15", "SHEET", { waste: 10, roundUp: true }),
    mat("membrane", "Waterproofing (≈ 50 SF/gal, 2 coats)", MEMBRANE, "shower_wall_sf / 50 * 2", "GAL", { roundUp: true }),
    mat("tile", "Wall tile", TILE_WALL, "shower_wall_sf", "SF", { waste: 12 }),
    mat("thinset", "Thinset", THINSET, "shower_wall_sf / 50", "BAG", { roundUp: true }),
    mat("grout", "Grout", GROUT, "shower_wall_sf / 80", "BAG", { roundUp: true }),
    mat("edge", "Edge trim", TRIM_SCHLUTER, "3", "EA"),
    lab("board_wp", "Board & waterproof", "TILE-SETTER", 0.06, "shower_wall_sf", "SF"),
    lab("install", "Set & grout tile", "TILE-SETTER", 0.2, "shower_wall_sf", "SF"),
  ],
  modifiers: [TILE_SIZE],
  tags: ["shower tile", "shower walls"],
});
asm({
  code: "TL-SHOWER-FLOOR", name: "Shower floor (mortar bed & mosaic)", trade: "tile", category: "Shower", unit: "SF", primary: "shower_floor_sf",
  description: "Pan liner, sloped mortar bed and mosaic floor tile.",
  inputs: [inp("shower_floor_sf", "Shower floor area", "SF")],
  components: [
    mat("liner", "Pan liner kit", PAN_LINER, "1", "EA"),
    mat("mud", "Deck mud", MORTAR_BED, "shower_floor_sf / 2.5", "BAG", { roundUp: true }),
    mat("tile", "Mosaic tile", MOSAIC, "shower_floor_sf", "SF", { waste: 15 }),
    mat("thinset", "Thinset", THINSET, "1", "BAG"),
    lab("pan", "Liner & mortar bed", "TILE-SETTER", 4, "1", "EA"),
    lab("install", "Set mosaic", "TILE-SETTER", 0.35, "shower_floor_sf", "SF"),
  ],
  tags: ["shower floor", "shower pan"],
});
asm({
  code: "TL-BACKSPLASH", name: "Backsplash tile", trade: "tile", category: "Wall tile", unit: "SF", primary: "area_sf",
  description: "Kitchen backsplash.",
  inputs: [inp("area_sf", "Backsplash area", "SF")],
  components: [mat("tile", "Wall tile", TILE_WALL, "area_sf", "SF", { waste: 12 }), mat("thinset", "Thinset / mastic", THINSET, "max(1, area_sf / 60)", "BAG", { roundUp: true }), mat("grout", "Grout", GROUT, "max(1, area_sf / 80)", "BAG", { roundUp: true }), lab("install", "Set & grout", "TILE-SETTER", 0.25, "area_sf", "SF")],
  tags: ["backsplash"],
});
asm({
  code: "TL-DEMO", name: "Tile demolition", trade: "tile", category: "Demolition", unit: "SF", primary: "area_sf",
  description: "Remove tile and setting bed.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [lab("demo", "Remove tile", "GEN-LABORER", 0.06, "area_sf", "SF"), oth("disposal", "Disposal", DISPOSAL, "area_sf * 0.005", "TON")],
});
asm({
  code: "TL-WATERPROOF", name: "Waterproofing membrane", trade: "tile", category: "Waterproofing", unit: "SF", primary: "area_sf",
  description: "Two coats liquid membrane over seams and field.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("membrane", "Liquid membrane", MEMBRANE, "area_sf / 50 * 2", "GAL", { roundUp: true }), lab("apply", "Apply membrane", "TILE-SETTER", 0.03, "area_sf", "SF")],
  tags: ["waterproofing"],
});
asm({
  code: "TL-REGROUT", name: "Regrout tile", trade: "tile", category: "Repair", unit: "SF", primary: "area_sf",
  description: "Remove and replace grout.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("grout", "Grout", GROUT, "area_sf / 80", "BAG", { roundUp: true }), lab("regrout", "Rake out & regrout", "TILE-SETTER", 0.08, "area_sf", "SF")],
});
asm({
  code: "TL-NICHE", name: "Shower niche", trade: "tile", category: "Shower", unit: "EA", primary: "count",
  description: "Prefab niche, waterproofed and tiled.",
  inputs: [inp("count", "Niches", "EA", { defaultValue: 1 })],
  components: [mat("niche", "Prefab niche", NICHE, "count", "EA"), lab("install", "Install & tile niche", "TILE-SETTER", 3, "count", "EA")],
});
asm({
  code: "TL-BACKERBOARD", name: "Cement backer board", trade: "tile", category: "Substrate", unit: "SF", primary: "area_sf",
  description: "Cement board substrate.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("board", "Cement board", BACKER, "area_sf / 15", "SHEET", { waste: 10, roundUp: true }), lab("install", "Install board", "TILE-SETTER", 0.04, "area_sf", "SF")],
});

// ───────── PLUMBING ─────────
const TOILET = item("MT-TOILET", "Elongated two-piece toilet", "plumbing", "MATERIAL", "EA", 285, { aliases: ["toilet", "commode"] });
const WAX = item("MT-TOILET-KIT", "Wax ring, bolts & supply line", "plumbing", "MATERIAL", "EA", 18);
const LAV_FAUCET = item("MT-FAUCET-LAV", "Lavatory faucet", "plumbing", "MATERIAL", "EA", 125);
const KIT_FAUCET = item("MT-FAUCET-KITCHEN", "Kitchen faucet with sprayer", "plumbing", "MATERIAL", "EA", 245);
const SINK = item("MT-SINK-KITCHEN", "Stainless kitchen sink", "plumbing", "MATERIAL", "EA", 260);
const DISPOSAL_UNIT = item("MT-DISPOSAL", "1/2 HP garbage disposal", "plumbing", "MATERIAL", "EA", 145);
const WH50 = item("MT-WATER-HEATER-50", "50 gal gas water heater", "plumbing", "MATERIAL", "EA", 1150);
const TANKLESS = item("MT-TANKLESS", "Tankless water heater", "plumbing", "MATERIAL", "EA", null);
const VALVE = item("MT-SHOWER-VALVE", "Pressure-balance shower valve & trim", "plumbing", "MATERIAL", "EA", 235);
const TUB = item("MT-TUB-ALCOVE", "60\" alcove bathtub", "plumbing", "MATERIAL", "EA", 420);
const PEX = item("MT-PEX-12", '1/2" PEX tubing', "plumbing", "MATERIAL", "LF", 0.65);
const PVC = item("MT-PVC-2", '2" PVC DWV pipe', "plumbing", "MATERIAL", "LF", 1.9);
const FITTINGS = item("MT-PLUMB-FITTINGS", "Plumbing fittings allowance", "plumbing", "MATERIAL", "EA", 4.5);
const SHOWER_DRAIN = item("MT-SHOWER-DRAIN", "Shower drain assembly", "plumbing", "MATERIAL", "EA", 65);
const HOSE_BIB = item("MT-HOSE-BIB", "Frost-free hose bib", "plumbing", "MATERIAL", "EA", 38);
const SUPPLY_STOPS = item("MT-ANGLE-STOPS", "Angle stops & supply lines", "plumbing", "MATERIAL", "EA", 32);
const PERMIT_PL = item("AL-PERMIT", "Building permit (allowance)", "general", "ALLOWANCE", "LS", null);

asm({
  code: "PL-TOILET", name: "Toilet replacement", trade: "plumbing", category: "Fixtures", unit: "EA", primary: "count",
  description: "Remove existing, set new toilet with wax ring and supply line.",
  inputs: [inp("count", "Toilets", "EA", { defaultValue: 1 })],
  components: [mat("toilet", "Toilet", TOILET, "count", "EA"), mat("kit", "Wax ring & supply", WAX, "count", "EA"), lab("install", "Remove & set toilet", "PLUMBER", 1.5, "count", "EA")],
  tags: ["toilet"],
});
asm({
  code: "PL-FAUCET-LAV", name: "Lavatory faucet replacement", trade: "plumbing", category: "Fixtures", unit: "EA", primary: "count",
  description: "Replace bathroom faucet.",
  inputs: [inp("count", "Faucets", "EA", { defaultValue: 1 })],
  components: [mat("faucet", "Lavatory faucet", LAV_FAUCET, "count", "EA"), lab("install", "Replace faucet", "PLUMBER", 1, "count", "EA")],
});
asm({
  code: "PL-FAUCET-KITCHEN", name: "Kitchen faucet replacement", trade: "plumbing", category: "Fixtures", unit: "EA", primary: "count",
  description: "Replace kitchen faucet.",
  inputs: [inp("count", "Faucets", "EA", { defaultValue: 1 })],
  components: [mat("faucet", "Kitchen faucet", KIT_FAUCET, "count", "EA"), lab("install", "Replace faucet", "PLUMBER", 1.25, "count", "EA")],
  tags: ["faucet"],
});
asm({
  code: "PL-SINK", name: "Kitchen sink", trade: "plumbing", category: "Fixtures", unit: "EA", primary: "count",
  description: "Install sink, connect drain and supplies.",
  inputs: [inp("count", "Sinks", "EA", { defaultValue: 1 })],
  components: [mat("sink", "Kitchen sink", SINK, "count", "EA"), mat("stops", "Stops & supplies", SUPPLY_STOPS, "count", "EA"), lab("install", "Install & connect", "PLUMBER", 2.5, "count", "EA")],
});
asm({
  code: "PL-VANITY", name: "Vanity plumbing hookup", trade: "plumbing", category: "Fixtures", unit: "EA", primary: "count",
  description: "Connect vanity drain, supplies and faucet (vanity in cabinetry).",
  inputs: [inp("count", "Vanities", "EA", { defaultValue: 1 })],
  components: [mat("faucet", "Lavatory faucet", LAV_FAUCET, "count", "EA"), mat("stops", "Stops & supplies", SUPPLY_STOPS, "count", "EA"), lab("install", "Hook up vanity", "PLUMBER", 2, "count", "EA")],
  tags: ["vanity"],
});
asm({
  code: "PL-DISPOSAL", name: "Garbage disposal", trade: "plumbing", category: "Appliances", unit: "EA", primary: "count",
  description: "Install disposal (electrical outlet by others).",
  inputs: [inp("count", "Disposals", "EA", { defaultValue: 1 })],
  components: [mat("unit", "Garbage disposal", DISPOSAL_UNIT, "count", "EA"), lab("install", "Install", "PLUMBER", 1.25, "count", "EA")],
});
asm({
  code: "PL-WATER-HEATER", name: "Water heater replacement (50 gal gas)", trade: "plumbing", category: "Water heating", unit: "EA", primary: "count",
  description: "Drain, remove, install new tank with connections and expansion tank as required.",
  inputs: [inp("count", "Water heaters", "EA", { defaultValue: 1 })],
  components: [mat("heater", "50 gal water heater", WH50, "count", "EA"), mat("fittings", "Fittings & connectors", FITTINGS, "count * 10", "EA"), lab("install", "Remove & install", "PLUMBER", 4, "count", "EA")],
  tags: ["water heater"],
});
asm({
  code: "PL-TANKLESS", name: "Tankless water heater", trade: "plumbing", category: "Water heating", unit: "EA", primary: "count",
  description: "Tankless unit with venting (enter unit price).",
  inputs: [inp("count", "Units", "EA", { defaultValue: 1 })],
  components: [mat("unit", "Tankless heater", TANKLESS, "count", "EA"), lab("install", "Install & vent", "PLUMBER", 8, "count", "EA")],
});
asm({
  code: "PL-SHOWER-VALVE", name: "Shower valve", trade: "plumbing", category: "Rough-in", unit: "EA", primary: "count",
  description: "Pressure-balance valve rough-in and trim.",
  inputs: [inp("count", "Valves", "EA", { defaultValue: 1 })],
  components: [mat("valve", "Shower valve & trim", VALVE, "count", "EA"), mat("pex", "PEX", PEX, "count * 15", "LF"), lab("install", "Rough & trim valve", "PLUMBER", 3, "count", "EA")],
  tags: ["shower valve"],
});
asm({
  code: "PL-TUB", name: "Bathtub installation", trade: "plumbing", category: "Fixtures", unit: "EA", primary: "count",
  description: "Set alcove tub, drain & overflow.",
  inputs: [inp("count", "Tubs", "EA", { defaultValue: 1 })],
  components: [mat("tub", "Alcove tub", TUB, "count", "EA"), lab("install", "Set & connect tub", "PLUMBER", 4, "count", "EA")],
});
asm({
  code: "PL-SUPPLY", name: "Water supply line (PEX)", trade: "plumbing", category: "Piping", unit: "LF", primary: "length_lf",
  description: "PEX supply runs with fittings.",
  inputs: [inp("length_lf", "Pipe length", "LF")],
  components: [mat("pex", "PEX", PEX, "length_lf", "LF", { waste: 10 }), mat("fittings", "Fittings", FITTINGS, "ceil(length_lf / 10)", "EA"), lab("install", "Run supply", "PLUMBER", 0.08, "length_lf", "LF")],
});
asm({
  code: "PL-DRAIN", name: "Drain line (PVC)", trade: "plumbing", category: "Piping", unit: "LF", primary: "length_lf",
  description: "PVC DWV drain with fittings.",
  inputs: [inp("length_lf", "Pipe length", "LF")],
  components: [mat("pvc", '2" PVC', PVC, "length_lf", "LF", { waste: 10 }), mat("fittings", "Fittings", FITTINGS, "ceil(length_lf / 6)", "EA"), lab("install", "Run drain", "PLUMBER", 0.15, "length_lf", "LF")],
});
asm({
  code: "PL-TUB-TO-SHOWER", name: "Tub-to-shower conversion (plumbing)", trade: "plumbing", category: "Remodel", unit: "EA", primary: "count",
  description: "Relocate drain, new shower valve and shower drain. Tile and waterproofing are separate tile scopes.",
  inputs: [inp("count", "Conversions", "EA", { defaultValue: 1 })],
  components: [
    nest("valve", "Shower valve", "PL-SHOWER-VALVE", "count", { count: "1" }),
    mat("drain", "Shower drain assembly", SHOWER_DRAIN, "count", "EA"),
    mat("pvc", "Drain piping", PVC, "count * 8", "LF", { waste: 10 }),
    lab("relocate", "Relocate drain & connect", "PLUMBER", 5, "count", "EA"),
  ],
  tags: ["walk-in shower", "tub to shower", "shower conversion"],
});
asm({
  code: "PL-HOSE-BIB", name: "Hose bib", trade: "plumbing", category: "Exterior", unit: "EA", primary: "count",
  description: "Frost-free hose bib.",
  inputs: [inp("count", "Hose bibs", "EA", { defaultValue: 1 })],
  components: [mat("bib", "Hose bib", HOSE_BIB, "count", "EA"), lab("install", "Install", "PLUMBER", 1.25, "count", "EA")],
});
asm({
  code: "PL-PERMIT", name: "Plumbing permit", trade: "plumbing", category: "Permits", unit: "LS", primary: "count",
  description: "Plumbing permit fee allowance.",
  inputs: [inp("count", "Permits", "EA", { defaultValue: 1 })],
  components: [{ key: "permit", name: "Permit fee", type: "ALLOWANCE", item: PERMIT_PL, formula: "count", unit: "LS" }],
});

// ───────── HVAC ─────────
const SPLIT = item("SC-HVAC-SPLIT", "Split system supply & install (subcontract)", "hvac", "SUBCONTRACTOR", "TON", null);
const AH = item("MT-AIR-HANDLER", "Air handler", "hvac", "MATERIAL", "EA", null);
const CONDENSER = item("MT-CONDENSER", "Condensing unit", "hvac", "MATERIAL", "EA", null);
const MINI = item("MT-MINI-SPLIT", "Ductless mini split (single zone)", "hvac", "MATERIAL", "EA", null);
const LINESET = item("MT-LINESET", "Refrigerant line set", "hvac", "MATERIAL", "LF", 6.5);
const TSTAT = item("MT-THERMOSTAT", "Programmable thermostat", "hvac", "MATERIAL", "EA", 135);
const FLEX = item("MT-FLEX-DUCT-6", '6" insulated flex duct', "hvac", "MATERIAL", "LF", 2.4);
const BOOT = item("MT-REGISTER-BOOT", "Register boot", "hvac", "MATERIAL", "EA", 14);
const REGISTER = item("MT-REGISTER", "Supply register", "hvac", "MATERIAL", "EA", 12);
const RETURN = item("MT-RETURN-GRILLE", "Return air grille", "hvac", "MATERIAL", "EA", 28);
const HVAC_PAD = item("MT-HVAC-PAD", "Composite equipment pad", "hvac", "MATERIAL", "EA", 58);
const RECOVERY = item("OT-REFRIGERANT-RECOVERY", "Refrigerant recovery & disposal", "hvac", "OTHER", "EA", null);

asm({
  code: "HV-SYSTEM", name: "HVAC system replacement", trade: "hvac", category: "Equipment", unit: "TON", primary: "tons",
  description: "Split system by HVAC contractor, priced per ton (enter quote).",
  inputs: [inp("tons", "System size", "TON", { min: 1, max: 10 })],
  components: [subc("system", "Split system installed", SPLIT, "tons", "TON"), oth("recovery", "Refrigerant recovery", RECOVERY, "1", "EA")],
  tags: ["ac replacement", "hvac"],
});
asm({
  code: "HV-AIR-HANDLER", name: "Air handler replacement", trade: "hvac", category: "Equipment", unit: "EA", primary: "count",
  description: "Replace air handler.",
  inputs: [inp("count", "Units", "EA", { defaultValue: 1 })],
  components: [mat("unit", "Air handler", AH, "count", "EA"), lab("install", "Install air handler", "HVAC-TECH", 6, "count", "EA")],
});
asm({
  code: "HV-CONDENSER", name: "Condenser replacement", trade: "hvac", category: "Equipment", unit: "EA", primary: "count",
  description: "Replace outdoor condensing unit.",
  inputs: [inp("count", "Units", "EA", { defaultValue: 1 })],
  components: [mat("unit", "Condenser", CONDENSER, "count", "EA"), oth("recovery", "Refrigerant recovery", RECOVERY, "count", "EA"), lab("install", "Install & charge", "HVAC-TECH", 6, "count", "EA")],
});
asm({
  code: "HV-MINI-SPLIT", name: "Mini split", trade: "hvac", category: "Ductless", unit: "EA", primary: "count",
  description: "Single-zone ductless mini split.",
  inputs: [inp("count", "Zones", "EA", { defaultValue: 1 }), inp("lineset_lf", "Line set per zone", "LF", { defaultValue: 25 })],
  components: [mat("unit", "Mini split", MINI, "count", "EA"), mat("lineset", "Line set", LINESET, "count * lineset_lf", "LF", { waste: 10 }), lab("install", "Install mini split", "HVAC-TECH", 8, "count", "EA")],
  tags: ["mini split", "ductless"],
});
asm({
  code: "HV-THERMOSTAT", name: "Thermostat", trade: "hvac", category: "Controls", unit: "EA", primary: "count",
  description: "Replace thermostat.",
  inputs: [inp("count", "Thermostats", "EA", { defaultValue: 1 })],
  components: [mat("tstat", "Thermostat", TSTAT, "count", "EA"), lab("install", "Install & program", "HVAC-TECH", 0.75, "count", "EA")],
});
asm({
  code: "HV-DUCT-RUN", name: "Ductwork (flex run)", trade: "hvac", category: "Ductwork", unit: "EA", primary: "runs",
  description: "Insulated flex supply run with boot and register.",
  inputs: [inp("runs", "Supply runs", "EA"), inp("run_lf", "Average run length", "LF", { defaultValue: 20 })],
  components: [mat("flex", "Flex duct", FLEX, "runs * run_lf", "LF", { waste: 10 }), mat("boot", "Register boot", BOOT, "runs", "EA"), mat("register", "Register", REGISTER, "runs", "EA"), lab("install", "Install run", "HVAC-TECH", 1.5, "runs", "EA")],
  tags: ["ductwork"],
});
asm({
  code: "HV-REGISTERS", name: "Registers", trade: "hvac", category: "Ductwork", unit: "EA", primary: "count",
  description: "Replace supply registers.",
  inputs: [inp("count", "Registers", "EA")],
  components: [mat("register", "Register", REGISTER, "count", "EA"), lab("install", "Replace register", "HVAC-TECH", 0.25, "count", "EA")],
});
asm({
  code: "HV-RETURN", name: "Return air grille", trade: "hvac", category: "Ductwork", unit: "EA", primary: "count",
  description: "Replace return grille.",
  inputs: [inp("count", "Grilles", "EA", { defaultValue: 1 })],
  components: [mat("grille", "Return grille", RETURN, "count", "EA"), lab("install", "Install", "HVAC-TECH", 0.5, "count", "EA")],
});
asm({
  code: "HV-PAD", name: "Equipment pad", trade: "hvac", category: "Equipment", unit: "EA", primary: "count",
  description: "Composite condenser pad.",
  inputs: [inp("count", "Pads", "EA", { defaultValue: 1 })],
  components: [mat("pad", "Equipment pad", HVAC_PAD, "count", "EA"), lab("install", "Set & level", "HVAC-TECH", 0.75, "count", "EA")],
});

// ───────── ELECTRICAL ─────────
const RECEPT = item("MT-RECEPTACLE", "15A duplex receptacle & plate", "electrical", "MATERIAL", "EA", 4.5);
const GFCI = item("MT-GFCI", "20A GFCI receptacle", "electrical", "MATERIAL", "EA", 22);
const SWITCH = item("MT-SWITCH", "Single-pole switch & plate", "electrical", "MATERIAL", "EA", 4);
const DIMMER = item("MT-DIMMER", "LED dimmer", "electrical", "MATERIAL", "EA", 28);
const BOX = item("MT-ELEC-BOX", "Old-work box", "electrical", "MATERIAL", "EA", 2.2);
const NM14 = item("MT-NM-14-2", "14/2 NM-B cable", "electrical", "MATERIAL", "LF", 0.62, { aliases: ["romex", "electrical cable", "14-2"] });
const NM12 = item("MT-NM-12-2", "12/2 NM-B cable", "electrical", "MATERIAL", "LF", 0.95);
const CAN = item("MT-RECESSED-6", '6" LED recessed light (canless)', "electrical", "MATERIAL", "EA", 24, { aliases: ["recessed light", "can light", "pot light"] });
const FIXTURE = item("MT-LIGHT-FIXTURE", "Light fixture (owner allowance grade)", "electrical", "MATERIAL", "EA", 95);
const FAN = item("MT-CEILING-FAN", "Ceiling fan with light", "electrical", "MATERIAL", "EA", 185);
const FAN_BOX = item("MT-FAN-BOX", "Fan-rated box / brace", "electrical", "MATERIAL", "EA", 18);
const BREAKER20 = item("MT-BREAKER-20", "20A single-pole breaker", "electrical", "MATERIAL", "EA", 12);
const BREAKER50 = item("MT-BREAKER-50", "50A double-pole breaker", "electrical", "MATERIAL", "EA", 26);
const PANEL200 = item("MT-PANEL-200", "200A main breaker panel", "electrical", "MATERIAL", "EA", null);
const EVSE = item("MT-EV-CHARGER", "Level 2 EV charger", "electrical", "MATERIAL", "EA", null);
const NM6 = item("MT-NM-6-3", "6/3 NM-B cable", "electrical", "MATERIAL", "LF", 4.2);
const SMOKE = item("MT-SMOKE-CO", "Hardwired smoke/CO detector", "electrical", "MATERIAL", "EA", 48);
const EXHAUST = item("MT-EXHAUST-FAN", "Bath exhaust fan 80 CFM", "electrical", "MATERIAL", "EA", 115, { aliases: ["exhaust fan", "bath fan"] });
const DUCT4 = item("MT-DUCT-4", '4" exhaust duct kit', "electrical", "MATERIAL", "EA", 22);
const UNDERCAB = item("MT-UNDERCABINET-LED", "Under-cabinet LED light bar", "electrical", "MATERIAL", "LF", 14);
const PERMIT_EL = item("AL-PERMIT", "Building permit (allowance)", "general", "ALLOWANCE", "LS", null);

const ACCESS_EL: SeedModifier = laborModifier("wiring_access", "Wiring access", [["open", "Open walls / new construction", 0.7], ["attic", "Attic or basement access", 1], ["fished", "Finished walls — fish wire", 1.35]]);

asm({
  code: "EL-RECEPTACLE", name: "Standard receptacle", trade: "electrical", category: "Devices", unit: "EA", primary: "count",
  description: "New receptacle on existing circuit (replacement → choose open access).",
  inputs: [inp("count", "Receptacles", "EA")],
  components: [mat("device", "Receptacle", RECEPT, "count", "EA"), mat("box", "Box", BOX, "count", "EA"), mat("wire", "14/2 cable (≈ 15 LF ea)", NM14, "count * 15", "LF"), lab("install", "Install receptacle", "ELECTRICIAN", 0.75, "count", "EA")],
  modifiers: [ACCESS_EL],
  tags: ["outlet", "receptacle"],
});
asm({
  code: "EL-GFCI", name: "GFCI receptacle", trade: "electrical", category: "Devices", unit: "EA", primary: "count",
  description: "Replace receptacle with GFCI.",
  inputs: [inp("count", "GFCIs", "EA")],
  components: [mat("device", "GFCI", GFCI, "count", "EA"), lab("install", "Install GFCI", "ELECTRICIAN", 0.5, "count", "EA")],
  tags: ["gfci"],
});
asm({
  code: "EL-SWITCH", name: "Switch", trade: "electrical", category: "Devices", unit: "EA", primary: "count",
  description: "Add or replace single-pole switch.",
  inputs: [inp("count", "Switches", "EA")],
  components: [mat("device", "Switch", SWITCH, "count", "EA"), mat("box", "Box", BOX, "count", "EA"), lab("install", "Install switch", "ELECTRICIAN", 0.6, "count", "EA")],
  modifiers: [ACCESS_EL],
});
asm({
  code: "EL-DIMMER", name: "Dimmer switch", trade: "electrical", category: "Devices", unit: "EA", primary: "count",
  description: "LED-compatible dimmer.",
  inputs: [inp("count", "Dimmers", "EA")],
  components: [mat("device", "Dimmer", DIMMER, "count", "EA"), lab("install", "Install dimmer", "ELECTRICIAN", 0.4, "count", "EA")],
});
asm({
  code: "EL-RECESSED", name: "Recessed light", trade: "electrical", category: "Lighting", unit: "EA", primary: "count",
  description: "Canless LED recessed light, cut in, wired on new or existing switch leg.",
  inputs: [inp("count", "Lights", "EA")],
  components: [mat("light", "LED recessed light", CAN, "count", "EA"), mat("wire", "14/2 cable (≈ 8 LF ea)", NM14, "count * 8", "LF", { waste: 10 }), lab("install", "Cut in & wire", "ELECTRICIAN", 0.9, "count", "EA")],
  modifiers: [ACCESS_EL],
  tags: ["recessed lights", "can lights", "pot lights"],
});
asm({
  code: "EL-FIXTURE", name: "Light fixture", trade: "electrical", category: "Lighting", unit: "EA", primary: "count",
  description: "Replace light fixture on existing box.",
  inputs: [inp("count", "Fixtures", "EA")],
  components: [mat("fixture", "Light fixture", FIXTURE, "count", "EA"), lab("install", "Hang fixture", "ELECTRICIAN", 0.75, "count", "EA")],
  tags: ["light fixture", "vanity light"],
});
asm({
  code: "EL-CEILING-FAN", name: "Ceiling fan", trade: "electrical", category: "Lighting", unit: "EA", primary: "count",
  description: "Install fan on fan-rated box.",
  inputs: [inp("count", "Fans", "EA")],
  components: [mat("fan", "Ceiling fan", FAN, "count", "EA"), mat("box", "Fan-rated box", FAN_BOX, "count", "EA"), lab("install", "Install fan", "ELECTRICIAN", 1.5, "count", "EA")],
  tags: ["ceiling fan"],
});
asm({
  code: "EL-CIRCUIT", name: "Dedicated 20A circuit", trade: "electrical", category: "Circuits", unit: "EA", primary: "count",
  description: "Home run 12/2 with breaker and receptacle.",
  inputs: [inp("count", "Circuits", "EA", { defaultValue: 1 }), inp("run_lf", "Average run length", "LF", { defaultValue: 50 })],
  components: [mat("wire", "12/2 cable", NM12, "count * run_lf", "LF", { waste: 10 }), mat("breaker", "20A breaker", BREAKER20, "count", "EA"), mat("device", "Receptacle", RECEPT, "count", "EA"), lab("install", "Run circuit", "ELECTRICIAN", 3, "count", "EA")],
  modifiers: [ACCESS_EL],
  tags: ["dedicated circuit"],
});
asm({
  code: "EL-PANEL-200", name: "200A panel replacement", trade: "electrical", category: "Service", unit: "EA", primary: "count",
  description: "Replace main panel; utility coordination and permit separate.",
  inputs: [inp("count", "Panels", "EA", { defaultValue: 1 }), inp("circuits", "Circuits to land", "EA", { defaultValue: 24 })],
  components: [mat("panel", "200A panel", PANEL200, "count", "EA"), mat("breakers", "Breakers", BREAKER20, "circuits", "EA"), lab("install", "Swap panel & land circuits", "ELECTRICIAN", 10, "count", "EA"), lab("circuits", "Land & label circuits", "ELECTRICIAN", 0.25, "circuits", "EA")],
  tags: ["200 amp panel", "panel upgrade", "service upgrade"],
});
asm({
  code: "EL-BREAKER", name: "Breaker replacement", trade: "electrical", category: "Service", unit: "EA", primary: "count",
  description: "Replace single-pole breaker.",
  inputs: [inp("count", "Breakers", "EA")],
  components: [mat("breaker", "20A breaker", BREAKER20, "count", "EA"), lab("install", "Replace breaker", "ELECTRICIAN", 0.5, "count", "EA")],
});
asm({
  code: "EL-EV-CHARGER", name: "EV charger", trade: "electrical", category: "Circuits", unit: "EA", primary: "count",
  description: "50A circuit and Level 2 charger installation.",
  inputs: [inp("count", "Chargers", "EA", { defaultValue: 1 }), inp("run_lf", "Run length", "LF", { defaultValue: 40 })],
  components: [mat("charger", "Level 2 charger", EVSE, "count", "EA"), mat("wire", "6/3 cable", NM6, "count * run_lf", "LF", { waste: 10 }), mat("breaker", "50A breaker", BREAKER50, "count", "EA"), lab("install", "Install circuit & charger", "ELECTRICIAN", 5, "count", "EA")],
  tags: ["ev charger"],
});
asm({
  code: "EL-SMOKE", name: "Smoke / CO detector", trade: "electrical", category: "Life safety", unit: "EA", primary: "count",
  description: "Hardwired interconnected smoke/CO detector.",
  inputs: [inp("count", "Detectors", "EA")],
  components: [mat("detector", "Smoke/CO detector", SMOKE, "count", "EA"), lab("install", "Install detector", "ELECTRICIAN", 0.75, "count", "EA")],
  tags: ["smoke detector"],
});
asm({
  code: "EL-EXHAUST-FAN", name: "Bathroom exhaust fan", trade: "electrical", category: "Ventilation", unit: "EA", primary: "count",
  description: "Install exhaust fan ducted to exterior.",
  inputs: [inp("count", "Fans", "EA", { defaultValue: 1 })],
  components: [mat("fan", "Exhaust fan", EXHAUST, "count", "EA"), mat("duct", "Duct kit", DUCT4, "count", "EA"), lab("install", "Install & duct fan", "ELECTRICIAN", 2.5, "count", "EA")],
  tags: ["exhaust fan", "bath fan"],
});
asm({
  code: "EL-UNDERCABINET", name: "Under-cabinet lighting", trade: "electrical", category: "Lighting", unit: "LF", primary: "length_lf",
  description: "LED light bars with switch.",
  inputs: [inp("length_lf", "Cabinet length", "LF")],
  components: [mat("lights", "LED light bar", UNDERCAB, "length_lf", "LF"), lab("install", "Install lighting", "ELECTRICIAN", 0.3, "length_lf", "LF")],
});
asm({
  code: "EL-PERMIT", name: "Electrical permit", trade: "electrical", category: "Permits", unit: "LS", primary: "count",
  description: "Electrical permit fee allowance.",
  inputs: [inp("count", "Permits", "EA", { defaultValue: 1 })],
  components: [{ key: "permit", name: "Permit fee", type: "ALLOWANCE", item: PERMIT_EL, formula: "count", unit: "LS" }],
});

// ───────── FENCING ─────────
const VINYL_PANEL = item("MT-VINYL-PANEL-6X8", "6' x 8' white vinyl privacy panel", "fencing", "MATERIAL", "EA", 95, { aliases: ["vinyl fence panel", "pvc fence"] });
const VINYL_POST = item("MT-VINYL-POST-5", '5" x 5" vinyl post with cap', "fencing", "MATERIAL", "EA", 38);
const POST_CONCRETE = item("MT-POST-CONCRETE-50", "Fast-setting post concrete, 50 lb", "fencing", "MATERIAL", "BAG", 6.5, { aliases: ["quikrete", "post mix"] });
const VINYL_GATE = item("MT-VINYL-GATE-4", "4' vinyl gate kit", "fencing", "MATERIAL", "EA", 285);
const GATE_HW = item("MT-GATE-HARDWARE", "Gate hinges & latch", "fencing", "MATERIAL", "SET", 55);
const WOOD_PICKET = item("MT-PICKET-1X6", "1x6x6 pressure-treated picket", "fencing", "MATERIAL", "EA", 3.1);
const WOOD_RAIL = item("MT-RAIL-2X4-8", "2x4x8 pressure-treated rail", "fencing", "MATERIAL", "EA", 6.2);
const WOOD_POST = item("MT-POST-4X4-8", "4x4x8 pressure-treated post", "fencing", "MATERIAL", "EA", 14.5);
const CL_FABRIC = item("MT-CHAINLINK-FABRIC", "Chain-link fabric 4' (per LF)", "fencing", "MATERIAL", "LF", 3.4);
const CL_POST = item("MT-CHAINLINK-POST", "Chain-link line post", "fencing", "MATERIAL", "EA", 16);
const CL_RAIL = item("MT-CHAINLINK-RAIL", "Top rail (per LF)", "fencing", "MATERIAL", "LF", 1.6);
const ALUM_PANEL = item("MT-ALUM-PANEL", "Aluminum fence panel 6' wide", "fencing", "MATERIAL", "EA", null);
const ALUM_POST = item("MT-ALUM-POST", "Aluminum fence post", "fencing", "MATERIAL", "EA", null);
const AUGER = item("EQ-POST-AUGER", "Post hole auger rental", "fencing", "EQUIPMENT", "DAY", 115);
const NAILS_FENCE = item("MT-FENCE-NAILS", "Galvanized fence nails", "fencing", "MATERIAL", "LB", 3.2);

const FENCE_TERRAIN: SeedModifier = laborModifier("terrain", "Terrain", [["flat", "Flat", 1], ["slope", "Sloped / stepped", 1.2], ["rocky", "Rocky / roots", 1.4]]);

asm({
  code: "FN-GATE-SGL", name: "Single walk gate", trade: "fencing", category: "Gates", unit: "EA", primary: "count",
  description: "4' vinyl walk gate with hardware (gate posts counted in fence run).",
  inputs: [inp("count", "Gates", "EA", { defaultValue: 1 }), inp("gate_width_ft", "Gate width", "FT", { defaultValue: 4 })],
  components: [mat("gate", "Vinyl gate kit", VINYL_GATE, "count", "EA"), mat("hardware", "Hinges & latch", GATE_HW, "count", "SET"), lab("hang", "Hang gate", "FENCE-INSTALLER", 1.5, "count", "EA")],
  tags: ["gate", "walk gate"],
});
asm({
  code: "FN-GATE-DBL", name: "Double drive gate", trade: "fencing", category: "Gates", unit: "EA", primary: "count",
  description: "Pair of gate leaves with drop rod.",
  inputs: [inp("count", "Double gates", "EA", { defaultValue: 1 })],
  components: [mat("gate", "Gate leaves", VINYL_GATE, "count * 2", "EA"), mat("hardware", "Hardware & drop rod", GATE_HW, "count * 2", "SET"), lab("hang", "Hang double gate", "FENCE-INSTALLER", 3.5, "count", "EA")],
  tags: ["double gate", "drive gate"],
});
asm({
  code: "FN-VINYL-6", name: "6' vinyl privacy fence", trade: "fencing", category: "Vinyl", unit: "LF", primary: "fence_length_lf",
  description: "Panels and posts from panel width; gates deducted from the run and installed as nested gate assemblies. Each post set in two bags of concrete.",
  inputs: [
    inp("fence_length_lf", "Fence length", "LF"),
    inp("fence_height_ft", "Fence height", "FT", { defaultValue: 6 }),
    inp("gate_count", "Gate count", "EA", { defaultValue: 0, min: 0 }),
    inp("gate_width_ft", "Gate width", "FT", { defaultValue: 4 }),
    inp("panel_width_ft", "Panel width (post spacing)", "FT", { defaultValue: 8 }),
    inp("corners", "Corners & ends", "EA", { defaultValue: 2 }),
  ],
  derived: [
    der("fence_run_lf", "Fence run excluding gates", "max(fence_length_lf - gate_count * gate_width_ft, 0)", "LF"),
    der("panels", "Panels", "ceil(fence_run_lf / panel_width_ft)", "EA"),
    der("posts", "Posts (line + corners + gate posts)", "panels + 1 + max(corners - 2, 0) + gate_count * 2", "EA"),
  ],
  components: [
    mat("panels", "6' vinyl privacy panels", VINYL_PANEL, "panels", "EA"),
    mat("posts", "Vinyl posts", VINYL_POST, "posts", "EA"),
    mat("concrete", "Post concrete (2 bags/post)", POST_CONCRETE, "posts * 2", "BAG", { waste: 5, roundUp: true }),
    eqp("auger", "Post hole auger", AUGER, "ceil(posts / 40)", "DAY"),
    lab("posts_set", "Dig & set posts", "FENCE-INSTALLER", 0.6, "posts", "EA"),
    lab("panels_set", "Install panels", "FENCE-INSTALLER", 0.5, "panels", "EA"),
    nest("gates", "Gates", "FN-GATE-SGL", "gate_count", { count: "1", gate_width_ft: "gate_width_ft" }),
  ],
  modifiers: [FENCE_TERRAIN],
  tags: ["vinyl fence", "privacy fence", "pvc fence"],
});
asm({
  code: "FN-WOOD-6", name: "6' wood privacy fence", trade: "fencing", category: "Wood", unit: "LF", primary: "fence_length_lf",
  description: "PT posts at 8' o.c., 3 rails, 1x6 pickets.",
  inputs: [inp("fence_length_lf", "Fence length", "LF"), inp("gate_count", "Gate count", "EA", { defaultValue: 0 }), inp("gate_width_ft", "Gate width", "FT", { defaultValue: 4 }), inp("post_spacing_ft", "Post spacing", "FT", { defaultValue: 8 })],
  derived: [
    der("fence_run_lf", "Fence run", "max(fence_length_lf - gate_count * gate_width_ft, 0)", "LF"),
    der("sections", "Sections", "ceil(fence_run_lf / post_spacing_ft)", "EA"),
    der("posts", "Posts", "sections + 1 + gate_count * 2", "EA"),
  ],
  components: [
    mat("posts", "4x4 posts", WOOD_POST, "posts", "EA"),
    mat("rails", "2x4 rails (3 per section)", WOOD_RAIL, "sections * 3", "EA", { waste: 5, roundUp: true }),
    mat("pickets", "1x6 pickets", WOOD_PICKET, "fence_run_lf * 12 / 5.5", "EA", { waste: 5, roundUp: true }),
    mat("nails", "Nails", NAILS_FENCE, "fence_run_lf * 0.06", "LB"),
    mat("concrete", "Post concrete", POST_CONCRETE, "posts * 2", "BAG", { roundUp: true }),
    lab("posts_set", "Set posts", "FENCE-INSTALLER", 0.6, "posts", "EA"),
    lab("build", "Rails & pickets", "FENCE-INSTALLER", 0.12, "fence_run_lf", "LF"),
  ],
  modifiers: [FENCE_TERRAIN],
  tags: ["wood fence"],
});
asm({
  code: "FN-CHAINLINK", name: "Chain-link fence (4')", trade: "fencing", category: "Chain link", unit: "LF", primary: "fence_length_lf",
  description: "Galvanized chain link with top rail.",
  inputs: [inp("fence_length_lf", "Fence length", "LF"), inp("post_spacing_ft", "Post spacing", "FT", { defaultValue: 10 })],
  derived: [der("posts", "Posts", "ceil(fence_length_lf / post_spacing_ft) + 1", "EA")],
  components: [mat("fabric", "Fabric", CL_FABRIC, "fence_length_lf", "LF", { waste: 3 }), mat("rail", "Top rail", CL_RAIL, "fence_length_lf", "LF", { waste: 5 }), mat("posts", "Line posts", CL_POST, "posts", "EA"), mat("concrete", "Post concrete", POST_CONCRETE, "posts * 2", "BAG", { roundUp: true }), lab("install", "Install chain link", "FENCE-INSTALLER", 0.1, "fence_length_lf", "LF")],
  modifiers: [FENCE_TERRAIN],
  tags: ["chain link"],
});
asm({
  code: "FN-ALUMINUM", name: "Aluminum fence", trade: "fencing", category: "Ornamental", unit: "LF", primary: "fence_length_lf",
  description: "Ornamental aluminum panels (enter supplier pricing).",
  inputs: [inp("fence_length_lf", "Fence length", "LF"), inp("panel_width_ft", "Panel width", "FT", { defaultValue: 6 })],
  derived: [der("panels", "Panels", "ceil(fence_length_lf / panel_width_ft)", "EA")],
  components: [mat("panels", "Aluminum panels", ALUM_PANEL, "panels", "EA"), mat("posts", "Posts", ALUM_POST, "panels + 1", "EA"), mat("concrete", "Post concrete", POST_CONCRETE, "(panels + 1) * 1.5", "BAG", { roundUp: true }), lab("install", "Install", "FENCE-INSTALLER", 0.15, "fence_length_lf", "LF")],
  tags: ["aluminum fence"],
});
asm({
  code: "FN-REMOVE", name: "Fence removal", trade: "fencing", category: "Removal", unit: "LF", primary: "fence_length_lf",
  description: "Remove existing fence, pull posts and haul away.",
  inputs: [inp("fence_length_lf", "Fence length", "LF")],
  components: [lab("remove", "Remove fence & posts", "FENCE-INSTALLER", 0.08, "fence_length_lf", "LF"), oth("disposal", "Disposal", DISPOSAL, "fence_length_lf * 0.012", "TON")],
  modifiers: [laborModifier("existing", "Existing fence", [["wood", "Wood", 1], ["chainlink", "Chain link", 0.8], ["concrete_posts", "Posts in concrete", 1.4]])],
  tags: ["fence removal", "remove fence", "haul away"],
});
asm({
  code: "FN-POSTS", name: "Fence post installation", trade: "fencing", category: "Posts", unit: "EA", primary: "count",
  description: "Set individual posts in concrete.",
  inputs: [inp("count", "Posts", "EA")],
  components: [mat("post", "4x4 PT post", WOOD_POST, "count", "EA"), mat("concrete", "Post concrete", POST_CONCRETE, "count * 2", "BAG"), lab("set", "Dig & set", "FENCE-INSTALLER", 0.7, "count", "EA")],
});

// ───────── EXTERIOR & LANDSCAPING ─────────
const SOD = item("MT-SOD", "Sod (St. Augustine / Bermuda)", "landscaping", "MATERIAL", "SF", 0.55);
const MULCH = item("MT-MULCH", "Hardwood mulch", "landscaping", "MATERIAL", "CY", 42);
const SHRUB = item("MT-SHRUB-3G", "Shrub, 3 gallon", "landscaping", "MATERIAL", "EA", 24);
const TREE = item("MT-TREE-30G", "Tree, 30 gallon", "landscaping", "MATERIAL", "EA", null);
const IRRIGATION = item("SC-IRRIGATION-ZONE", "Irrigation zone (subcontract)", "landscaping", "SUBCONTRACTOR", "EA", null);
const EDGING = item("MT-EDGING-STEEL", "Steel landscape edging", "landscaping", "MATERIAL", "LF", 3.8);
const ROCK = item("MT-RIVER-ROCK", "Decorative river rock", "landscaping", "MATERIAL", "TON", 85);
const FABRIC = item("MT-LANDSCAPE-FABRIC", "Landscape fabric", "landscaping", "MATERIAL", "SF", 0.12);
const PW = item("EQ-PRESSURE-WASHER", "Pressure washer rental", "exterior", "EQUIPMENT", "DAY", 95);
const SOIL_AMEND = item("MT-SOIL-AMEND", "Planting soil amendment (bag)", "landscaping", "MATERIAL", "BAG", 8);

asm({
  code: "EX-PRESSURE-WASH", name: "Pressure washing", trade: "exterior", category: "Cleaning", unit: "SF", primary: "area_sf",
  description: "Wash siding, flatwork or decks.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [eqp("washer", "Pressure washer", PW, "ceil(area_sf / 4000)", "DAY"), lab("wash", "Pressure wash", "GEN-LABORER", 0.004, "area_sf", "SF")],
});
asm({
  code: "LS-SOD", name: "Sod installation", trade: "landscaping", category: "Turf", unit: "SF", primary: "area_sf",
  description: "Prep and lay sod.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("sod", "Sod", SOD, "area_sf", "SF", { waste: 5 }), lab("lay", "Prep & lay sod", "LANDSCAPER", 0.012, "area_sf", "SF")],
  tags: ["sod", "grass"],
});
asm({
  code: "LS-MULCH", name: "Mulch beds", trade: "landscaping", category: "Beds", unit: "SF", primary: "area_sf",
  description: "Spread mulch at depth.",
  inputs: [inp("area_sf", "Bed area", "SF"), inp("depth_in", "Depth", "IN", { defaultValue: 3 })],
  components: [mat("mulch", "Mulch", MULCH, "area_sf * depth_in / 12 / 27", "CY", { waste: 10 }), lab("spread", "Spread mulch", "LANDSCAPER", 0.01, "area_sf", "SF")],
});
asm({
  code: "LS-SHRUBS", name: "Shrub planting", trade: "landscaping", category: "Plants", unit: "EA", primary: "count",
  description: "Plant 3-gallon shrubs with amendment.",
  inputs: [inp("count", "Shrubs", "EA")],
  components: [mat("shrub", "3 gal shrub", SHRUB, "count", "EA"), mat("amend", "Soil amendment", SOIL_AMEND, "count / 3", "BAG", { roundUp: true }), lab("plant", "Plant shrub", "LANDSCAPER", 0.35, "count", "EA")],
});
asm({
  code: "LS-TREE", name: "Tree planting", trade: "landscaping", category: "Plants", unit: "EA", primary: "count",
  description: "Plant 30-gallon tree with staking.",
  inputs: [inp("count", "Trees", "EA")],
  components: [mat("tree", "30 gal tree", TREE, "count", "EA"), mat("amend", "Soil amendment", SOIL_AMEND, "count * 2", "BAG"), lab("plant", "Plant & stake", "LANDSCAPER", 1.5, "count", "EA")],
});
asm({
  code: "LS-IRRIGATION", name: "Irrigation zone", trade: "landscaping", category: "Irrigation", unit: "EA", primary: "zones",
  description: "Irrigation zone by irrigation contractor (enter quote).",
  inputs: [inp("zones", "Zones", "EA")],
  components: [subc("zone", "Irrigation zone", IRRIGATION, "zones", "EA")],
});
asm({
  code: "LS-EDGING", name: "Landscape edging", trade: "landscaping", category: "Beds", unit: "LF", primary: "length_lf",
  description: "Steel edging.",
  inputs: [inp("length_lf", "Edging length", "LF")],
  components: [mat("edging", "Steel edging", EDGING, "length_lf", "LF", { waste: 5 }), lab("install", "Install edging", "LANDSCAPER", 0.05, "length_lf", "LF")],
});
asm({
  code: "LS-ROCK", name: "Decorative rock", trade: "landscaping", category: "Beds", unit: "SF", primary: "area_sf",
  description: "River rock over landscape fabric.",
  inputs: [inp("area_sf", "Area", "SF"), inp("depth_in", "Depth", "IN", { defaultValue: 2 })],
  components: [mat("fabric", "Landscape fabric", FABRIC, "area_sf", "SF", { waste: 10 }), mat("rock", "River rock (≈ 1.35 TON/CY)", ROCK, "area_sf * depth_in / 12 / 27 * 1.35", "TON", { waste: 5 }), lab("install", "Fabric & rock", "LANDSCAPER", 0.015, "area_sf", "SF")],
});

// Unused-import guards for helpers kept available to catalog authors.
void wasteModifier;
void eqp;

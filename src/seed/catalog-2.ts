/* Starter catalog part 2: Roofing, Waterproofing, Windows & Doors, Insulation, Drywall, Painting. DEMO prices only. */
import { ACCESS, OCCUPIED, alw, asm, der, eqp, inp, item, lab, laborModifier, mat, nest, oth, subc, wasteModifier, type SeedModifier } from "./dsl";

// ───────── ROOFING ─────────
const SHINGLE_ARCH = item("MT-SHINGLE-ARCH", "Architectural asphalt shingles", "roofing", "MATERIAL", "BUNDLE", 38, { aliases: ["architectural shingles", "dimensional shingles", "laminated shingles"], packageQuantity: 3, packageUnit: "BUNDLE", coverageQuantity: 1, coverageUnit: "SQ" });
const SHINGLE_3TAB = item("MT-SHINGLE-3TAB", "3-tab asphalt shingles", "roofing", "MATERIAL", "BUNDLE", 31, { coverageQuantity: 1, coverageUnit: "SQ" });
const SYNTH = item("MT-UNDERLAY-SYNTH", "Synthetic roofing underlayment (10 SQ roll)", "roofing", "MATERIAL", "ROLL", 115, { aliases: ["synthetic underlayment", "synthetic felt"], coverageQuantity: 1000, coverageUnit: "SF" });
const STARTER = item("MT-STARTER", "Starter strip shingles (≈105 LF/bundle)", "roofing", "MATERIAL", "BUNDLE", 52);
const RIDGE = item("MT-RIDGE-CAP", "Hip & ridge cap shingles (≈33 LF/bundle)", "roofing", "MATERIAL", "BUNDLE", 68);
const COIL = item("MT-ROOF-NAILS", "Coil roofing nails (box)", "roofing", "MATERIAL", "BOX", 48);
const DRIP = item("MT-DRIP-EDGE", "Aluminum drip edge, 10 ft", "roofing", "MATERIAL", "EA", 9.8, { aliases: ["drip edge"] });
const RIDGEVENT = item("MT-RIDGE-VENT", "Shingle-over ridge vent, 4 ft", "roofing", "MATERIAL", "EA", 16);
const STEPFLASH = item("MT-STEP-FLASH", "Step flashing", "roofing", "MATERIAL", "LF", 1.4);
const CHIMNEY_KIT = item("MT-CHIMNEY-FLASH", "Chimney flashing kit", "roofing", "MATERIAL", "EA", null);
const BOOT = item("MT-PIPE-BOOT", "Pipe boot / plumbing vent flashing", "roofing", "MATERIAL", "EA", 14);
const ICEWATER = item("MT-ICE-WATER", "Ice & water shield (200 SF roll)", "roofing", "MATERIAL", "ROLL", 125, { coverageQuantity: 200, coverageUnit: "SF" });
const DECKING = item("MT-OSB-716", '7/16" OSB sheathing 4x8', "carpentry", "MATERIAL", "SHEET", 15.21);
const DECK_ALLOW = item("AL-DECKING-SHEET", "Decking replacement allowance (per sheet, installed material)", "roofing", "ALLOWANCE", "SHEET", null);
const TILE_ROOF = item("SC-TILE-ROOF", "Tile roof system (subcontract)", "roofing", "SUBCONTRACTOR", "SQ", null);
const TPO = item("MT-TPO-60", "60 mil TPO membrane", "roofing", "MATERIAL", "SF", 1.25);
const ISO = item("MT-ISO-BOARD", "Polyiso insulation board", "roofing", "MATERIAL", "SF", 1.1);
const MODBIT = item("MT-MODBIT", "Modified bitumen cap sheet", "roofing", "MATERIAL", "SQ", 105);
const METAL_SS = item("MT-METAL-SS", "Standing seam metal panels", "roofing", "MATERIAL", "SF", null);
const METAL_R = item("MT-METAL-RPANEL", "Exposed-fastener metal panels", "roofing", "MATERIAL", "SF", 2.6);
const GUTTER = item("MT-GUTTER-5K", '5" seamless aluminum gutter', "roofing", "MATERIAL", "LF", 3.2);
const DOWNSPOUT = item("MT-DOWNSPOUT", "Downspout assembly", "roofing", "MATERIAL", "EA", 32);
const DUMP = item("EQ-DUMPSTER-20", "Roll-off dumpster, 20 yd (per haul)", "general", "EQUIPMENT", "EA", 475);
const DISPOSAL = item("OT-DISPOSAL-TON", "Landfill disposal fee", "general", "OTHER", "TON", 68);

const PITCH: SeedModifier = laborModifier("pitch", "Roof pitch", [
  ["walkable", "Walkable (up to 6/12)", 1],
  ["moderate", "Moderate (7/12–8/12)", 1.15],
  ["steep", "Steep (9/12–12/12)", 1.35],
  ["very_steep", "Very steep (over 12/12)", 1.6],
]);
const STORIES: SeedModifier = laborModifier("stories", "Stories", [["one", "One story", 1], ["two", "Two story", 1.1], ["three", "Three+ story", 1.25]]);
const COMPLEXITY: SeedModifier = {
  key: "complexity",
  label: "Roof complexity",
  options: [
    { key: "simple", label: "Simple gable", isDefault: true, effects: [] },
    { key: "moderate", label: "Hips & valleys", effects: [{ target: "WASTE_PERCENT", operation: "ADD", value: 3, componentKeys: ["shingles"] }, { target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.1, componentKeys: ["install"] }] },
    { key: "complex", label: "Cut-up / many facets", effects: [{ target: "WASTE_PERCENT", operation: "ADD", value: 7, componentKeys: ["shingles"] }, { target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.25, componentKeys: ["install"] }] },
  ],
};

const roofInputs = [
  inp("roof_area_sf", "Roof area", "SF", { help: "Total sloped roof area" }),
  inp("eave_lf", "Eave length (starter)", "LF"),
  inp("ridge_lf", "Ridge & hip length", "LF"),
];

asm({
  code: "RF-ARCH-REPL", name: "Architectural shingle roof replacement", trade: "roofing", category: "Steep-slope roofing", unit: "SQ", primary: "roof_area_sf",
  description: "Tear off existing shingles, install synthetic underlayment, starter, architectural shingles and ridge cap. Decking replacement is an allowance (0 sheets unless the scope specifies replacement). Drip edge, permit and dumpster are separate scopes.",
  inputs: [...roofInputs, inp("layers", "Existing layers", "EA", { defaultValue: 1, min: 1, max: 3 }), inp("decking_sheets", "Decking sheets to replace", "SHEET", { defaultValue: 0, min: 0 })],
  derived: [der("squares", "Roof squares", "roof_area_sf / 100", "SQ")],
  components: [
    mat("shingles", "Architectural shingles (3 bundles/SQ)", SHINGLE_ARCH, "squares * 3", "BUNDLE", { waste: 10, roundUp: true }),
    mat("underlayment", "Synthetic underlayment", SYNTH, "roof_area_sf / 1000", "ROLL", { waste: 10, roundUp: true }),
    mat("starter", "Starter strip", STARTER, "eave_lf / 105", "BUNDLE", { waste: 5, roundUp: true }),
    mat("ridge", "Ridge cap", RIDGE, "ridge_lf / 33", "BUNDLE", { waste: 5, roundUp: true }),
    mat("nails", "Coil nails", COIL, "squares / 16", "BOX", { roundUp: true }),
    alw("decking", "Decking replacement allowance", DECK_ALLOW, "decking_sheets", "SHEET", { notes: "Only when the scope specifies replacement" }),
    lab("tearoff", "Tear-off labor", "ROOFER", 0.9, "squares * layers", "SQ"),
    lab("install", "Shingle installation labor", "ROOFER", 1.6, "squares", "SQ"),
    oth("disposal", "Tear-off disposal (≈0.2 TON/SQ/layer)", DISPOSAL, "squares * 0.2 * layers", "TON"),
    lab("cleanup", "Cleanup & magnetic sweep", "GEN-LABORER", 0.15, "squares", "SQ"),
  ],
  modifiers: [PITCH, STORIES, COMPLEXITY],
  tags: ["roof", "reroof", "shingle roof", "roof replacement"],
});
asm({
  code: "RF-3TAB-REPL", name: "3-tab shingle roof replacement", trade: "roofing", category: "Steep-slope roofing", unit: "SQ", primary: "roof_area_sf",
  description: "Tear-off and 3-tab shingle installation.",
  inputs: [...roofInputs, inp("layers", "Existing layers", "EA", { defaultValue: 1, min: 1, max: 3 })],
  derived: [der("squares", "Roof squares", "roof_area_sf / 100", "SQ")],
  components: [
    mat("shingles", "3-tab shingles", SHINGLE_3TAB, "squares * 3", "BUNDLE", { waste: 10, roundUp: true }),
    mat("underlayment", "Synthetic underlayment", SYNTH, "roof_area_sf / 1000", "ROLL", { waste: 10, roundUp: true }),
    mat("starter", "Starter strip", STARTER, "eave_lf / 105", "BUNDLE", { roundUp: true }),
    mat("ridge", "Ridge cap", RIDGE, "ridge_lf / 33", "BUNDLE", { roundUp: true }),
    lab("tearoff", "Tear-off labor", "ROOFER", 0.9, "squares * layers", "SQ"),
    lab("install", "Installation labor", "ROOFER", 1.4, "squares", "SQ"),
    oth("disposal", "Disposal", DISPOSAL, "squares * 0.15 * layers", "TON"),
  ],
  modifiers: [PITCH, STORIES],
});
asm({
  code: "RF-TEAROFF", name: "Shingle tear-off", trade: "roofing", category: "Tear-off", unit: "SQ", primary: "roof_area_sf",
  description: "Remove existing shingle layers and felt.",
  inputs: [inp("roof_area_sf", "Roof area", "SF"), inp("layers", "Layers", "EA", { defaultValue: 1, min: 1, max: 3 })],
  derived: [der("squares", "Squares", "roof_area_sf / 100", "SQ")],
  components: [lab("tearoff", "Tear-off labor", "ROOFER", 0.9, "squares * layers", "SQ"), oth("disposal", "Disposal", DISPOSAL, "squares * 0.2 * layers", "TON"), eqp("dumpster", "Dumpster", DUMP, "ceil(squares * layers / 25)", "EA")],
  modifiers: [PITCH, STORIES],
  tags: ["tear off", "tear-off", "shingle tear-off"],
});
asm({
  code: "RF-ARCH-SHINGLES", name: "Architectural shingles (install only)", trade: "roofing", category: "Steep-slope roofing", unit: "SQ", primary: "roof_area_sf",
  description: "Shingle installation over prepared deck (new construction or after separate tear-off).",
  inputs: [inp("roof_area_sf", "Roof area", "SF")],
  derived: [der("squares", "Squares", "roof_area_sf / 100", "SQ")],
  components: [mat("shingles", "Architectural shingles", SHINGLE_ARCH, "squares * 3", "BUNDLE", { waste: 10, roundUp: true }), mat("nails", "Coil nails", COIL, "squares / 16", "BOX", { roundUp: true }), lab("install", "Installation labor", "ROOFER", 1.6, "squares", "SQ")],
  modifiers: [PITCH, STORIES, COMPLEXITY],
});
asm({
  code: "RF-UNDERLAYMENT", name: "Synthetic underlayment", trade: "roofing", category: "Underlayment", unit: "SQ", primary: "roof_area_sf",
  description: "Synthetic underlayment, 10 SQ per roll.",
  inputs: [inp("roof_area_sf", "Roof area", "SF")],
  components: [mat("roll", "Synthetic underlayment", SYNTH, "roof_area_sf / 1000", "ROLL", { waste: 10, roundUp: true }), lab("install", "Install underlayment", "ROOFER", 0.15, "roof_area_sf / 100", "SQ")],
});
asm({
  code: "RF-DECKING", name: "Roof decking replacement", trade: "roofing", category: "Decking", unit: "SHEET", primary: "sheets",
  description: 'Replace damaged decking with 7/16" OSB.',
  inputs: [inp("sheets", "Sheets to replace", "SHEET")],
  components: [mat("osb", '7/16" OSB', DECKING, "sheets", "SHEET", { roundUp: true }), lab("replace", "Remove & replace decking", "ROOFER", 0.5, "sheets", "SHEET")],
  tags: ["decking", "plywood", "osb"],
});
asm({
  code: "RF-DRIP", name: "Drip edge", trade: "roofing", category: "Edge metal", unit: "LF", primary: "length_lf",
  description: "Aluminum drip edge at eaves and rakes.",
  inputs: [inp("length_lf", "Eave + rake length", "LF")],
  components: [mat("drip", "Drip edge (10 ft)", DRIP, "length_lf / 10", "EA", { waste: 5, roundUp: true }), lab("install", "Install drip edge", "ROOFER", 0.02, "length_lf", "LF")],
  tags: ["drip edge"],
});
asm({
  code: "RF-RIDGE-CAP", name: "Ridge cap", trade: "roofing", category: "Ridge", unit: "LF", primary: "length_lf",
  description: "Hip & ridge cap shingles.",
  inputs: [inp("length_lf", "Ridge & hip length", "LF")],
  components: [mat("cap", "Ridge cap", RIDGE, "length_lf / 33", "BUNDLE", { waste: 5, roundUp: true }), lab("install", "Install ridge cap", "ROOFER", 0.03, "length_lf", "LF")],
});
asm({
  code: "RF-RIDGE-VENT", name: "Ridge vent", trade: "roofing", category: "Ventilation", unit: "LF", primary: "length_lf",
  description: "Cut slot and install shingle-over ridge vent.",
  inputs: [inp("length_lf", "Ridge vent length", "LF")],
  components: [mat("vent", "Ridge vent (4 ft)", RIDGEVENT, "length_lf / 4", "EA", { roundUp: true }), lab("install", "Cut & install", "ROOFER", 0.06, "length_lf", "LF")],
  tags: ["ventilation", "ridge vent"],
});
asm({
  code: "RF-STEP-FLASH", name: "Step flashing", trade: "roofing", category: "Flashing", unit: "LF", primary: "length_lf",
  description: "Replace step flashing at sidewalls.",
  inputs: [inp("length_lf", "Sidewall length", "LF")],
  components: [mat("flash", "Step flashing", STEPFLASH, "length_lf", "LF", { waste: 10 }), lab("install", "Install flashing", "ROOFER", 0.08, "length_lf", "LF")],
  tags: ["flashing"],
});
asm({
  code: "RF-CHIMNEY-FLASH", name: "Chimney flashing", trade: "roofing", category: "Flashing", unit: "EA", primary: "count",
  description: "Step and counter flashing at chimney.",
  inputs: [inp("count", "Chimneys", "EA", { defaultValue: 1 })],
  components: [mat("kit", "Chimney flashing kit", CHIMNEY_KIT, "count", "EA"), lab("install", "Flash chimney", "ROOFER", 3, "count", "EA")],
});
asm({
  code: "RF-PIPE-BOOT", name: "Pipe boot", trade: "roofing", category: "Flashing", unit: "EA", primary: "count",
  description: "Replace plumbing vent boots.",
  inputs: [inp("count", "Pipe boots", "EA")],
  components: [mat("boot", "Pipe boot", BOOT, "count", "EA"), lab("install", "Install boot", "ROOFER", 0.3, "count", "EA")],
});
asm({
  code: "RF-ICE-WATER", name: "Ice & water shield", trade: "roofing", category: "Underlayment", unit: "SF", primary: "area_sf",
  description: "Self-adhered membrane at valleys, eaves and penetrations.",
  inputs: [inp("area_sf", "Coverage area", "SF")],
  components: [mat("membrane", "Ice & water shield", ICEWATER, "area_sf / 200", "ROLL", { waste: 10, roundUp: true }), lab("install", "Install membrane", "ROOFER", 0.004, "area_sf", "SF")],
});
asm({
  code: "RF-TILE-REPL", name: "Tile roof replacement", trade: "roofing", category: "Tile roofing", unit: "SQ", primary: "roof_area_sf",
  description: "Tile roof system by specialty subcontractor (enter quote).",
  inputs: [inp("roof_area_sf", "Roof area", "SF")],
  derived: [der("squares", "Squares", "roof_area_sf / 100", "SQ")],
  components: [subc("system", "Tile roof system", TILE_ROOF, "squares", "SQ")],
});
asm({
  code: "RF-FLAT-TPO", name: "Flat roof — TPO", trade: "roofing", category: "Low-slope roofing", unit: "SQ", primary: "roof_area_sf",
  description: "Mechanically attached 60 mil TPO over polyiso.",
  inputs: [inp("roof_area_sf", "Roof area", "SF")],
  components: [mat("membrane", "TPO membrane", TPO, "roof_area_sf", "SF", { waste: 10 }), mat("iso", "Polyiso board", ISO, "roof_area_sf", "SF", { waste: 5 }), lab("install", "Install TPO", "ROOFER", 0.035, "roof_area_sf", "SF")],
  tags: ["flat roof", "tpo"],
});
asm({
  code: "RF-FLAT-MODBIT", name: "Flat roof — modified bitumen", trade: "roofing", category: "Low-slope roofing", unit: "SQ", primary: "roof_area_sf",
  description: "Two-ply modified bitumen.",
  inputs: [inp("roof_area_sf", "Roof area", "SF")],
  derived: [der("squares", "Squares", "roof_area_sf / 100", "SQ")],
  components: [mat("cap", "Mod bit cap sheet", MODBIT, "squares * 2", "SQ", { waste: 10 }), lab("install", "Install mod bit", "ROOFER", 3, "squares", "SQ")],
});
asm({
  code: "RF-METAL-SS", name: "Standing seam metal roof", trade: "roofing", category: "Metal roofing", unit: "SQ", primary: "roof_area_sf",
  description: "Standing seam panels over high-temp underlayment.",
  inputs: [inp("roof_area_sf", "Roof area", "SF")],
  components: [mat("panels", "Standing seam panels", METAL_SS, "roof_area_sf", "SF", { waste: 8 }), mat("underlayment", "Synthetic underlayment", SYNTH, "roof_area_sf / 1000", "ROLL", { waste: 10, roundUp: true }), lab("install", "Install panels", "ROOFER", 0.045, "roof_area_sf", "SF")],
  modifiers: [PITCH],
  tags: ["metal roof", "standing seam"],
});
asm({
  code: "RF-METAL-EXPOSED", name: "Exposed-fastener metal roof", trade: "roofing", category: "Metal roofing", unit: "SQ", primary: "roof_area_sf",
  description: "R-panel / 5V exposed fastener metal.",
  inputs: [inp("roof_area_sf", "Roof area", "SF")],
  components: [mat("panels", "Metal panels", METAL_R, "roof_area_sf", "SF", { waste: 8 }), lab("install", "Install panels", "ROOFER", 0.025, "roof_area_sf", "SF")],
  modifiers: [PITCH],
});
asm({
  code: "RF-GUTTER", name: "Seamless gutter", trade: "roofing", category: "Gutters", unit: "LF", primary: "length_lf",
  description: '5" seamless aluminum gutter with hangers.',
  inputs: [inp("length_lf", "Gutter length", "LF")],
  components: [mat("gutter", "Seamless gutter", GUTTER, "length_lf", "LF", { waste: 5 }), lab("install", "Install gutter", "ROOFER", 0.06, "length_lf", "LF")],
  tags: ["gutters"],
});
asm({
  code: "RF-DOWNSPOUT", name: "Downspout", trade: "roofing", category: "Gutters", unit: "EA", primary: "count",
  description: "Downspout with elbows.",
  inputs: [inp("count", "Downspouts", "EA")],
  components: [mat("downspout", "Downspout assembly", DOWNSPOUT, "count", "EA"), lab("install", "Install downspout", "ROOFER", 0.75, "count", "EA")],
});
asm({
  code: "RF-GUTTER-REMOVE", name: "Gutter removal", trade: "roofing", category: "Gutters", unit: "LF", primary: "length_lf",
  description: "Remove and dispose of existing gutters.",
  inputs: [inp("length_lf", "Gutter length", "LF")],
  components: [lab("remove", "Remove gutters", "GEN-LABORER", 0.03, "length_lf", "LF")],
  tags: ["gutter removal"],
});

// ───────── WATERPROOFING ─────────
const DAMPPROOF = item("MT-DAMPPROOF", "Asphalt damp-proofing", "waterproofing", "MATERIAL", "GAL", 26);
const CAULK = item("MT-SEALANT", "Polyurethane sealant, 10 oz", "waterproofing", "MATERIAL", "EA", 9);
const BACKER_ROD = item("MT-BACKER-ROD", "Backer rod", "waterproofing", "MATERIAL", "LF", 0.12);
const DECK_COAT = item("SC-DECK-COATING", "Deck coating system (subcontract)", "waterproofing", "SUBCONTRACTOR", "SF", null);

asm({
  code: "WP-FOUNDATION", name: "Foundation damp-proofing", trade: "waterproofing", category: "Below grade", unit: "SF", primary: "area_sf",
  description: "Spray/roll asphalt damp-proofing on exposed foundation.",
  inputs: [inp("area_sf", "Wall area", "SF"), inp("coverage_sf_per_gal", "Coverage", "SF/GAL", { defaultValue: 40 })],
  components: [mat("coating", "Damp-proofing", DAMPPROOF, "area_sf / coverage_sf_per_gal", "GAL", { waste: 10, roundUp: true }), lab("apply", "Apply", "GEN-LABORER", 0.015, "area_sf", "SF")],
});
asm({
  code: "WP-CAULK", name: "Exterior caulking", trade: "waterproofing", category: "Sealants", unit: "LF", primary: "length_lf",
  description: "Remove old and install new sealant with backer rod.",
  inputs: [inp("length_lf", "Joint length", "LF")],
  components: [mat("sealant", "Sealant tubes (≈ 25 LF each)", CAULK, "length_lf / 25", "EA", { roundUp: true }), mat("rod", "Backer rod", BACKER_ROD, "length_lf", "LF", { waste: 5 }), lab("caulk", "Remove & caulk", "PAINTER", 0.04, "length_lf", "LF")],
});
asm({
  code: "WP-DECK-COATING", name: "Deck / balcony coating", trade: "waterproofing", category: "Traffic coatings", unit: "SF", primary: "area_sf",
  description: "Walkable waterproof deck coating (subcontract).",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [subc("system", "Deck coating", DECK_COAT, "area_sf", "SF")],
});

// ───────── WINDOWS & DOORS ─────────
const WIN_STD = item("MT-WINDOW-VINYL-DH", "Vinyl double-hung replacement window", "windows_doors", "MATERIAL", "EA", 385, { aliases: ["replacement window", "vinyl window"] });
const WIN_IMPACT = item("MT-WINDOW-IMPACT", "Impact-rated window", "windows_doors", "MATERIAL", "EA", null, { description: "Impact window pricing depends on size, design pressure and manufacturer — enter quote." });
const DOOR_EXT = item("MT-DOOR-EXT-PREHUNG", "Prehung fiberglass entry door", "windows_doors", "MATERIAL", "EA", 685);
const DOOR_INT = item("MT-DOOR-INT-PREHUNG", "Prehung interior door", "windows_doors", "MATERIAL", "EA", 165);
const SLIDER = item("MT-DOOR-SLIDER", "Vinyl sliding patio door", "windows_doors", "MATERIAL", "EA", 1150);
const FRENCH = item("MT-DOOR-FRENCH", "Exterior French door unit", "windows_doors", "MATERIAL", "EA", null);
const GARAGE = item("SC-GARAGE-DOOR", "Garage door supply & install (subcontract)", "windows_doors", "SUBCONTRACTOR", "EA", null);
const LOCKSET = item("MT-LOCKSET", "Entry lockset & deadbolt", "windows_doors", "MATERIAL", "EA", 85);
const PASSAGE = item("MT-PASSAGE-SET", "Interior passage set", "windows_doors", "MATERIAL", "EA", 24);
const STORM = item("MT-STORM-DOOR", "Storm door", "windows_doors", "MATERIAL", "EA", 285);
const FOAM = item("MT-WINDOW-FOAM", "Low-expansion foam", "windows_doors", "MATERIAL", "EA", 9);
const FLASH_TAPE = item("MT-FLASH-TAPE", "Window flashing tape", "windows_doors", "MATERIAL", "LF", 0.45);
const CASING = item("MT-CASING", 'Casing 2-1/4"', "carpentry", "MATERIAL", "LF", 1.1);

asm({
  code: "WD-WINDOW-STD", name: "Standard window replacement", trade: "windows_doors", category: "Windows", unit: "EA", primary: "count",
  description: "Remove existing sash/frame, install vinyl replacement window, insulate, flash and seal.",
  inputs: [inp("count", "Windows", "EA")],
  components: [mat("window", "Vinyl replacement window", WIN_STD, "count", "EA"), mat("foam", "Low-expansion foam", FOAM, "count / 3", "EA", { roundUp: true }), mat("tape", "Flashing tape", FLASH_TAPE, "count * 16", "LF"), mat("sealant", "Exterior sealant", CAULK, "count / 2", "EA", { roundUp: true }), lab("install", "Remove & install", "CARPENTER", 2, "count", "EA")],
  modifiers: [STORIES_WD()],
  tags: ["window replacement", "windows"],
});
asm({
  code: "WD-WINDOW-IMPACT", name: "Impact window replacement", trade: "windows_doors", category: "Windows", unit: "EA", primary: "count",
  description: "Impact-rated window, anchored per product approval.",
  inputs: [inp("count", "Windows", "EA")],
  components: [mat("window", "Impact window", WIN_IMPACT, "count", "EA"), mat("sealant", "Sealant", CAULK, "count", "EA"), lab("install", "Remove & install", "CARPENTER", 3, "count", "EA")],
  modifiers: [STORIES_WD()],
  tags: ["impact window", "hurricane window"],
});
asm({
  code: "WD-DOOR-EXT", name: "Exterior door replacement", trade: "windows_doors", category: "Doors", unit: "EA", primary: "count",
  description: "Prehung entry door with lockset.",
  inputs: [inp("count", "Doors", "EA", { defaultValue: 1 })],
  components: [mat("door", "Prehung entry door", DOOR_EXT, "count", "EA"), mat("lockset", "Lockset & deadbolt", LOCKSET, "count", "EA"), lab("install", "Remove & install", "CARPENTER", 4, "count", "EA")],
  tags: ["front door", "entry door"],
});
asm({
  code: "WD-DOOR-INT", name: "Interior door", trade: "windows_doors", category: "Doors", unit: "EA", primary: "count",
  description: "Prehung interior door with passage set.",
  inputs: [inp("count", "Doors", "EA")],
  components: [mat("door", "Prehung interior door", DOOR_INT, "count", "EA"), mat("hardware", "Passage set", PASSAGE, "count", "EA"), lab("install", "Install door", "CARPENTER", 1.75, "count", "EA")],
});
asm({
  code: "WD-SLIDER", name: "Sliding glass door", trade: "windows_doors", category: "Doors", unit: "EA", primary: "count",
  description: "Replace sliding patio door.",
  inputs: [inp("count", "Doors", "EA", { defaultValue: 1 })],
  components: [mat("door", "Sliding patio door", SLIDER, "count", "EA"), mat("tape", "Flashing tape", FLASH_TAPE, "count * 25", "LF"), lab("install", "Remove & install", "CARPENTER", 5, "count", "EA")],
});
asm({
  code: "WD-FRENCH", name: "French door", trade: "windows_doors", category: "Doors", unit: "EA", primary: "count",
  description: "Exterior French door unit.",
  inputs: [inp("count", "Doors", "EA", { defaultValue: 1 })],
  components: [mat("door", "French door unit", FRENCH, "count", "EA"), lab("install", "Install", "CARPENTER", 6, "count", "EA")],
});
asm({
  code: "WD-WINDOW-REMOVE", name: "Window removal", trade: "windows_doors", category: "Removal", unit: "EA", primary: "count",
  description: "Remove existing window and dispose.",
  inputs: [inp("count", "Windows", "EA")],
  components: [lab("remove", "Remove window", "CARPENTER", 0.75, "count", "EA")],
});
asm({
  code: "WD-DOOR-REMOVE", name: "Door removal", trade: "windows_doors", category: "Removal", unit: "EA", primary: "count",
  description: "Remove existing door and frame.",
  inputs: [inp("count", "Doors", "EA")],
  components: [lab("remove", "Remove door", "CARPENTER", 1, "count", "EA")],
});
asm({
  code: "WD-TRIM", name: "Window / door trim", trade: "windows_doors", category: "Trim", unit: "EA", primary: "count",
  description: "Interior casing for replaced units.",
  inputs: [inp("count", "Openings", "EA"), inp("lf_per_opening", "Trim per opening", "LF", { defaultValue: 17 })],
  components: [mat("casing", "Casing", CASING, "count * lf_per_opening", "LF", { waste: 10 }), lab("install", "Trim out", "CARPENTER", 1, "count", "EA")],
});
asm({
  code: "WD-GARAGE", name: "Garage door", trade: "windows_doors", category: "Doors", unit: "EA", primary: "count",
  description: "Sectional garage door by installer (enter quote).",
  inputs: [inp("count", "Doors", "EA", { defaultValue: 1 })],
  components: [subc("door", "Garage door installed", GARAGE, "count", "EA")],
});
asm({
  code: "WD-HARDWARE", name: "Door hardware", trade: "windows_doors", category: "Hardware", unit: "EA", primary: "count",
  description: "Replace passage/privacy sets.",
  inputs: [inp("count", "Sets", "EA")],
  components: [mat("set", "Passage set", PASSAGE, "count", "EA"), lab("install", "Install hardware", "CARPENTER", 0.5, "count", "EA")],
});
asm({
  code: "WD-STORM", name: "Storm door", trade: "windows_doors", category: "Doors", unit: "EA", primary: "count",
  description: "Full-view storm door.",
  inputs: [inp("count", "Doors", "EA", { defaultValue: 1 })],
  components: [mat("door", "Storm door", STORM, "count", "EA"), lab("install", "Install", "CARPENTER", 2.5, "count", "EA")],
});

function STORIES_WD(): SeedModifier {
  return laborModifier("stories", "Floor level", [["first", "First floor", 1], ["second", "Second floor (ladder/scaffold)", 1.3]]);
}

// ───────── INSULATION ─────────
const R13 = item("MT-BATT-R13", "R-13 fiberglass batt", "insulation", "MATERIAL", "SF", 0.62);
const R30 = item("MT-BATT-R30", "R-30 fiberglass batt", "insulation", "MATERIAL", "SF", 1.05);
const BLOWN = item("MT-BLOWN-FG", "Blown fiberglass (bag)", "insulation", "MATERIAL", "BAG", 42);
const SPRAY = item("SC-SPRAY-FOAM", "Closed-cell spray foam (subcontract)", "insulation", "SUBCONTRACTOR", "SF", null);
const RIGID = item("MT-XPS-1", '1" XPS rigid foam board', "insulation", "MATERIAL", "SF", 0.85);

asm({
  code: "IN-BATT-WALL", name: "Wall batt insulation (R-13)", trade: "insulation", category: "Batts", unit: "SF", primary: "area_sf",
  description: "Friction-fit R-13 batts in 2x4 walls.",
  inputs: [inp("area_sf", "Wall area", "SF")],
  components: [mat("batts", "R-13 batts", R13, "area_sf", "SF", { waste: 5 }), lab("install", "Install batts", "GEN-LABORER", 0.008, "area_sf", "SF")],
});
asm({
  code: "IN-BATT-CEILING", name: "Ceiling batt insulation (R-30)", trade: "insulation", category: "Batts", unit: "SF", primary: "area_sf",
  description: "R-30 batts in ceiling joists.",
  inputs: [inp("area_sf", "Ceiling area", "SF")],
  components: [mat("batts", "R-30 batts", R30, "area_sf", "SF", { waste: 5 }), lab("install", "Install batts", "GEN-LABORER", 0.01, "area_sf", "SF")],
});
asm({
  code: "IN-BLOWN-ATTIC", name: "Blown attic insulation", trade: "insulation", category: "Loose fill", unit: "SF", primary: "area_sf",
  description: "Blown fiberglass to target R-value. Bag coverage per manufacturer chart.",
  inputs: [inp("area_sf", "Attic area", "SF"), inp("sf_per_bag", "Coverage per bag at target R", "SF/BAG", { defaultValue: 40 })],
  components: [mat("bags", "Blown fiberglass", BLOWN, "area_sf / sf_per_bag", "BAG", { roundUp: true }), lab("blow", "Blow insulation", "GEN-LABORER", 0.006, "area_sf", "SF")],
});
asm({
  code: "IN-SPRAY-FOAM", name: "Closed-cell spray foam", trade: "insulation", category: "Spray foam", unit: "SF", primary: "area_sf",
  description: "Spray foam by insulation contractor.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [subc("foam", "Spray foam", SPRAY, "area_sf", "SF")],
});
asm({
  code: "IN-RIGID", name: "Rigid foam board", trade: "insulation", category: "Rigid", unit: "SF", primary: "area_sf",
  description: '1" XPS board, taped seams.',
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("board", "XPS board", RIGID, "area_sf", "SF", { waste: 8 }), lab("install", "Install board", "CARPENTER", 0.01, "area_sf", "SF")],
});

// ───────── DRYWALL ─────────
const GWB12 = item("MT-DRYWALL-12-4X8", '1/2" drywall 4x8', "drywall", "MATERIAL", "SHEET", 13.5, { aliases: ["drywall", "sheetrock", "gypsum board"], coverageQuantity: 32, coverageUnit: "SF" });
const GWB58 = item("MT-DRYWALL-58-4X8", '5/8" Type X drywall 4x8', "drywall", "MATERIAL", "SHEET", 16.8);
const GWB_MR = item("MT-DRYWALL-MR-4X8", '1/2" moisture-resistant drywall 4x8', "drywall", "MATERIAL", "SHEET", 18.5);
const SCREWS = item("MT-DRYWALL-SCREWS", "Drywall screws (5 lb)", "drywall", "MATERIAL", "BOX", 28);
const MUD = item("MT-JOINT-COMPOUND", "All-purpose joint compound (4.5 gal)", "drywall", "MATERIAL", "EA", 19);
const TAPE = item("MT-JOINT-TAPE", "Paper joint tape (500 ft)", "drywall", "MATERIAL", "ROLL", 6.5);
const BEAD = item("MT-CORNER-BEAD", "Corner bead (8 ft)", "drywall", "MATERIAL", "EA", 4.2);
const TEXTURE = item("MT-TEXTURE-MIX", "Texture mix (bag)", "drywall", "MATERIAL", "BAG", 21);
const PATCH = item("MT-PATCH-KIT", "Patch material kit", "drywall", "MATERIAL", "EA", 12);
const SPRAYER = item("EQ-TEXTURE-SPRAYER", "Texture sprayer rental", "drywall", "EQUIPMENT", "DAY", 85);

const finishLevel: SeedModifier = laborModifier("level", "Finish level", [["l4", "Level 4 (standard)", 1], ["l3", "Level 3 (texture)", 0.85], ["l5", "Level 5 (skim)", 1.45]]);

asm({
  code: "DW-HANG", name: "Hang drywall (walls)", trade: "drywall", category: "Hanging", unit: "SF", primary: "area_sf",
  description: '1/2" drywall on walls, 32 SF per sheet.',
  inputs: [inp("area_sf", "Wall area", "SF")],
  components: [mat("board", '1/2" drywall', GWB12, "area_sf / 32", "SHEET", { waste: 12, roundUp: true }), mat("screws", "Screws", SCREWS, "area_sf / 2000", "BOX", { roundUp: true }), lab("hang", "Hang drywall", "DRYWALL", 0.014, "area_sf", "SF")],
  tags: ["sheetrock", "hang"],
});
asm({
  code: "DW-FINISH", name: "Tape & finish drywall", trade: "drywall", category: "Finishing", unit: "SF", primary: "area_sf",
  description: "Tape, bed and finish (3 coats).",
  inputs: [inp("area_sf", "Board area", "SF")],
  components: [mat("mud", "Joint compound", MUD, "area_sf / 450", "EA", { roundUp: true }), mat("tape", "Joint tape", TAPE, "area_sf / 1300", "ROLL", { roundUp: true }), lab("finish", "Tape & finish", "DRYWALL", 0.018, "area_sf", "SF")],
  modifiers: [finishLevel],
});
asm({
  code: "DW-HANG-FINISH", name: "Hang & finish drywall", trade: "drywall", category: "Hanging", unit: "SF", primary: "area_sf",
  description: "Complete drywall scope built from two nested assemblies (hang + finish).",
  inputs: [inp("area_sf", "Wall area", "SF")],
  components: [nest("hang", "Hang drywall", "DW-HANG", "1", { area_sf: "area_sf" }), nest("finish", "Tape & finish", "DW-FINISH", "1", { area_sf: "area_sf" })],
  tags: ["drywall", "nested"],
});
asm({
  code: "DW-CEILING", name: "Ceiling drywall", trade: "drywall", category: "Hanging", unit: "SF", primary: "area_sf",
  description: '5/8" ceiling board with finishing.',
  inputs: [inp("area_sf", "Ceiling area", "SF")],
  components: [mat("board", '5/8" drywall', GWB58, "area_sf / 32", "SHEET", { waste: 10, roundUp: true }), mat("screws", "Screws", SCREWS, "area_sf / 1800", "BOX", { roundUp: true }), mat("mud", "Joint compound", MUD, "area_sf / 450", "EA", { roundUp: true }), lab("hang", "Hang ceiling", "DRYWALL", 0.02, "area_sf", "SF"), lab("finish", "Finish ceiling", "DRYWALL", 0.02, "area_sf", "SF")],
});
asm({
  code: "DW-PATCH", name: "Drywall patch repair", trade: "drywall", category: "Repair", unit: "EA", primary: "count",
  description: "Patch holes up to ~2 SF, finished ready for paint.",
  inputs: [inp("count", "Patches", "EA")],
  components: [mat("kit", "Patch materials", PATCH, "count", "EA"), lab("patch", "Patch & finish (multi-visit)", "DRYWALL", 1.5, "count", "EA")],
  tags: ["drywall repair", "patch"],
});
asm({
  code: "DW-REPAIR-AREA", name: "Drywall repair (area)", trade: "drywall", category: "Repair", unit: "SF", primary: "area_sf",
  description: "Replace and finish damaged drywall sections.",
  inputs: [inp("area_sf", "Repair area", "SF")],
  components: [mat("board", '1/2" drywall', GWB12, "area_sf / 32", "SHEET", { waste: 25, roundUp: true }), mat("mud", "Joint compound", MUD, "area_sf / 300", "EA", { roundUp: true }), lab("repair", "Cut out, replace & finish", "DRYWALL", 0.09, "area_sf", "SF")],
  tags: ["drywall repair"],
});
asm({
  code: "DW-TEXTURE", name: "Drywall texture", trade: "drywall", category: "Texture", unit: "SF", primary: "area_sf",
  description: "Orange peel or knockdown texture.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("mix", "Texture mix", TEXTURE, "area_sf / 400", "BAG", { roundUp: true }), eqp("sprayer", "Texture sprayer", SPRAYER, "ceil(area_sf / 3000)", "DAY"), lab("spray", "Mask & spray texture", "DRYWALL", 0.008, "area_sf", "SF")],
  modifiers: [laborModifier("texture", "Texture type", [["orange_peel", "Orange peel", 1], ["knockdown", "Knockdown", 1.3]])],
});
asm({
  code: "DW-SKIM", name: "Skim coat", trade: "drywall", category: "Finishing", unit: "SF", primary: "area_sf",
  description: "Full skim coat to Level 5.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("mud", "Joint compound", MUD, "area_sf / 250", "EA", { roundUp: true }), lab("skim", "Skim & sand", "DRYWALL", 0.025, "area_sf", "SF")],
});
asm({
  code: "DW-DEMO", name: "Drywall demolition", trade: "drywall", category: "Demolition", unit: "SF", primary: "area_sf",
  description: "Remove drywall to studs and bag debris.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [lab("demo", "Remove drywall", "GEN-LABORER", 0.015, "area_sf", "SF"), oth("disposal", "Disposal", DISPOSAL, "area_sf * 0.0011", "TON")],
  modifiers: [OCCUPIED],
});
asm({
  code: "DW-MOISTURE", name: "Moisture-resistant drywall", trade: "drywall", category: "Hanging", unit: "SF", primary: "area_sf",
  description: "MR board for bathrooms (not a tile substrate in wet areas).",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("board", "MR drywall", GWB_MR, "area_sf / 32", "SHEET", { waste: 12, roundUp: true }), lab("hang", "Hang", "DRYWALL", 0.016, "area_sf", "SF"), lab("finish", "Finish", "DRYWALL", 0.018, "area_sf", "SF")],
});
asm({
  code: "DW-CORNER-BEAD", name: "Corner bead", trade: "drywall", category: "Finishing", unit: "LF", primary: "length_lf",
  description: "Outside corner bead.",
  inputs: [inp("length_lf", "Corner length", "LF")],
  components: [mat("bead", "Corner bead (8 ft)", BEAD, "length_lf / 8", "EA", { waste: 10, roundUp: true }), lab("install", "Install & coat", "DRYWALL", 0.05, "length_lf", "LF")],
});

// ───────── PAINTING ─────────
const PAINT_INT = item("MT-PAINT-INT", "Interior acrylic paint", "painting", "MATERIAL", "GAL", 42, { aliases: ["interior paint", "wall paint"], coverageQuantity: 350, coverageUnit: "SF" });
const PAINT_CEIL = item("MT-PAINT-CEILING", "Flat ceiling paint", "painting", "MATERIAL", "GAL", 32);
const PAINT_TRIM = item("MT-PAINT-TRIM", "Semi-gloss trim enamel", "painting", "MATERIAL", "GAL", 55);
const PAINT_EXT = item("MT-PAINT-EXT", "Exterior acrylic paint", "painting", "MATERIAL", "GAL", 58);
const PRIMER = item("MT-PRIMER", "Acrylic primer", "painting", "MATERIAL", "GAL", 30);
const SUNDRIES = item("MT-PAINT-SUNDRIES", "Painting sundries (tape, plastic, rollers)", "painting", "MATERIAL", "SF", 0.04);
const STAIN = item("MT-DECK-STAIN", "Deck stain", "painting", "MATERIAL", "GAL", 45);
const CAB_PAINT = item("MT-CABINET-ENAMEL", "Cabinet enamel", "painting", "MATERIAL", "GAL", 75);

const COATS = inp("coats", "Coats", "EA", { defaultValue: 2, min: 1, max: 4 });
const COLOR_CHANGE: SeedModifier = laborModifier("color_change", "Color change", [["same", "Same / similar color", 1], ["dramatic", "Dramatic color change", 1.2]]);

asm({
  code: "PT-INT-WALLS", name: "Paint interior walls", trade: "painting", category: "Interior", unit: "SF", primary: "wall_area_sf",
  description: "Paint quantity = surface area ÷ coverage × coats.",
  inputs: [inp("wall_area_sf", "Wall area", "SF"), COATS, inp("coverage_sf_per_gal", "Coverage", "SF/GAL", { defaultValue: 350 })],
  components: [mat("paint", "Interior paint", PAINT_INT, "wall_area_sf / coverage_sf_per_gal * coats", "GAL", { waste: 5, roundUp: true }), mat("sundries", "Sundries", SUNDRIES, "wall_area_sf", "SF"), lab("labor", "Cut & roll", "PAINTER", 0.006, "wall_area_sf * coats", "SF")],
  modifiers: [OCCUPIED, COLOR_CHANGE],
  tags: ["paint walls", "repaint", "interior painting"],
});
asm({
  code: "PT-CEILINGS", name: "Paint ceilings", trade: "painting", category: "Interior", unit: "SF", primary: "ceiling_area_sf",
  description: "Flat ceiling paint.",
  inputs: [inp("ceiling_area_sf", "Ceiling area", "SF"), COATS, inp("coverage_sf_per_gal", "Coverage", "SF/GAL", { defaultValue: 350 })],
  components: [mat("paint", "Ceiling paint", PAINT_CEIL, "ceiling_area_sf / coverage_sf_per_gal * coats", "GAL", { waste: 5, roundUp: true }), lab("labor", "Roll ceilings", "PAINTER", 0.008, "ceiling_area_sf * coats", "SF")],
  modifiers: [OCCUPIED],
  tags: ["ceiling paint"],
});
asm({
  code: "PT-TRIM", name: "Paint trim", trade: "painting", category: "Interior", unit: "LF", primary: "length_lf",
  description: "Baseboard/casing enamel.",
  inputs: [inp("length_lf", "Trim length", "LF"), COATS],
  components: [mat("paint", "Trim enamel", PAINT_TRIM, "length_lf / 400 * coats", "GAL", { roundUp: true }), lab("labor", "Paint trim", "PAINTER", 0.02, "length_lf * coats", "LF")],
});
asm({
  code: "PT-DOORS", name: "Paint doors", trade: "painting", category: "Interior", unit: "EA", primary: "count",
  description: "Both sides of slab plus jamb.",
  inputs: [inp("count", "Doors", "EA")],
  components: [mat("paint", "Trim enamel", PAINT_TRIM, "count / 6", "GAL", { roundUp: true }), lab("labor", "Paint door & jamb", "PAINTER", 1.25, "count", "EA")],
});
asm({
  code: "PT-EXT-WALLS", name: "Paint exterior walls", trade: "painting", category: "Exterior", unit: "SF", primary: "wall_area_sf",
  description: "Exterior body paint; prep and primer separate.",
  inputs: [inp("wall_area_sf", "Wall area", "SF"), COATS, inp("coverage_sf_per_gal", "Coverage", "SF/GAL", { defaultValue: 300 })],
  components: [mat("paint", "Exterior paint", PAINT_EXT, "wall_area_sf / coverage_sf_per_gal * coats", "GAL", { waste: 5, roundUp: true }), lab("labor", "Brush, roll & spray", "PAINTER", 0.007, "wall_area_sf * coats", "SF")],
  modifiers: [laborModifier("stories", "Stories", [["one", "One story", 1], ["two", "Two story", 1.25]]), COLOR_CHANGE],
  tags: ["exterior paint"],
});
asm({
  code: "PT-PRIMER", name: "Prime surfaces", trade: "painting", category: "Prep", unit: "SF", primary: "area_sf",
  description: "One coat primer.",
  inputs: [inp("area_sf", "Area", "SF"), inp("coverage_sf_per_gal", "Coverage", "SF/GAL", { defaultValue: 300 })],
  components: [mat("primer", "Primer", PRIMER, "area_sf / coverage_sf_per_gal", "GAL", { waste: 5, roundUp: true }), lab("prime", "Prime", "PAINTER", 0.005, "area_sf", "SF")],
});
asm({
  code: "PT-PREP", name: "Surface preparation", trade: "painting", category: "Prep", unit: "SF", primary: "area_sf",
  description: "Patch nail holes, caulk, sand and mask.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("sundries", "Sundries", SUNDRIES, "area_sf", "SF"), lab("prep", "Prep", "PAINTER", 0.004, "area_sf", "SF")],
  modifiers: [laborModifier("condition", "Surface condition", [["good", "Good", 1], ["fair", "Fair", 1.5], ["poor", "Poor — heavy repair", 2.5]])],
});
asm({
  code: "PT-ROOM-REPAINT", name: "Repaint room (walls & ceiling)", trade: "painting", category: "Interior", unit: "EA", primary: "length_ft",
  description: "Repaint a room from its dimensions. Wall area = perimeter × height; openings deducted by allowance.",
  inputs: [inp("length_ft", "Room length", "FT"), inp("width_ft", "Room width", "FT"), inp("height_ft", "Ceiling height", "FT", { defaultValue: 8 }), inp("openings_sf", "Door/window openings", "SF", { defaultValue: 21 })],
  derived: [der("wall_sf", "Wall area", "max(2 * (length_ft + width_ft) * height_ft - openings_sf, 0)", "SF"), der("ceiling_sf", "Ceiling area", "length_ft * width_ft", "SF")],
  components: [
    nest("walls", "Walls", "PT-INT-WALLS", "1", { wall_area_sf: "wall_sf" }),
    nest("ceiling", "Ceiling", "PT-CEILINGS", "1", { ceiling_area_sf: "ceiling_sf" }),
  ],
  tags: ["repaint", "paint room"],
});
asm({
  code: "PT-CABINETS", name: "Paint cabinets", trade: "painting", category: "Specialty", unit: "EA", primary: "doors",
  description: "Degloss, prime and spray cabinet doors & boxes.",
  inputs: [inp("doors", "Doors & drawer fronts", "EA")],
  components: [mat("enamel", "Cabinet enamel", CAB_PAINT, "doors / 12", "GAL", { roundUp: true }), mat("primer", "Bonding primer", PRIMER, "doors / 15", "GAL", { roundUp: true }), lab("labor", "Prep & spray", "PAINTER", 1.6, "doors", "EA")],
});
asm({
  code: "PT-DECK-STAIN", name: "Deck stain", trade: "painting", category: "Exterior", unit: "SF", primary: "area_sf",
  description: "Clean and stain deck surface.",
  inputs: [inp("area_sf", "Deck area", "SF"), inp("coverage_sf_per_gal", "Coverage", "SF/GAL", { defaultValue: 200 })],
  components: [mat("stain", "Deck stain", STAIN, "area_sf / coverage_sf_per_gal", "GAL", { waste: 5, roundUp: true }), lab("labor", "Clean & stain", "PAINTER", 0.012, "area_sf", "SF")],
});
asm({
  code: "PT-EXT-TRIM", name: "Paint exterior trim", trade: "painting", category: "Exterior", unit: "LF", primary: "length_lf",
  description: "Fascia, rake and window trim.",
  inputs: [inp("length_lf", "Trim length", "LF")],
  components: [mat("paint", "Exterior paint", PAINT_EXT, "length_lf / 250", "GAL", { roundUp: true }), lab("labor", "Paint trim", "PAINTER", 0.035, "length_lf", "LF")],
});

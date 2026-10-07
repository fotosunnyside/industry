/* Starter catalog part 1: General Conditions, Demolition, Sitework, Concrete, Masonry, Carpentry. DEMO prices only. */
import { ACCESS, OCCUPIED, alw, asm, der, eqp, inp, item, lab, laborModifier, mat, oth, subc, wasteModifier } from "./dsl";

// ───────── Shared items ─────────
const DUMPSTER20 = item("EQ-DUMPSTER-20", "Roll-off dumpster, 20 yd (per haul)", "general", "EQUIPMENT", "EA", 475, { aliases: ["dumpster", "roll off", "debris container"] });
const DUMPSTER10 = item("EQ-DUMPSTER-10", "Roll-off dumpster, 10 yd (per haul)", "general", "EQUIPMENT", "EA", 375);
const DISPOSAL = item("OT-DISPOSAL-TON", "Landfill disposal fee", "general", "OTHER", "TON", 68);
const PERMIT = item("AL-PERMIT", "Building permit (allowance)", "general", "ALLOWANCE", "LS", null, { description: "Permit fees vary by jurisdiction — enter the actual fee." });
const PROTECT = item("MT-FLOOR-PROTECT", "Floor protection board", "general", "MATERIAL", "SF", 0.32, { aliases: ["ram board"] });
const PORTA = item("EQ-PORTA-JOHN", "Portable toilet rental", "general", "EQUIPMENT", "WEEK", 45);
const CONTINGENCY = item("AL-CONTINGENCY", "Contingency allowance", "general", "ALLOWANCE", "LS", 1);
const MOBILIZE = item("OT-MOBILIZATION", "Mobilization / trip charge", "general", "OTHER", "LS", null);

// ───────── GENERAL CONDITIONS ─────────
asm({
  code: "GC-PERMIT", name: "Building permit", trade: "general", category: "Permits & fees", unit: "LS", primary: "permit_count",
  description: "Permit fee allowance. Enter the jurisdiction's actual fee.",
  inputs: [inp("permit_count", "Permits", "EA", { defaultValue: 1 })],
  components: [alw("permit", "Permit fee", PERMIT, "permit_count", "LS"), lab("admin", "Permit application & inspections", "SUPERVISOR", null, "permit_count * 3", "HR")],
  tags: ["permit"],
});
asm({
  code: "GC-DUMPSTER", name: "Dumpster / debris removal", trade: "general", category: "Waste management", unit: "EA", primary: "hauls",
  description: "Roll-off container per haul, with landfill tonnage.",
  inputs: [inp("hauls", "Number of hauls", "EA", { defaultValue: 1, min: 1 }), inp("tons_per_haul", "Tons per haul", "TON", { defaultValue: 2 })],
  components: [eqp("container", "20 yd roll-off container", DUMPSTER20, "hauls", "EA"), oth("tonnage", "Landfill tonnage", DISPOSAL, "hauls * tons_per_haul", "TON")],
  tags: ["dumpster", "haul away", "debris"],
});
asm({
  code: "GC-DUMPSTER-10", name: "Small dumpster (10 yd)", trade: "general", category: "Waste management", unit: "EA", primary: "hauls",
  description: "10-yard container for small remodels.",
  inputs: [inp("hauls", "Number of hauls", "EA", { defaultValue: 1, min: 1 })],
  components: [eqp("container", "10 yd roll-off container", DUMPSTER10, "hauls", "EA"), oth("tonnage", "Landfill tonnage", DISPOSAL, "hauls * 1", "TON")],
});
asm({
  code: "GC-CLEANUP", name: "Final cleanup", trade: "general", category: "Cleanup", unit: "SF", primary: "area_sf",
  description: "Construction cleanup of the work area.",
  inputs: [inp("area_sf", "Work area", "SF")],
  components: [lab("clean", "Cleanup labor", "GEN-LABORER", 0.01, "area_sf", "SF")],
  modifiers: [OCCUPIED],
  tags: ["cleanup", "clean up"],
});
asm({
  code: "GC-PROTECTION", name: "Floor & surface protection", trade: "general", category: "Protection", unit: "SF", primary: "area_sf",
  description: "Protect finished floors along the work path.",
  inputs: [inp("area_sf", "Protected area", "SF")],
  components: [mat("board", "Floor protection board", PROTECT, "area_sf", "SF", { waste: 10 }), lab("install", "Install & remove protection", "GEN-LABORER", 0.008, "area_sf", "SF")],
});
asm({
  code: "GC-SUPERVISION", name: "Project supervision", trade: "general", category: "Supervision", unit: "DAY", primary: "days",
  description: "On-site supervision days.",
  inputs: [inp("days", "Supervision days", "DAY"), inp("hours_per_day", "Hours per day", "HR", { defaultValue: 2 })],
  components: [lab("super", "Supervisor", "SUPERVISOR", null, "days * hours_per_day", "HR")],
});
asm({
  code: "GC-PORTA", name: "Portable toilet", trade: "general", category: "Temporary facilities", unit: "WEEK", primary: "weeks",
  description: "Portable toilet rental with weekly service.",
  inputs: [inp("weeks", "Duration", "WEEK")],
  components: [eqp("rental", "Portable toilet rental", PORTA, "weeks", "WEEK")],
});
asm({
  code: "GC-MOBILIZATION", name: "Mobilization", trade: "general", category: "Mobilization", unit: "LS", primary: "trips",
  description: "Mobilization / trip charge.",
  inputs: [inp("trips", "Mobilizations", "EA", { defaultValue: 1 })],
  components: [oth("mob", "Mobilization", MOBILIZE, "trips", "LS")],
});
asm({
  code: "GC-CONTINGENCY", name: "Contingency allowance", trade: "general", category: "Allowances", unit: "LS", primary: "amount",
  description: "Owner-visible contingency for unknown conditions.",
  inputs: [inp("amount", "Contingency amount", "$")],
  components: [alw("contingency", "Contingency", CONTINGENCY, "amount", "LS")],
});

// ───────── DEMOLITION ─────────
asm({
  code: "DM-BATH", name: "Bathroom demolition", trade: "demolition", category: "Interior demolition", unit: "SF", primary: "floor_area_sf",
  description: "Gut bathroom finishes: fixtures, vanity, flooring and wall finishes in the wet area. Haul-off by separate dumpster.",
  inputs: [inp("floor_area_sf", "Bathroom floor area", "SF")],
  components: [lab("demo", "Demolition labor", "GEN-LABORER", 0.35, "floor_area_sf", "SF"), oth("disposal", "Disposal tonnage", DISPOSAL, "floor_area_sf * 0.02", "TON")],
  modifiers: [OCCUPIED, ACCESS],
  tags: ["bathroom", "demo", "gut"],
});
asm({
  code: "DM-KITCHEN", name: "Kitchen demolition", trade: "demolition", category: "Interior demolition", unit: "SF", primary: "floor_area_sf",
  description: "Remove cabinets, countertops, appliances disconnect and finishes.",
  inputs: [inp("floor_area_sf", "Kitchen floor area", "SF")],
  components: [lab("demo", "Demolition labor", "GEN-LABORER", 0.3, "floor_area_sf", "SF"), oth("disposal", "Disposal tonnage", DISPOSAL, "floor_area_sf * 0.025", "TON")],
  modifiers: [OCCUPIED],
});
asm({
  code: "DM-TUB", name: "Remove bathtub", trade: "demolition", category: "Fixture removal", unit: "EA", primary: "count",
  description: "Remove and dispose of an existing tub and surround.",
  inputs: [inp("count", "Tubs", "EA", { defaultValue: 1 })],
  components: [lab("remove", "Tub removal", "GEN-LABORER", 3, "count", "EA"), oth("disposal", "Disposal", DISPOSAL, "count * 0.15", "TON")],
  modifiers: [laborModifier("tub_type", "Tub type", [["fiberglass", "Fiberglass / acrylic", 1], ["cast_iron", "Cast iron (break out)", 1.6]])],
  tags: ["tub removal"],
});
asm({
  code: "DM-CABINETS", name: "Cabinet removal", trade: "demolition", category: "Interior demolition", unit: "LF", primary: "length_lf",
  description: "Remove base and wall cabinets.",
  inputs: [inp("length_lf", "Cabinet run", "LF")],
  components: [lab("remove", "Cabinet removal", "CARPENTER", 0.25, "length_lf", "LF")],
});
asm({
  code: "DM-CONCRETE", name: "Concrete removal", trade: "demolition", category: "Exterior demolition", unit: "SF", primary: "area_sf",
  description: "Break out and remove flatwork.",
  inputs: [inp("area_sf", "Area", "SF"), inp("thickness_in", "Thickness", "IN", { defaultValue: 4, min: 2, max: 12 })],
  derived: [der("tons", "Concrete weight (≈ 145 lb/CF)", "area_sf * thickness_in / 12 * 145 / 2000", "TON")],
  components: [
    lab("breakout", "Breakout & load", "GEN-LABORER", 0.06, "area_sf", "SF"),
    eqp("breaker", "Skid steer with breaker", item("EQ-SKID-BREAKER", "Skid steer with hydraulic breaker", "sitework", "EQUIPMENT", "DAY", 425), "ceil(area_sf / 800)", "DAY"),
    oth("disposal", "Concrete disposal", item("OT-CONCRETE-DISPOSAL", "Clean concrete disposal", "general", "OTHER", "TON", 25), "tons", "TON"),
  ],
  tags: ["concrete demo", "break out"],
});
asm({
  code: "DM-DECK", name: "Deck removal", trade: "demolition", category: "Exterior demolition", unit: "SF", primary: "area_sf",
  description: "Dismantle wood deck and framing.",
  inputs: [inp("area_sf", "Deck area", "SF")],
  components: [lab("remove", "Deck removal", "GEN-LABORER", 0.12, "area_sf", "SF"), oth("disposal", "Disposal", DISPOSAL, "area_sf * 0.006", "TON")],
});
asm({
  code: "DM-WALL", name: "Interior wall removal (non-bearing)", trade: "demolition", category: "Interior demolition", unit: "LF", primary: "length_lf",
  description: "Remove a non-load-bearing partition. Structural changes require engineering.",
  inputs: [inp("length_lf", "Wall length", "LF"), inp("height_ft", "Wall height", "FT", { defaultValue: 8 })],
  components: [lab("remove", "Wall removal", "CARPENTER", 0.08, "length_lf * height_ft", "SF"), oth("disposal", "Disposal", DISPOSAL, "length_lf * height_ft * 0.004", "TON")],
});
asm({
  code: "DM-SELECTIVE", name: "Selective interior demolition", trade: "demolition", category: "Interior demolition", unit: "HR", primary: "hours",
  description: "Time-based selective demolition.",
  inputs: [inp("hours", "Labor hours", "HR")],
  components: [lab("labor", "Demolition labor", "GEN-LABORER", null, "hours", "HR")],
});

// ───────── SITEWORK ─────────
const MINI_EX = item("EQ-MINI-EX", "Mini excavator rental", "sitework", "EQUIPMENT", "DAY", 325, { aliases: ["mini excavator", "mini ex"] });
const SKID = item("EQ-SKID-STEER", "Skid steer rental", "sitework", "EQUIPMENT", "DAY", 300);
const GRAVEL = item("MT-GRAVEL-57", "#57 crushed stone", "sitework", "MATERIAL", "TON", 42, { aliases: ["gravel", "crushed stone", "#57 stone"] });
const FILL = item("MT-FILL-DIRT", "Fill dirt", "sitework", "MATERIAL", "CY", 18);
const TOPSOIL = item("MT-TOPSOIL", "Screened topsoil", "landscaping", "MATERIAL", "CY", 38);
const SILT = item("MT-SILT-FENCE", "Silt fence", "sitework", "MATERIAL", "LF", 0.85);
const COMPACTOR = item("EQ-PLATE-COMPACTOR", "Plate compactor rental", "sitework", "EQUIPMENT", "DAY", 95);

asm({
  code: "SW-EXCAVATE", name: "Excavation", trade: "sitework", category: "Earthwork", unit: "CY", primary: "volume_cy",
  description: "Machine excavation with mini excavator.",
  inputs: [inp("volume_cy", "Excavation volume", "CY")],
  components: [eqp("excavator", "Mini excavator", MINI_EX, "ceil(volume_cy / 60)", "DAY"), lab("operator", "Equipment operator", "EQUIP-OPERATOR", 0.13, "volume_cy", "CY")],
  modifiers: [laborModifier("soil", "Soil conditions", [["normal", "Normal soil", 1], ["clay", "Heavy clay", 1.2], ["rock", "Rocky", 1.6]])],
});
asm({
  code: "SW-GRADE", name: "Fine grading", trade: "sitework", category: "Earthwork", unit: "SF", primary: "area_sf",
  description: "Fine grade subgrade by hand and machine.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [lab("grade", "Grading labor", "GEN-LABORER", 0.01, "area_sf", "SF"), eqp("skid", "Skid steer", SKID, "ceil(area_sf / 3000)", "DAY")],
});
asm({
  code: "SW-GRAVEL-BASE", name: "Gravel base", trade: "sitework", category: "Base course", unit: "SF", primary: "area_sf",
  description: "Place and compact crushed stone base.",
  inputs: [inp("area_sf", "Area", "SF"), inp("depth_in", "Depth", "IN", { defaultValue: 4 })],
  derived: [der("tons", "Stone (≈ 1.4 TON/CY)", "area_sf * depth_in / 12 / 27 * 1.4", "TON")],
  components: [mat("stone", "#57 stone", GRAVEL, "tons", "TON", { waste: 10 }), lab("place", "Spread & compact", "GEN-LABORER", 0.012, "area_sf", "SF"), eqp("compactor", "Plate compactor", COMPACTOR, "ceil(area_sf / 2000)", "DAY")],
});
asm({
  code: "SW-TRENCH", name: "Trenching", trade: "sitework", category: "Earthwork", unit: "LF", primary: "length_lf",
  description: "Utility trench with backfill.",
  inputs: [inp("length_lf", "Trench length", "LF"), inp("depth_in", "Depth", "IN", { defaultValue: 18 })],
  components: [eqp("excavator", "Mini excavator", MINI_EX, "ceil(length_lf / 300)", "DAY"), lab("trench", "Trench & backfill", "EQUIP-OPERATOR", 0.03, "length_lf * depth_in / 18", "LF")],
});
asm({
  code: "SW-SILT-FENCE", name: "Silt fence", trade: "sitework", category: "Erosion control", unit: "LF", primary: "length_lf",
  description: "Install silt fence for erosion control.",
  inputs: [inp("length_lf", "Length", "LF")],
  components: [mat("fence", "Silt fence", SILT, "length_lf", "LF", { waste: 5 }), lab("install", "Install silt fence", "GEN-LABORER", 0.03, "length_lf", "LF")],
});
asm({
  code: "SW-CLEAR", name: "Clearing & grubbing", trade: "sitework", category: "Site prep", unit: "SF", primary: "area_sf",
  description: "Remove brush and roots from light vegetation areas.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [lab("clear", "Clearing labor", "GEN-LABORER", 0.01, "area_sf", "SF"), eqp("skid", "Skid steer", SKID, "ceil(area_sf / 4000)", "DAY"), eqp("haul", "Debris haul", DUMPSTER20, "ceil(area_sf / 5000)", "EA")],
});
asm({
  code: "SW-BACKFILL", name: "Backfill & compaction", trade: "sitework", category: "Earthwork", unit: "CY", primary: "volume_cy",
  description: "Import fill, place and compact in lifts.",
  inputs: [inp("volume_cy", "Backfill volume", "CY")],
  components: [mat("fill", "Fill dirt", FILL, "volume_cy * 1.2", "CY", { notes: "Includes 20% compaction factor" }), lab("place", "Place & compact", "GEN-LABORER", 0.4, "volume_cy", "CY"), eqp("compactor", "Plate compactor", COMPACTOR, "ceil(volume_cy / 20)", "DAY")],
});
asm({
  code: "SW-TOPSOIL", name: "Topsoil spread", trade: "sitework", category: "Earthwork", unit: "SF", primary: "area_sf",
  description: "Spread screened topsoil.",
  inputs: [inp("area_sf", "Area", "SF"), inp("depth_in", "Depth", "IN", { defaultValue: 3 })],
  components: [mat("soil", "Topsoil", TOPSOIL, "area_sf * depth_in / 12 / 27", "CY", { waste: 10 }), lab("spread", "Spread", "LANDSCAPER", 0.008, "area_sf", "SF")],
});

// ───────── CONCRETE ─────────
const CONCRETE = item("MT-READYMIX-3000", "Ready-mix concrete, 3000 psi", "concrete", "MATERIAL", "CY", 165, { aliases: ["ready mix", "readymix", "concrete"] });
const CONCRETE4K = item("MT-READYMIX-4000", "Ready-mix concrete, 4000 psi", "concrete", "MATERIAL", "CY", 178);
const REBAR4 = item("MT-REBAR-4", "#4 rebar, 20 ft", "concrete", "MATERIAL", "EA", 12.5, { aliases: ["rebar", "1/2 rebar"] });
const MESH = item("MT-WWM", "Welded wire mesh 6x6 W1.4", "concrete", "MATERIAL", "SF", 0.28, { aliases: ["wire mesh", "wwm"] });
const VAPOR = item("MT-VAPOR-10", "10 mil vapor barrier", "concrete", "MATERIAL", "SF", 0.09);
const FORM_LUMBER = item("MT-FORM-2X", "2x form lumber", "concrete", "MATERIAL", "LF", 0.95);
const STAKES = item("MT-FORM-STAKE", "Form stakes", "concrete", "MATERIAL", "EA", 1.4);
const PUMP = item("EQ-CONCRETE-PUMP", "Concrete pump truck", "concrete", "EQUIPMENT", "EA", null, { description: "Pump pricing varies by boom size and minimums — enter quote." });
const SEALER = item("MT-CONCRETE-SEALER", "Acrylic concrete sealer", "concrete", "MATERIAL", "GAL", 38);
const BLADE = item("EQ-SAW-BLADE", "Saw cutting (blade wear)", "concrete", "EQUIPMENT", "LF", 0.35);
const STAMP = item("SC-STAMPED-CONCRETE", "Stamping & color (subcontract)", "concrete", "SUBCONTRACTOR", "SF", null);

const slabComponents = (thicknessVar: string) => [
  mat("concrete", "Ready-mix concrete", CONCRETE, `area_sf * (${thicknessVar} / 12) / 27`, "CY", { waste: 5 }),
  mat("forms", "Edge forms", FORM_LUMBER, "perimeter_lf", "LF", { waste: 10 }),
  mat("stakes", "Form stakes", STAKES, "ceil(perimeter_lf / 3)", "EA", { roundUp: true }),
  mat("vapor", "Vapor barrier", VAPOR, "area_sf", "SF", { waste: 10, optional: true, enabled: false }),
  lab("forming", "Set & strip forms", "CARPENTER", 0.06, "perimeter_lf", "LF"),
  lab("place", "Place & finish", "CONCRETE-FINISHER", 0.025, "area_sf", "SF"),
];
const FINISH_MOD = laborModifier("finish", "Finish", [["broom", "Broom finish", 1], ["trowel", "Smooth trowel", 1.25]], ["place"]);
const POUR_ACCESS = laborModifier("pour_access", "Pour access", [["chute", "Direct chute", 1], ["wheelbarrow", "Wheelbarrow / buggy", 1.35]], ["place"]);

asm({
  code: "CN-SLAB-4", name: '4" concrete slab', trade: "concrete", category: "Slabs", unit: "SF", primary: "area_sf",
  description: '4" slab on grade with edge forms. Theoretical volume = area × thickness ÷ 27; waste is applied afterward.',
  inputs: [inp("area_sf", "Slab area", "SF"), inp("perimeter_lf", "Formed perimeter", "LF"), inp("thickness_in", "Thickness", "IN", { defaultValue: 4, min: 3, max: 12 })],
  components: slabComponents("thickness_in"),
  modifiers: [FINISH_MOD, POUR_ACCESS],
  tags: ["slab", "4 inch slab", "flatwork"],
});
asm({
  code: "CN-SLAB-6", name: '6" concrete slab', trade: "concrete", category: "Slabs", unit: "SF", primary: "area_sf",
  description: '6" slab for heavier loads.',
  inputs: [inp("area_sf", "Slab area", "SF"), inp("perimeter_lf", "Formed perimeter", "LF"), inp("thickness_in", "Thickness", "IN", { defaultValue: 6, min: 4, max: 12 })],
  components: slabComponents("thickness_in"),
  modifiers: [FINISH_MOD, POUR_ACCESS],
  tags: ["6 inch slab"],
});
asm({
  code: "CN-SLAB-REINF", name: "Reinforced concrete slab", trade: "concrete", category: "Slabs", unit: "SF", primary: "area_sf",
  description: "Slab with #4 rebar grid.",
  inputs: [inp("area_sf", "Slab area", "SF"), inp("perimeter_lf", "Formed perimeter", "LF"), inp("thickness_in", "Thickness", "IN", { defaultValue: 4 }), inp("grid_in", "Rebar spacing", "IN", { defaultValue: 18 })],
  derived: [der("rebar_lf", "Rebar length (two directions)", "area_sf * 2 * 12 / grid_in", "LF")],
  components: [
    ...slabComponents("thickness_in"),
    mat("rebar", "#4 rebar (20 ft sticks)", REBAR4, "rebar_lf / 20", "EA", { waste: 10, roundUp: true }),
    lab("rebar_tie", "Place & tie rebar", "CONCRETE-FINISHER", 0.012, "area_sf", "SF"),
  ],
  modifiers: [FINISH_MOD, POUR_ACCESS],
});
asm({
  code: "CN-DRIVEWAY", name: "Concrete driveway", trade: "concrete", category: "Flatwork", unit: "SF", primary: "area_sf",
  description: 'Driveway with mesh, typically 4"–5".',
  inputs: [inp("area_sf", "Driveway area", "SF"), inp("perimeter_lf", "Formed perimeter", "LF"), inp("thickness_in", "Thickness", "IN", { defaultValue: 5 })],
  components: [
    mat("concrete", "Ready-mix 4000 psi", CONCRETE4K, "area_sf * (thickness_in / 12) / 27", "CY", { waste: 5 }),
    mat("mesh", "Wire mesh", MESH, "area_sf", "SF", { waste: 10 }),
    mat("forms", "Edge forms", FORM_LUMBER, "perimeter_lf", "LF", { waste: 10 }),
    lab("forming", "Set & strip forms", "CARPENTER", 0.06, "perimeter_lf", "LF"),
    lab("place", "Place & finish", "CONCRETE-FINISHER", 0.028, "area_sf", "SF"),
    eqp("sawcut", "Control joints", BLADE, "area_sf / 10", "LF"),
  ],
  modifiers: [POUR_ACCESS],
  tags: ["driveway"],
});
asm({
  code: "CN-SIDEWALK", name: "Concrete sidewalk", trade: "concrete", category: "Flatwork", unit: "LF", primary: "length_lf",
  description: '4" sidewalk, both edges formed.',
  inputs: [inp("length_lf", "Sidewalk length", "LF"), inp("width_ft", "Width", "FT", { defaultValue: 4 })],
  derived: [der("walk_sf", "Sidewalk area", "length_lf * width_ft", "SF")],
  components: [
    mat("concrete", "Ready-mix concrete", CONCRETE, "walk_sf * (4 / 12) / 27", "CY", { waste: 7 }),
    mat("forms", "Edge forms", FORM_LUMBER, "length_lf * 2", "LF", { waste: 10 }),
    lab("forming", "Set & strip forms", "CARPENTER", 0.05, "length_lf * 2", "LF"),
    lab("place", "Place & finish", "CONCRETE-FINISHER", 0.03, "walk_sf", "SF"),
  ],
});
asm({
  code: "CN-PAD", name: "Concrete pad", trade: "concrete", category: "Pads", unit: "EA", primary: "count",
  description: "Small equipment or landing pad.",
  inputs: [inp("count", "Pads", "EA", { defaultValue: 1 }), inp("length_ft", "Length", "FT"), inp("width_ft", "Width", "FT"), inp("thickness_in", "Thickness", "IN", { defaultValue: 4 })],
  components: [
    mat("concrete", "Ready-mix concrete", CONCRETE, "count * length_ft * width_ft * thickness_in / 12 / 27", "CY", { waste: 10 }),
    mat("forms", "Forms", FORM_LUMBER, "count * 2 * (length_ft + width_ft)", "LF", { waste: 10 }),
    lab("place", "Form, place & finish", "CONCRETE-FINISHER", 0.08, "count * length_ft * width_ft", "SF"),
  ],
});
asm({
  code: "CN-FOOTING", name: "Continuous footing", trade: "concrete", category: "Footings", unit: "LF", primary: "length_lf",
  description: "Trench footing with two #4 bars.",
  inputs: [inp("length_lf", "Footing length", "LF"), inp("width_in", "Width", "IN", { defaultValue: 16 }), inp("depth_in", "Depth", "IN", { defaultValue: 12 })],
  components: [
    mat("concrete", "Ready-mix concrete", CONCRETE, "length_lf * (width_in / 12) * (depth_in / 12) / 27", "CY", { waste: 8 }),
    mat("rebar", "#4 rebar (2 continuous)", REBAR4, "length_lf * 2 / 20 * 1.1", "EA", { roundUp: true, notes: "10% lap" }),
    lab("dig", "Excavate & place", "CONCRETE-FINISHER", 0.18, "length_lf", "LF"),
  ],
  tags: ["footer", "footing"],
});
asm({
  code: "CN-PIER", name: "Pier / spot footing", trade: "concrete", category: "Footings", unit: "EA", primary: "count",
  description: "Round or square spot footing.",
  inputs: [inp("count", "Footings", "EA"), inp("diameter_in", "Diameter", "IN", { defaultValue: 12 }), inp("depth_in", "Depth", "IN", { defaultValue: 36 })],
  components: [
    mat("concrete", "Ready-mix / bagged concrete", CONCRETE, "count * 3.1416 * (diameter_in / 24) ^ 2 * (depth_in / 12) / 27", "CY", { waste: 10 }),
    lab("dig", "Dig & pour", "GEN-LABORER", 1.25, "count", "EA"),
  ],
});
asm({
  code: "CN-FORMS", name: "Concrete forms", trade: "concrete", category: "Formwork", unit: "LF", primary: "length_lf",
  description: "Edge forms for flatwork.",
  inputs: [inp("length_lf", "Form length", "LF")],
  components: [mat("lumber", "Form lumber", FORM_LUMBER, "length_lf", "LF", { waste: 10 }), mat("stakes", "Stakes", STAKES, "ceil(length_lf / 3)", "EA"), lab("set", "Set & strip", "CARPENTER", 0.06, "length_lf", "LF")],
});
asm({
  code: "CN-REBAR", name: "Rebar grid", trade: "concrete", category: "Reinforcement", unit: "SF", primary: "area_sf",
  description: "#4 rebar grid in two directions.",
  inputs: [inp("area_sf", "Area", "SF"), inp("grid_in", "Spacing", "IN", { defaultValue: 18 })],
  components: [mat("rebar", "#4 rebar", REBAR4, "area_sf * 2 * 12 / grid_in / 20", "EA", { waste: 10, roundUp: true }), lab("tie", "Place & tie", "CONCRETE-FINISHER", 0.012, "area_sf", "SF")],
});
asm({
  code: "CN-MESH", name: "Wire mesh reinforcement", trade: "concrete", category: "Reinforcement", unit: "SF", primary: "area_sf",
  description: "Welded wire mesh on chairs.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("mesh", "Wire mesh", MESH, "area_sf", "SF", { waste: 10 }), lab("place", "Place mesh", "GEN-LABORER", 0.004, "area_sf", "SF")],
});
asm({
  code: "CN-VAPOR", name: "Vapor barrier", trade: "concrete", category: "Underslab", unit: "SF", primary: "area_sf",
  description: "10 mil underslab vapor barrier, lapped and taped.",
  inputs: [inp("area_sf", "Area", "SF")],
  components: [mat("poly", "10 mil poly", VAPOR, "area_sf", "SF", { waste: 10 }), lab("place", "Install", "GEN-LABORER", 0.003, "area_sf", "SF")],
});
asm({
  code: "CN-PUMP", name: "Concrete pump", trade: "concrete", category: "Placement", unit: "EA", primary: "pours",
  description: "Pump truck per pour (enter supplier quote).",
  inputs: [inp("pours", "Pours", "EA", { defaultValue: 1 })],
  components: [eqp("pump", "Pump truck", PUMP, "pours", "EA")],
});
asm({
  code: "CN-STEPS", name: "Concrete steps", trade: "concrete", category: "Steps", unit: "EA", primary: "risers",
  description: "Formed concrete steps.",
  inputs: [inp("risers", "Risers", "EA"), inp("width_ft", "Step width", "FT", { defaultValue: 4 })],
  components: [
    mat("concrete", "Ready-mix concrete", CONCRETE, "risers * width_ft * 0.6 / 27 * 4", "CY", { waste: 10 }),
    mat("forms", "Riser forms", FORM_LUMBER, "risers * (width_ft + 3)", "LF", { waste: 15 }),
    lab("build", "Form, place & finish", "CONCRETE-FINISHER", 2.5, "risers", "EA"),
  ],
});
asm({
  code: "CN-SAWCUT", name: "Control joint saw cutting", trade: "concrete", category: "Finishing", unit: "LF", primary: "length_lf",
  description: "Saw-cut control joints.",
  inputs: [inp("length_lf", "Joint length", "LF")],
  components: [eqp("blade", "Saw & blade", BLADE, "length_lf", "LF"), lab("cut", "Saw cutting", "CONCRETE-FINISHER", 0.02, "length_lf", "LF")],
});
asm({
  code: "CN-SEAL", name: "Concrete sealing", trade: "concrete", category: "Finishing", unit: "SF", primary: "area_sf",
  description: "Clean and apply acrylic sealer.",
  inputs: [inp("area_sf", "Area", "SF"), inp("coverage_sf_per_gal", "Coverage", "SF/GAL", { defaultValue: 250 })],
  components: [mat("sealer", "Sealer", SEALER, "area_sf / coverage_sf_per_gal", "GAL", { waste: 5, roundUp: true }), lab("apply", "Clean & seal", "GEN-LABORER", 0.006, "area_sf", "SF")],
});
asm({
  code: "CN-STAMPED", name: "Stamped concrete patio", trade: "concrete", category: "Decorative", unit: "SF", primary: "area_sf",
  description: '4" patio with stamping & color by specialty sub.',
  inputs: [inp("area_sf", "Patio area", "SF"), inp("perimeter_lf", "Formed perimeter", "LF")],
  components: [
    mat("concrete", "Ready-mix concrete", CONCRETE, "area_sf * (4 / 12) / 27", "CY", { waste: 5 }),
    mat("forms", "Forms", FORM_LUMBER, "perimeter_lf", "LF", { waste: 10 }),
    lab("place", "Form & place", "CONCRETE-FINISHER", 0.03, "area_sf", "SF"),
    subc("stamp", "Stamping & color", STAMP, "area_sf", "SF"),
  ],
});

// ───────── MASONRY ─────────
const CMU8 = item("MT-CMU-8", '8" CMU block', "masonry", "MATERIAL", "EA", 2.35, { aliases: ["cinder block", "concrete block", "cmu"] });
const MORTAR = item("MT-MORTAR-S", "Type S mortar, 80 lb", "masonry", "MATERIAL", "BAG", 11.5);
const BRICK = item("MT-BRICK", "Modular face brick", "masonry", "MATERIAL", "EA", 0.75);
const STONE = item("MT-MFG-STONE", "Manufactured stone veneer", "masonry", "MATERIAL", "SF", null);
const LATH = item("MT-METAL-LATH", "Galvanized metal lath", "masonry", "MATERIAL", "SF", 0.62);
const PAVER = item("MT-PAVER", "Concrete pavers", "masonry", "MATERIAL", "SF", 4.2);
const SAND = item("MT-BEDDING-SAND", "Bedding sand", "masonry", "MATERIAL", "TON", 38);
const POLYSAND = item("MT-POLY-SAND", "Polymeric joint sand", "masonry", "MATERIAL", "BAG", 32);
const SRW = item("MT-SRW-BLOCK", "Segmental retaining wall block", "masonry", "MATERIAL", "SF", null);

asm({
  code: "MS-CMU-8", name: '8" CMU block wall', trade: "masonry", category: "Block walls", unit: "SF", primary: "wall_area_sf",
  description: "8×8×16 CMU at 1.125 block/SF.",
  inputs: [inp("wall_area_sf", "Wall face area", "SF")],
  components: [mat("block", "8\" CMU", CMU8, "wall_area_sf * 1.125", "EA", { waste: 5, roundUp: true }), mat("mortar", "Type S mortar", MORTAR, "wall_area_sf / 30", "BAG", { roundUp: true }), lab("lay", "Lay block", "MASON", 0.12, "wall_area_sf", "SF")],
});
asm({
  code: "MS-BRICK", name: "Brick veneer", trade: "masonry", category: "Veneer", unit: "SF", primary: "wall_area_sf",
  description: "Modular brick veneer at ≈ 6.75 brick/SF.",
  inputs: [inp("wall_area_sf", "Wall face area", "SF")],
  components: [mat("brick", "Face brick", BRICK, "wall_area_sf * 6.75", "EA", { waste: 5, roundUp: true }), mat("mortar", "Mortar", MORTAR, "wall_area_sf / 25", "BAG", { roundUp: true }), lab("lay", "Lay brick", "MASON", 0.2, "wall_area_sf", "SF")],
});
asm({
  code: "MS-STONE", name: "Manufactured stone veneer", trade: "masonry", category: "Veneer", unit: "SF", primary: "wall_area_sf",
  description: "Adhered stone veneer over lath and scratch coat.",
  inputs: [inp("wall_area_sf", "Wall face area", "SF")],
  components: [mat("stone", "Stone veneer", STONE, "wall_area_sf", "SF", { waste: 10 }), mat("lath", "Metal lath", LATH, "wall_area_sf", "SF", { waste: 10 }), mat("mortar", "Mortar", MORTAR, "wall_area_sf / 20", "BAG", { roundUp: true }), lab("install", "Install veneer", "MASON", 0.22, "wall_area_sf", "SF")],
});
asm({
  code: "MS-PAVERS", name: "Paver patio", trade: "masonry", category: "Hardscape", unit: "SF", primary: "area_sf",
  description: "Pavers on compacted base and sand bed.",
  inputs: [inp("area_sf", "Patio area", "SF"), inp("base_in", "Base depth", "IN", { defaultValue: 4 })],
  components: [
    mat("pavers", "Pavers", PAVER, "area_sf", "SF", { waste: 7 }),
    mat("base", "Crushed stone base", GRAVEL, "area_sf * base_in / 12 / 27 * 1.4", "TON", { waste: 10 }),
    mat("sand", "Bedding sand", SAND, "area_sf * 1 / 12 / 27 * 1.35", "TON", { waste: 10 }),
    mat("joint", "Polymeric sand", POLYSAND, "area_sf / 60", "BAG", { roundUp: true }),
    lab("install", "Excavate, base & lay", "MASON", 0.12, "area_sf", "SF"),
    eqp("compactor", "Plate compactor", COMPACTOR, "ceil(area_sf / 400)", "DAY"),
  ],
  modifiers: [wasteModifier("pattern", "Pattern", [["running", "Running bond", 0], ["herringbone", "Herringbone / cut-heavy", 5]], ["pavers"])],
  tags: ["pavers", "patio"],
});
asm({
  code: "MS-REPOINT", name: "Tuckpointing", trade: "masonry", category: "Repair", unit: "SF", primary: "wall_area_sf",
  description: "Grind and repoint mortar joints.",
  inputs: [inp("wall_area_sf", "Wall area", "SF")],
  components: [mat("mortar", "Mortar", MORTAR, "wall_area_sf / 40", "BAG", { roundUp: true }), lab("repoint", "Grind & repoint", "MASON", 0.15, "wall_area_sf", "SF")],
});
asm({
  code: "MS-RETAINING", name: "Segmental retaining wall", trade: "masonry", category: "Retaining walls", unit: "SF", primary: "wall_area_sf",
  description: "Dry-stack SRW with gravel base & drainage stone.",
  inputs: [inp("wall_area_sf", "Wall face area", "SF"), inp("length_lf", "Wall length", "LF")],
  components: [mat("block", "SRW block", SRW, "wall_area_sf", "SF", { waste: 5 }), mat("base", "Base & drainage stone", GRAVEL, "length_lf * 0.12", "TON", { waste: 10 }), lab("build", "Excavate & build", "MASON", 0.3, "wall_area_sf", "SF"), eqp("excavator", "Mini excavator", MINI_EX, "ceil(length_lf / 60)", "DAY")],
});

// ───────── CARPENTRY / FRAMING ─────────
const STUD24 = item("MT-STUD-2X4-8", "2x4x8 SPF stud", "carpentry", "MATERIAL", "EA", 4.1, { aliases: ["2x4", "stud", "2x4 lumber"] });
const STUD26 = item("MT-STUD-2X6-8", "2x6x8 SPF stud", "carpentry", "MATERIAL", "EA", 6.6, { aliases: ["2x6"] });
const PLATE24 = item("MT-LUMBER-2X4-LF", "2x4 plate stock", "carpentry", "MATERIAL", "LF", 0.55);
const PLATE26 = item("MT-LUMBER-2X6-LF", "2x6 plate stock", "carpentry", "MATERIAL", "LF", 0.85);
const OSB = item("MT-OSB-716", '7/16" OSB sheathing 4x8', "carpentry", "MATERIAL", "SHEET", 15.21, { aliases: ["OSB", "Oriented Strand Board", "7/16 OSB", "OSB Sheathing"], dimensions: "4' x 8' x 7/16\"" });
const PLY12 = item("MT-PLY-12", '1/2" CDX plywood 4x8', "carpentry", "MATERIAL", "SHEET", 32, { aliases: ["1/2 plywood", "cdx"] });
const SUBFLOOR = item("MT-SUBFLOOR-34", '3/4" T&G subfloor panel', "carpentry", "MATERIAL", "SHEET", 38);
const ADHESIVE = item("MT-SUBFLOOR-ADH", "Subfloor adhesive, 28 oz", "carpentry", "MATERIAL", "EA", 7.5);
const NAILS = item("MT-NAILS-FRAMING", "Framing nails", "carpentry", "MATERIAL", "LB", 2.4);
const BASE_MDF = item("MT-BASE-MDF", "MDF baseboard 3-1/4\"", "carpentry", "MATERIAL", "LF", 1.35, { aliases: ["baseboard", "base trim"] });
const CASING = item("MT-CASING", "Casing 2-1/4\"", "carpentry", "MATERIAL", "LF", 1.1);
const CROWN = item("MT-CROWN", "Crown molding 3-5/8\"", "carpentry", "MATERIAL", "LF", 2.2);
const HEADER = item("MT-HEADER-LVL", "LVL header stock", "carpentry", "MATERIAL", "LF", 11);
const DECKBOARD = item("MT-DECK-COMPOSITE", "Composite deck board", "carpentry", "MATERIAL", "LF", null);
const PT_JOIST = item("MT-PT-2X8", "2x8 pressure-treated joist", "carpentry", "MATERIAL", "LF", 1.65);
const DECK_RAIL = item("MT-DECK-RAIL-KIT", "Railing kit", "carpentry", "MATERIAL", "LF", null);
const FASCIA = item("MT-FASCIA-1X6", "1x6 primed fascia", "carpentry", "MATERIAL", "LF", 2.1);
const SOFFIT = item("MT-SOFFIT-VINYL", "Vented vinyl soffit", "carpentry", "MATERIAL", "SF", 1.6);
const VINYL_SIDING = item("MT-SIDING-VINYL", "Vinyl siding", "carpentry", "MATERIAL", "SQ", 135);
const FC_SIDING = item("MT-SIDING-FC", "Fiber cement lap siding", "carpentry", "MATERIAL", "SF", 1.9);
const HOUSEWRAP = item("MT-HOUSEWRAP", "Housewrap", "carpentry", "MATERIAL", "SF", 0.18);
const SHELF = item("MT-SHELF-WIRE", "Wire closet shelving", "carpentry", "MATERIAL", "LF", 7.5);

asm({
  code: "CP-WALL-INT", name: "Interior wall framing (2x4)", trade: "carpentry", category: "Framing", unit: "LF", primary: "length_lf",
  description: "2x4 partition at 16\" o.c., single bottom and double top plate.",
  inputs: [inp("length_lf", "Wall length", "LF"), inp("height_ft", "Wall height", "FT", { defaultValue: 8 })],
  derived: [der("studs", "Studs @16\" o.c. (+ ends)", "ceil(length_lf * 12 / 16) + 1 + ceil(length_lf / 8)")],
  components: [mat("studs", "2x4 studs", STUD24, "studs", "EA", { waste: 10, roundUp: true }), mat("plates", "Plates (3)", PLATE24, "length_lf * 3", "LF", { waste: 10 }), mat("nails", "Nails", NAILS, "length_lf * 0.12", "LB"), lab("frame", "Frame wall", "CARPENTER", 0.3, "length_lf", "LF")],
  tags: ["framing", "partition"],
});
asm({
  code: "CP-WALL-EXT", name: "Exterior wall framing (2x6)", trade: "carpentry", category: "Framing", unit: "LF", primary: "length_lf",
  description: "2x6 exterior wall at 16\" o.c.",
  inputs: [inp("length_lf", "Wall length", "LF"), inp("height_ft", "Wall height", "FT", { defaultValue: 8 })],
  derived: [der("studs", "Studs", "ceil(length_lf * 12 / 16) + 1 + ceil(length_lf / 6)")],
  components: [mat("studs", "2x6 studs", STUD26, "studs", "EA", { waste: 10, roundUp: true }), mat("plates", "Plates (3)", PLATE26, "length_lf * 3", "LF", { waste: 10 }), mat("nails", "Nails", NAILS, "length_lf * 0.15", "LB"), lab("frame", "Frame wall", "CARPENTER", 0.4, "length_lf", "LF")],
});
asm({
  code: "CP-SHEATHING", name: "Wall sheathing (OSB)", trade: "carpentry", category: "Sheathing", unit: "SF", primary: "area_sf",
  description: '7/16" OSB sheathing; 32 SF per sheet.',
  inputs: [inp("area_sf", "Wall area", "SF")],
  components: [mat("osb", '7/16" OSB', OSB, "area_sf / 32", "SHEET", { waste: 10, roundUp: true }), lab("install", "Install sheathing", "CARPENTER", 0.016, "area_sf", "SF")],
  tags: ["osb", "sheathing"],
});
asm({
  code: "CP-SUBFLOOR", name: "Subfloor (3/4\" T&G)", trade: "carpentry", category: "Subfloor", unit: "SF", primary: "area_sf",
  description: "Glued and screwed tongue & groove subfloor.",
  inputs: [inp("area_sf", "Floor area", "SF")],
  components: [mat("panels", "3/4\" T&G panels", SUBFLOOR, "area_sf / 32", "SHEET", { waste: 8, roundUp: true }), mat("adhesive", "Subfloor adhesive", ADHESIVE, "area_sf / 64", "EA", { roundUp: true }), lab("install", "Install subfloor", "CARPENTER", 0.02, "area_sf", "SF")],
});
asm({
  code: "CP-BLOCKING", name: "Blocking", trade: "carpentry", category: "Framing", unit: "LF", primary: "length_lf",
  description: "2x blocking for fixtures, grab bars and cabinets.",
  inputs: [inp("length_lf", "Blocking", "LF")],
  components: [mat("lumber", "2x6 blocking", PLATE26, "length_lf", "LF", { waste: 15 }), lab("install", "Install blocking", "CARPENTER", 0.1, "length_lf", "LF")],
});
asm({
  code: "CP-BASEBOARD", name: "Baseboard", trade: "carpentry", category: "Trim", unit: "LF", primary: "length_lf",
  description: "Paint-grade MDF baseboard, coped inside corners.",
  inputs: [inp("length_lf", "Baseboard length", "LF")],
  components: [mat("base", "MDF baseboard", BASE_MDF, "length_lf", "LF", { waste: 10 }), lab("install", "Install baseboard", "CARPENTER", 0.05, "length_lf", "LF")],
  tags: ["baseboard", "trim"],
});
asm({
  code: "CP-CASING", name: "Door & window casing", trade: "carpentry", category: "Trim", unit: "EA", primary: "openings",
  description: "Case openings, both sides of doors as entered.",
  inputs: [inp("openings", "Opening sides", "EA"), inp("lf_per_opening", "Casing per side", "LF", { defaultValue: 17 })],
  components: [mat("casing", "Casing", CASING, "openings * lf_per_opening", "LF", { waste: 10 }), lab("install", "Install casing", "CARPENTER", 0.75, "openings", "EA")],
});
asm({
  code: "CP-OPENING", name: "Opening framing / header", trade: "carpentry", category: "Framing", unit: "EA", primary: "count",
  description: "Frame new opening with LVL header in non-bearing or engineered conditions.",
  inputs: [inp("count", "Openings", "EA"), inp("width_ft", "Rough opening width", "FT", { defaultValue: 3 })],
  components: [mat("header", "LVL header", HEADER, "count * (width_ft + 1)", "LF"), mat("studs", "Jacks & kings", STUD24, "count * 4", "EA"), lab("frame", "Frame opening", "CARPENTER", 3, "count", "EA")],
});
asm({
  code: "CP-CROWN", name: "Crown molding", trade: "carpentry", category: "Trim", unit: "LF", primary: "length_lf",
  description: "Paint-grade crown molding.",
  inputs: [inp("length_lf", "Crown length", "LF")],
  components: [mat("crown", "Crown", CROWN, "length_lf", "LF", { waste: 15 }), lab("install", "Install crown", "CARPENTER", 0.1, "length_lf", "LF")],
});
asm({
  code: "CP-DECK", name: "Composite deck", trade: "carpentry", category: "Decks", unit: "SF", primary: "area_sf",
  description: "Composite decking on PT framing at 16\" o.c. Ledger flashing and footings separate.",
  inputs: [inp("area_sf", "Deck area", "SF"), inp("board_width_in", "Board exposure", "IN", { defaultValue: 5.5 })],
  components: [mat("boards", "Composite deck boards", DECKBOARD, "area_sf * 12 / board_width_in", "LF", { waste: 10 }), mat("joists", "PT 2x8 joists", PT_JOIST, "area_sf * 0.85", "LF", { waste: 10 }), lab("frame", "Frame & deck", "CARPENTER", 0.2, "area_sf", "SF")],
});
asm({
  code: "CP-DECK-RAIL", name: "Deck railing", trade: "carpentry", category: "Decks", unit: "LF", primary: "length_lf",
  description: "Railing kit with posts.",
  inputs: [inp("length_lf", "Railing length", "LF")],
  components: [mat("rail", "Railing kit", DECK_RAIL, "length_lf", "LF", { waste: 5 }), lab("install", "Install railing", "CARPENTER", 0.5, "length_lf", "LF")],
});
asm({
  code: "CP-DECK-STAIRS", name: "Deck stairs", trade: "carpentry", category: "Decks", unit: "EA", primary: "risers",
  description: "Stringers, treads and risers.",
  inputs: [inp("risers", "Risers", "EA"), inp("width_ft", "Stair width", "FT", { defaultValue: 4 })],
  components: [mat("treads", "Tread boards", DECKBOARD, "risers * width_ft * 2", "LF", { waste: 10 }), mat("stringers", "PT stringers", PT_JOIST, "risers * 1.2 * 3", "LF"), lab("build", "Build stairs", "CARPENTER", 1.5, "risers", "EA")],
});
asm({
  code: "CP-FASCIA", name: "Fascia replacement", trade: "carpentry", category: "Exterior trim", unit: "LF", primary: "length_lf",
  description: "Remove damaged fascia and install primed 1x6.",
  inputs: [inp("length_lf", "Fascia length", "LF")],
  components: [mat("fascia", "1x6 fascia", FASCIA, "length_lf", "LF", { waste: 10 }), lab("replace", "Remove & replace", "CARPENTER", 0.15, "length_lf", "LF")],
  tags: ["fascia", "damaged fascia"],
});
asm({
  code: "CP-SOFFIT", name: "Vinyl soffit", trade: "carpentry", category: "Exterior trim", unit: "SF", primary: "area_sf",
  description: "Vented vinyl soffit with J-channel.",
  inputs: [inp("area_sf", "Soffit area", "SF")],
  components: [mat("soffit", "Vinyl soffit", SOFFIT, "area_sf", "SF", { waste: 10 }), lab("install", "Install soffit", "CARPENTER", 0.05, "area_sf", "SF")],
});
asm({
  code: "CP-SIDING-VINYL", name: "Vinyl siding", trade: "carpentry", category: "Siding", unit: "SF", primary: "wall_area_sf",
  description: "Vinyl siding over housewrap.",
  inputs: [inp("wall_area_sf", "Net wall area", "SF")],
  components: [mat("siding", "Vinyl siding", VINYL_SIDING, "wall_area_sf / 100", "SQ", { waste: 10 }), mat("wrap", "Housewrap", HOUSEWRAP, "wall_area_sf", "SF", { waste: 10 }), lab("install", "Install siding", "CARPENTER", 0.035, "wall_area_sf", "SF")],
  modifiers: [laborModifier("stories", "Stories", [["one", "One story", 1], ["two", "Two story", 1.2], ["three", "Three story", 1.4]])],
});
asm({
  code: "CP-SIDING-FC", name: "Fiber cement siding", trade: "carpentry", category: "Siding", unit: "SF", primary: "wall_area_sf",
  description: "Fiber cement lap siding over housewrap.",
  inputs: [inp("wall_area_sf", "Net wall area", "SF")],
  components: [mat("siding", "Fiber cement lap", FC_SIDING, "wall_area_sf", "SF", { waste: 12 }), mat("wrap", "Housewrap", HOUSEWRAP, "wall_area_sf", "SF", { waste: 10 }), lab("install", "Install siding", "CARPENTER", 0.055, "wall_area_sf", "SF")],
  modifiers: [laborModifier("stories", "Stories", [["one", "One story", 1], ["two", "Two story", 1.2], ["three", "Three story", 1.4]])],
});
asm({
  code: "CP-SHELVING", name: "Closet shelving", trade: "carpentry", category: "Finish carpentry", unit: "LF", primary: "length_lf",
  description: "Ventilated wire shelving with rod.",
  inputs: [inp("length_lf", "Shelf length", "LF")],
  components: [mat("shelf", "Wire shelving", SHELF, "length_lf", "LF", { waste: 5 }), lab("install", "Install shelving", "CARPENTER", 0.25, "length_lf", "LF")],
});
asm({
  code: "CP-SHEATH-ROOF", name: "Roof sheathing (1/2\" plywood)", trade: "carpentry", category: "Sheathing", unit: "SF", primary: "area_sf",
  description: "New roof deck sheathing.",
  inputs: [inp("area_sf", "Roof area", "SF")],
  components: [mat("ply", '1/2" CDX plywood', PLY12, "area_sf / 32", "SHEET", { waste: 10, roundUp: true }), lab("install", "Install sheathing", "CARPENTER", 0.018, "area_sf", "SF")],
});

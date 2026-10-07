export interface SeedTemplate {
  name: string;
  trade: string;
  projectType: string;
  description: string;
  sampleDescription: string;
  sections: { name: string; trade: string; items: { code: string; inputs?: Record<string, number>; modifiers?: Record<string, string> }[] }[];
}

export const TEMPLATES: SeedTemplate[] = [
  {
    name: "Bathroom remodel",
    trade: "general",
    projectType: "Bathroom remodel",
    description: "Tub-to-shower conversion with tile, new vanity and toilet, lighting, drywall repair and paint.",
    sampleDescription:
      "Remodel an 8x10 bathroom. Remove the tub and build a walk-in shower, replace the vanity and toilet, tile the floor and shower, install four recessed lights and repaint.",
    sections: [
      { name: "Demolition", trade: "demolition", items: [{ code: "DM-BATH" }, { code: "DM-TUB" }] },
      { name: "Plumbing", trade: "plumbing", items: [{ code: "PL-TUB-TO-SHOWER" }, { code: "PL-TOILET" }, { code: "PL-VANITY" }] },
      { name: "Cabinetry", trade: "cabinetry", items: [{ code: "CB-VANITY" }] },
      { name: "Electrical", trade: "electrical", items: [{ code: "EL-RECESSED" }, { code: "EL-EXHAUST-FAN" }] },
      { name: "Tile", trade: "tile", items: [{ code: "TL-SHOWER-WALLS" }, { code: "TL-SHOWER-FLOOR" }, { code: "TL-FLOOR" }] },
      { name: "Drywall", trade: "drywall", items: [{ code: "DW-REPAIR-AREA" }] },
      { name: "Painting", trade: "painting", items: [{ code: "PT-INT-WALLS" }, { code: "PT-CEILINGS" }] },
      { name: "General Conditions", trade: "general", items: [{ code: "GC-DUMPSTER-10" }, { code: "GC-PERMIT" }] },
    ],
  },
  {
    name: "Shingle roof replacement",
    trade: "roofing",
    projectType: "Roof replacement",
    description: "Tear-off and architectural shingle replacement with drip edge, ventilation, flashing, permit and dumpster.",
    sampleDescription:
      "Replace 2,100 sq ft architectural shingle roof. Tear off existing roof, replace approximately six sheets of damaged decking, install synthetic underlayment, architectural shingles, drip edge, permit and dumpster.",
    sections: [
      { name: "Roofing", trade: "roofing", items: [{ code: "RF-ARCH-REPL" }, { code: "RF-DRIP" }, { code: "RF-RIDGE-VENT" }, { code: "RF-PIPE-BOOT" }] },
      { name: "General Conditions", trade: "general", items: [{ code: "GC-DUMPSTER" }, { code: "GC-PERMIT" }] },
    ],
  },
  {
    name: "Vinyl privacy fence",
    trade: "fencing",
    projectType: "Fence",
    description: "Remove existing fence and install 6' vinyl privacy fence with gates.",
    sampleDescription:
      "Build approximately 240 LF of six-foot white vinyl privacy fence with two gates. Remove existing wood fence and haul away.",
    sections: [{ name: "Fencing", trade: "fencing", items: [{ code: "FN-REMOVE" }, { code: "FN-VINYL-6" }] }],
  },
  {
    name: "Concrete driveway",
    trade: "concrete",
    projectType: "Driveway replacement",
    description: "Break out existing driveway, gravel base, new 5\" driveway with control joints.",
    sampleDescription: "Tear out and replace a 600 sq ft concrete driveway with 4 inches of gravel base.",
    sections: [
      { name: "Demolition", trade: "demolition", items: [{ code: "DM-CONCRETE" }] },
      { name: "Sitework", trade: "sitework", items: [{ code: "SW-GRAVEL-BASE" }] },
      { name: "Concrete", trade: "concrete", items: [{ code: "CN-DRIVEWAY" }, { code: "CN-SAWCUT" }] },
    ],
  },
  {
    name: "LVP flooring",
    trade: "flooring",
    projectType: "Flooring",
    description: "Remove carpet, prep and install LVP with baseboard and transitions.",
    sampleDescription: "Remove carpet and install 1,200 sq ft of LVP flooring with new baseboard and transitions.",
    sections: [{ name: "Flooring", trade: "flooring", items: [{ code: "FL-REMOVE" }, { code: "FL-PREP" }, { code: "FL-LVP" }, { code: "FL-BASEBOARD" }, { code: "FL-TRANSITIONS" }] }],
  },
  {
    name: "Interior repaint",
    trade: "painting",
    projectType: "Painting",
    description: "Prep and repaint walls, ceilings, trim and doors.",
    sampleDescription: "Repaint 2,400 sq ft of interior walls and ceilings, 400 LF of trim and 8 doors.",
    sections: [{ name: "Painting", trade: "painting", items: [{ code: "PT-PREP" }, { code: "PT-INT-WALLS" }, { code: "PT-CEILINGS" }, { code: "PT-TRIM" }, { code: "PT-DOORS" }] }],
  },
  {
    name: "Kitchen remodel",
    trade: "general",
    projectType: "Kitchen remodel",
    description: "Cabinets, quartz tops, backsplash, plumbing fixtures, lighting and flooring.",
    sampleDescription: "Remodel a 12x14 kitchen with new cabinets, quartz countertops, tile backsplash, sink and faucet, recessed lights and LVP floor.",
    sections: [
      { name: "Demolition", trade: "demolition", items: [{ code: "DM-KITCHEN" }] },
      { name: "Cabinetry", trade: "cabinetry", items: [{ code: "CB-BASE" }, { code: "CB-WALL" }, { code: "CB-HARDWARE" }] },
      { name: "Countertops", trade: "countertops", items: [{ code: "CT-QUARTZ" }] },
      { name: "Tile", trade: "tile", items: [{ code: "TL-BACKSPLASH" }] },
      { name: "Plumbing", trade: "plumbing", items: [{ code: "PL-SINK" }, { code: "PL-FAUCET-KITCHEN" }, { code: "PL-DISPOSAL" }] },
      { name: "Electrical", trade: "electrical", items: [{ code: "EL-RECESSED" }, { code: "EL-UNDERCABINET" }, { code: "EL-CIRCUIT" }] },
      { name: "Flooring", trade: "flooring", items: [{ code: "FL-LVP" }] },
      { name: "Painting", trade: "painting", items: [{ code: "PT-INT-WALLS" }] },
      { name: "General Conditions", trade: "general", items: [{ code: "GC-DUMPSTER" }, { code: "GC-PERMIT" }] },
    ],
  },
  {
    name: "Window replacement",
    trade: "windows_doors",
    projectType: "Windows",
    description: "Replacement windows with interior trim and exterior sealant.",
    sampleDescription: "Replace 12 vinyl double-hung windows with new interior trim.",
    sections: [
      { name: "Windows & Doors", trade: "windows_doors", items: [{ code: "WD-WINDOW-STD" }, { code: "WD-TRIM" }] },
      { name: "Painting", trade: "painting", items: [{ code: "PT-TRIM" }] },
    ],
  },
  {
    name: "Basement finish",
    trade: "general",
    projectType: "Basement finish",
    description: "Frame, insulate, drywall, electrical, flooring and paint.",
    sampleDescription: "Finish a 900 sq ft basement with framing, insulation, drywall, LVP and recessed lighting.",
    sections: [
      { name: "Carpentry / Framing", trade: "carpentry", items: [{ code: "CP-WALL-INT" }, { code: "CP-BASEBOARD" }] },
      { name: "Insulation", trade: "insulation", items: [{ code: "IN-BATT-WALL" }] },
      { name: "Drywall", trade: "drywall", items: [{ code: "DW-HANG-FINISH" }, { code: "DW-CEILING" }] },
      { name: "Electrical", trade: "electrical", items: [{ code: "EL-RECEPTACLE" }, { code: "EL-RECESSED" }, { code: "EL-SMOKE" }] },
      { name: "Flooring", trade: "flooring", items: [{ code: "FL-LVP" }] },
      { name: "Windows & Doors", trade: "windows_doors", items: [{ code: "WD-DOOR-INT" }] },
      { name: "Painting", trade: "painting", items: [{ code: "PT-INT-WALLS" }, { code: "PT-CEILINGS" }] },
    ],
  },
  {
    name: "Composite deck",
    trade: "carpentry",
    projectType: "Deck",
    description: "Footings, framing, composite decking, railing and stairs.",
    sampleDescription: "Build a 16x20 composite deck with railing and four steps.",
    sections: [
      { name: "Concrete", trade: "concrete", items: [{ code: "CN-PIER" }] },
      { name: "Carpentry / Framing", trade: "carpentry", items: [{ code: "CP-DECK" }, { code: "CP-DECK-RAIL" }, { code: "CP-DECK-STAIRS" }] },
      { name: "General Conditions", trade: "general", items: [{ code: "GC-PERMIT" }] },
    ],
  },
  {
    name: "200A panel upgrade",
    trade: "electrical",
    projectType: "Electrical service",
    description: "Main panel replacement with smoke detectors and permit.",
    sampleDescription: "Replace the main electrical panel with a 200 amp panel and add hardwired smoke detectors.",
    sections: [{ name: "Electrical", trade: "electrical", items: [{ code: "EL-PANEL-200" }, { code: "EL-SMOKE" }, { code: "EL-PERMIT" }] }],
  },
  {
    name: "Water heater replacement",
    trade: "plumbing",
    projectType: "Water heater",
    description: "50 gallon gas water heater replacement with permit.",
    sampleDescription: "Replace a 50 gallon gas water heater.",
    sections: [{ name: "Plumbing", trade: "plumbing", items: [{ code: "PL-WATER-HEATER" }, { code: "PL-PERMIT" }] }],
  },
];

export interface SeedReviewRule {
  triggers: string[];
  trades?: string[];
  suggest: string;
  label: string;
  reason: string;
}

export const REVIEW_RULES: SeedReviewRule[] = [
  // Roofing
  { triggers: ["RF-ARCH-REPL", "RF-3TAB-REPL", "RF-TEAROFF", "RF-METAL-SS", "RF-FLAT-TPO"], suggest: "GC-PERMIT", label: "Permit", reason: "Re-roofs usually require a building permit." },
  { triggers: ["RF-ARCH-REPL", "RF-3TAB-REPL", "RF-TEAROFF"], suggest: "GC-DUMPSTER", label: "Dumpster", reason: "Tear-off debris typically needs a roll-off container." },
  { triggers: ["RF-ARCH-REPL", "RF-3TAB-REPL"], suggest: "RF-DRIP", label: "Drip edge", reason: "Drip edge is commonly replaced with a new shingle roof." },
  { triggers: ["RF-ARCH-REPL", "RF-3TAB-REPL"], suggest: "RF-STEP-FLASH", label: "Flashing", reason: "Sidewall and step flashing are often replaced during a re-roof." },
  { triggers: ["RF-ARCH-REPL", "RF-3TAB-REPL"], suggest: "RF-DECKING", label: "Decking allowance", reason: "Damaged decking is often found after tear-off; consider a per-sheet allowance." },
  { triggers: ["RF-ARCH-REPL", "RF-3TAB-REPL"], suggest: "RF-RIDGE-VENT", label: "Ventilation", reason: "Check attic ventilation — ridge vent is a common upgrade." },
  { triggers: ["RF-ARCH-REPL", "RF-3TAB-REPL"], suggest: "RF-PIPE-BOOT", label: "Pipe boots", reason: "Plumbing vent boots are usually replaced with new shingles." },
  { triggers: ["RF-ARCH-REPL", "RF-TEAROFF"], suggest: "GC-CLEANUP", label: "Cleanup", reason: "Final cleanup and magnetic nail sweep around the property." },
  // Bathroom
  { triggers: ["PL-TUB-TO-SHOWER", "TL-SHOWER-FLOOR", "DM-BATH"], suggest: "TL-WATERPROOF", label: "Waterproofing", reason: "Wet areas beyond the shower walls (curb, bench, floor) often need membrane." },
  { triggers: ["DM-BATH", "PL-TUB-TO-SHOWER"], suggest: "EL-EXHAUST-FAN", label: "Exhaust fan", reason: "Bathroom remodels commonly add or replace the exhaust fan." },
  { triggers: ["DM-BATH", "TL-FLOOR"], suggest: "CP-BASEBOARD", label: "Baseboard", reason: "New floors usually need new baseboard or trim." },
  { triggers: ["DM-BATH", "DM-KITCHEN"], suggest: "GC-DUMPSTER-10", label: "Dumpster", reason: "Interior demolition debris needs to be hauled away." },
  { triggers: ["DM-BATH", "PL-TUB-TO-SHOWER", "DM-KITCHEN"], suggest: "GC-PERMIT", label: "Permit", reason: "Plumbing and electrical changes usually require a permit." },
  // Flooring
  { triggers: ["FL-LVP", "FL-LAMINATE", "FL-HARDWOOD", "FL-ENGINEERED"], suggest: "FL-REMOVE", label: "Floor removal", reason: "Is there existing flooring to remove?" },
  { triggers: ["FL-LVP", "FL-LAMINATE", "FL-HARDWOOD", "FL-ENGINEERED"], suggest: "FL-BASEBOARD", label: "Baseboard", reason: "Baseboard is often replaced with new flooring." },
  { triggers: ["FL-LVP", "FL-LAMINATE", "FL-HARDWOOD"], suggest: "FL-TRANSITIONS", label: "Transitions", reason: "Doorways and floor changes need transitions." },
  { triggers: ["FL-LVP", "FL-LAMINATE", "TL-FLOOR"], suggest: "FL-PREP", label: "Floor prep", reason: "Uneven subfloors may need leveling." },
  // Fencing
  { triggers: ["FN-VINYL-6", "FN-WOOD-6", "FN-CHAINLINK", "FN-ALUMINUM"], suggest: "FN-REMOVE", label: "Fence removal", reason: "Is there an existing fence to remove and haul away?" },
  { triggers: ["FN-VINYL-6", "FN-WOOD-6", "FN-ALUMINUM"], suggest: "GC-PERMIT", label: "Permit", reason: "Many jurisdictions require a fence permit and survey." },
  // Concrete
  { triggers: ["CN-DRIVEWAY", "CN-SLAB-4", "CN-SLAB-6"], suggest: "SW-GRAVEL-BASE", label: "Gravel base", reason: "Flatwork usually needs a compacted base." },
  { triggers: ["CN-DRIVEWAY"], suggest: "DM-CONCRETE", label: "Concrete removal", reason: "Replacing a driveway? Include break-out and disposal." },
  { triggers: ["CN-DRIVEWAY", "CN-SLAB-4"], suggest: "CN-SAWCUT", label: "Control joints", reason: "Saw-cut control joints limit random cracking." },
  { triggers: ["CN-SLAB-4", "CN-SLAB-6", "CN-SLAB-REINF"], suggest: "CN-VAPOR", label: "Vapor barrier", reason: "Interior slabs typically need a vapor barrier." },
  // Electrical / plumbing
  { triggers: ["EL-PANEL-200", "EL-EV-CHARGER"], suggest: "EL-PERMIT", label: "Electrical permit", reason: "Service and circuit work requires a permit." },
  { triggers: ["EL-PANEL-200"], suggest: "EL-SMOKE", label: "Smoke detectors", reason: "Inspectors often require smoke/CO detectors with service upgrades." },
  { triggers: ["PL-WATER-HEATER", "PL-TANKLESS"], suggest: "PL-PERMIT", label: "Plumbing permit", reason: "Water heater replacement usually requires a permit." },
  // Painting / drywall / windows
  { triggers: ["PT-INT-WALLS"], suggest: "PT-PREP", label: "Surface prep", reason: "Patching and caulking before paint." },
  { triggers: ["PT-INT-WALLS"], suggest: "PT-TRIM", label: "Trim", reason: "Is trim being painted too?" },
  { triggers: ["PT-INT-WALLS"], suggest: "PT-CEILINGS", label: "Ceilings", reason: "Ceilings are often repainted with walls." },
  { triggers: ["DW-HANG"], suggest: "DW-FINISH", label: "Drywall finishing", reason: "Hung board needs taping and finishing." },
  { triggers: ["DW-HANG-FINISH", "DW-REPAIR-AREA", "DW-HANG"], suggest: "PT-PRIMER", label: "Primer", reason: "New drywall needs primer before paint." },
  { triggers: ["WD-WINDOW-STD", "WD-WINDOW-IMPACT"], suggest: "WD-TRIM", label: "Interior trim", reason: "Replacement windows often need new casing." },
  { triggers: ["WD-WINDOW-STD", "WD-WINDOW-IMPACT", "WD-SLIDER"], suggest: "WP-CAULK", label: "Exterior sealant", reason: "Seal the exterior perimeter of new units." },
  { triggers: ["WD-WINDOW-IMPACT"], suggest: "GC-PERMIT", label: "Permit", reason: "Impact window replacement typically requires a permit and product approvals." },
];

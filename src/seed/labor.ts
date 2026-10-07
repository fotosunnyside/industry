import type { SeedLaborRole } from "./dsl";

/** Labor roles. Wages are DEMO DATA (fictional) — companies must set their own burdened rates. */
export const LABOR_ROLES: SeedLaborRole[] = [
  { code: "GEN-LABORER", name: "General Laborer", trade: "general", demoWage: 22 },
  { code: "CARPENTER", name: "Carpenter", trade: "carpentry", demoWage: 30 },
  { code: "ROOFER", name: "Roofer", trade: "roofing", demoWage: 27 },
  { code: "ELECTRICIAN", name: "Electrician", trade: "electrical", demoWage: 36 },
  { code: "PLUMBER", name: "Plumber", trade: "plumbing", demoWage: 36 },
  { code: "HVAC-TECH", name: "HVAC Technician", trade: "hvac", demoWage: 34 },
  { code: "PAINTER", name: "Painter", trade: "painting", demoWage: 25 },
  { code: "DRYWALL", name: "Drywall Installer", trade: "drywall", demoWage: 27 },
  { code: "TILE-SETTER", name: "Tile Installer", trade: "tile", demoWage: 30 },
  { code: "FLOOR-INSTALLER", name: "Flooring Installer", trade: "flooring", demoWage: 27 },
  { code: "CONCRETE-FINISHER", name: "Concrete Finisher", trade: "concrete", demoWage: 28 },
  { code: "EQUIP-OPERATOR", name: "Equipment Operator", trade: "sitework", demoWage: 32 },
  { code: "FENCE-INSTALLER", name: "Fence Installer", trade: "fencing", demoWage: 24 },
  { code: "SUPERVISOR", name: "Supervisor", trade: "general", demoWage: 40 },
  { code: "MASON", name: "Mason", trade: "masonry", demoWage: 31 },
  { code: "LANDSCAPER", name: "Landscaper", trade: "landscaping", demoWage: 21 },
];

/** DEMO burden assumptions applied to every demo wage. */
export const DEMO_BURDEN = { payrollBurdenPct: 10, workersCompPct: 8, benefitsPerHour: 3, otherBurdenPct: 2 };

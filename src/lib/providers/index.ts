/**
 * External data provider architecture.
 *
 * Industry Estimating never depends on a single data provider. Each provider
 * returns normalized records WITH provenance; ingestion writes them as new
 * pricing observations / reference rows (append-only) and anything uncertain
 * goes to the Review Queue. Providers that need credentials report
 * `isConfigured() === false` and are simply skipped.
 */
import type { SourceType } from "@/lib/engine";

export interface Provenance {
  sourceName: string;
  sourceType: SourceType;
  sourceUrl?: string | null;
  publicationDate?: string | null;
  effectiveDate?: string | null;
  retrievedAt: string;
  licenseNotes?: string | null;
  verification: "UNVERIFIED" | "VERIFIED";
  notes?: string | null;
}

export interface ProductRecord {
  name: string;
  manufacturer?: string | null;
  manufacturerPartNumber?: string | null;
  sku?: string | null;
  upc?: string | null;
  productFamily?: string | null;
  material?: string | null;
  dimensions?: string | null;
  unit: string;
  aliases?: string[];
  technicalMetadata?: Record<string, unknown>;
}

export interface PriceRecord {
  product: ProductRecord;
  price: number;
  unit: string;
  currency: "USD";
  postalCode?: string | null;
  regionCode?: string | null;
  observedAt: string;
  effectiveDate?: string | null;
  expirationDate?: string | null;
  sampleCount?: number;
  provenance: Provenance;
}

export interface LaborRateRecord {
  roleCode: string;
  regionCode?: string | null;
  baseWage: number;
  /** Public wage statistics are REFERENCE data and never a company's labor cost. */
  isReference: true;
  provenance: Provenance;
}

export interface RegionalFactorRecord {
  regionCode: string;
  divisionCode?: string | null;
  materialFactor: number;
  laborFactor: number;
  equipmentFactor: number;
  provenance: Provenance;
}

interface BaseProvider {
  key: string;
  name: string;
  description: string;
  isConfigured(): boolean;
}

export interface PricingProvider extends BaseProvider {
  fetchPrices(query: { search?: string; postalCode?: string; since?: string; limit?: number }): Promise<PriceRecord[]>;
}
export interface LaborDataProvider extends BaseProvider {
  fetchLaborRates(query: { regionCode?: string }): Promise<LaborRateRecord[]>;
}
export interface ProductDataProvider extends BaseProvider {
  lookupProducts(query: { search?: string; upc?: string; manufacturerPartNumber?: string }): Promise<ProductRecord[]>;
}
export interface RegionalDataProvider extends BaseProvider {
  fetchRegionalFactors(): Promise<RegionalFactorRecord[]>;
}

/** Placeholder for a future licensed provider. Disabled until credentials and a license exist. */
const licensedPricing: PricingProvider = {
  key: "licensed-pricing",
  name: "Licensed pricing provider (not connected)",
  description: "Slot for a future licensed construction cost provider. Requires a license agreement and API credentials.",
  isConfigured: () => Boolean(process.env.LICENSED_PRICING_API_KEY),
  async fetchPrices() {
    if (!process.env.LICENSED_PRICING_API_KEY) return [];
    throw new Error("Licensed pricing provider integration is not implemented for this deployment.");
  },
};

const supplierFeed: PricingProvider = {
  key: "supplier-feed",
  name: "Supplier price feed (not connected)",
  description: "Supplier catalogs/price files received under a data agreement. Use Imports for CSV/XLSX price files today.",
  isConfigured: () => Boolean(process.env.SUPPLIER_FEED_URL),
  async fetchPrices() {
    return [];
  },
};

const publicWages: LaborDataProvider = {
  key: "public-wage-data",
  name: "Public wage statistics (reference only)",
  description: "Public occupational wage datasets imported as REFERENCE labor data — never treated as company labor cost.",
  isConfigured: () => false,
  async fetchLaborRates() {
    return [];
  },
};

const manufacturerSpecs: ProductDataProvider = {
  key: "manufacturer-specs",
  name: "Manufacturer technical data (manual / import)",
  description: "Product dimensions, coverage and packaging from manufacturer documentation, entered or imported with provenance.",
  isConfigured: () => true,
  async lookupProducts() {
    return [];
  },
};

const regionalFactors: RegionalDataProvider = {
  key: "regional-factors",
  name: "Regional cost factors (manual / import)",
  description: "Regional material/labor/equipment factors maintained by Industry admins with provenance.",
  isConfigured: () => true,
  async fetchRegionalFactors() {
    return [];
  },
};

export const PROVIDERS = {
  pricing: [licensedPricing, supplierFeed] as PricingProvider[],
  labor: [publicWages] as LaborDataProvider[],
  product: [manufacturerSpecs] as ProductDataProvider[],
  regional: [regionalFactors] as RegionalDataProvider[],
};

export function providerStatus() {
  return Object.entries(PROVIDERS).flatMap(([kind, list]) =>
    (list as BaseProvider[]).map((p) => ({ kind, key: p.key, name: p.name, description: p.description, configured: p.isConfigured() })),
  );
}

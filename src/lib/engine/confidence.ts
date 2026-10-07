/**
 * Data confidence, calculated only from information that actually exists.
 *
 * Factors: sample count, recency, source quality, geographic relevance,
 * dispersion and verification. DEMO observations never count as evidence.
 */
import type { ConfidenceLevel, SourceType } from "./types";

export interface ObservationEvidence {
  price: number;
  sourceType: SourceType;
  observedAt: string | Date;
  verified: boolean;
  isDemo: boolean;
  /** "POSTAL" = same postal area, "REGION" = same region, "NATIONAL" = anything else. */
  geography: "POSTAL" | "REGION" | "NATIONAL";
}

export interface ConfidenceResult {
  level: ConfidenceLevel;
  score: number;
  sampleCount: number;
  factors: {
    sampleCount: number;
    medianAgeDays: number | null;
    sourceQuality: number;
    geography: number;
    dispersion: number | null;
    verifiedShare: number;
  };
  explanation: string[];
}

export const SOURCE_RELIABILITY: Record<SourceType, number> = {
  COMPLETED_JOB_ACTUAL: 1,
  INVOICE: 1,
  PURCHASE_ORDER: 0.95,
  SUBCONTRACTOR_QUOTE: 0.9,
  CONTRACTOR_QUOTE: 0.85,
  SUPPLIER: 0.85,
  MANUFACTURER: 0.8,
  COMPANY_ENTERED: 0.75,
  EXTERNAL_PROVIDER: 0.7,
  INDUSTRY_REFERENCE: 0.65,
  PUBLIC_DATA: 0.6,
  RETAIL_REFERENCE: 0.55,
  DEMO: 0,
};

const DAY = 86_400_000;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function percentile(xs: number[], p: number): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const idx = (s.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

export function coefficientOfVariation(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (mean === 0) return null;
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(variance) / mean;
}

export function computeConfidence(observations: ObservationEvidence[], now: Date = new Date()): ConfidenceResult {
  const real = observations.filter((o) => !o.isDemo && o.sourceType !== "DEMO" && o.price > 0);
  const n = real.length;
  if (n === 0) {
    return {
      level: "INSUFFICIENT_DATA",
      score: 0,
      sampleCount: 0,
      factors: { sampleCount: 0, medianAgeDays: null, sourceQuality: 0, geography: 0, dispersion: null, verifiedShare: 0 },
      explanation: ["No verified, non-demo price observations are stored for this item."],
    };
  }
  const ages = real.map((o) => Math.max(0, (now.getTime() - new Date(o.observedAt).getTime()) / DAY));
  const medAge = median(ages);
  const countScore = n >= 10 ? 1 : n >= 5 ? 0.8 : n >= 2 ? 0.5 : 0.2;
  const recencyScore = medAge <= 90 ? 1 : medAge <= 180 ? 0.7 : medAge <= 365 ? 0.4 : 0.1;
  const quality = real.reduce((a, o) => a + SOURCE_RELIABILITY[o.sourceType], 0) / n;
  const geo = real.reduce((a, o) => a + (o.geography === "POSTAL" ? 1 : o.geography === "REGION" ? 0.7 : 0.4), 0) / n;
  const cv = coefficientOfVariation(real.map((o) => o.price));
  const dispersionScore = n < 3 || cv === null ? 0.3 : cv <= 0.1 ? 1 : cv <= 0.25 ? 0.6 : 0.3;
  const verifiedShare = real.filter((o) => o.verified).length / n;

  const score =
    countScore * 0.3 + recencyScore * 0.2 + quality * 0.15 + geo * 0.15 + dispersionScore * 0.1 + verifiedShare * 0.1;

  let level: ConfidenceLevel = "LIMITED";
  if (score >= 0.75 && n >= 5) level = "HIGH";
  else if (score >= 0.5 && n >= 3) level = "MEDIUM";

  const explanation = [
    `${n} stored observation${n === 1 ? "" : "s"} (demo data excluded)`,
    `Median age ${Math.round(medAge)} days`,
    `Average source reliability ${(quality * 100).toFixed(0)}%`,
    `${Math.round(verifiedShare * 100)}% verified`,
  ];
  if (cv !== null) explanation.push(`Price spread (coefficient of variation) ${(cv * 100).toFixed(1)}%`);
  if (n < 3) explanation.push("Fewer than 3 observations — confidence is limited regardless of source.");

  return {
    level,
    score: Math.round(score * 1000) / 1000,
    sampleCount: n,
    factors: {
      sampleCount: n,
      medianAgeDays: Math.round(medAge),
      sourceQuality: Math.round(quality * 100) / 100,
      geography: Math.round(geo * 100) / 100,
      dispersion: cv === null ? null : Math.round(cv * 1000) / 1000,
      verifiedShare: Math.round(verifiedShare * 100) / 100,
    },
    explanation,
  };
}

export const CONFIDENCE_LABEL: Record<ConfidenceLevel, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LIMITED: "Limited",
  INSUFFICIENT_DATA: "Insufficient data",
};

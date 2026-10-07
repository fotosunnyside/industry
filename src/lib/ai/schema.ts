import { z } from "zod";

/** Where a measurement came from. AI and keyword parsing may only use DESCRIPTION/DERIVED values. */
export const InputSourceSchema = z.enum(["DESCRIPTION", "DERIVED", "DEFAULT", "REQUIRED", "ESTIMATOR"]);
export type InputSource = z.infer<typeof InputSourceSchema>;

export const ScopeInputGuessSchema = z.object({
  key: z.string().min(1).max(48),
  value: z.number().finite().nonnegative().nullable(),
  source: InputSourceSchema,
  note: z.string().max(300).optional(),
});
export type ScopeInputGuess = z.infer<typeof ScopeInputGuessSchema>;

export const ScopeCandidateSchema = z.object({
  assemblyCode: z.string().min(1).max(40),
  trade: z.string().min(1).max(40),
  reason: z.string().max(400),
  confidence: z.enum(["high", "medium", "low"]),
  selected: z.boolean(),
  inputs: z.array(ScopeInputGuessSchema).max(20),
  modifierSelections: z.record(z.string(), z.string()).optional(),
});
export type ScopeCandidate = z.infer<typeof ScopeCandidateSchema>;

export const ScopeInterpretationSchema = z.object({
  provider: z.enum(["anthropic", "keyword"]),
  projectType: z.string().max(80),
  summary: z.string().max(600),
  trades: z.array(z.string()).max(25),
  scopes: z.array(ScopeCandidateSchema).max(60),
  questions: z.array(z.string().max(300)).max(30),
  notes: z.array(z.string().max(300)).max(20),
});
export type ScopeInterpretation = z.infer<typeof ScopeInterpretationSchema>;

/** The exact structure requested from the AI provider. Validated before anything is used. */
export const AiScopeOutputSchema = z.object({
  projectType: z.string(),
  summary: z.string(),
  scopes: z.array(
    z.object({
      assemblyCode: z.string(),
      reason: z.string(),
      confidence: z.enum(["high", "medium", "low"]),
      inputs: z.array(
        z.object({
          key: z.string(),
          value: z.number().nullable(),
          evidence: z.string(),
        }),
      ),
    }),
  ),
  possibleMissing: z.array(z.object({ assemblyCode: z.string(), reason: z.string() })),
  questions: z.array(z.string()),
});
export type AiScopeOutput = z.infer<typeof AiScopeOutputSchema>;

export const PhotoObservationSchema = z.object({
  observations: z.array(
    z.object({
      observation: z.string(),
      trade: z.string(),
      suggestedAssemblyCode: z.string().nullable(),
      confidence: z.enum(["high", "medium", "low"]),
    }),
  ),
  caveats: z.array(z.string()),
});
export type PhotoObservations = z.infer<typeof PhotoObservationSchema>;

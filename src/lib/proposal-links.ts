import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Tx } from "@/lib/db";
import { config } from "@/lib/config";

/**
 * Customer proposal links.
 *
 * token = base64url(HMAC-SHA256(secret, "proposal:<id>:<nonce>")). The database keeps
 * only the nonce and sha256(token), so the links can't be rebuilt from a database copy.
 * Rotating PROPOSAL_LINK_SECRET (or SESSION_SECRET when it is unset) invalidates every
 * previously sent link; regenerate and resend links after rotating.
 */
function secret(): string {
  const s = process.env.PROPOSAL_LINK_SECRET || process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("PROPOSAL_LINK_SECRET or SESSION_SECRET must be set to at least 32 characters.");
  return s;
}

export function proposalToken(id: string, nonce: string): string {
  return createHmac("sha256", secret()).update(`proposal:${id}:${nonce}`).digest("base64url");
}

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newLinkNonce(): string {
  return randomBytes(16).toString("hex");
}

export const isWellFormedToken = (t: string) => /^[A-Za-z0-9_-]{32,64}$/.test(t);

/** Returns the proposal's current token, storing its hash if it isn't stored yet (or the secret changed). */
export async function ensureProposalToken(tx: Tx, p: { id: string; linkNonce: string; publicTokenHash: string | null }): Promise<string> {
  const token = proposalToken(p.id, p.linkNonce);
  const hash = tokenHash(token);
  if (p.publicTokenHash !== hash) await tx`update proposals set public_token_hash = ${hash} where id = ${p.id}`;
  return token;
}

export function proposalUrl(token: string): string {
  return `${config.appUrl}/proposal/${token}`;
}

import { beforeAll, describe, expect, it } from "vitest";
import { redactPath } from "@/lib/error-report";
import { isWellFormedToken, newLinkNonce, proposalToken, tokenHash } from "@/lib/proposal-links";

beforeAll(() => {
  process.env.PROPOSAL_LINK_SECRET = "test-secret-for-proposal-links-0123456789";
});

describe("proposal links", () => {
  it("derives a stable, well-formed token from id + nonce", () => {
    const t = proposalToken("p1", "n1");
    expect(t).toBe(proposalToken("p1", "n1"));
    expect(isWellFormedToken(t)).toBe(true);
  });

  it("changes the token when the link is regenerated", () => {
    expect(proposalToken("p1", newLinkNonce())).not.toBe(proposalToken("p1", newLinkNonce()));
  });

  it("depends on the server secret, so the database alone can't rebuild links", () => {
    const a = proposalToken("p1", "n1");
    process.env.PROPOSAL_LINK_SECRET = "a-different-secret-for-proposal-links-xyz";
    expect(proposalToken("p1", "n1")).not.toBe(a);
  });

  it("stores only a hash", () => {
    const t = proposalToken("p1", "n1");
    expect(tokenHash(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash(t)).not.toContain(t);
  });
});

describe("error report redaction", () => {
  it("removes proposal tokens and query strings", () => {
    expect(redactPath("/proposal/abcDEF123_-xyz/pdf?x=1")).toBe("/proposal/[token]/pdf");
    expect(redactPath("/app/estimates/123?tab=review")).toBe("/app/estimates/123");
  });
});

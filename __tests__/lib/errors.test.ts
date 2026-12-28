import { describe, expect, it } from "vitest";
import { PolicyError, WalletError } from "@rayos/wallet-sdk";
import { formatWalletError } from "@/lib/errors";

describe("formatWalletError", () => {
  it("translates WebAuthn NotAllowedError into plain guidance", () => {
    const err = new DOMException("The operation either timed out or was not allowed", "NotAllowedError");
    const res = formatWalletError(err);
    expect(res.code).toBe("WEBAUTHN_CANCELLED");
    expect(res.title).toContain("cancelled");
  });

  it("translates PolicyError SpendLimitExceeded", () => {
    const err = PolicyError.fromContractError(3);
    const res = formatWalletError(err, "policy");
    expect(res.code).toBe("SPEND_LIMIT_EXCEEDED");
    expect(res.title).toBe("Blocked by on-chain wallet policy");
    expect(res.description).toContain("Spend limit exceeded");
  });

  it("translates WalletError POLICY_CALL_FAILED (Contract #7)", () => {
    const err = WalletError.fromContractError(7);
    const res = formatWalletError(err);
    expect(res.code).toBe("POLICY_CALL_FAILED");
    expect(res.title).toBe("Blocked by on-chain wallet policy");
  });

  it("parses raw Soroban simulation Auth InvalidAction strings", () => {
    const err = new Error("HostError: Error(Auth, InvalidAction)");
    const res = formatWalletError(err);
    expect(res.code).toBe("AUTH_REJECTED");
    expect(res.title).toBe("Blocked by on-chain wallet policy");
    expect(res.description).toContain("spend limit");
  });

  it("translates TimelockNotExpired contract error #12", () => {
    const err = new Error("simulation failed: Error(Contract, #12)");
    const res = formatWalletError(err, "policy");
    expect(res.code).toBe("TIMELOCK_NOT_EXPIRED");
    expect(res.title).toBe("Recovery cannot execute yet");
  });
});

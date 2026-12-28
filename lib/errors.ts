import { PolicyError, SdkError, WalletError, parseSorobanError } from "@rayos/wallet-sdk";

export interface FormattedWalletError {
  title: string;
  description: string;
  code?: string;
}

/**
 * Translate SDK, Soroban contract, relay, and browser WebAuthn errors into
 * plain-language UI messages without hiding underlying policy reasons.
 */
export function formatWalletError(
  err: unknown,
  hint: "wallet" | "policy" = "wallet"
): FormattedWalletError {
  if (!err) {
    return {
      title: "Transaction failed",
      description: "An unexpected error occurred.",
    };
  }

  const name = err instanceof Error ? err.name : "";
  const rawMessage =
    err instanceof Error ? err.message : typeof err === "string" ? err : String(err);

  // WebAuthn / passkey browser exceptions
  if (name === "NotAllowedError" || /notallowederror|user cancelled|timed out/i.test(rawMessage)) {
    return {
      title: "Passkey verification cancelled",
      description:
        "Approve the passkey prompt on your device to sign this action.",
      code: "WEBAUTHN_CANCELLED",
    };
  }
  if (name === "InvalidStateError") {
    return {
      title: "Passkey already registered",
      description: "This device already holds a passkey credential for that account.",
      code: "WEBAUTHN_INVALID_STATE",
    };
  }
  if (name === "SecurityError" || /relying party|rp.?id/i.test(rawMessage)) {
    return {
      title: "Domain mismatch (WebAuthn RP ID)",
      description:
        "Your passkey RP ID does not match the current hostname. Check site domain configuration.",
      code: "WEBAUTHN_RP_ID_MISMATCH",
    };
  }
  if (name === "NotSupportedError") {
    return {
      title: "Passkeys unavailable",
      description: "This browser or device does not support platform WebAuthn authenticators.",
      code: "WEBAUTHN_NOT_SUPPORTED",
    };
  }

  // Typed SDK errors or embedded Soroban simulation strings
  const sdkError =
    err instanceof SdkError
      ? err
      : /Error\((Contract,\s*#\d+|Auth,\s*InvalidAction)\)/.test(rawMessage)
        ? parseSorobanError(rawMessage, hint)
        : null;

  if (sdkError instanceof PolicyError || sdkError instanceof WalletError || sdkError instanceof SdkError) {
    if (
      sdkError.code === "SPEND_LIMIT_EXCEEDED" ||
      sdkError.code === "POLICY_CALL_FAILED" ||
      sdkError.code === "AUTH_REJECTED"
    ) {
      return {
        title: "Blocked by on-chain wallet policy",
        description: sdkError.message,
        code: sdkError.code,
      };
    }

    if (sdkError.code === "NOT_ALLOW_LISTED") {
      return {
        title: "Contract not allow-listed",
        description: sdkError.message,
        code: sdkError.code,
      };
    }

    if (sdkError.code === "TIMELOCK_NOT_EXPIRED" || sdkError.code === "NOT_ENOUGH_APPROVALS") {
      return {
        title: "Recovery cannot execute yet",
        description: sdkError.message,
        code: sdkError.code,
      };
    }

    return {
      title: "On-chain contract rejected action",
      description: sdkError.message,
      code: sdkError.code,
    };
  }

  return {
    title: "Action failed",
    description: rawMessage || "An unexpected error occurred.",
  };
}

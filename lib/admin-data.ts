import { StrKey, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { TESTNET_NATIVE_SAC, WalletClient } from "@rayos/wallet-sdk";
import { config } from "./config";

export interface RelayHealthSnapshot {
  status: "online" | "degraded" | "offline";
  latencyMs: number | null;
  relayUrl: string;
  sponsorPublicKey: string | null;
  faucetAmount: string | null;
  error?: string;
}

export interface SponsorTelemetry {
  publicKey: string;
  balanceXlm: string | null;
  sequence: string | null;
  lowBalance: boolean;
  recentTransactions: Array<{
    hash: string;
    createdAt: string;
    successful: boolean;
    operationCount: number;
    feeCharged: string;
  }>;
}

export interface NetworkTelemetry {
  rpcUrl: string;
  networkPassphrase: string;
  isTestnet: boolean;
  rpcHealthy: boolean;
  latestLedger: number | null;
  ledgerRetentionWindow: number | null;
  protocolVersion: number | null;
}

export interface ContractEventSummary {
  id: string;
  ledger: number;
  ledgerClosedAt: string;
  contractId: string;
  contractLabel: "Factory" | "PolicyModule";
  topic: string;
  txHash: string;
}

export interface AdminOverviewData {
  generatedAt: string;
  relay: RelayHealthSnapshot;
  network: NetworkTelemetry;
  sponsor: SponsorTelemetry | null;
  contracts: {
    factoryContractId: string;
    policyContractId: string;
    nativeTokenContractId: string;
  };
  recentEvents: ContractEventSummary[];
}

export interface WalletInspectionResult {
  walletAddress: string;
  exists: boolean;
  balanceXlm: string;
  signers: Array<{
    credentialId: string;
    weight: number;
  }>;
  spendLimit: {
    amountXlm: string;
    windowSecs: string;
    currentAccumulatedXlm: string;
    remainingXlm: string;
    currentWindowStart: string;
  } | null;
}

function getHorizonBaseUrl(passphrase: string): string {
  return passphrase.includes("Test SDF")
    ? "https://horizon-testnet.stellar.org"
    : "https://horizon.stellar.org";
}

function stroopsToXlmString(stroops: bigint | string): string {
  const val = typeof stroops === "string" ? BigInt(stroops) : stroops;
  const whole = val / 10_000_000n;
  const frac = (val % 10_000_000n).toString().padStart(7, "0").slice(0, 2);
  return `${whole.toLocaleString("en-US")}.${frac}`;
}

function formatTopic(topicScVal?: xdr.ScVal): string {
  if (!topicScVal) return "event";
  try {
    const val = scValToNative(topicScVal);
    return typeof val === "string" ? val : JSON.stringify(val);
  } catch {
    return "contract_event";
  }
}

export async function fetchAdminOverview(): Promise<AdminOverviewData> {
  const relayBase = config.NEXT_PUBLIC_RELAY_BACKEND_URL.replace(/\/$/, "");
  const rpcUrl = config.NEXT_PUBLIC_SOROBAN_RPC_URL;
  const passphrase = config.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE;
  const isTestnet = passphrase.includes("Test SDF");

  // 1. Relay health check via /relay/info
  let relay: RelayHealthSnapshot = {
    status: "offline",
    latencyMs: null,
    relayUrl: relayBase,
    sponsorPublicKey: null,
    faucetAmount: null,
  };

  const t0 = Date.now();
  try {
    const res = await fetch(`${relayBase}/relay/info`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const latencyMs = Date.now() - t0;
    if (res.ok) {
      const info = await res.json();
      relay = {
        status: latencyMs > 2500 ? "degraded" : "online",
        latencyMs,
        relayUrl: relayBase,
        sponsorPublicKey: info.publicKey ?? null,
        faucetAmount: info.faucetAmount ?? null,
      };
    } else {
      relay = {
        ...relay,
        status: "degraded",
        latencyMs,
        error: `HTTP ${res.status}`,
      };
    }
  } catch (err: any) {
    relay = {
      ...relay,
      status: "offline",
      latencyMs: Date.now() - t0,
      error: err?.message || "Relay unreachable",
    };
  }

  // 2. Soroban RPC health & ledger
  const server = new rpc.Server(rpcUrl, {
    allowHttp: rpcUrl.startsWith("http://"),
  });

  let network: NetworkTelemetry = {
    rpcUrl,
    networkPassphrase: passphrase,
    isTestnet,
    rpcHealthy: false,
    latestLedger: null,
    ledgerRetentionWindow: null,
    protocolVersion: null,
  };

  try {
    const [health, latest] = await Promise.all([
      server.getHealth(),
      server.getLatestLedger(),
    ]);
    network = {
      ...network,
      rpcHealthy: health.status === "healthy",
      latestLedger: latest.sequence ?? health.latestLedger ?? null,
      ledgerRetentionWindow: health.ledgerRetentionWindow ?? null,
      protocolVersion: latest.protocolVersion !== undefined ? Number(latest.protocolVersion) : null,
    };
  } catch {
    // RPC might be temporarily unreachable
  }

  // 3. Sponsor account balance & recent transactions from Horizon
  let sponsor: SponsorTelemetry | null = null;
  if (relay.sponsorPublicKey) {
    const horizonBase = getHorizonBaseUrl(passphrase);
    const pk = relay.sponsorPublicKey;
    try {
      const [acctRes, txRes] = await Promise.all([
        fetch(`${horizonBase}/accounts/${encodeURIComponent(pk)}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        }),
        fetch(
          `${horizonBase}/accounts/${encodeURIComponent(pk)}/transactions?order=desc&limit=10`,
          {
            cache: "no-store",
            signal: AbortSignal.timeout(5000),
          }
        ),
      ]);

      let balanceXlm: string | null = null;
      let sequence: string | null = null;
      let lowBalance = false;

      if (acctRes.ok) {
        const acct = await acctRes.json();
        sequence = acct.sequence ?? null;
        const nativeBal = (acct.balances || []).find(
          (b: any) => b.asset_type === "native"
        );
        if (nativeBal?.balance) {
          const num = parseFloat(nativeBal.balance);
          balanceXlm = num.toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
          lowBalance = num < 100;
        }
      }

      const recentTransactions: SponsorTelemetry["recentTransactions"] = [];
      if (txRes.ok) {
        const txData = await txRes.json();
        const records = txData?._embedded?.records || [];
        for (const rec of records) {
          recentTransactions.push({
            hash: rec.hash,
            createdAt: rec.created_at,
            successful: Boolean(rec.successful),
            operationCount: Number(rec.operation_count ?? 0),
            feeCharged: rec.fee_charged ? `${(Number(rec.fee_charged) / 1e7).toFixed(5)} XLM` : "0 XLM",
          });
        }
      }

      sponsor = {
        publicKey: pk,
        balanceXlm,
        sequence,
        lowBalance,
        recentTransactions,
      };
    } catch {
      sponsor = {
        publicKey: pk,
        balanceXlm: null,
        sequence: null,
        lowBalance: false,
        recentTransactions: [],
      };
    }
  }

  // 4. Recent Factory & PolicyModule on-chain events via Soroban RPC
  const recentEvents: ContractEventSummary[] = [];
  if (network.latestLedger && network.latestLedger > 1500) {
    try {
      const startLedger = Math.max(1, network.latestLedger - 1500);
      const eventsRes = await server.getEvents({
        startLedger,
        filters: [
          {
            type: "contract",
            contractIds: [
              config.NEXT_PUBLIC_FACTORY_CONTRACT_ID,
              config.NEXT_PUBLIC_POLICY_CONTRACT_ID,
            ],
          },
        ],
        limit: 15,
      });

      for (const ev of (eventsRes.events || []).slice(0, 15)) {
        const contractId = String(ev.contractId ?? "");
        recentEvents.push({
          id: ev.id,
          ledger: ev.ledger,
          ledgerClosedAt: ev.ledgerClosedAt,
          contractId,
          contractLabel:
            contractId === config.NEXT_PUBLIC_POLICY_CONTRACT_ID
              ? "PolicyModule"
              : "Factory",
          topic: formatTopic(ev.topic?.[0]),
          txHash: ev.txHash,
        });
      }
      recentEvents.reverse();
    } catch {
      // RPC getEvents is optional; ignore window/rate errors cleanly
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    relay,
    network,
    sponsor,
    contracts: {
      factoryContractId: config.NEXT_PUBLIC_FACTORY_CONTRACT_ID,
      policyContractId: config.NEXT_PUBLIC_POLICY_CONTRACT_ID,
      nativeTokenContractId: TESTNET_NATIVE_SAC,
    },
    recentEvents,
  };
}

export async function inspectWalletPolicy(
  walletAddress: string
): Promise<WalletInspectionResult> {
  if (!StrKey.isValidContract(walletAddress)) {
    throw new Error("Invalid Soroban wallet contract address (must start with C...)");
  }

  const client = new WalletClient({
    networkPassphrase: config.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE,
    rpcUrl: config.NEXT_PUBLIC_SOROBAN_RPC_URL,
    factoryContractId: config.NEXT_PUBLIC_FACTORY_CONTRACT_ID,
    policyContractId: config.NEXT_PUBLIC_POLICY_CONTRACT_ID,
  });

  const [signersResult, balance, spendLimit] = await Promise.all([
    client.getSigners(walletAddress).then(
      (s) => ({ ok: true as const, s }),
      () => ({ ok: false as const, s: [] as Array<{ credentialId: string; weight: number }> })
    ),
    client.getBalance(walletAddress).catch(() => 0n),
    client
      .getSpendLimit(
        walletAddress,
        TESTNET_NATIVE_SAC,
        config.NEXT_PUBLIC_POLICY_CONTRACT_ID
      )
      .catch(() => null),
  ]);

  let spendLimitFormatted: WalletInspectionResult["spendLimit"] = null;
  if (spendLimit) {
    const remaining =
      spendLimit.amount > spendLimit.currentAccumulated
        ? spendLimit.amount - spendLimit.currentAccumulated
        : 0n;
    spendLimitFormatted = {
      amountXlm: stroopsToXlmString(spendLimit.amount),
      windowSecs: String(spendLimit.windowSecs),
      currentAccumulatedXlm: stroopsToXlmString(spendLimit.currentAccumulated),
      remainingXlm: stroopsToXlmString(remaining),
      currentWindowStart: String(spendLimit.currentWindowStart),
    };
  }

  return {
    walletAddress,
    exists: signersResult.ok,
    balanceXlm: stroopsToXlmString(balance),
    signers: signersResult.s.map((s) => ({
      credentialId: s.credentialId,
      weight: s.weight,
    })),
    spendLimit: spendLimitFormatted,
  };
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminOverviewData, WalletInspectionResult } from "@/lib/admin-data";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  Fuel,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

function shortId(id: string) {
  if (id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-6)}`;
}

export function AdminDashboardClient({
  initialData,
}: {
  initialData: AdminOverviewData;
}) {
  const router = useRouter();
  const [data, setData] = useState<AdminOverviewData>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  const [inspectAddress, setInspectAddress] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<WalletInspectionResult | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const explorerNet = data.network.isTestnet ? "testnet" : "public";

  const copyValue = (val: string, label: string) => {
    navigator.clipboard.writeText(val);
    toast.success(`${label} copied`);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) throw new Error("Failed to refresh admin metrics");
      const fresh: AdminOverviewData = await res.json();
      setData(fresh);
      toast.success("Telemetry refreshed");
    } catch (err: any) {
      toast.error(err?.message || "Failed to refresh telemetry");
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    const addr = inspectAddress.trim();
    if (!addr) return;
    setInspecting(true);
    setInspectError(null);
    setInspection(null);

    try {
      const res = await fetch(
        `/api/admin/wallet?address=${encodeURIComponent(addr)}`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Failed to inspect wallet");
      }
      setInspection(payload);
    } catch (err: any) {
      setInspectError(err?.message || "Inspection failed");
    } finally {
      setInspecting(false);
    }
  };

  const relayStatusBadge =
    data.relay.status === "online" ? (
      <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-500">
        Online
      </Badge>
    ) : data.relay.status === "degraded" ? (
      <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-500">
        Degraded
      </Badge>
    ) : (
      <Badge variant="destructive">Offline</Badge>
    );

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="size-4" />
              <span className="hidden sm:inline">App</span>
            </Link>
            <span className="text-border">/</span>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              <h1 className="font-heading text-base font-semibold tracking-tight sm:text-lg">
                Rayos Admin
              </h1>
              <Badge
                variant="outline"
                className="border-primary/40 bg-primary/10 text-primary text-[11px]"
              >
                {data.network.isTestnet ? "Testnet" : "Mainnet"}
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline ml-1.5">Refresh</span>
            </Button>
            <ThemeToggle />
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="size-4" />
              <span className="hidden sm:inline ml-1.5">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        {data.sponsor?.lowBalance && (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertDescription>
              Relay sponsor balance is below 100 XLM ({data.sponsor.balanceXlm} XLM). Top up{" "}
              <code className="font-mono text-xs">{data.sponsor.publicKey}</code> to keep gasless relaying online.
            </AlertDescription>
          </Alert>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardDescription>Relay Backend</CardDescription>
                <Server className="size-4 text-muted-foreground" />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <CardTitle className="text-2xl">
                  {data.relay.latencyMs !== null ? `${data.relay.latencyMs} ms` : "—"}
                </CardTitle>
                {relayStatusBadge}
              </div>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground truncate">
              {data.relay.error ? data.relay.error : data.relay.relayUrl}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardDescription>Sponsor Balance</CardDescription>
                <Fuel className="size-4 text-muted-foreground" />
              </div>
              <CardTitle className="text-2xl pt-1">
                {data.sponsor?.balanceXlm ? `${data.sponsor.balanceXlm} XLM` : "Unavailable"}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {data.relay.faucetAmount
                ? `Testnet faucet: ${data.relay.faucetAmount} XLM/req`
                : "Fee sponsorship active"}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardDescription>Soroban RPC</CardDescription>
                <Activity className="size-4 text-muted-foreground" />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <CardTitle className="text-2xl font-mono">
                  {data.network.latestLedger ? `#${data.network.latestLedger}` : "—"}
                </CardTitle>
                <Badge
                  variant="outline"
                  className={
                    data.network.rpcHealthy
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }
                >
                  {data.network.rpcHealthy ? "Healthy" : "Down"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Protocol v{data.network.protocolVersion ?? "?"} · Retention{" "}
              {data.network.ledgerRetentionWindow ?? "?"} ledgers
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardDescription>On-Chain Events (2h)</CardDescription>
                <ShieldCheck className="size-4 text-muted-foreground" />
              </div>
              <CardTitle className="text-2xl pt-1">{data.recentEvents.length}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Factory & PolicyModule events indexed via RPC
            </CardContent>
          </Card>
        </section>

        {/* Contracts & Wallet Policy Inspector */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="border-b pb-4">
              <CardTitle>Deployed Infrastructure</CardTitle>
              <CardDescription>
                Active smart contracts and sponsor identity verified from environment and relay.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border pt-2">
              {[
                {
                  label: "Wallet Factory",
                  value: data.contracts.factoryContractId,
                  href: `https://stellar.expert/explorer/${explorerNet}/contract/${data.contracts.factoryContractId}`,
                },
                {
                  label: "Policy Module",
                  value: data.contracts.policyContractId,
                  href: `https://stellar.expert/explorer/${explorerNet}/contract/${data.contracts.policyContractId}`,
                },
                {
                  label: "Native XLM SAC",
                  value: data.contracts.nativeTokenContractId,
                  href: `https://stellar.expert/explorer/${explorerNet}/contract/${data.contracts.nativeTokenContractId}`,
                },
                ...(data.sponsor?.publicKey
                  ? [
                      {
                        label: "Relay Sponsor Account",
                        value: data.sponsor.publicKey,
                        href: `https://stellar.expert/explorer/${explorerNet}/account/${data.sponsor.publicKey}`,
                      },
                    ]
                  : []),
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
                    <p className="font-mono text-xs sm:text-sm truncate" title={item.value}>
                      {shortId(item.value)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => copyValue(item.value, item.label)}
                      title={`Copy ${item.label}`}
                    >
                      <Copy className="size-3.5" />
                    </Button>
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      title="View on Stellar Expert"
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Wallet Policy Inspector */}
          <Card>
            <CardHeader className="border-b pb-4">
              <CardTitle>Wallet Policy Inspector</CardTitle>
              <CardDescription>
                Query live signers, XLM balance, and active PolicyModule spend caps for any smart wallet.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <form onSubmit={handleInspect} className="flex gap-2">
                <div className="flex-1">
                  <Label htmlFor="inspect-wallet" className="sr-only">
                    Wallet Contract Address
                  </Label>
                  <Input
                    id="inspect-wallet"
                    placeholder="C... (56-char wallet contract ID)"
                    value={inspectAddress}
                    onChange={(e) => setInspectAddress(e.target.value)}
                    className="font-mono text-xs sm:text-sm"
                  />
                </div>
                <Button type="submit" disabled={inspecting || !inspectAddress.trim()}>
                  {inspecting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <>
                      <Search className="size-4 mr-1.5" />
                      Inspect
                    </>
                  )}
                </Button>
              </form>

              {inspectError && (
                <Alert variant="destructive">
                  <AlertTriangle className="size-4" />
                  <AlertDescription>{inspectError}</AlertDescription>
                </Alert>
              )}

              {inspection && (
                <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs">{shortId(inspection.walletAddress)}</span>
                    <Badge variant={inspection.exists ? "default" : "destructive"}>
                      {inspection.exists ? "Deployed" : "Not Found"}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-muted-foreground">Balance</p>
                      <p className="font-semibold text-sm">{inspection.balanceXlm} XLM</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Passkey Signers</p>
                      <p className="font-semibold text-sm">{inspection.signers.length}</p>
                    </div>
                  </div>
                  <div className="border-t border-border pt-3 text-xs">
                    <p className="text-muted-foreground mb-1">Active XLM Spend Limit</p>
                    {inspection.spendLimit ? (
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <span className="text-muted-foreground">Cap: </span>
                          <strong>{inspection.spendLimit.amountXlm} XLM</strong>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Spent: </span>
                          <strong>{inspection.spendLimit.currentAccumulatedXlm} XLM</strong>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Window: </span>
                          <strong>{inspection.spendLimit.windowSecs}s</strong>
                        </div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">No spend limit configured</span>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Recent Sponsored Transactions */}
        <Card>
          <CardHeader className="border-b pb-4">
            <CardTitle>Recent Sponsored Transactions</CardTitle>
            <CardDescription>
              Latest transactions submitted by the relay sponsor account on Horizon.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {data.sponsor && data.sponsor.recentTransactions.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Transaction Hash</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Ops</TableHead>
                      <TableHead>Fee Paid</TableHead>
                      <TableHead className="text-right">Timestamp</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.sponsor.recentTransactions.map((tx) => (
                      <TableRow key={tx.hash}>
                        <TableCell className="font-mono text-xs">
                          <a
                            href={`https://stellar.expert/explorer/${explorerNet}/tx/${tx.hash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            {shortId(tx.hash)}
                            <ExternalLink className="size-3" />
                          </a>
                        </TableCell>
                        <TableCell>
                          {tx.successful ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-500">
                              <CheckCircle2 className="size-3.5" />
                              Success
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-destructive">
                              <XCircle className="size-3.5" />
                              Failed
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">{tx.operationCount}</TableCell>
                        <TableCell className="font-mono text-xs">{tx.feeCharged}</TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                No recent sponsor transactions available. Verify the relay is online.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Contract Events */}
        <Card>
          <CardHeader className="border-b pb-4">
            <CardTitle>Recent Contract Events</CardTitle>
            <CardDescription>
              Live events emitted by Factory and PolicyModule in the last ~1,500 ledgers.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {data.recentEvents.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Contract</TableHead>
                      <TableHead>Topic</TableHead>
                      <TableHead>Ledger</TableHead>
                      <TableHead className="text-right">Transaction</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recentEvents.map((ev) => (
                      <TableRow key={ev.id}>
                        <TableCell>
                          <Badge variant="outline">{ev.contractLabel}</Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{ev.topic}</TableCell>
                        <TableCell className="font-mono text-xs">#{ev.ledger}</TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          <a
                            href={`https://stellar.expert/explorer/${explorerNet}/tx/${ev.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            {shortId(ev.txHash)}
                            <ExternalLink className="size-3" />
                          </a>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                No contract events observed in the recent ledger window.
              </div>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground">
          Snapshot generated at {new Date(data.generatedAt).toLocaleString()}
        </p>
      </main>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useWallet, isStellarAddress } from "@/hooks/useWallet";
import {
  useGuardians,
  useRecoveryThreshold,
  useRecoveryTimelock,
  useAddGuardian,
  useRemoveGuardian,
  useSetRecoveryThreshold,
  useSetRecoveryTimelock,
} from "@/hooks/usePolicies";
import { formatWalletError } from "@/lib/errors";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Users, AlertTriangle, ExternalLink, ShieldCheck, Loader2, Trash2, Clock, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

const TIMELOCK_PRESETS = [
  { label: "1 Minute (Testnet Demo)", value: "60" },
  { label: "1 Hour", value: "3600" },
  { label: "24 Hours (Default)", value: "86400" },
  { label: "7 Days", value: "604800" },
];

function formatDuration(seconds: bigint): string {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return "24 Hours (Default)";
  const preset = TIMELOCK_PRESETS.find((p) => Number(p.value) === s);
  if (preset) return preset.label;
  if (s >= 86400) return `${Math.round(s / 86400)} day(s)`;
  if (s >= 3600) return `${Math.round(s / 3600)} hour(s)`;
  return `${s}s`;
}

/**
 * Recovery guardians manage social recovery and multisig thresholds for the wallet.
 * State is read directly from the Soroban PolicyContract and mutated via passkey auth.
 */
export function GuardianList({
  walletAddress,
  credentialId,
}: {
  walletAddress: string;
  credentialId?: string;
}) {
  const { data: walletData, isLoading: loadingWallet } = useWallet(walletAddress);
  const { data: guardians = [], isLoading: loadingGuardians } = useGuardians(walletAddress);
  const { data: onChainThreshold = 0 } = useRecoveryThreshold(walletAddress);
  const { data: onChainTimelock = 0n } = useRecoveryTimelock(walletAddress);

  const addGuardianMutation = useAddGuardian();
  const removeGuardianMutation = useRemoveGuardian();
  const setThresholdMutation = useSetRecoveryThreshold();
  const setTimelockMutation = useSetRecoveryTimelock();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isPolicyOpen, setIsPolicyOpen] = useState(false);
  const [newGuardianAddress, setNewGuardianAddress] = useState("");
  const [thresholdInput, setThresholdInput] = useState("1");
  const [timelockInput, setTimelockInput] = useState("86400");
  const [removingAddress, setRemovingAddress] = useState<string | null>(null);

  const signers = walletData?.signers ?? [];
  const isLoading = loadingWallet || loadingGuardians;
  const guardianCount = guardians.length;
  const displayThreshold = guardianCount === 0 ? 0 : Math.max(1, onChainThreshold || 1);

  const openPolicyDialog = () => {
    setThresholdInput(String(Math.max(1, onChainThreshold || 1)));
    setTimelockInput(onChainTimelock > 0n ? String(onChainTimelock) : "86400");
    setIsPolicyOpen(true);
  };

  const handleAddGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAddr = newGuardianAddress.trim().toUpperCase();

    if (!isStellarAddress(targetAddr)) {
      toast.error("Invalid Stellar address", {
        description: "Address must be a valid 56-character Account (G...) or Contract (C...) ID.",
      });
      return;
    }

    if (!credentialId) {
      toast.error("Passkey credential required. Please log in again.");
      return;
    }

    try {
      toast.info("Please verify your passkey to authorize adding guardian...");
      const res = await addGuardianMutation.mutateAsync({
        walletAddress,
        guardianAddress: targetAddr,
        credentialId,
      });

      toast.success(
        <div>
          <p className="font-medium">Guardian successfully added on-chain!</p>
          <a
            href={`https://stellar.expert/explorer/testnet/tx/${res.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary underline inline-flex items-center gap-1 mt-1"
          >
            View transaction <ExternalLink className="size-3" />
          </a>
        </div>
      );

      setNewGuardianAddress("");
      setIsAddOpen(false);
    } catch (err: unknown) {
      const formatted = formatWalletError(err, "policy");
      toast.error(formatted.title, { description: formatted.description });
    }
  };

  const handleRemoveGuardian = async (targetAddr: string) => {
    if (!credentialId) {
      toast.error("Passkey credential required. Please log in again.");
      return;
    }

    setRemovingAddress(targetAddr);
    try {
      toast.info("Please verify your passkey to authorize removing guardian...");
      const res = await removeGuardianMutation.mutateAsync({
        walletAddress,
        guardianAddress: targetAddr,
        credentialId,
      });

      toast.success(
        <div>
          <p className="font-medium">Guardian removed successfully!</p>
          <a
            href={`https://stellar.expert/explorer/testnet/tx/${res.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary underline inline-flex items-center gap-1 mt-1"
          >
            View transaction <ExternalLink className="size-3" />
          </a>
        </div>
      );
    } catch (err: unknown) {
      const formatted = formatWalletError(err, "policy");
      toast.error(formatted.title, { description: formatted.description });
    } finally {
      setRemovingAddress(null);
    }
  };

  const handleSavePolicySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!credentialId) {
      toast.error("Passkey credential required. Please log in again.");
      return;
    }

    const parsedThreshold = Number(thresholdInput);
    if (guardianCount > 0 && (parsedThreshold < 1 || parsedThreshold > guardianCount)) {
      toast.error("Invalid threshold", {
        description: `Threshold must be between 1 and ${guardianCount}.`,
      });
      return;
    }

    try {
      if (guardianCount > 0 && parsedThreshold !== onChainThreshold) {
        toast.info("Sign passkey prompt to update recovery threshold...");
        await setThresholdMutation.mutateAsync({
          walletAddress,
          threshold: parsedThreshold,
          credentialId,
        });
      }

      const desiredTimelock = BigInt(timelockInput);
      if (desiredTimelock !== onChainTimelock) {
        toast.info("Sign passkey prompt to update recovery timelock...");
        await setTimelockMutation.mutateAsync({
          walletAddress,
          delaySecs: desiredTimelock,
          credentialId,
        });
      }

      toast.success("Recovery policy updated on-chain");
      setIsPolicyOpen(false);
    } catch (err: unknown) {
      const formatted = formatWalletError(err, "policy");
      toast.error(formatted.title, { description: formatted.description });
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="border-b pb-6">
          <div className="flex items-center gap-2.5">
            <CardTitle>Recovery Guardians</CardTitle>
            <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-500 font-medium">
              Policy Active
            </Badge>
          </div>
          <CardDescription>
            Trusted guardian accounts authorized on-chain to approve wallet recovery.
          </CardDescription>
          <CardAction>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={openPolicyDialog}>
                <SlidersHorizontal data-icon="inline-start" /> Configure Policy
              </Button>
              <Button onClick={() => setIsAddOpen(true)}>
                <Plus data-icon="inline-start" /> Add Guardian
              </Button>
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="space-y-4 pt-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-4">
              <div>
                <p className="text-sm font-medium">Recovery Threshold</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Approvals required to execute recovery
                </p>
              </div>
              <Badge variant="outline" className="h-9 border-primary/40 bg-card px-4 font-mono text-base text-primary">
                {displayThreshold} of {guardianCount}
              </Badge>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4">
              <div>
                <p className="text-sm font-medium">Recovery Timelock</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Delay before approved recovery executes
                </p>
              </div>
              <Badge variant="outline" className="h-9 px-3 font-mono text-sm flex items-center gap-1.5">
                <Clock className="size-3.5 text-muted-foreground" />
                {formatDuration(onChainTimelock)}
              </Badge>
            </div>
          </div>

          <Alert className="border-primary/20 bg-primary/5">
            <ShieldCheck className="text-primary shrink-0" />
            <AlertDescription className="text-sm">
              <span className="font-semibold text-foreground">On-Chain Policy Active:</span> Recovery guardians, approval thresholds, and timelocks are enforced directly by Soroban PolicyContract on Stellar Testnet.
            </AlertDescription>
          </Alert>

          {isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          )}

          {!isLoading && !walletData?.exists && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>Wallet contract not found on-chain. Deploy a wallet first.</AlertDescription>
            </Alert>
          )}

          {!isLoading && (guardians.length > 0 || signers.length > 0) && (
            <div className="divide-y overflow-hidden rounded-xl border border-border">
              {guardians.map((addr) => (
                <div
                  key={addr}
                  className="flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-500 ring-1 ring-emerald-500/20">
                      <ShieldCheck className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm" title={addr}>
                        {addr.slice(0, 12)}…{addr.slice(-6)}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">Policy Guardian · Verified On-Chain</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`https://stellar.expert/explorer/testnet/${addr.startsWith("C") ? "contract" : "account"}/${addr}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-foreground hover:text-primary transition-colors shrink-0 p-2"
                      title="View on Stellar Expert"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => handleRemoveGuardian(addr)}
                      disabled={removingAddress === addr || removeGuardianMutation.isPending}
                      title="Remove guardian"
                    >
                      {removingAddress === addr ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
              ))}

              {signers.map((signer) => (
                <div
                  key={signer.credentialId}
                  className="flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary ring-1 ring-primary/20">
                      <Users className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm" title={signer.credentialId}>
                        {signer.credentialId.slice(0, 16)}…
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Passkey signer · P-256 · weight {signer.weight}
                      </p>
                    </div>
                  </div>
                  <a
                    href={`https://stellar.expert/explorer/testnet/contract/${walletAddress}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground hover:text-primary transition-colors shrink-0"
                    title="View wallet contract"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              ))}
            </div>
          )}

          {!isLoading && guardians.length === 0 && (
            <div className="rounded-xl border border-dashed border-muted p-6 text-center text-sm text-muted-foreground">
              No recovery guardians registered on-chain yet. Add at least one guardian to enable social recovery.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Guardian Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Recovery Guardian</DialogTitle>
            <DialogDescription>
              Guardians are authorized Stellar accounts (G...) or smart contracts (C...) that can approve recovery proposals when passkeys are lost.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddGuardian} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="guardian-addr">Guardian Stellar Address</Label>
              <Input
                id="guardian-addr"
                placeholder="G... or C..."
                value={newGuardianAddress}
                onChange={(e) => setNewGuardianAddress(e.target.value)}
                className="font-mono text-sm"
                disabled={addGuardianMutation.isPending}
                required
              />
              <p className="text-xs text-muted-foreground">
                Requires passkey authorization to update your on-chain policy.
              </p>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAddOpen(false)}
                disabled={addGuardianMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={addGuardianMutation.isPending || !newGuardianAddress.trim()}
              >
                {addGuardianMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Authorizing...
                  </>
                ) : (
                  "Authorize & Add"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Threshold & Timelock Settings Dialog */}
      <Dialog open={isPolicyOpen} onOpenChange={setIsPolicyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recovery Policy Settings</DialogTitle>
            <DialogDescription>
              Update the approval threshold and timelock enforced by the on-chain PolicyContract.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSavePolicySettings} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="recovery-threshold">Approval Threshold</Label>
              <Input
                id="recovery-threshold"
                type="number"
                min={1}
                max={Math.max(1, guardianCount)}
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                disabled={guardianCount === 0 || setThresholdMutation.isPending || setTimelockMutation.isPending}
              />
              <p className="text-xs text-muted-foreground">
                {guardianCount === 0
                  ? "Add at least one guardian before configuring the approval threshold."
                  : `Choose between 1 and ${guardianCount} required approvals.`}
              </p>
            </div>

            <div className="space-y-2">
              <Label>Recovery Timelock</Label>
              <Select
                value={timelockInput}
                onValueChange={(v) => v && setTimelockInput(v)}
                items={TIMELOCK_PRESETS}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIMELOCK_PRESETS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPolicyOpen(false)}
                disabled={setThresholdMutation.isPending || setTimelockMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={setThresholdMutation.isPending || setTimelockMutation.isPending}
              >
                {(setThresholdMutation.isPending || setTimelockMutation.isPending) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save On-Chain Policy"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

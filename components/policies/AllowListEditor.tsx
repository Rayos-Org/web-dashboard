"use client";

import { useState, useSyncExternalStore } from "react";
import { useQueries } from "@tanstack/react-query";
import {
  useAllowListEnabled,
  useSetAllowList,
  useSetAllowListEnabled,
} from "@/hooks/usePolicies";
import { walletSdk } from "@/lib/sdk-client";
import { formatWalletError } from "@/lib/errors";
import { NATIVE_XLM_CONTRACT_ID, isStellarAddress } from "@/hooks/useWallet";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Shield, ShieldOff, Plus, X, Loader2, ShieldCheck, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { PasskeyPrompt } from "@/components/wallet/PasskeyPrompt";

const POLICY_CONTRACT = process.env.NEXT_PUBLIC_POLICY_CONTRACT_ID ?? "";
const ALLOWLIST_EVENT = "rayos-allowlist-change";

function storageKey(walletAddress: string) {
  return `rayos_allowlist_${walletAddress}`;
}

function subscribeAllowList(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(ALLOWLIST_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(ALLOWLIST_EVENT, callback);
  };
}

function parseAllowListSnapshot(raw: string, walletAddress: string): string[] {
  const defaults = [NATIVE_XLM_CONTRACT_ID, POLICY_CONTRACT].filter(isStellarAddress);
  try {
    const parsed = JSON.parse(raw) as string[];
    return Array.from(new Set([...defaults, ...parsed])).filter(isStellarAddress);
  } catch {
    void walletAddress;
    return defaults;
  }
}

export function AllowListEditor({
  walletAddress,
  credentialId,
}: {
  walletAddress: string;
  credentialId?: string;
}) {
  const [newAddress, setNewAddress] = useState("");
  const [showPasskey, setShowPasskey] = useState(false);

  const { data: isEnabled = false, isLoading: loadingEnabled } = useAllowListEnabled(walletAddress);
  const setEnabledMutation = useSetAllowListEnabled();
  const setAllowListMutation = useSetAllowList();

  const rawStored = useSyncExternalStore(
    subscribeAllowList,
    () => {
      try {
        return localStorage.getItem(storageKey(walletAddress)) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => "[]"
  );

  const trackedAddresses = parseAllowListSnapshot(rawStored, walletAddress);

  const persistTracked = (list: string[]) => {
    try {
      localStorage.setItem(storageKey(walletAddress), JSON.stringify(list));
      window.dispatchEvent(new Event(ALLOWLIST_EVENT));
    } catch {
      // ignore storage quota errors
    }
  };

  const allowQueries = useQueries({
    queries: trackedAddresses.map((target) => ({
      queryKey: ["allow-list-status", walletAddress, target],
      queryFn: () => walletSdk.isAllowListed(walletAddress, target),
      enabled: !!walletAddress && isStellarAddress(target),
      staleTime: 30_000,
    })),
  });

  const isMutating = setEnabledMutation.isPending || setAllowListMutation.isPending;

  const handleToggle = async (checked: boolean) => {
    if (!credentialId) {
      toast.error("Passkey credential missing. Please log in again.");
      return;
    }
    setShowPasskey(true);
    try {
      toast.info(`Please verify passkey to ${checked ? "enable" : "disable"} allow-list...`);
      const res = await setEnabledMutation.mutateAsync({
        walletAddress,
        enabled: checked,
        credentialId,
      });
      toast.success(
        <div>
          <p className="font-medium">
            Allow-list {checked ? "enabled" : "disabled"} on-chain
          </p>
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
      setShowPasskey(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAddress.trim().toUpperCase();
    if (!isStellarAddress(trimmed)) {
      toast.error("Enter a valid 56-character Stellar address (C... or G...)");
      return;
    }
    if (!credentialId) {
      toast.error("Passkey credential missing. Please log in again.");
      return;
    }

    setShowPasskey(true);
    try {
      toast.info("Please verify passkey to allow-list contract on-chain...");
      const res = await setAllowListMutation.mutateAsync({
        walletAddress,
        targetAddress: trimmed,
        allowed: true,
        credentialId,
      });
      if (!trackedAddresses.includes(trimmed)) {
        persistTracked([...trackedAddresses, trimmed]);
      }
      setNewAddress("");
      toast.success(
        <div>
          <p className="font-medium">Address allow-listed on-chain</p>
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
      setShowPasskey(false);
    }
  };

  const handleRemoveAddress = async (address: string) => {
    if (!credentialId) {
      toast.error("Passkey credential missing. Please log in again.");
      return;
    }
    setShowPasskey(true);
    try {
      toast.info("Please verify passkey to remove address from allow-list...");
      await setAllowListMutation.mutateAsync({
        walletAddress,
        targetAddress: address,
        allowed: false,
        credentialId,
      });
      toast.success("Address removed from on-chain allow-list");
    } catch (err: unknown) {
      const formatted = formatWalletError(err, "policy");
      toast.error(formatted.title, { description: formatted.description });
    } finally {
      setShowPasskey(false);
    }
  };

  const allowedAddresses = trackedAddresses.filter((_, idx) => allowQueries[idx]?.data === true);

  return (
    <Card>
      <CardHeader className="border-b pb-6">
        <div className="flex items-center gap-2.5">
          <CardTitle>Contract Allow-List</CardTitle>
          <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary font-medium flex items-center gap-1">
            <ShieldCheck className="size-3.5" />
            Enforced On-Chain
          </Badge>
        </div>
        <CardDescription>
          Restrict external contract invocations inside Soroban __check_auth to approved addresses.
        </CardDescription>
        <CardAction>
          <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2">
            <Label
              htmlFor="allowlist-toggle"
              className={isEnabled ? "text-success" : "text-muted-foreground"}
            >
              {loadingEnabled ? "Checking..." : isEnabled ? "Enforcing" : "Disabled"}
            </Label>
            <Switch
              id="allowlist-toggle"
              checked={isEnabled}
              onCheckedChange={handleToggle}
              disabled={isMutating || loadingEnabled}
            />
          </div>
        </CardAction>
      </CardHeader>

      <CardContent className="pt-6">
        {showPasskey ? (
          <div className="py-4">
            <PasskeyPrompt isProcessing={isMutating} message="Sign policy change with your passkey…" />
          </div>
        ) : (
          <div className="space-y-5">
            {!isEnabled ? (
              <Alert>
                <ShieldOff className="h-4 w-4" />
                <AlertDescription>
                  Allow-list enforcement is currently disabled on-chain. Your wallet can interact with any contract. Enable the toggle above to enforce allow-listed targets only.
                </AlertDescription>
              </Alert>
            ) : (
              <Alert className="border-success/30 bg-success/8">
                <Shield className="text-success" />
                <AlertDescription className="text-foreground/90">
                  Allow-list is <strong>enforcing on-chain</strong>. Only allow-listed external contracts (plus this wallet and its bound policy contract) may be invoked.
                </AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleAddAddress} className="flex flex-col gap-2 sm:flex-row">
              <Input
                placeholder="Enter Stellar Contract Address (C...)"
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                className="font-mono text-sm"
              />
              <Button type="submit" disabled={!newAddress.trim() || isMutating}>
                {isMutating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-1" /> Allow Contract
                  </>
                )}
              </Button>
            </form>

            {allowedAddresses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                No custom allow-listed contracts verified on-chain yet.
                {isEnabled && " Be sure to allow the XLM SAC contract if you want to keep sending XLM."}
              </div>
            ) : (
              <div className="space-y-2">
                {allowedAddresses.map((address) => (
                  <div
                    key={address}
                    className="flex items-center justify-between rounded-xl border border-border bg-muted/30 py-2.5 pl-3.5 pr-2 transition-colors hover:bg-muted/50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Shield className="h-4 w-4 text-primary shrink-0" />
                      <span className="font-mono text-xs truncate">{address}</span>
                      <Badge variant="outline" className="shrink-0 border-success/30 bg-success/10 text-success">
                        Allowed On-Chain
                      </Badge>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => handleRemoveAddress(address)}
                      disabled={isMutating}
                      title="Remove from allow-list"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

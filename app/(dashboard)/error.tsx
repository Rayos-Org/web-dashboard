"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Dashboard route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <Card className="w-full max-w-lg border-destructive/30">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="size-5" />
          </div>
          <CardTitle>Could not load wallet view</CardTitle>
          <CardDescription>
            {error?.message || "A network or RPC error occurred while loading your wallet data."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Check your Stellar Testnet RPC connection or retry the request.
          </p>
        </CardContent>
        <CardFooter className="flex gap-2">
          <Button onClick={reset}>
            <RotateCcw className="mr-2 size-4" />
            Retry
          </Button>
          <Link href="/wallet">
            <Button variant="outline">Back to Wallet</Button>
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}

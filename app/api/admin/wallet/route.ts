import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { inspectWalletPolicy } from "@/lib/admin-data";

export async function GET(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const address = req.nextUrl.searchParams.get("address")?.trim() || "";
  if (!address) {
    return NextResponse.json(
      { error: "Missing wallet address query parameter" },
      { status: 400 }
    );
  }

  try {
    const result = await inspectWalletPolicy(address);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to inspect wallet" },
      { status: 400 }
    );
  }
}

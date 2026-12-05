import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { fetchAdminOverview } from "@/lib/admin-data";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const overview = await fetchAdminOverview();
  return NextResponse.json(overview);
}

import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin-auth";
import { fetchAdminOverview } from "@/lib/admin-data";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const overview = await fetchAdminOverview();
  return <AdminDashboardClient initialData={overview} />;
}

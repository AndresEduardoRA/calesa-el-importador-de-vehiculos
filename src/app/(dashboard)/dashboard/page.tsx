import { requireProfile } from "@/features/auth/lib/auth";
import { getPerspective } from "@/features/live/lib/perspective";
import { PageHeader } from "@/components/ui/ui";
import { DashboardStats } from "../../../features/dashboard/components/stats";
import { AdvisorDashboard } from "../../../features/dashboard/views/advisor-view";
import { AdminDashboard } from "../../../features/dashboard/views/admin-view";
import { OwnerDashboard } from "../../../features/dashboard/views/owner-view";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const profile = await requireProfile();
  const { role } = await getPerspective();

  return (
    <>
      <PageHeader
        kicker={`Hola, ${profile.full_name.split(" ")[0]}`}
        title="Resumen"
        subtitle="Vista general de tu operación de importación."
      />

      {/* Contadores comunes a todas las perspectivas */}
      <DashboardStats profileId={profile.id} />

      {/* Vista específica según la perspectiva activa */}
      {role === "advisor" && <AdvisorDashboard profile={profile} />}
      {role === "admin" && <AdminDashboard profile={profile} />}
      {role === "owner" && <OwnerDashboard />}
    </>
  );
}

import { requireProfile } from "@/lib/auth";
import { getPerspective } from "@/lib/perspective";
import { PageHeader } from "@/components/ui";
import { DashboardStats } from "./_components/stats";
import { AdvisorDashboard } from "./_views/advisor-view";
import { AdminDashboard } from "./_views/admin-view";
import { OwnerDashboard } from "./_views/owner-view";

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

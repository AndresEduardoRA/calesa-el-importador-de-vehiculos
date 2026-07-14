import PortsMap from "@/features/configuracion/components/ports-map";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/features/auth/lib/auth";
import { getPerspective } from "@/features/live/lib/perspective";
import { PageHeader } from "@/components/ui/ui";
import { ConfiguracionPanel } from "@/features/configuracion/components/configuracion-panel";
import type { Port } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ConfiguracionPage() {
  const profile = await requireRole("owner", "admin");
  const { role } = await getPerspective();
  const supabase = await createClient();

  const { data: initialPorts } = await supabase
    .from("ports")
    .select("*")
    .order("name")
    .returns<Port[]>();

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Administración"
        title="Configuración"
        subtitle={
          role === "owner"
            ? "Constantes del cotizador, flujos de estados y puertos."
            : "Editar constantes del cotizador y gestionar puertos."
        }
      />

      <ConfiguracionPanel role={role} />

      <section className="space-y-4">
        <h2 className="kicker">Puertos</h2>
        <PortsMap
          userId={profile.id}
          initialPorts={initialPorts ?? []}
        />
      </section>
    </div>
  );
}
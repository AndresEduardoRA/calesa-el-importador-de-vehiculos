import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { UserRow } from "@/components/user-row";
import { setUserRole, setUserBlocked } from "./actions";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function UsuariosPage() {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();

  const { data: users } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true })
    .returns<Profile[]>();

  // Only owners may change roles / block. Admins can view.
  const canManage = profile.role === "owner";

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Equipo"
        title="Usuarios"
        subtitle={
          canManage
            ? "Gestiona roles y accesos del equipo."
            : "Listado del equipo. Solo el dueño puede cambiar roles."
        }
      />
      <div className="space-y-3">
        {(users ?? []).map((u) => (
          <UserRow
            key={u.id}
            user={u}
            currentUserId={profile.id}
            canManage={canManage}
            onSetRole={setUserRole}
            onSetBlocked={setUserBlocked}
          />
        ))}
      </div>
    </div>
  );
}

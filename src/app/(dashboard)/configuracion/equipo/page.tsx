import { requireRole } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getPerspective } from '@/lib/layout/perspective'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { EquipoScreen } from '@/features/configuracion/components/equipo'
import {
  grantRole,
  revokeRole,
  setUserBlocked,
  reassignAdvisor,
  setImporterProfile,
  setPublicProfile,
  updatePublicProfile,
} from '@/features/configuracion/actions/equipo-actions'
import { createRole } from '@/features/configuracion/actions/role-actions'
import { getEquipoData } from '@/features/configuracion/queries/equipo'

export const dynamic = 'force-dynamic'

export default async function EquipoPage() {
  const profile = await requireRole('admin', 'owner')
  const { role } = await getPerspective()
  const can = await getEffectivePermissions()

  const {
    users,
    importerProfileId,
    roles,
    assignments,
    permissionAdminCount,
    leadCounts,
  } = await getEquipoData()

  // Asignar roles va por CLAVE de permiso, no por rol: es la capacidad que
  // piden `rbac_grant_role` / `rbac_revoke_role`, y lo que decide qué se puede
  // otorgar es la dominancia, no el nombre del rol de quien mira. Con el seed
  // vigente la tienen dueño y admin — exactamente la población que
  // `set_user_role()` ya habilitaba en la base.
  const canManageRoles = can.has('rbac.user_role.write')

  // Crear un rol aditivo nuevo desde el drawer (sin permisos: la matriz se
  // sigue editando en /configuracion/roles) exige la misma clave que
  // habilita esa pantalla, `rbac.role.write` — no `canManageRoles`, que es
  // la de ASIGNAR un rol ya existente.
  const canCreateRoles = can.has('rbac.role.write')

  // Bloquear/desbloquear y reasignar asesores siguen expresados por rol: no
  // tienen clave de permiso todavía (llegan con las Fases 4-7, diferidas).
  const isOwner = role === 'owner'
  const isAdmin = role === 'admin'
  const canManage = isOwner

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        title="Equipo"
        subtitle={
          canManageRoles
            ? 'Gestiona los roles y accesos del equipo. El rol base reemplaza al anterior; los roles adicionales se suman.'
            : 'Listado del equipo.'
        }
      />

      <EquipoScreen
        currentUserId={profile.id}
        canManageRoles={canManageRoles}
        canCreateRoles={canCreateRoles}
        // Los admins pueden bloquear/desbloquear, además del dueño.
        canBlock={canManage || isAdmin}
        canManage={canManage}
        // Misma población que canBlock (admin u owner) — ver RLS
        // "profiles: admin editar" / "profiles: owner editar".
        canManagePublicProfile={canManage || isAdmin}
        users={users}
        roles={roles}
        assignments={assignments}
        permissionAdminCount={permissionAdminCount}
        importerProfileId={importerProfileId}
        leadCounts={leadCounts}
        onGrantRole={grantRole}
        onRevokeRole={revokeRole}
        onCreateRole={createRole}
        onSetBlocked={setUserBlocked}
        onReassignAdvisor={reassignAdvisor}
        onSetImporter={setImporterProfile}
        onSetPublicProfile={setPublicProfile}
        onUpdatePublicProfile={updatePublicProfile}
      />
    </div>
  )
}

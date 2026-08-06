import { requireRole } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, Card } from '@/components/ui/ui'
import { UserRow } from '@/features/usuarios/components/user-row'
import { AdvisorReassignPanel } from '@/features/usuarios/components/advisor-reassign'
import {
  grantRole,
  revokeRole,
  setUserBlocked,
  reassignAdvisor,
  setImporterProfile,
} from '@/features/usuarios/actions'
import { getUsuariosData } from '@/features/usuarios/queries/usuarios-list'

export const dynamic = 'force-dynamic'

export default async function UsuariosPage() {
  const profile = await requireRole('admin', 'owner')
  const { role } = await getPerspective()
  const can = await getEffectivePermissions()

  const { users, importerProfileId, roles, assignments, permissionAdminCount } =
    await getUsuariosData()

  // Asignar roles va por CLAVE de permiso, no por rol: es la capacidad que
  // piden `rbac_grant_role` / `rbac_revoke_role`, y lo que decide qué se puede
  // otorgar es la dominancia, no el nombre del rol de quien mira. Con el seed
  // vigente la tienen dueño y admin — exactamente la población que
  // `set_user_role()` ya habilitaba en la base.
  const canManageRoles = can.has('rbac.user_role.write')

  // Bloquear/desbloquear y reasignar asesores siguen expresados por rol: no
  // tienen clave de permiso todavía (llegan con las Fases 4-7, diferidas).
  const isOwner = role === 'owner'
  const isAdmin = role === 'admin'
  const canManage = isOwner
  const allAdvisors = users.filter((u) => u.is_active && !u.is_blocked)

  return (
    <div className="section space-y-8">
      <PageHeader
        title="Usuarios"
        subtitle={
          canManageRoles
            ? 'Gestiona los roles y accesos del equipo. El rol base reemplaza al anterior; los roles adicionales se suman.'
            : 'Listado del equipo.'
        }
      />

      {canManageRoles && permissionAdminCount <= 1 && (
        <Card className="border-(--color-rust) p-4 text-sm">
          <p className="font-medium">
            {permissionAdminCount === 1
              ? 'Solo una persona puede administrar permisos.'
              : 'Nadie puede administrar permisos.'}
          </p>
          <p className="mt-1 text-(--color-ink-soft)">
            Cualquier operación que se lo quite a la última —quitarle el rol o
            bloquearla— va a ser rechazada por la base de datos, y la
            transacción entera se aborta. Conviene que haya al menos dos.
          </p>
        </Card>
      )}

      <div className="space-y-3">
        {users.map((u) => (
          <UserRow
            key={u.id}
            user={u}
            currentUserId={profile.id}
            // Los admins pueden bloquear/desbloquear, además del dueño.
            canBlock={canManage || isAdmin}
            canManageRoles={canManageRoles}
            roles={roles}
            assignedRoleIds={assignments[u.id] ?? []}
            permissionAdminCount={permissionAdminCount}
            onGrantRole={grantRole}
            onRevokeRole={revokeRole}
            onSetBlocked={setUserBlocked}
          />
        ))}
      </div>

      {canManage && (
        <section className="space-y-4">
          <h2 className="kicker">Reasignación de asesores</h2>
          <Card className="p-5">
            <AdvisorReassignPanel
              advisors={allAdvisors.map((u) => ({
                id: u.id,
                full_name: u.full_name,
              }))}
              currentImporterId={importerProfileId}
              onReassign={reassignAdvisor}
              onSetImporter={setImporterProfile}
            />
          </Card>
        </section>
      )}
    </div>
  )
}

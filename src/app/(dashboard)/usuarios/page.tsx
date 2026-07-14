import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, Card } from '@/components/ui/ui'
import { UserRow } from '@/features/usuarios/components/user-row'
import { AdvisorReassignPanel } from '@/features/usuarios/components/advisor-reassign'
import {
  setUserRole,
  setUserBlocked,
  reassignAdvisor,
  setImporterProfile,
} from '../../../features/usuarios/actions'
import type { Profile, AppSettings } from '@/types/database'

export const dynamic = 'force-dynamic'

export default async function UsuariosPage() {
  const profile = await requireRole('admin', 'owner')
  const { role } = await getPerspective()
  const supabase = await createClient()

  const [{ data: users }, { data: settings }] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<Profile[]>(),
    supabase
      .from('app_settings')
      .select('importer_profile_id')
      .eq('id', 1)
      .maybeSingle<Pick<AppSettings, 'importer_profile_id'>>(),
  ])

  // Only owners may change roles / block / reassign. Admins can view.
  const isOwner = role === 'owner'
  const isAdmin = role === 'admin'

  const canManage = isOwner
  const allAdvisors = (users ?? []).filter((u) => u.is_active && !u.is_blocked)

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Equipo"
        title="Usuarios"
        subtitle={
          canManage
            ? 'Gestiona roles y accesos del equipo.'
            : 'Listado del equipo. Solo el dueño puede cambiar roles.'
        }
      />

      <div className="space-y-3">
        {(users ?? []).map((u) => (
          <UserRow
            key={u.id}
            user={u}
            currentUserId={profile.id}
            canManage={canManage || isAdmin} // Admins can block/unblock advisors and reassign, but not change roles to owner
            onSetRole={setUserRole}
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
              currentImporterId={settings?.importer_profile_id ?? null}
              onReassign={reassignAdvisor}
              onSetImporter={setImporterProfile}
            />
          </Card>
        </section>
      )}
    </div>
  )
}

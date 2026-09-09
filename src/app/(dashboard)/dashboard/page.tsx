import { redirect } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { AdminDashboard } from '../../../features/dashboard/views/admin-view'
import { OwnerDashboard } from '../../../features/dashboard/views/owner-view'
import { AdvisorDashboard } from '../../../features/dashboard/views/advisor-view'

export const dynamic = 'force-dynamic'

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>
}) {
  const profile = await requireProfile()
  const { role } = await getPerspective()

  // Un rol aditivo sin vista propia (RBAC Fase 9+) cae al lado menos
  // privilegiado: admin, owner y advisor son las únicas 3 vistas de este
  // panel.
  if (role !== 'admin' && role !== 'owner' && role !== 'advisor') {
    redirect('/leads')
  }

  const view = role

  // El saludo salió de acá: ahora vive en el topbar, donde acompaña a todas las
  // rutas del panel en vez de solo a esta.
  return (
    <section className="section">
      {view === 'admin' && <AdminDashboard profile={profile} />}
      {view === 'owner' && <OwnerDashboard profile={profile} />}
      {view === 'advisor' && (
        <AdvisorDashboard profile={profile} searchParams={searchParams} />
      )}
    </section>
  )
}

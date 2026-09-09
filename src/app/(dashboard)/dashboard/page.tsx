import { redirect } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { AdminDashboard } from '../../../features/dashboard/views/admin-view'
import { OwnerDashboard } from '../../../features/dashboard/views/owner-view'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const profile = await requireProfile()
  const { role } = await getPerspective()

  // Un rol aditivo o el asesor (sin vista propia en este panel: su inicio es
  // `/leads`) cae al lado menos privilegiado. Admin y owner son las únicas 2
  // vistas de este panel. Va por `getPerspective()`, no por rol real: un
  // dueño simulando asesor también cae en `/leads`.
  if (role !== 'admin' && role !== 'owner') {
    redirect('/leads')
  }

  const view = role

  // El saludo salió de acá: ahora vive en el topbar, donde acompaña a todas las
  // rutas del panel en vez de solo a esta.
  return (
    <section className="section">
      {view === 'admin' && <AdminDashboard profile={profile} />}
      {view === 'owner' && <OwnerDashboard profile={profile} />}
    </section>
  )
}

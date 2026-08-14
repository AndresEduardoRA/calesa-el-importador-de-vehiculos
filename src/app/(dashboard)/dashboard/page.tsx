import { redirect } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader } from '@/components/ui/ui'
import { AdminDashboard } from '../../../features/dashboard/views/admin-view'
import { OwnerDashboard } from '../../../features/dashboard/views/owner-view'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const profile = await requireProfile()
  const { role } = await getPerspective()

  // El asesor no tiene panel de inicio.
  // Su punto de entrada es /leads.
  //
  // Cualquier perspectiva que no sea admin/owner
  // cae al lado menos privilegiado.
  if (role !== 'admin' && role !== 'owner') {
    redirect('/leads')
  }

  const view = role

  return (
    <section className="section space-y-8">
      <PageHeader
        title={`Hola, ${profile.full_name.split(' ').slice(0, 2).join(' ')} 👋`}
        subtitle="Bienvenido a tu panel. Aquí tienes un resumen de tu actividad."
      />

      <div className="card p-6">
        {view === 'admin' && <AdminDashboard profile={profile} />}
        {view === 'owner' && <OwnerDashboard profile={profile} />}
      </div>
    </section>
  )
}

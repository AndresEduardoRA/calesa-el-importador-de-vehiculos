import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader } from '@/components/ui/ui'
import { DashboardStats } from '../../../features/dashboard/components/stats'
import { AdvisorDashboard } from '../../../features/dashboard/views/advisor-view'
import { AdminDashboard } from '../../../features/dashboard/views/admin-view'
import { OwnerDashboard } from '../../../features/dashboard/views/owner-view'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const profile = await requireProfile()
  const { role } = await getPerspective()

  return (
    <>
      <section className="section space-y-10">
        <PageHeader
          title={`Hola, ${profile.full_name.split(' ').slice(0, 2).join(' ')} 👋`}
          subtitle="Bienvenido a tu panel. Aquí tienes un resumen de tu actividad."
        />

        {/* Contadores comunes a todas las perspectivas */}
        <DashboardStats profileId={profile.id} />
      </section>

      {/* Vista específica según la perspectiva activa */}
      <section className="section">
        {role === 'advisor' && <AdvisorDashboard profile={profile} />}
        {role === 'admin' && <AdminDashboard profile={profile} />}
        {role === 'owner' && <OwnerDashboard />}
      </section>
    </>
  )
}

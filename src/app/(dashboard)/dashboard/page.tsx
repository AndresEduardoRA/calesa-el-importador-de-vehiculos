import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader } from '@/components/ui/ui'
import { DashboardStats } from '../../../features/dashboard/components/stats'
import { AdvisorDashboard } from '../../../features/dashboard/views/advisor-view'
import { AdminDashboard } from '../../../features/dashboard/views/admin-view'
import { OwnerDashboard } from '../../../features/dashboard/views/owner-view'

export const dynamic = 'force-dynamic'

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    tipo?: string
    origen?: string
    orden?: string
    frio?: string
    etiqueta?: string
    page?: string
  }>
}) {
  const profile = await requireProfile()
  const { role } = await getPerspective()

  return (
    <>
      <section className="section space-y-8">
        <PageHeader
          title={`Hola, ${profile.full_name.split(' ').slice(0, 2).join(' ')} 👋`}
          subtitle="Bienvenido a tu panel. Aquí tienes un resumen de tu actividad."
        />

        {/* Contadores comunes a todas las perspectivas */}
        <DashboardStats profileId={profile.id} />

        {/* Vista específica según la perspectiva activa */}
        <div className="card p-6">
          {role === 'advisor' && (
            <AdvisorDashboard profile={profile} searchParams={searchParams} />
          )}
          {role === 'admin' && <AdminDashboard profile={profile} />}
          {role === 'owner' && <OwnerDashboard />}
        </div>
      </section>
    </>
  )
}

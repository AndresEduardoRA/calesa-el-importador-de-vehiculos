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

  // Los 3 dashboards siguen siendo por rol base (no hay clave de permiso para
  // "qué panel ves"; llegaría con las Fases 4–7, diferidas). Lookup con
  // caída: una perspectiva que no sea uno de los 3 roles de sistema —un rol
  // aditivo— ve el panel del asesor, que es el menos privilegiado.
  const view = role === 'admin' || role === 'owner' ? role : 'advisor'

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
          {view === 'advisor' && (
            <AdvisorDashboard profile={profile} searchParams={searchParams} />
          )}
          {view === 'admin' && <AdminDashboard profile={profile} />}
          {view === 'owner' && <OwnerDashboard />}
        </div>
      </section>
    </>
  )
}

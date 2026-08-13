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

  // El asesor no tiene panel de inicio: su punto de entrada es /leads. El
  // redirect vive acá —y no en cada punto de entrada— porque `/dashboard` es
  // el destino por defecto de todos ellos (middleware, /auth/login,
  // /auth/callback, el logo del sidebar, el 404 y el "volver" de logística),
  // y es el único lugar donde ya se conoce el rol efectivo.
  //
  // La comparación es contra admin/owner y no contra 'advisor' a propósito:
  // una perspectiva que no sea uno de los roles de sistema —un rol aditivo—
  // cae del lado menos privilegiado, igual que en `visibleNav()`.
  if (role !== 'admin' && role !== 'owner') {
    redirect('/leads')
  }

  // Los 2 dashboards que quedan siguen siendo por rol base (no hay clave de
  // permiso para "qué panel ves"; llegaría con las Fases 4–7, diferidas).
  const view = role

  return (
    <>
      <section className="section space-y-8">
        <PageHeader
          title={`Hola, ${profile.full_name.split(' ').slice(0, 2).join(' ')} 👋`}
          subtitle="Bienvenido a tu panel. Aquí tienes un resumen de tu actividad."
        />

        {/* Vista específica según la perspectiva activa */}
        <div className="card p-6">
          {view === 'admin' && <AdminDashboard profile={profile} />}
          {view === 'owner' && <OwnerDashboard profile={profile} />}
        </div>
      </section>
    </>
  )
}

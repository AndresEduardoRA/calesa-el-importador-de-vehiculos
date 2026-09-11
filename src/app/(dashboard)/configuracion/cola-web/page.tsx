import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { ColaWebScreen } from '@/features/configuracion/components/cola-web'
import { getColaWebDashboardData } from '@/features/configuracion/queries/cola-web'

export const dynamic = 'force-dynamic'

export default async function ColaWebPage() {
  await requireRole('admin', 'owner')

  const data = await getColaWebDashboardData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <ColaWebScreen data={data} />
    </div>
  )
}

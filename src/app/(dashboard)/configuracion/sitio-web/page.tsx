import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { SitioWebScreen } from '@/features/configuracion/components/sitio-web'
import { getSitioWebData } from '@/features/configuracion/queries/sitio-web'

export const dynamic = 'force-dynamic'

export default async function SitioWebPage() {
  await requireRole('admin', 'owner')

  const data = await getSitioWebData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <SitioWebScreen data={data} />
    </div>
  )
}

import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { getPortsData } from '@/features/configuracion/queries/ports'
import { PortsMapLoader } from '@/features/configuracion/components/ports-map-loader'

export const dynamic = 'force-dynamic'

export default async function PuertosPage() {
  const profile = await requireRole('admin', 'owner')
  const ports = await getPortsData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        title="Puertos"
        subtitle="Puertos disponibles para embarques: ubicación, zona y disponibilidad."
      />

      <PortsMapLoader userId={profile.id} initialPorts={ports} />
    </div>
  )
}

import { requireRole } from '@/features/auth/lib/auth'
import { PageHeader } from '@/components/ui/ui'
import { ConfiguracionPanel } from '@/features/configuracion/components/configuracion-panel'

export const dynamic = 'force-dynamic'

export default async function ConfiguracionPage() {
  const profile = await requireRole('admin', 'owner')

  return (
    <div className="section space-y-8">
      <PageHeader
        kicker="Administración"
        title="Configuración"
        subtitle="Flujos de estado, acceso, roles y permisos, y links de ayuda."
      />

      <ConfiguracionPanel role={profile.role} />
    </div>
  )
}

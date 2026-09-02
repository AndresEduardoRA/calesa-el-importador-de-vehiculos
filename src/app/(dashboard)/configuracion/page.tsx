import { requireRole } from '@/features/auth/lib/auth'
import { PageHeader } from '@/components/ui/ui'
import { ConfigHub } from '@/features/configuracion/components/hub'

export const dynamic = 'force-dynamic'

export default async function ConfiguracionPage() {
  const profile = await requireRole('admin', 'owner')

  return (
    <div className="section space-y-8">
      <PageHeader
        kicker="Administración"
        title="Configuración"
        subtitle="Lo que define cómo trabaja el equipo. Cada sección vive en su propia página."
      />

      <ConfigHub role={profile.role} />
    </div>
  )
}

import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { FlujosScreen } from '@/features/configuracion/components/flujos'
import {
  createState,
  updateState,
  addTransition,
  removeTransition,
} from '@/features/configuracion/actions/vehicle-state-actions'
import { getFlujosData } from '@/features/configuracion/queries/flujos'

export const dynamic = 'force-dynamic'

export default async function FlujosPage() {
  await requireRole('owner')

  const { states, transitions } = await getFlujosData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        kicker="Configuración"
        title="Flujos de estado"
        subtitle="El camino que recorre un vehículo, de la subasta al patio. De esto depende toda la logística."
      />

      <FlujosScreen
        states={states}
        transitions={transitions}
        onCreate={createState}
        onUpdate={updateState}
        onAddTransition={addTransition}
        onRemoveTransition={removeTransition}
      />
    </div>
  )
}

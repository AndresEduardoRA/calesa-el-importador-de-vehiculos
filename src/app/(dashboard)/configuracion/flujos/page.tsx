import { notFound } from 'next/navigation'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { FlujosScreen } from '@/features/configuracion/components/flujos'
import {
  createState,
  updateState,
  addTransition,
  removeTransition,
  deleteState,
  reorderStates,
  setStateRoleRule,
  setTransitionRoles,
} from '@/features/configuracion/actions/vehicle-state-actions'
import {
  addRequirement,
  createDocumentType,
  deleteDocumentType,
  removeRequirement,
  renameDocumentType,
  setDocumentTypeActive,
  setRequirementBlocking,
  setRequirementShape,
  swapDocumentTypeOrder,
} from '@/features/configuracion/actions/state-requirement-actions'
import { getFlujosData } from '@/features/configuracion/queries/flujos'
import { getFlujosAudit } from '@/features/configuracion/queries/flujos-audit'
import { getStateConfigPermissions } from '@/features/configuracion/queries/state-config-permissions'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'

export const dynamic = 'force-dynamic'

/**
 * El gate ya no es `requireRole('owner')`.
 *
 * Aquel comparaba el rol a mano —lo que la regla del proyecto prohíbe desde la
 * Fase 3 del RBAC— y hacía `redirect('/dashboard')`, así que un admin que
 * entraba a esta URL **rebotaba al panel sin ninguna explicación**, que es el
 * peor de los tres finales posibles. Ahora entra y ve la pantalla en solo
 * lectura: la configuración de fases es lo que explica por qué un vehículo
 * está trabado, y eso el admin lo necesita.
 *
 * Quien no tiene ni acceso a la sección sigue sin ver nada, pero con
 * `notFound()` en vez de un rebote silencioso.
 */
export default async function FlujosPage() {
  const profile = await getCurrentProfile()
  if (!profile || profile.is_blocked) {
    notFound()
  }
  if (profile.role !== 'admin' && profile.role !== 'owner') {
    notFound()
  }

  const [data, audit, { canConfigStates, canWriteCatalog }, showcase] =
    await Promise.all([
      getFlujosData(),
      getFlujosAudit(),
      getStateConfigPermissions(),
      getWebShowcaseSwitches(),
    ])

  const inChain = data.states.filter((s) => s.is_active && !s.is_final).length

  return (
    <div className="section space-y-6">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        title="El camino del vehículo"
        subtitle={`De la subasta al patio, en ${inChain} fases. Cada cambio de acá afecta a los ${data.states.reduce(
          (acc, s) =>
            s.is_active && !s.is_final
              ? acc + (data.vehicleCounts[s.id] ?? 0)
              : acc,
          0,
        )} vehículos que están en la cadena ahora mismo.`}
      />

      <FlujosScreen
        data={data}
        audit={audit}
        canWrite={canConfigStates}
        canWriteCatalog={canWriteCatalog}
        showUsa={showcase.showUsa}
        actions={{
          onCreate: createState,
          onUpdate: updateState,
          onAddTransition: addTransition,
          onRemoveTransition: removeTransition,
          onSetTransitionRoles: setTransitionRoles,
          onSetStateRoleRule: setStateRoleRule,
          onDelete: deleteState,
          onReorder: reorderStates,
          onAddRequirement: addRequirement,
          onSetRequirementBlocking: setRequirementBlocking,
          onSetRequirementShape: setRequirementShape,
          onRemoveRequirement: removeRequirement,
          onRenameDocumentType: renameDocumentType,
          onCreateDocumentType: createDocumentType,
          onSetDocumentTypeActive: setDocumentTypeActive,
          onSwapDocumentTypeOrder: swapDocumentTypeOrder,
          onDeleteDocumentType: deleteDocumentType,
        }}
      />
    </div>
  )
}

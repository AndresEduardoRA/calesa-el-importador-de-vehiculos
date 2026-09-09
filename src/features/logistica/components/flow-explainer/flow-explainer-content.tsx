'use client'

import { useMemo, useState } from 'react'
import { Gavel, Workflow, Flag, ListChecks } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { EmptyState } from '@/components/ui/ui'
import type { VehicleState } from '@/types/database'
import type { FlowExplainerData } from '../../queries/flow-explainer.client'
import type { LogisticsNavBadges } from '../../queries/nav-badges'
import { buildFlowExplainerModel } from '../../lib/flow-explainer-model'
import { StatTile } from '../panel'
import { SubastaTab } from './subasta-tab'
import { CadenaTab } from './cadena-tab'
import { VentaEntregaTab } from './venta-entrega-tab'
import { CasosTab } from './casos-tab'
import { PhaseDetailModal } from './phase-detail-modal'

/**
 * El cuerpo del drawer, una vez que `fetchFlowExplainerData` respondió.
 *
 * `badges` no cuesta nada acá: el layout de `(logistica)` ya lo pide en cada
 * página para la sidebar/nav móvil (`getLogisticsNavBadges()`, con
 * `cache()`), así que mostrarlo de nuevo en el drawer es gratis — no dispara
 * ningún fetch nuevo.
 */
export function FlowExplainerContent({
  data,
  badges,
}: {
  data: FlowExplainerData
  badges: LogisticsNavBadges
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const model = useMemo(
    () =>
      buildFlowExplainerModel({
        states: data.states,
        transitions: data.transitions,
        requirements: data.requirements,
        documentTypes: data.documentTypes,
      }),
    [data.states, data.transitions, data.requirements, data.documentTypes],
  )

  if (data.states.length === 0) {
    return (
      <EmptyState
        title="Todavía no hay fases cargadas"
        description="El catálogo de fases (vehicle_states) está vacío. Sin al menos una fase inicial no hay nada que explicar todavía."
      />
    )
  }

  const selectedPhase = selectedId
    ? (model.phaseById.get(selectedId) ?? null)
    : null

  const tabs: DetailTabItem[] = [
    {
      key: 'subasta',
      label: 'Subasta',
      icon: <Gavel size={14} />,
      content: (
        <SubastaTab
          states={model.before}
          onSelect={(s) => setSelectedId(s.id)}
        />
      ),
    },
    {
      key: 'cadena',
      label: 'La cadena',
      icon: <Workflow size={14} />,
      content: (
        <CadenaTab
          states={data.states}
          chain={model.chain}
          retired={model.retired}
          vehicleCounts={data.vehicleCounts}
          blockingExample={model.blockingExample}
          onSelect={(s: VehicleState) => setSelectedId(s.id)}
        />
      ),
    },
    {
      key: 'entrega',
      label: 'Venta y entrega',
      icon: <Flag size={14} />,
      content: (
        <VentaEntregaTab
          states={model.after}
          onSelect={(s) => setSelectedId(s.id)}
        />
      ),
    },
    {
      key: 'casos',
      label: 'Casos y reglas',
      icon: <ListChecks size={14} />,
      content: (
        <CasosTab
          staleDaysDefault={data.staleDaysDefault}
          blockingExample={model.blockingExample}
        />
      ),
    },
  ]

  return (
    <div className="space-y-5">
      <p className="text-sm text-(--color-ink-soft)">
        El recorrido de un vehículo, de la subasta a la entrega. Los gráficos
        alcanzan para entender el camino; el detalle está un clic más allá.
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Bandeja hoy" value={badges.inbox} unit="veh." />
        <StatTile label="En la cadena" value={badges.chain} unit="veh." />
        <StatTile label="Embarques" value={badges.shipments} />
        <StatTile
          label="Declaraciones vencidas"
          value={badges.overdueDeclarations}
          tone={
            badges.overdueDeclarations != null && badges.overdueDeclarations > 0
              ? 'critical'
              : 'neutral'
          }
        />
      </div>

      <DetailTabs tabs={tabs} ariaLabel="Tramos del flujo logístico" />

      <PhaseDetailModal
        phase={selectedPhase}
        onClose={() => setSelectedId(null)}
      />
    </div>
  )
}

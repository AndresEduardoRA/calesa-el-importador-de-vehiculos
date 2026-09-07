import { PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { LogisticaSubNav } from '@/features/logistica/components'
import {
  StalledCard,
  PhaseCountCard,
  PhaseDurationCard,
  DocumentCoverageCard,
  DeadlinesCard,
  ThroughputCard,
} from '@/features/logistica/components/panel'
import {
  buildLogisticsFilterGroups,
  parseLogisticsFilters,
} from '@/features/logistica/lib/logistics-filters'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import { getLogisticsPhaseFolders } from '@/features/logistica/queries/logistics-folders'
import {
  getAvgDaysByPhase,
  getDocumentCoverage,
  getStalledCount,
  getThroughputByMonth,
  getUpcomingDeadlines,
} from '@/features/logistica/queries/logistics-metrics'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Salvedad que muestran las dos tarjetas que NO pueden recortarse por
 * vehículo. `logistics_state_durations` viene pre-agregada por estado y el
 * historial no proyecta embarque, aforo ni documentos: recortarlas exigiría
 * consultar `logistics_state_spans` desde la app —que la propia migración
 * prohíbe, porque devuelve el historial entero— o una vista nueva.
 *
 * Se dice en la tarjeta en vez de ocultar los controles: esconder el filtro
 * daría a entender que no aplica a nada, y sí aplica a las otras cinco.
 */
const VEHICLE_SCOPED_NOTE =
  'Esta tarjeta solo se recorta por fase: el resto de los filtros son del vehículo y este agregado no los proyecta.'

export default async function LogisticaPanelPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const filters = parseLogisticsFilters(sp)

  // El gate owner/admin lo hace `src/app/(logistica)/layout.tsx` para todo el
  // route group, y cada query lo repite por su cuenta. Acá no se chequea nada:
  // un asesor —real o simulado— nunca llega a renderizar esta página.
  const [
    filterOptions,
    stalled,
    folders,
    durations,
    coverage,
    deadlines,
    throughput,
  ] = await Promise.all([
    getLogisticsFilterOptions(),
    getStalledCount(filters, sp.q),
    getLogisticsPhaseFolders(filters, sp.q),
    getAvgDaysByPhase(),
    getDocumentCoverage(filters, sp.q),
    getUpcomingDeadlines(filters),
    getThroughputByMonth(filters),
  ])

  // `getAvgDaysByPhase()` es de F6 y no recibe filtros: devuelve las 12 fases
  // siempre. El recorte por fase se hace acá, sobre 12 filas en memoria —
  // cardinalidad fija, cuesta nada, y no hay que cambiarle la firma.
  const visibleDurations =
    filters.fases.length > 0
      ? durations.filter((d) => filters.fases.includes(d.stateId))
      : durations

  // ¿Hay algún filtro que las tarjetas agregadas no puedan honrar?
  const hasVehicleScopedFilter =
    filters.minDays != null ||
    filters.shipmentId != null ||
    filters.declarationId != null ||
    filters.aforo.length > 0 ||
    filters.pendingDocsOnly != null ||
    Boolean(sp.q)

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Logística"
        subtitle="Panel: dónde se acumula el flujo, cuánto tarda cada etapa y qué vence pronto."
      />

      <LogisticaSubNav active="panel" />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={buildLogisticsFilterGroups(filterOptions)}
      >
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <StalledCard data={stalled} />
            <div className="lg:col-span-2">
              <PhaseCountCard folders={folders} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <PhaseDurationCard
              rows={visibleDurations}
              defaultThresholdDays={stalled.defaultThresholdDays}
              {...(hasVehicleScopedFilter
                ? { filterNote: VEHICLE_SCOPED_NOTE }
                : {})}
            />
            <div className="space-y-4">
              <DeadlinesCard rows={deadlines} />
              <ThroughputCard
                points={throughput}
                {...(hasVehicleScopedFilter
                  ? { filterNote: VEHICLE_SCOPED_NOTE }
                  : {})}
              />
            </div>
          </div>

          <DocumentCoverageCard data={coverage} />
        </div>
      </FilterShell>
    </section>
  )
}

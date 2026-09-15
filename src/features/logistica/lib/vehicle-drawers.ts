import { fmtDayMonth } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import type { VehicleState } from '@/types/database'
import { computeDocumentProgress } from './document-progress'
import type { LogisticsStep } from './stepper-status'
import type { TaxDueLabel } from './tax-payment'
import type { PhaseRequirement } from './vehicle-journey'

/** Las cuatro carátulas de `1a`, en el orden fijo de la especificación. */
export type DrawerKey = 'documentos' | 'plata' | 'viaja-con' | 'bitacora'

export interface DrawerTileSummary {
  /** El número grande, visible sin abrir el cajón. */
  value: string
  /** La línea chica debajo. `''` = no hay nada que agregar (el cajón *Plata*
   *  sin permiso de margen, por ejemplo). */
  hint: string
}

/**
 * Lo mínimo de `VehicleMargin` que necesita la carátula de *Plata* — se
 * declara acá, estructural, en vez de importar el tipo de
 * `vehiculos/queries/vehicle-margin`: la dirección entre estas dos features
 * es `vehiculos → logistica`, nunca al revés (mismo criterio que
 * `PhaseRequirement` en `vehicle-journey.ts`).
 */
export interface MarginSummary {
  quotedTotalUsd: number | null
  marginUsd: number | null
}

/**
 * *Documentos* — «6 de 9» aprobados hasta la fase actual · N por revisar.
 *
 * El «N de M» sale de `computeDocumentProgress`, la MISMA función que ya
 * alimenta el header de `DocumentChecklistPanel`, la columna de la lista y
 * el tab Resumen del drawer — ninguna regla nueva. `expected === 0` es
 * "—", igual que pinta `DocumentsProgressMeter` en su variante compacta:
 * una fase sin nada esperado no es un cero, es "nada que medir".
 */
export function documentsTileSummary({
  requirementsByState,
  approvedTypeIds,
  steps,
  currentState,
  documents,
}: {
  requirementsByState: Record<string, PhaseRequirement[]>
  approvedTypeIds: Set<string>
  steps: LogisticsStep[]
  currentState: VehicleState | null
  documents: { status: string }[]
}): DrawerTileSummary {
  const currentPhase =
    steps.find((s) => s.state.id === currentState?.id)?.state ?? null
  const progress = computeDocumentProgress({
    requirements: Object.entries(requirementsByState).flatMap(
      ([stateId, reqs]) =>
        reqs.map((r) => ({
          state_id: stateId,
          document_type_id: r.documentTypeId,
        })),
    ),
    approvedTypeIds,
    stateSortOrder: new Map(steps.map((s) => [s.state.id, s.state.sort_order])),
    currentSortOrder: currentPhase?.sort_order ?? null,
  })

  const pendingReviewCount = documents.filter(
    (d) => d.status === 'uploaded',
  ).length

  return {
    value:
      progress.expected === 0
        ? '—'
        : `${progress.approved} de ${progress.expected}`,
    hint: `${pendingReviewCount} por revisar`,
  }
}

/**
 * *Plata* — gastado de presupuestado · margen.
 *
 * `margin: null` cubre DOS casos que se pintan igual a propósito: sin
 * `logistics.margin.read` (RLS/permiso) y con permiso pero sin cotización
 * activa (nada que presupuestar todavía). En los dos, la carátula muestra
 * solo lo gastado — nunca "$0" de margen, que leería como "no ganamos nada"
 * en vez de "no sé".
 */
export function plataTileSummary({
  expensesTotalUsd,
  margin,
}: {
  expensesTotalUsd: number
  margin: MarginSummary | null
}): DrawerTileSummary {
  const value =
    margin?.quotedTotalUsd != null
      ? `${fmtUsd(expensesTotalUsd)} de ${fmtUsd(margin.quotedTotalUsd)}`
      : fmtUsd(expensesTotalUsd)

  return {
    value,
    hint: margin?.marginUsd != null ? `margen ${fmtUsd(margin.marginUsd)}` : '',
  }
}

/**
 * *Viaja con* — embarque activo y DUI, con el plazo de tributos.
 *
 * `customsTaxDue` llega ya redactado por `taxDueLabel()` — mismo texto que
 * la columna de `/logistica/declaraciones`, así que esta carátula no puede
 * contar distinto.
 */
export function viajaConTileSummary({
  activeShipment,
  activeCustomsDeclaration,
  customsTaxDue,
}: {
  activeShipment: { reference: string | null } | null
  activeCustomsDeclaration: { duiNumber: string | null } | null
  customsTaxDue: TaxDueLabel | null
}): DrawerTileSummary {
  const value = activeShipment
    ? (activeShipment.reference ?? 'Sin referencia')
    : 'Sin embarque asignado'

  const duiPart = activeCustomsDeclaration
    ? (activeCustomsDeclaration.duiNumber ?? 'sin número de DUI')
    : 'sin declaración asignada'

  return {
    value,
    hint: customsTaxDue ? `${duiPart} · ${customsTaxDue.text}` : duiPart,
  }
}

/**
 * *Bitácora* — pasos del recorrido, días acumulados, fecha del último.
 *
 * `history` ya viene `changed_at desc` (mismo orden que pide
 * `getVehicleLogisticsPageData`), así que el primero es el último
 * movimiento — no hay que volver a ordenar acá.
 */
export function bitacoraTileSummary({
  history,
  elapsedDays,
}: {
  history: { changed_at: string }[]
  elapsedDays: number | null
}): DrawerTileSummary {
  const lastAt = history[0]?.changed_at ?? null

  const parts = [
    elapsedDays != null ? `${elapsedDays} d de recorrido` : null,
    lastAt ? `último el ${fmtDayMonth(lastAt)}` : null,
  ].filter((p): p is string => p != null)

  return {
    value: `${history.length} paso${history.length === 1 ? '' : 's'}`,
    hint: parts.length > 0 ? parts.join(' · ') : 'Sin movimientos registrados',
  }
}

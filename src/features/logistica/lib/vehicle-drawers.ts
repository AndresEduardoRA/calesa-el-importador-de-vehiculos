import { fmtDayMonth } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import type { VehicleState } from '@/types/database'
import { expiredDocumentTypeCount } from './document-expiry'
import { computeDocumentProgress } from './document-progress'
import type { LogisticsStep } from './stepper-status'
import type { PhaseRequirement } from './vehicle-journey'

/** Las cuatro carátulas de `1a`, en el orden fijo de la especificación. */
export type DrawerKey = 'documentos' | 'plata' | 'relaciones' | 'bitacora'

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
 * *Documentos* — «6 de 9» aprobados hasta la fase actual · N por revisar · N vencidos.
 *
 * El «N de M» sale de `computeDocumentProgress`, la MISMA función que ya
 * alimenta el header de `DocumentChecklistPanel`, la columna de la lista y
 * el tab Resumen del drawer — ninguna regla nueva. `expected === 0` es
 * "—", igual que pinta `DocumentsProgressMeter` en su variante compacta:
 * una fase sin nada esperado no es un cero, es "nada que medir".
 *
 * Paso 4 de «chapería, llegadas y vencimientos»: suma «· 1 vencido» cuando hay tipos cuyos
 * aprobados vencieron sin un reemplazo vigente (`expiredDocumentTypeCount`). Sin vencidos, la
 * carátula queda como era. `approvedCounts` ya llega sin los vencidos (`approvedDocumentCounts`).
 */
export function documentsTileSummary({
  requirementsByState,
  approvedCounts,
  steps,
  currentState,
  documents,
}: {
  requirementsByState: Record<string, PhaseRequirement[]>
  /** Aprobados y vivos por tipo (`approvedDocumentCounts`), no presencia. */
  approvedCounts: Map<string, number>
  steps: LogisticsStep[]
  currentState: VehicleState | null
  documents: {
    status: string
    document_type_id: string
    expires_on: string | null
  }[]
}): DrawerTileSummary {
  const currentPhase =
    steps.find((s) => s.state.id === currentState?.id)?.state ?? null
  const progress = computeDocumentProgress({
    requirements: Object.entries(requirementsByState).flatMap(
      ([stateId, reqs]) =>
        reqs.map((r) => ({
          state_id: stateId,
          document_type_id: r.documentTypeId,
          min_files: r.minFiles,
        })),
    ),
    approvedTypeIds: approvedCounts,
    stateSortOrder: new Map(steps.map((s) => [s.state.id, s.state.sort_order])),
    currentSortOrder: currentPhase?.sort_order ?? null,
  })

  const pendingReviewCount = documents.filter(
    (d) => d.status === 'uploaded',
  ).length
  const expiredCount = expiredDocumentTypeCount(documents)

  return {
    value:
      progress.expected === 0
        ? '—'
        : `${progress.approved} de ${progress.expected}`,
    hint:
      expiredCount > 0
        ? `${pendingReviewCount} por revisar · ${expiredCount} vencido${expiredCount === 1 ? '' : 's'}`
        : `${pendingReviewCount} por revisar`,
  }
}

/**
 * *Plata* — gastado de presupuestado · margen · chapería.
 *
 * `margin: null` cubre DOS casos que se pintan igual a propósito: sin
 * `logistics.margin.read` (RLS/permiso) y con permiso pero sin cotización
 * activa (nada que presupuestar todavía). En los dos, la carátula muestra
 * solo lo gastado — nunca "$0" de margen, que leería como "no ganamos nada"
 * en vez de "no sé".
 *
 * `bodyworkHint` («Chapería 30 %», de `plataBodyworkHint`) llega sólo con
 * presupuesto de chapería y a quien lee los pagos; si no, `null` y la carátula
 * queda como era. Sin umbral todavía (paso 3): no dice «de 50 %».
 */
export function plataTileSummary({
  expensesTotalUsd,
  margin,
  bodyworkHint = null,
}: {
  expensesTotalUsd: number
  margin: MarginSummary | null
  bodyworkHint?: string | null
}): DrawerTileSummary {
  const value =
    margin?.quotedTotalUsd != null
      ? `${fmtUsd(expensesTotalUsd)} de ${fmtUsd(margin.quotedTotalUsd)}`
      : fmtUsd(expensesTotalUsd)

  return {
    value,
    hint: [
      margin?.marginUsd != null ? `margen ${fmtUsd(margin.marginUsd)}` : null,
      bodyworkHint,
    ]
      .filter((p): p is string => p != null)
      .join(' · '),
  }
}

/**
 * *Relaciones* — acceso a la ficha comercial, cliente y cotizaciones. El
 * embarque y la declaración no van en este cajón: tienen su tarjeta propia,
 * `BelongsToCard` («Pertenece a»).
 */
export function relationsTileSummary(): DrawerTileSummary {
  return {
    value: 'Ficha comercial',
    hint: 'Cliente y cotizaciones',
  }
}

/**
 * *Bitácora* — pasos del recorrido, días acumulados, fecha del último y, desde S2, cuántas
 * notas hay en el bloc (sueltas y de cambio de fase: `countTimelineNotes`).
 *
 * `history` ya viene `changed_at desc` (mismo orden que pide
 * `getVehicleLogisticsPageData`), así que el primero es el último
 * movimiento — no hay que volver a ordenar acá. `notesCount` es opcional: sin él
 * (una pantalla que no monta el bloc) la carátula queda como era.
 */
export function bitacoraTileSummary({
  history,
  elapsedDays,
  notesCount,
}: {
  history: { changed_at: string }[]
  elapsedDays: number | null
  notesCount?: number
}): DrawerTileSummary {
  const lastAt = history[0]?.changed_at ?? null

  const parts = [
    elapsedDays != null ? `${elapsedDays} d de recorrido` : null,
    lastAt ? `último el ${fmtDayMonth(lastAt)}` : null,
    notesCount != null
      ? `${notesCount} nota${notesCount === 1 ? '' : 's'}`
      : null,
  ].filter((p): p is string => p != null)

  return {
    value: `${history.length} paso${history.length === 1 ? '' : 's'}`,
    // Un vehículo sin pasos ni notas no muestra «0 notas»: lo que dice es que no hay nada.
    hint:
      parts.length > 0 && !(history.length === 0 && !notesCount)
        ? parts.join(' · ')
        : 'Sin movimientos registrados',
  }
}

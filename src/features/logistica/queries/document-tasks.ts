import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { logisticsRelationFor } from '../lib/vehicle-scope'
import {
  assignDocumentTaskBucket,
  buildDocumentTaskGroups,
  emptyDocumentTaskCounts,
  shortAttribution,
  type DocumentTaskBucket,
  type DocumentTaskRowFacts,
  type DocumentTasksView,
} from '../lib/document-task-buckets'

/**
 * Filas que se piden por combinación de hechos. 4 combinaciones alcanzables
 * (`falta-y-bloquea`, `por-revisar`, `rechazados`, `falta-no-bloqueante`) × 20
 * son 80 filas en el peor caso — muy por debajo del `db-max-rows` de
 * PostgREST. El silencioso también se pide: no se dibuja, pero entra igual al
 * cálculo de `nonBlockingResting` del estado vacío.
 */
export const DOCUMENT_TASK_ROW_LIMIT = 20

/** Filas visibles antes de la fila de desborde, igual que la Bandeja. */
export const DOCUMENT_TASK_ROWS_SHOWN = 5

export interface DocumentTaskCounts {
  counts: Record<DocumentTaskBucket, number>
  /** Los tres grupos visibles: el badge de la sidebar. */
  total: number
}

/**
 * Los conteos de Archivos por tareas, sobre TODO el alcance del usuario.
 *
 * **Por qué un RPC y no un `.in()`.** «Falta y bloquea» exige cruzar cada
 * vehículo de la cadena con los requisitos bloqueantes de su fase destino.
 * Resolverlo en TypeScript sería `.in('vehicle_id', <todo el alcance>)`: el
 * mismo `414` de §E.5 que G4 y G6 ya cerraron. Un `.rpc()` viaja por POST con
 * los argumentos en el body ⇒ request de tamaño constante y conteo exacto a
 * cualquier N.
 *
 * **El alcance del asesor no se filtra acá.** El RPC es `SECURITY INVOKER`
 * sobre `logistics_chain_scope()`, la misma función que recorta La cadena y la
 * Bandeja: no hay una segunda definición de «quién ve qué».
 *
 * **El RPC devuelve hechos, no grupos.** El reparto lo hace
 * `assignDocumentTaskBucket()`, la misma función que clasifica las filas
 * visibles.
 *
 * `cache()` porque el layout de `(logistica)` pide el badge en cada página de
 * la sección. Mismo criterio que `getDailyInboxCounts`.
 */
export const getDocumentTaskCounts = cache(
  async (): Promise<DocumentTaskCounts | null> => {
    const supabase = await createClient()
    const profile = await requireProfile()
    const scoped =
      logisticsRelationFor(profile.role) === 'logistics_vehicles_scoped'

    const { data, error } = await supabase.rpc(
      'logistics_document_task_summary',
      { p_scoped: scoped },
    )

    // `null`, no un objeto en cero: el badge distingue «no hay nada
    // pendiente» de «no se pudo contar».
    if (error) {
      return null
    }

    const counts = emptyDocumentTaskCounts()
    for (const row of data ?? []) {
      const bucket = assignDocumentTaskBucket({
        docStatus: row.doc_status as 'uploaded' | 'rejected' | null,
        isBlockingRequirement: row.is_blocking ?? false,
      })
      counts[bucket] += row.item_count ?? 0
    }

    return {
      counts,
      total:
        counts['falta-y-bloquea'] + counts['por-revisar'] + counts.rechazados,
    }
  },
)

export interface DocumentTasksData extends DocumentTasksView {
  /** `true` si el resumen falló: el subtítulo lo dice en vez de mentir un cero. */
  countsFailed: boolean
}

/**
 * La pantalla entera: los tres grupos con sus filas y su total, más el
 * conteo silencioso que completa la partición.
 *
 * Las filas salen del segundo RPC, que trae las `DOCUMENT_TASK_ROW_LIMIT` más
 * antiguas de cada combinación de hechos — no de cada grupo, porque el grupo
 * lo decide TypeScript.
 */
export async function getDocumentTasks(): Promise<DocumentTasksData> {
  const supabase = await createClient()
  const profile = await requireProfile()
  const scoped =
    logisticsRelationFor(profile.role) === 'logistics_vehicles_scoped'

  const [counts, { data, error }] = await Promise.all([
    getDocumentTaskCounts(),
    supabase.rpc('logistics_document_task_rows', {
      p_scoped: scoped,
      p_limit: DOCUMENT_TASK_ROW_LIMIT,
    }),
  ])

  const uploaderIds = [
    ...new Set(
      (error ? [] : (data ?? []))
        .map((row) => row.uploaded_by as string | null)
        .filter((id): id is string => id != null),
    ),
  ]

  const uploaderNames = new Map<string, string | null>()
  if (uploaderIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', uploaderIds)
    for (const p of profiles ?? []) {
      uploaderNames.set(p.id, shortAttribution(p.full_name))
    }
  }

  const rows: DocumentTaskRowFacts[] = (error ? [] : (data ?? [])).map(
    (row) => ({
      docStatus: row.doc_status as 'uploaded' | 'rejected' | null,
      isBlockingRequirement: row.is_blocking ?? false,
      vehicleId: row.vehicle_id,
      vehicleLot: row.vehicle_lot,
      vehicleName: row.vehicle_name,
      currentStateName: row.current_state_name,
      currentStateColor: (row.current_state_color as string | null) ?? null,
      documentTypeName: row.document_type_name,
      targetStateName: (row.target_state_name as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
      uploadedBy: (row.uploaded_by as string | null) ?? null,
      uploadedByName: row.uploaded_by
        ? (uploaderNames.get(row.uploaded_by) ?? null)
        : null,
      referenceAt: row.reference_at,
    }),
  )

  const view = buildDocumentTaskGroups({
    rows,
    counts: counts?.counts ?? emptyDocumentTaskCounts(),
  })

  return {
    ...view,
    countsFailed: counts == null,
  }
}

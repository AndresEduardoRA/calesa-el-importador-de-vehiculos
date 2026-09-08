import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { boliviaToday } from '@/lib/dates'
import { requireProfile } from '@/features/auth/lib/auth'
import {
  getAdvisorVehicleScope,
  logisticsRelationFor,
} from '../lib/vehicle-scope'
import { getEtaWarnDays } from './logistics-metrics'
import {
  assignInboxBucket,
  buildInboxGroups,
  emptyInboxCounts,
  type DailyInboxView,
  type InboxBucketId,
  type InboxVehicleFacts,
} from '../lib/inbox-buckets'

/**
 * Filas que se piden por combinación de hechos. La pantalla dibuja 5 por grupo
 * y despliega el resto sin volver al servidor, así que 20 cubre el desborde de
 * cualquier grupo sin acercarse al `db-max-rows` de PostgREST: 16 combinaciones
 * alcanzables × 20 = 320 filas en el peor caso.
 */
export const INBOX_ROW_LIMIT = 20

/** Filas visibles antes de la fila de desborde. */
export const INBOX_ROWS_SHOWN = 5

export interface DailyInboxCounts {
  counts: Record<InboxBucketId, number>
  /** Los cuatro grupos visibles: el subtítulo y el badge de la sidebar. */
  visibleTotal: number
  /** Todo el alcance de la cadena. */
  scopeTotal: number
}

/**
 * Los conteos de la Bandeja, sobre TODO el alcance del usuario.
 *
 * **Por qué un RPC y no un `.in()`.** «Bloqueado» exige mirar los documentos de
 * cada vehículo de la cadena. Resolverlo en TypeScript sería
 * `.in('vehicle_id', <todo el alcance>)`: el mismo `414` de §E.5 que G4 cerró
 * (techo de ~8 KiB en la línea de request, 208 uuids pasan y 209 no). Un
 * `.rpc()` viaja por POST con los argumentos en el body ⇒ request de tamaño
 * constante y conteo exacto a cualquier N. §E.5 lo pide con nombre y apellido:
 * `getDailyInbox` **no** debe copiar el patrón de `getAdminOperations`
 * (200 ids × cinco `.in()`, 92 % del techo).
 *
 * **El alcance del asesor no se filtra acá.** Las tres funciones del RPC son
 * `SECURITY INVOKER` sobre `logistics_vehicles(_scoped)`: el recorte lo aplica
 * la MISMA definición que recorta las filas de La cadena. Lo único que decide
 * TypeScript es cuál de las dos, y lo decide contra el rol **real** —nunca la
 * perspectiva simulada—, igual que `getAdvisorVehicleScope`. Esta query no se
 * suma a los archivos que §E.3 marca por cablear `logistics_vehicles`.
 *
 * **El RPC devuelve hechos, no grupos.** El reparto lo hace
 * `assignInboxBucket()`, la misma función que clasifica las filas visibles, así
 * que la píldora de un grupo y las filas que muestra no pueden discrepar de
 * criterio.
 *
 * `cache()` porque el layout de `(logistica)` pide el badge en **cada** página
 * de la sección y la Bandeja lo pide otra vez para su subtítulo: sin esto, el
 * agregado se pagaría dos veces por request. Mismo criterio que
 * `getLogisticsNavBadges`.
 */
export const getDailyInboxCounts = cache(
  async (): Promise<DailyInboxCounts | null> => {
    const supabase = await createClient()
    const profile = await requireProfile()
    const scoped =
      logisticsRelationFor(profile.role) === 'logistics_vehicles_scoped'

    const { data, error } = await supabase.rpc('logistics_inbox_summary', {
      p_scoped: scoped,
      p_today: boliviaToday(),
      p_eta_warn_days: await getEtaWarnDays(),
    })

    // `null`, no un objeto en cero: el badge distingue «no hay nada que hacer»
    // de «no se pudo contar», y un cero inventado dice lo primero.
    if (error) {
      return null
    }

    const counts = emptyInboxCounts()
    for (const row of data ?? []) {
      const bucket = assignInboxBucket({
        inChain: row.in_chain,
        hasNextPhase: row.has_next,
        isBlocked: row.is_blocked,
        customsOverdue: row.customs_overdue,
        shipmentPending: row.shipment_pending,
      })
      counts[bucket] += row.vehicle_count ?? 0
    }

    const visibleTotal =
      counts.bloqueado +
      counts['vencido-aduana'] +
      counts['embarque-por-cerrar'] +
      counts['listo-para-avanzar']

    return {
      counts,
      visibleTotal,
      scopeTotal:
        visibleTotal + counts['fuera-de-la-cadena'] + counts['sin-pendientes'],
    }
  },
)

export interface DailyInboxData extends DailyInboxView {
  /**
   * `false` solo si el usuario no tiene acceso a NINGÚN vehículo, nunca —
   * distinto de «no hay nada en la bandeja hoy». Son dos vacíos con dos
   * respuestas distintas (§E.3), y la Bandeja hereda la distinción de la lista.
   */
  hasAnyAccessibleVehicle: boolean
  /** `true` si el resumen falló: el subtítulo lo dice en vez de mentir un cero. */
  countsFailed: boolean
}

/**
 * La pantalla entera: los cuatro grupos con sus filas y su total, más los dos
 * conteos silenciosos que cierran la partición.
 *
 * Las filas salen del segundo RPC, que trae las `INBOX_ROW_LIMIT` más antiguas
 * de **cada combinación de hechos** — no de cada grupo, porque el grupo lo
 * decide TypeScript. Alcanza igual: el bucket es función de esos cinco
 * booleanos, así que el top-N de un grupo está contenido en la unión de los
 * top-N de sus combinaciones, y las dos puntas ordenan por lo mismo
 * (antigüedad en la fase, desempatada por id).
 */
export async function getDailyInbox(): Promise<DailyInboxData> {
  const supabase = await createClient()
  const profile = await requireProfile()
  const scoped =
    logisticsRelationFor(profile.role) === 'logistics_vehicles_scoped'
  const today = boliviaToday()

  const [summary, scope, etaWarnDays] = await Promise.all([
    getDailyInboxCounts(),
    getAdvisorVehicleScope(supabase, profile.role),
    getEtaWarnDays(),
  ])

  const { data, error } = await supabase.rpc('logistics_inbox_rows', {
    p_scoped: scoped,
    p_today: today,
    p_eta_warn_days: etaWarnDays,
    p_limit: INBOX_ROW_LIMIT,
  })

  const rows: InboxVehicleFacts[] = (error ? [] : (data ?? [])).map((row) => ({
    inChain: row.in_chain,
    hasNextPhase: row.has_next,
    isBlocked: row.is_blocked,
    customsOverdue: row.customs_overdue,
    shipmentPending: row.shipment_pending,
    missingBlockingDocs: row.missing_blocking_docs ?? [],
    vehicleId: row.vehicle_id,
    lot: row.lot,
    name: row.name,
    stateName: row.state_name,
    // Los tipos generados dicen `string` porque PostgreSQL no marca nullable
    // las columnas de un `RETURNS TABLE`; varias de estas sí llegan en null.
    stateColor: (row.state_color as string | null) ?? null,
    stateEnteredAt: row.state_entered_at,
    nextStateId: (row.next_state_id as string | null) ?? null,
    nextStateName: (row.next_state_name as string | null) ?? null,
    customsDeclarationId: (row.customs_declaration_id as string | null) ?? null,
    customsDuiNumber: (row.customs_dui_number as string | null) ?? null,
    customsTaxDueDate: (row.customs_tax_due_date as string | null) ?? null,
    shipmentId: (row.shipment_id as string | null) ?? null,
    shipmentReference: (row.shipment_reference as string | null) ?? null,
    shipmentEta: (row.shipment_eta as string | null) ?? null,
  }))

  const view = buildInboxGroups({
    rows,
    counts: summary?.counts ?? emptyInboxCounts(),
    today,
  })

  return {
    ...view,
    hasAnyAccessibleVehicle: scope.hasAnyAccessibleVehicle,
    countsFailed: summary == null,
  }
}

import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { boliviaToday } from '@/lib/dates'
import { getChainSummary } from './chain-summary'
import { getDailyInboxCounts } from './daily-inbox'
import type { LogisticsFilters } from '../lib/logistics-filters'

/** Sin ningún filtro: el badge cuenta la sección entera, no lo que el usuario
 *  esté mirando. */
const NO_FILTERS: LogisticsFilters = {
  fases: [],
  minDays: null,
  shipmentId: null,
  declarationId: null,
  aforo: [],
  pendingDocsOnly: null,
}

export interface LogisticsNavBadges {
  /** Los cuatro grupos visibles de la Bandeja del día, sumados. */
  inbox: number | null
  /** Vehículos en la cadena de importación. */
  chain: number | null
  /** Embarques visibles. */
  shipments: number | null
  /** Declaraciones con el plazo de tributos vencido. */
  overdueDeclarations: number | null
}

/**
 * Los números de la sidebar de logística.
 *
 * **Ninguno se filtra en TypeScript, y no es por comodidad.** El conteo de la
 * cadena sale de `logistics_chain_summary()`, que es `SECURITY INVOKER` sobre
 * `logistics_vehicles(_scoped)`; los otros dos son `count: 'exact', head: true`
 * sobre tablas cuya RLS ya recorta por `can_access_vehicle_logistics()`
 * (squash, `shipments: leer` y `customs_declarations: leer`). Un asesor ve sus
 * números sin que acá haya una sola línea que lo decida — que es lo mismo que
 * hace el resto del módulo, y la única forma de que el badge no contradiga a la
 * pantalla que abre.
 *
 * Ninguno manda una lista de ids: dos son `head: true` (no traen filas) y el
 * tercero viaja por POST. Ver §E.5.
 *
 * `cache()` porque el layout de `(logistica)` corre en **cada** página de la
 * sección: sin esto, entrar a `/logistica/cadena` pagaría el agregado dos
 * veces. Mismo criterio que `getEffectivePermissions()`.
 *
 * **El badge de la Bandeja es la partición, no una cuenta suelta.** Sale de
 * `getDailyInboxCounts()` y es la suma de sus cuatro grupos visibles, así que
 * es literalmente el mismo número que el subtítulo de la pantalla que abre —
 * no puede desincronizarse porque no hay una segunda cuenta. Los dos grupos
 * silenciosos de la partición (fase jubilada, y sin nada pendiente) quedan
 * fuera del badge a propósito: no esperan nada de nadie.
 *
 * **Un badge del prototipo sigue faltando a propósito, con `null` y no con
 * `0`:** el `14` de Archivos es «falta y bloquea», que hoy no existe
 * (`logistics-files.ts` explica por qué no hay conteo por tipo de documento).
 * Un cero inventado se lee como «no hay nada que hacer», que es justo lo
 * contrario de lo que ese badge quiere decir — y por eso `inbox` también es
 * `null`, y no `0`, cuando el agregado falla.
 */
export const getLogisticsNavBadges = cache(
  async (): Promise<LogisticsNavBadges> => {
    const supabase = await createClient()

    const [inbox, summary, shipments, overdue] = await Promise.all([
      getDailyInboxCounts(),
      getChainSummary(NO_FILTERS),
      supabase.from('shipments').select('id', { count: 'exact', head: true }),
      // "Vencida" es puramente por fecha: `customs_declarations` no tiene
      // columna de pagado, así que el número no se limpia al pagar. Es la
      // misma semántica que ya muestra `CustomsCard`; G8 la vuelve derivable
      // de `vehicle_expenses` (Decisión 6).
      supabase
        .from('customs_declarations')
        .select('id', { count: 'exact', head: true })
        .not('tax_due_date', 'is', null)
        .lt('tax_due_date', boliviaToday()),
    ])

    return {
      inbox: inbox?.visibleTotal ?? null,
      chain: summary.reduce((n, row) => n + row.vehicleCount, 0),
      shipments: shipments.error ? null : (shipments.count ?? 0),
      overdueDeclarations: overdue.error ? null : (overdue.count ?? 0),
    }
  },
)

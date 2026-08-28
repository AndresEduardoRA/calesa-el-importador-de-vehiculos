import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import { boliviaToday, parseDateOnly, serializeDateOnly } from '@/lib/dates'
import { AFORO_NONE, type LogisticsFilters } from '../lib/logistics-filters'
import { getBoardPhaseStates } from './board-states'
import type { VehicleState } from '@/types/database'

/**
 * Duración por etapa logística — métrica #3 del panel (§2.2.2 del rediseño).
 *
 * Lee `logistics_state_durations` (migración `20260822140000`), que ya viene
 * agregada por estado: una fila por fase, cardinalidad fija. El historial de
 * `vehicle_state_history` **nunca cruza a TypeScript** — emparejar cada
 * tránsito con el siguiente (`LEAD` particionado por vehículo) obligaría a
 * traerlo entero, que es el error que corrigió la vista `logistics_vehicles`.
 */

export interface PhaseDurationRow {
  stateId: string
  stateName: string
  sortOrder: number
  color: string
  /** Umbral propio del estado. `null` = usar `logistics_stale_days_default`. */
  staleAfterDays: number | null
  /** Estadías terminadas — el denominador de los estadísticos de abajo. */
  closedSpans: number
  /** Vehículos actualmente en la etapa. No entran en los promedios. */
  openSpans: number
  /** Días. `null` cuando todavía no hay ninguna estadía cerrada. */
  avgDays: number | null
  medianDays: number | null
  p90Days: number | null
  maxDays: number | null
}

/**
 * Promedio (y mediana/p90/máximo) de días por fase logística, en el orden de
 * la cadena.
 *
 * **Solo estadías cerradas.** Incluir las abiertas sesgaría el número hacia
 * abajo: un vehículo que lleva 2 días en una etapa cuyo promedio real es 20 no
 * dice que la etapa dure 2 días, dice que la observación está censurada. Las
 * abiertas se devuelven aparte en `openSpans`, y "cuántos están trabados" ya lo
 * resuelve `logistics_vehicles.state_entered_at` sin BD nueva.
 *
 * **Gate owner/admin**, espejo de `src/app/(logistica)/layout.tsx`: mismo
 * `getPerspective()` (rol simulado, no el real) para que un owner mirando como
 * asesor vea lo mismo que vería el asesor — que es nada, porque el route group
 * entero le da 404. Sin recorte por asesor: el panel es agregado del módulo
 * completo o no es. `getPerspective` está bajo `React.cache()`, así que esta
 * segunda llamada por request no cuesta nada.
 */
export async function getAvgDaysByPhase(): Promise<PhaseDurationRow[]> {
  const supabase = await createClient()
  await requireProfile()
  const { role } = await getPerspective()
  if (role !== 'admin' && role !== 'owner') {
    return []
  }

  const { data } = await supabase
    .from('logistics_state_durations')
    .select(
      'state_id, state_name, sort_order, color, stale_after_days, closed_spans, open_spans, avg_days, median_days, p90_days, max_days',
    )
    .eq('is_logistics_phase', true)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })

  // La vista tipa todo como `| null` (es una vista, el generador no infiere los
  // NOT NULL de `vehicle_states`). Mismo estrechamiento que hace la lista con
  // `id`/`current_state_id` en `logistics-vehicles-list.ts`.
  return (data ?? []).flatMap((r) =>
    r.state_id != null && r.state_name != null && r.sort_order != null
      ? [
          {
            stateId: r.state_id,
            stateName: r.state_name,
            sortOrder: r.sort_order,
            color: r.color ?? '#6b7280',
            staleAfterDays: r.stale_after_days,
            closedSpans: r.closed_spans ?? 0,
            openSpans: r.open_spans ?? 0,
            avgDays: r.avg_days,
            medianDays: r.median_days,
            p90Days: r.p90_days,
            maxDays: r.max_days,
          },
        ]
      : [],
  )
}

// =============================================================================
// Las métricas del panel que NO necesitaron BD nueva (§2.2.5)
// -----------------------------------------------------------------------------
// Salen de `logistics_vehicles`, de los catálogos y de `vehicle_state_history`
// tal como ya están. `getAvgDaysByPhase` (arriba) es la única con migración
// propia, porque emparejar cada tránsito con el siguiente no se puede resolver
// desde la app sin traerse el historial entero.
//
// Todas repiten el gate owner/admin del route group. `getPerspective()` está
// bajo `React.cache()`, así que las llamadas de más por request no cuestan.
// =============================================================================

const MS_PER_DAY = 1000 * 60 * 60 * 24

/**
 * Fallback de `notify_stalled_logistics_vehicles()` cuando `app_settings` no
 * tiene valor. Mismo número que el SQL y que `STALE_DAYS_FALLBACK` de
 * `dashboard/queries/admin-operations.ts`: los tres tienen que coincidir o el
 * panel termina contradiciendo a la campanita.
 */
const STALE_DAYS_FALLBACK = 15

/**
 * Tope del universo que escanea `getDocumentCoverage`. Cota dura deliberada,
 * mismo criterio que el `VEHICLE_SCAN_LIMIT` de `admin-operations.ts`: la
 * cobertura documental es la única métrica del panel que no se puede agregar
 * en SQL sin BD nueva (cruza requisitos por etapa con documentos por vehículo),
 * así que se acota y se AVISA cuando recorta, en vez de mentir en silencio.
 */
const COVERAGE_SCAN_LIMIT = 500

/**
 * Ventana hacia atrás de los vencimientos, en días. Espeja el
 * `>= now() - interval '30 days'` de `notify_shipment_eta_due()` y
 * `notify_customs_tax_due()`: más viejo que eso ya no es "por vencer".
 */
const PAST_WINDOW_DAYS = 30

/** Meses que grafica `getThroughputByMonth`. */
const THROUGHPUT_MONTHS = 12

/** Tope de filas de historial de `getThroughputByMonth`. Ver su JSDoc. */
const THROUGHPUT_ROW_LIMIT = 5000

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/** ¿Esta perspectiva puede ver el panel? Espejo del gate del route group. */
async function canReadPanel(): Promise<boolean> {
  await requireProfile()
  const { role } = await getPerspective()
  return role === 'admin' || role === 'owner'
}

/**
 * Fases visibles del panel bajo el filtro activo. Mismo criterio que
 * `resolveBoardStates`, pero acá se necesita también el catálogo COMPLETO de
 * fases (sin recortar), porque la cobertura documental compara el `sort_order`
 * de un requisito contra el del estado actual del vehículo y eso no depende de
 * qué fases eligió mirar el usuario.
 */
async function resolvePanelStates(filters: LogisticsFilters): Promise<{
  all: VehicleState[]
  visible: VehicleState[]
}> {
  const all = await getBoardPhaseStates()
  const visible =
    filters.fases.length > 0
      ? all.filter((s) => filters.fases.includes(s.id))
      : all
  return { all, visible }
}

/** Los tres umbrales de `app_settings` que usa el panel, ya con su fallback. */
async function getPanelThresholds(supabase: SupabaseServerClient): Promise<{
  staleDefault: number
  etaWarnDays: number
  taxWarnDays: number
}> {
  const { data } = await supabase
    .from('app_settings')
    .select(
      'logistics_stale_days_default, logistics_eta_warn_days, logistics_tax_due_warn_days',
    )
    .eq('id', 1)
    .maybeSingle()
  return {
    staleDefault: data?.logistics_stale_days_default ?? STALE_DAYS_FALLBACK,
    etaWarnDays: data?.logistics_eta_warn_days ?? 3,
    taxWarnDays: data?.logistics_tax_due_warn_days ?? 3,
  }
}

/**
 * `count: 'exact', head: true` sobre `logistics_vehicles` para UNA fase bajo el
 * filtro activo, opcionalmente acotado a los que entraron al estado antes de
 * `enteredBefore` (que es lo que define "trabado").
 *
 * ⚠ **El bloque de predicados es el mismo que ya vive en
 * `logistics-vehicles-list.ts`, `operations-board.ts` y el
 * `countLogisticsVehicles` privado de `logistics-folders.ts`.** Esta es la
 * cuarta copia, y es deliberada: extraer el helper compartido tocaría
 * `logistics-folders.ts`, que esta pasada deja congelado. La deuda queda
 * anotada — cuando se extraiga, los cuatro llamadores tienen que quedar con el
 * mismo criterio o el panel deja de contar lo que cuenta la lista.
 */
async function countPanelVehicles(
  supabase: SupabaseServerClient,
  {
    stateId,
    filters,
    q,
    enteredBefore,
  }: {
    stateId: string
    filters: LogisticsFilters
    q: string | undefined
    enteredBefore?: string
  },
): Promise<number> {
  let query = supabase
    .from('logistics_vehicles')
    .select('id', { count: 'exact', head: true })
    .is('deleted_at', null)
    .eq('current_state_id', stateId)

  if (enteredBefore) {
    query = query.lte('state_entered_at', enteredBefore)
  }
  if (q) {
    const pattern = quoteFilterValue(
      `%${escapeLikePattern(normalizeSearch(q))}%`,
    )
    query = query.or(
      `name.ilike.${pattern},lot.ilike.${pattern},vin.ilike.${pattern}`,
    )
  }
  if (filters.minDays != null) {
    const cutoff = new Date(
      Date.now() - filters.minDays * MS_PER_DAY,
    ).toISOString()
    query = query.lte('state_entered_at', cutoff)
  }
  if (filters.shipmentId) {
    query = query.eq('active_shipment_id', filters.shipmentId)
  }
  if (filters.declarationId) {
    query = query.eq('active_declaration_id', filters.declarationId)
  }
  if (filters.aforo.length > 0) {
    const colors = filters.aforo.filter((a) => a !== AFORO_NONE)
    const wantsNone = filters.aforo.includes(AFORO_NONE)
    if (colors.length > 0 && wantsNone) {
      query = query.or(
        `active_declaration_aforo.in.(${colors.join(',')}),active_declaration_aforo.is.null`,
      )
    } else if (colors.length > 0) {
      query = query.in('active_declaration_aforo', colors)
    } else {
      query = query.is('active_declaration_aforo', null)
    }
  }
  if (filters.pendingDocsOnly === true) {
    query = query.gt('pending_docs_count', 0)
  } else if (filters.pendingDocsOnly === false) {
    query = query.eq('pending_docs_count', 0)
  }

  const { count } = await query
  return count ?? 0
}

// -----------------------------------------------------------------------------
// Métrica #1 — Vehículos trabados
// -----------------------------------------------------------------------------

export interface StalledPhaseRow {
  stateId: string
  stateName: string
  color: string
  count: number
  /** Días a partir de los cuales esta fase se considera trabada. */
  thresholdDays: number
  /** `true` = el umbral NO es propio de la fase, viene del valor por defecto. */
  usesDefaultThreshold: boolean
  /** `true` = `stale_after_days = 0`, la fase se excluyó a propósito. */
  optedOut: boolean
}

export interface StalledData {
  total: number
  byPhase: StalledPhaseRow[]
  /** `app_settings.logistics_stale_days_default`. */
  defaultThresholdDays: number
  /** `true` = NINGUNA fase define umbral propio. Hoy es el caso: las 12 lo
   *  tienen en NULL, así que la UI tiene que decir "valor por defecto" y no
   *  "umbral de la fase". */
  allUseDefault: boolean
}

/**
 * Vehículos cuya permanencia en el estado ACTUAL superó el umbral de ese
 * estado (§2.2.2, métrica #1). Es *el* número del módulo: un gráfico lo
 * diluiría, así que va como cifra hero.
 *
 * El umbral es `vehicle_states.stale_after_days`, y cuando es NULL cae a
 * `app_settings.logistics_stale_days_default` — que hoy es el caso de las 12
 * fases. Por eso cada fila dice si su umbral es propio o heredado: la UI no
 * puede presentar un default como si fuera una decisión por fase.
 * `stale_after_days = 0` es opt-out explícito, igual que en `admin-operations.ts`.
 *
 * Un `count` exacto por fase, sin traer ninguna fila. **No se deriva de un
 * escaneo acotado a propósito**: es la cifra que encabeza el panel y tiene que
 * ser exacta aunque haya 10.000 vehículos.
 */
export async function getStalledCount(
  filters: LogisticsFilters,
  q?: string,
): Promise<StalledData> {
  const empty: StalledData = {
    total: 0,
    byPhase: [],
    defaultThresholdDays: STALE_DAYS_FALLBACK,
    allUseDefault: true,
  }
  if (!(await canReadPanel())) {
    return empty
  }

  const supabase = await createClient()
  const [{ visible }, thresholds] = await Promise.all([
    resolvePanelStates(filters),
    getPanelThresholds(supabase),
  ])
  if (visible.length === 0) {
    return { ...empty, defaultThresholdDays: thresholds.staleDefault }
  }

  const counts = await Promise.all(
    visible.map((state) => {
      const threshold = state.stale_after_days ?? thresholds.staleDefault
      if (threshold <= 0) {
        return Promise.resolve(0)
      }
      return countPanelVehicles(supabase, {
        stateId: state.id,
        filters,
        q,
        enteredBefore: new Date(
          Date.now() - threshold * MS_PER_DAY,
        ).toISOString(),
      })
    }),
  )

  const byPhase: StalledPhaseRow[] = visible.map((state, i) => {
    const own = state.stale_after_days
    const threshold = own ?? thresholds.staleDefault
    return {
      stateId: state.id,
      stateName: state.name,
      color: state.color,
      count: counts[i] ?? 0,
      thresholdDays: threshold,
      usesDefaultThreshold: own == null,
      optedOut: own === 0,
    }
  })

  return {
    total: byPhase.reduce((acc, r) => acc + r.count, 0),
    byPhase,
    defaultThresholdDays: thresholds.staleDefault,
    allUseDefault: byPhase.every((r) => r.usesDefaultThreshold),
  }
}

// -----------------------------------------------------------------------------
// Métrica #5 — Cobertura documental por etapa
// -----------------------------------------------------------------------------

export interface DocumentCoverageRow {
  stateId: string
  stateName: string
  color: string
  /** Requisitos de esta etapa ya aprobados, sumando todos los vehículos. */
  approved: number
  /** Requisitos esperados: `nº de requisitos × nº de vehículos en o pasada la etapa`. */
  expected: number
  /** Cuántos vehículos entran en el denominador de esta etapa. */
  vehicles: number
}

export interface DocumentCoverageData {
  rows: DocumentCoverageRow[]
  /** `true` = había más vehículos que `COVERAGE_SCAN_LIMIT`; la cifra es parcial. */
  scanTruncated: boolean
  /**
   * `true` = el filtro no dejó ningún vehículo en pie. Es distinto de "estas
   * etapas no piden documentos", y la UI tiene que decir cuál de las dos es:
   * si no, un filtro demasiado angosto se lee como un catálogo vacío.
   */
  noVehiclesInScope: boolean
}

/**
 * Aprobados vs. esperados de documentación, agregado por etapa (§2.2.2,
 * métrica #5). Una razón contra un límite → meter, no torta.
 *
 * **Qué cuenta como "esperado"**: la regla vive en `computeDocumentProgress`
 * (`lib/document-progress.ts`) — un requisito de la etapa S cuenta para el
 * vehículo V si `S.sort_order <= sort_order del estado actual de V`, y un tipo
 * cuenta como aprobado si existe algún documento aprobado de ese tipo. Acá no
 * se puede llamar a la función porque el agregado es por etapa y no por
 * vehículo, pero el predicado es el mismo y se mueve con ella: si cambia allá,
 * cambia acá. Incluye los requisitos NO bloqueantes: lo esperado es el
 * checklist completo.
 *
 * **Por qué escanea en vez de agregar en SQL**: cruzar requisitos por etapa con
 * documentos por vehículo necesitaría una vista nueva, y esta pasada es solo
 * lectura. Se acota a `COVERAGE_SCAN_LIMIT` y se devuelve `scanTruncated` para
 * que la UI lo diga; una cifra parcial presentada como total sería peor que no
 * mostrarla.
 *
 * ⚠ El bloque de predicados de abajo es la MISMA cuarta copia que documenta
 * `countPanelVehicles`; se repite acá porque el `select` es distinto (filas, no
 * `count`). Las dos tienen que moverse juntas.
 */
export async function getDocumentCoverage(
  filters: LogisticsFilters,
  q?: string,
): Promise<DocumentCoverageData> {
  const empty: DocumentCoverageData = {
    rows: [],
    scanTruncated: false,
    noVehiclesInScope: false,
  }
  if (!(await canReadPanel())) {
    return empty
  }

  const supabase = await createClient()
  const { visible } = await resolvePanelStates(filters)
  if (visible.length === 0) {
    return empty
  }
  const sortOrderByState = new Map(visible.map((s) => [s.id, s.sort_order]))

  let vehiclesQuery = supabase
    .from('logistics_vehicles')
    .select('id, current_state_id')
    .is('deleted_at', null)
    .in(
      'current_state_id',
      visible.map((s) => s.id),
    )
    .limit(COVERAGE_SCAN_LIMIT)

  if (q) {
    const pattern = quoteFilterValue(
      `%${escapeLikePattern(normalizeSearch(q))}%`,
    )
    vehiclesQuery = vehiclesQuery.or(
      `name.ilike.${pattern},lot.ilike.${pattern},vin.ilike.${pattern}`,
    )
  }
  if (filters.minDays != null) {
    const cutoff = new Date(
      Date.now() - filters.minDays * MS_PER_DAY,
    ).toISOString()
    vehiclesQuery = vehiclesQuery.lte('state_entered_at', cutoff)
  }
  if (filters.shipmentId) {
    vehiclesQuery = vehiclesQuery.eq('active_shipment_id', filters.shipmentId)
  }
  if (filters.declarationId) {
    vehiclesQuery = vehiclesQuery.eq(
      'active_declaration_id',
      filters.declarationId,
    )
  }
  if (filters.aforo.length > 0) {
    const colors = filters.aforo.filter((a) => a !== AFORO_NONE)
    const wantsNone = filters.aforo.includes(AFORO_NONE)
    if (colors.length > 0 && wantsNone) {
      vehiclesQuery = vehiclesQuery.or(
        `active_declaration_aforo.in.(${colors.join(',')}),active_declaration_aforo.is.null`,
      )
    } else if (colors.length > 0) {
      vehiclesQuery = vehiclesQuery.in('active_declaration_aforo', colors)
    } else {
      vehiclesQuery = vehiclesQuery.is('active_declaration_aforo', null)
    }
  }
  if (filters.pendingDocsOnly === true) {
    vehiclesQuery = vehiclesQuery.gt('pending_docs_count', 0)
  } else if (filters.pendingDocsOnly === false) {
    vehiclesQuery = vehiclesQuery.eq('pending_docs_count', 0)
  }

  const [{ data: vehiclesRaw }, { data: requirementsRaw }] = await Promise.all([
    vehiclesQuery,
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, document_type_id'),
  ])

  const vehicles = (vehiclesRaw ?? []).flatMap((v) =>
    v.id != null && v.current_state_id != null
      ? [{ id: v.id, sortOrder: sortOrderByState.get(v.current_state_id) }]
      : [],
  )
  const requirements = requirementsRaw ?? []
  if (vehicles.length === 0 || requirements.length === 0) {
    return {
      rows: [],
      scanTruncated: false,
      noVehiclesInScope: vehicles.length === 0,
    }
  }

  const { data: approvedRaw } = await supabase
    .from('vehicle_documents')
    .select('vehicle_id, document_type_id')
    .eq('status', 'approved')
    .is('deleted_at', null)
    .in(
      'vehicle_id',
      vehicles.map((v) => v.id),
    )
  const approvedKeys = new Set(
    (approvedRaw ?? []).map((d) => `${d.vehicle_id}:${d.document_type_id}`),
  )

  const totals = new Map<string, { approved: number; expected: number }>()
  const vehiclesPerState = new Map<string, number>()

  for (const state of visible) {
    const reqs = requirements.filter((r) => r.state_id === state.id)
    if (reqs.length === 0) {
      continue
    }
    // Vehículos que ya pasaron (o están en) esta etapa: los únicos a los que se
    // les puede exigir su documentación.
    const reached = vehicles.filter(
      (v) => v.sortOrder != null && v.sortOrder >= state.sort_order,
    )
    vehiclesPerState.set(state.id, reached.length)

    let approved = 0
    for (const req of reqs) {
      for (const v of reached) {
        if (approvedKeys.has(`${v.id}:${req.document_type_id}`)) {
          approved += 1
        }
      }
    }
    totals.set(state.id, { approved, expected: reqs.length * reached.length })
  }

  const rows: DocumentCoverageRow[] = visible.flatMap((state) => {
    const t = totals.get(state.id)
    return t
      ? [
          {
            stateId: state.id,
            stateName: state.name,
            color: state.color,
            approved: t.approved,
            expected: t.expected,
            vehicles: vehiclesPerState.get(state.id) ?? 0,
          },
        ]
      : []
  })

  return {
    rows,
    scanTruncated: vehicles.length >= COVERAGE_SCAN_LIMIT,
    noVehiclesInScope: false,
  }
}

// -----------------------------------------------------------------------------
// Métrica #6 — Vencimientos próximos
// -----------------------------------------------------------------------------

export interface DeadlineRow {
  id: string
  kind: 'eta' | 'tax_due'
  /** Referencia del embarque o número de DUI. */
  label: string
  /** ISO (`eta` es timestamptz; `tax_due_date` es date). */
  date: string
  /** Negativo = ya vencido. */
  daysLeft: number
  /** Ruta que abre el drawer que ya existe para esa entidad. */
  href: string
}

/**
 * Embarques con ETA y declaraciones con vencimiento de tributos dentro de su
 * ventana de aviso (§2.2.2, métrica #6). **Tabla, no gráfico**: son más de
 * siete clases con significado, y sobre todo es accionable — cada fila abre el
 * drawer que ya existe (`?open=<id>`), así que es navegación, no mutación.
 *
 * Las ventanas salen de `app_settings` (`logistics_eta_warn_days`,
 * `logistics_tax_due_warn_days`), las mismas que usan las funciones de pg_cron
 * que emiten las notificaciones equivalentes. Si el panel y la campanita usaran
 * ventanas distintas, una de las dos estaría mintiendo.
 *
 * Del filtro solo puede honrar `embarque` y `declaración`: los vencimientos son
 * de la ENTIDAD, no del vehículo, así que aforo, antigüedad y documentos no
 * tienen dónde aplicarse. La tarjeta lo dice.
 */
export async function getUpcomingDeadlines(
  filters: LogisticsFilters,
): Promise<DeadlineRow[]> {
  if (!(await canReadPanel())) {
    return []
  }

  const supabase = await createClient()
  const { etaWarnDays, taxWarnDays } = await getPanelThresholds(supabase)

  const now = Date.now()
  const etaFrom = new Date(now - PAST_WINDOW_DAYS * MS_PER_DAY).toISOString()
  const etaTo = new Date(now + etaWarnDays * MS_PER_DAY).toISOString()

  const today = boliviaToday()
  const shiftDays = (dateOnly: string, days: number): string => {
    const d = parseDateOnly(dateOnly)
    if (!d) {
      return dateOnly
    }
    d.setDate(d.getDate() + days)
    return serializeDateOnly(d)
  }
  const taxFrom = shiftDays(today, -PAST_WINDOW_DAYS)
  const taxTo = shiftDays(today, taxWarnDays)

  let shipmentsQuery = supabase
    .from('shipments')
    .select('id, reference, eta')
    .not('eta', 'is', null)
    .is('arrived_at', null)
    .gte('eta', etaFrom)
    .lte('eta', etaTo)
  if (filters.shipmentId) {
    shipmentsQuery = shipmentsQuery.eq('id', filters.shipmentId)
  }

  let customsQuery = supabase
    .from('customs_declarations')
    .select('id, dui_number, tax_due_date')
    .not('tax_due_date', 'is', null)
    .gte('tax_due_date', taxFrom)
    .lte('tax_due_date', taxTo)
  if (filters.declarationId) {
    customsQuery = customsQuery.eq('id', filters.declarationId)
  }

  const [{ data: shipments }, { data: customs }] = await Promise.all([
    shipmentsQuery,
    customsQuery,
  ])

  const daysLeft = (iso: string): number =>
    Math.round((new Date(iso).getTime() - now) / MS_PER_DAY)

  const rows: DeadlineRow[] = [
    ...(shipments ?? []).flatMap((s) =>
      s.eta
        ? [
            {
              id: s.id,
              kind: 'eta' as const,
              label: s.reference ?? 'Sin referencia',
              date: s.eta,
              daysLeft: daysLeft(s.eta),
              href: `/logistica/embarques?open=${s.id}`,
            },
          ]
        : [],
    ),
    ...(customs ?? []).flatMap((c) =>
      c.tax_due_date
        ? [
            {
              id: c.id,
              kind: 'tax_due' as const,
              label: c.dui_number ?? 'Sin número de DUI',
              date: c.tax_due_date,
              daysLeft: daysLeft(c.tax_due_date),
              href: `/logistica/nacionalizacion?open=${c.id}`,
            },
          ]
        : [],
    ),
  ]

  return rows.sort((a, b) => a.date.localeCompare(b.date))
}

// -----------------------------------------------------------------------------
// Métrica #7 — Avances en la cadena, por mes
// -----------------------------------------------------------------------------

export interface ThroughputPoint {
  /** `YYYY-MM`, para ordenar y para la clave de React. */
  month: string
  /** Etiqueta corta del eje X («ene 26»). */
  label: string
  count: number
}

/**
 * Tránsitos que ENTRARON a una fase logística, por mes, en los últimos 12
 * meses (§2.2.2, métrica #7: tendencia → línea, una sola serie).
 *
 * **Por qué "avances en la cadena" y no "entradas a En patio"**, que es lo que
 * proponía el rediseño: no hay ningún marcador canónico de "el patio" en
 * `vehicle_states` — el nombre es editable desde configuración y el `id` es un
 * UUID de seed, así que cualquiera de los dos como constante se rompe en
 * silencio el día que alguien renombre o reordene el catálogo. Contar entradas
 * a CUALQUIER fase de la cadena sí está definido por datos
 * (`isBoardPhaseState`), honra el filtro de fase sin inventar nada, y responde
 * la misma pregunta operativa: cuánto se movió el flujo cada mes.
 *
 * Trae filas crudas de `vehicle_state_history` y agrega en TypeScript, cosa
 * que el resto del panel evita. Se justifica porque el universo está acotado
 * por los dos lados —solo `to_state_id` de fases logísticas y solo 12 meses— y
 * porque agregarlo en SQL exigiría una vista nueva. El `.limit()` es la red:
 * si algún día se alcanza, la escalera siguiente es agregar en SQL, no subir
 * el tope.
 *
 * Del filtro solo honra `fase`. Los demás son predicados sobre el VEHÍCULO y
 * el historial no los proyecta; la tarjeta lo dice.
 */
export async function getThroughputByMonth(
  filters: LogisticsFilters,
): Promise<ThroughputPoint[]> {
  if (!(await canReadPanel())) {
    return []
  }

  const supabase = await createClient()
  const { visible } = await resolvePanelStates(filters)
  if (visible.length === 0) {
    return []
  }

  // Buckets vacíos primero: el eje tiene que medir 12 meses aunque no haya
  // ningún dato, o su largo cambiaría según los datos.
  const now = new Date()
  const monthLabel = new Intl.DateTimeFormat('es-BO', {
    month: 'short',
    year: '2-digit',
  })
  const buckets = new Map<string, ThroughputPoint>()
  for (let i = THROUGHPUT_MONTHS - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    buckets.set(month, { month, label: monthLabel.format(d), count: 0 })
  }

  const from = new Date(
    now.getFullYear(),
    now.getMonth() - (THROUGHPUT_MONTHS - 1),
    1,
  ).toISOString()

  const { data } = await supabase
    .from('vehicle_state_history')
    .select('changed_at')
    .in(
      'to_state_id',
      visible.map((s) => s.id),
    )
    .gte('changed_at', from)
    .order('changed_at', { ascending: true })
    .limit(THROUGHPUT_ROW_LIMIT)

  for (const row of data ?? []) {
    const d = new Date(row.changed_at)
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const bucket = buckets.get(month)
    if (bucket) {
      bucket.count += 1
    }
  }

  return [...buckets.values()]
}

/**
 * Esquema del filtro compartido por La cadena, Medición y las carpetas de
 * archivos. Un solo filtro, una sola URL: las tres pantallas leen los mismos
 * params y los respetan de la misma forma
 * (`queries/logistics-vehicles-list.ts` es el motor de todas).
 *
 * Los nombres de param son los de la URL — `LOGISTICS_FILTER_PARAMS` es la
 * única fuente de verdad, igual que `VEHICLE_FILTER_PARAMS` en `vehiculos`.
 */

import {
  parseBoolParam,
  parseList,
  parseNumberParam,
  type FilterSearchParams,
} from '@/lib/filter-params'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  FilterGroupDef,
  FilterSortConfig,
} from '@/components/ui/filters/types'
import type { VehicleState } from '@/types/database'
import { cleanReference } from './shipment-groups'

export const LOGISTICS_FILTER_PARAMS = {
  search: 'q',
  fase: 'fase',
  dias: 'dias',
  embarque: 'embarque',
  declaracion: 'declaracion',
  aforo: 'aforo',
  docs: 'docs',
  sort: 'orden',
} as const

/**
 * Params que el explorador de carpetas (Fase 5) codifica en la RUTA, no en la
 * URL de filtro: `vista` (raíz), `por` (nivel 2) y `page` (paginación). Se
 * excluyen al construir un link a otro nivel/carpeta para no arrastrar un
 * estado que ya no aplica — ver `buildLogisticsQueryString`.
 */
const ROUTE_ENCODED_PARAMS = ['vista', 'por', 'page'] as const

/** Sentinel de `aforo` para "sin declaración aduanera activa" — no es un
 *  valor de `customs_declarations.aforo_channel`, así que no puede
 *  confundirse con uno real. */
export const AFORO_NONE = 'none'

/** Sentinels de `embarque`/`declaracion` para "sin embarque" / "sin
 *  declaración activa": los emitía el explorador de carpetas que G11 retiró y
 *  siguen valiendo en la URL (la RPC de La cadena los entiende igual). El panel
 *  no los ofrece como opción: «Sin declaración» vive en el filtro de aforo.
 *  Ninguna referencia de embarque razonable ni ningún `customs_declarations.id`
 *  (uuid) puede colisionar con este valor. */
export const EMBARQUE_NONE = 'none'
export const DECLARACION_NONE = 'none'

/** Filtros ya normalizados desde la URL (sin `q` ni `orden`: esos los lee
 *  cada query directamente de `searchParams`, igual que en `vehicles-list.ts`). */
export interface LogisticsFilters {
  /** ids de `vehicle_states` (fase logística). Vacío = todas las fases del
   *  tablero. En el explorador de carpetas (Fase 5), los niveles 2 y 3
   *  fuerzan esto a un único id vía la ruta, no vía este param. */
  fases: string[]
  /** Bucket de "días en la fase actual" (7 / 15 / 30). */
  minDays: number | null
  /** La REFERENCIA del embarque (`vehicle_transport.booking_reference`, la
   *  clave del grupo de `/logistica/embarques`), o `EMBARQUE_NONE`. Se compara
   *  sin distinguir mayúsculas ni espacios, como el grupo. Una URL vieja trae
   *  acá el id (uuid) de un embarque de la entidad congelada: este parseo es
   *  puro y lo deja tal cual —`isLegacyShipmentId` lo reconoce— y lo traduce
   *  `resolveLogisticsFilters()` en el servidor. */
  shipmentRef: string | null
  /** id de `customs_declarations`, o `DECLARACION_NONE`. */
  declarationId: string | null
  /** `'green' | 'yellow' | 'red' | AFORO_NONE`. */
  aforo: string[]
  pendingDocsOnly: boolean | null
}

export function parseLogisticsFilters(
  sp: FilterSearchParams,
): LogisticsFilters {
  const P = LOGISTICS_FILTER_PARAMS
  return {
    fases: parseList(sp[P.fase]),
    minDays: parseNumberParam(sp[P.dias]),
    shipmentRef: cleanReference(sp[P.embarque]),
    declarationId: sp[P.declaracion] || null,
    aforo: parseList(sp[P.aforo]),
    pendingDocsOnly: parseBoolParam(sp[P.docs]),
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * ¿Este valor de `?embarque=` parece el id de un embarque de la entidad
 * congelada (`shipments`) y no una referencia? Antes de que el embarque fuera
 * una vista sobre `vehicle_transport` el param llevaba ese uuid, y quedan
 * marcadores, enlaces y recuerdos de filtro (`useFilterMemory`) con él.
 *
 * Es solo la forma: que además exista y se pueda ver lo decide
 * `resolveLegacyShipmentParam()` (servidor). Una referencia real con forma de
 * uuid no existe en la práctica (son BL o booking de naviera).
 */
export function isLegacyShipmentId(value: string | null | undefined): boolean {
  return value != null && UUID_RE.test(value.trim())
}

/**
 * La referencia con la que se filtra de verdad, dado el valor de la URL y lo
 * que dio la tabla congelada para él (`legacyReference`, `null` si el id no
 * existe, no tiene referencia o no se ve):
 *
 *  · una referencia (o `EMBARQUE_NONE`) → tal cual;
 *  · un id viejo → su referencia, o `null` (se IGNORA el filtro) si no hay;
 *  · nada → `null`.
 *
 * Ignorar y no filtrar «por un uuid» es a propósito: ningún vehículo tiene un
 * uuid como referencia, así que filtrar por él dejaría la pantalla vacía sin
 * explicar por qué.
 */
export function resolveShipmentRef(
  param: string | null,
  legacyReference: string | null,
): string | null {
  if (param == null) {
    return null
  }
  if (!isLegacyShipmentId(param)) {
    return param
  }
  return legacyReference
}

/**
 * El patrón de `ILIKE` que iguala UNA referencia sin distinguir mayúsculas: los
 * comodines (`% _ * \`) del valor van escapados, así que `ILIKE` se comporta
 * como una igualdad. Es el espejo de `lower(lv.shipment_reference) =
 * lower(btrim(p_shipment_id))` de `logistics_chain_scope()`; la vista ya
 * entrega `shipment_reference` recortada, así que sólo se recorta el valor.
 */
export function shipmentRefPattern(reference: string): string {
  return escapeLikePattern(reference.trim())
}

/**
 * Query string del filtro activo para un link a OTRO nivel/carpeta del
 * explorador (breadcrumb, tarjetas de `FolderGrid`, "Ver todos" del
 * tablero): conserva `q`/`dias`/`embarque`/`declaracion`/`aforo`/`docs`/`orden`
 * — el filtro compartido — y descarta lo que la ruta destino ya codifica por
 * su cuenta (`fase`, `page`, `por`, `vista`, y cualquier override que pase
 * `overrides`). Devuelve con o sin `?` según haya params (nunca `?` solo).
 */
export function buildLogisticsQueryString(
  sp: FilterSearchParams,
  overrides?: Record<string, string | null>,
): string {
  const params = new URLSearchParams()
  const routeParams: readonly string[] = [
    ...ROUTE_ENCODED_PARAMS,
    LOGISTICS_FILTER_PARAMS.fase,
  ]
  for (const [key, value] of Object.entries(sp)) {
    if (value && !routeParams.includes(key)) {
      params.set(key, value)
    }
  }
  for (const [key, value] of Object.entries(overrides ?? {})) {
    if (value) {
      params.set(key, value)
    } else {
      params.delete(key)
    }
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export const LOGISTICS_SORT: FilterSortConfig = {
  param: LOGISTICS_FILTER_PARAMS.sort,
  label: 'Ordenar por',
  options: [
    { value: 'dias', label: 'Días en la fase (más antiguo primero)' },
    { value: 'lote', label: 'Lote' },
    { value: 'nombre', label: 'Nombre' },
  ],
}

/** El catálogo de embarques que ofrece el filtro «Embarque»: una opción por
 *  referencia (la clave del grupo de `/logistica/embarques`). */
export interface ShipmentFilterOption {
  reference: string
}

/** Una declaración activa que ofrece el filtro «Declaración». */
export interface DeclarationFilterOption {
  id: string
  duiNumber: string | null
}

/**
 * Panel de filtros de La cadena, Medición y las carpetas de archivos. `phases`
 * sale de `getBoardPhaseStates()` (las 12 fases de la cadena); `shipments` y
 * `declarations`, de `getLogisticsFilterOptions()`.
 *
 * Los grupos, en orden: fase, antigüedad, embarque, nacionalización
 * (declaración + canal de aforo) y documentos. «Embarque» y «Declaración» se
 * omiten si no hay nada que elegir —un radio sin opciones no sirve—; el canal
 * de aforo no depende de ningún catálogo y va siempre.
 *
 * `groupings: false` omite embarque y nacionalización (declaración + canal de aforo): lo usa
 * Medición, que «por ahora» (decisión del dueño del 2026-10-05, ver `docs/DECISIONES.md`) no
 * proyecta embarques ni declaraciones. Los parámetros de URL siguen aplicándose ahí.
 *
 * G11 le sacó las opciones `hideFaseGroup`/`hideEmbarqueGroup`: existían porque
 * el explorador de carpetas fijaba fase y embarque por RUTA y mostrar esos
 * grupos ahí era un control que no hacía nada. Esas tres rutas se retiraron y
 * ninguna pantalla viva fija un filtro por ruta, así que los grupos van
 * siempre que tengan opciones.
 */
export function buildLogisticsFilterGroups(options: {
  phases: VehicleState[]
  shipments?: readonly ShipmentFilterOption[]
  declarations?: readonly DeclarationFilterOption[]
  /** `false` omite embarque y nacionalización. Por defecto `true`. */
  groupings?: boolean
}): FilterGroupDef[] {
  const P = LOGISTICS_FILTER_PARAMS
  const withGroupings = options.groupings ?? true
  const shipments = withGroupings ? (options.shipments ?? []) : []
  const declarations = withGroupings ? (options.declarations ?? []) : []

  const groups: FilterGroupDef[] = [
    {
      id: 'fase',
      label: 'Fase',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi' as const,
          label: 'Fase',
          param: P.fase,
          options: options.phases.map((s) => ({
            value: s.id,
            label: s.name,
            color: s.color,
          })),
          collapseAfter: 8,
        },
      ],
    },
    {
      id: 'antiguedad',
      label: 'Antigüedad en el estado',
      fields: [
        {
          kind: 'single',
          label: 'Antigüedad en el estado',
          param: P.dias,
          options: [
            { value: '7', label: '7+ días' },
            { value: '15', label: '15+ días' },
            { value: '30', label: '30+ días' },
          ],
        },
      ],
    },
  ]

  if (shipments.length > 0) {
    groups.push({
      id: 'embarque',
      label: 'Embarque',
      fields: [
        {
          kind: 'single',
          label: 'Embarque',
          param: P.embarque,
          options: shipments.map((s) => ({
            value: s.reference,
            label: s.reference,
          })),
        },
      ],
    })
  }

  if (withGroupings) {
    groups.push({
      id: 'aduana',
      label: 'Nacionalización',
      fields: [
        ...(declarations.length > 0
          ? [
              {
                kind: 'single' as const,
                label: 'Declaración',
                param: P.declaracion,
                options: declarations.map((d) => ({
                  value: d.id,
                  label: d.duiNumber?.trim() || 'Sin número de DUI',
                })),
              },
            ]
          : []),
        {
          kind: 'multi' as const,
          label: 'Canal de aforo',
          param: P.aforo,
          options: [
            { value: 'green', label: 'Verde' },
            { value: 'yellow', label: 'Amarillo' },
            { value: 'red', label: 'Rojo' },
            { value: AFORO_NONE, label: 'Sin declaración' },
          ],
        },
      ],
    })
  }

  groups.push({
    id: 'documentos',
    label: 'Documentos',
    fields: [
      {
        kind: 'bool',
        label: 'Documentos por revisar',
        param: P.docs,
        trueLabel: 'Con pendientes',
        falseLabel: 'Sin pendientes',
      },
    ],
  })

  return groups
}

/**
 * Fases visibles: si `fases` (del filtro) trae valores, solo esas; si no,
 * todas las del tablero. Misma regla en tres lugares (tablero, lista, y ahora
 * el explorador de carpetas) — extraída acá al aparecer el tercer
 * consumidor, sin cambiar el criterio.
 */
export function resolveBoardStates(
  allBoardStates: VehicleState[],
  fases: string[],
): VehicleState[] {
  return fases.length > 0
    ? allBoardStates.filter((s) => fases.includes(s.id))
    : allBoardStates
}

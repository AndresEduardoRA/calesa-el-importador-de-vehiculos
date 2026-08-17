/**
 * Esquema del filtro compartido entre la lista y el tablero de `/logistica`.
 * Un solo filtro, una sola URL: ambas vistas leen los mismos params y los
 * respetan de la misma forma (`queries/logistics-vehicles-list.ts` y
 * `queries/operations-board.ts`).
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
import type {
  FilterGroupDef,
  FilterSortConfig,
} from '@/components/ui/filters/types'
import type { VehicleState } from '@/types/database'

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

/** Sentinels de `embarque`/`declaracion` para "sin embarque activo" / "sin
 *  declaración activa" — los buckets de `getLogisticsGroupFolders`
 *  (Fase 5) enlazan acá cuando no hay un id real que poner en la ruta. Ningún
 *  `shipments.id`/`customs_declarations.id` (uuid) puede colisionar con
 *  este valor. */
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
  shipmentId: string | null
  /** id de `customs_declarations`. Análogo a `shipmentId`: el nivel 3 del
   *  explorador ("hoja" de una DUI) lo fuerza vía ruta. */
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
    shipmentId: sp[P.embarque] || null,
    declarationId: sp[P.declaracion] || null,
    aforo: parseList(sp[P.aforo]),
    pendingDocsOnly: parseBoolParam(sp[P.docs]),
  }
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

/**
 * Panel de filtros de `/logistica`. `phases` sale de `getBoardPhaseStates()`
 * (mismo catálogo que las columnas del tablero); `shipments`, de un listado
 * liviano de embarques — ambos los trae la página con
 * `getLogisticsFilterOptions()`.
 */
export function buildLogisticsFilterGroups(
  options: {
    phases: VehicleState[]
    shipments: { id: string; reference: string | null }[]
  },
  /** El explorador de carpetas (Fase 5) fija la fase —y, en la hoja de un
   *  embarque, también el embarque— por RUTA: mostrar esos grupos ahí sería
   *  un control redundante que además no hace nada (la página fuerza el
   *  valor de la ruta por encima de lo que el filtro diga). `hideFaseGroup`
   *  se usa en los niveles 2 y 3; `hideEmbarqueGroup`, solo en la hoja
   *  `/logistica/fase/{stateId}/embarque/{shipmentId}`. */
  {
    hideFaseGroup = false,
    hideEmbarqueGroup = false,
  }: { hideFaseGroup?: boolean; hideEmbarqueGroup?: boolean } = {},
): FilterGroupDef[] {
  const P = LOGISTICS_FILTER_PARAMS

  const groups: FilterGroupDef[] = [
    ...(hideFaseGroup
      ? []
      : [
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
        ]),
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

  if (!hideEmbarqueGroup && options.shipments.length > 0) {
    groups.push({
      id: 'embarque',
      label: 'Embarque',
      fields: [
        {
          kind: 'single',
          label: 'Embarque',
          param: P.embarque,
          options: options.shipments.map((s) => ({
            value: s.id,
            label: s.reference ?? 'Sin referencia',
          })),
        },
      ],
    })
  }

  groups.push(
    {
      id: 'aduana',
      label: 'Nacionalización',
      fields: [
        {
          kind: 'multi',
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
    },
    {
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
    },
  )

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

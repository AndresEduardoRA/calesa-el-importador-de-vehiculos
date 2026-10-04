/**
 * Los filtros de `/repuestos` («Pedidos»), en un solo lugar: los nombres de param
 * de la URL, cómo se leen, el esquema del panel y las condiciones que se le
 * aplican a la base. Puro, sin I/O ni React: lo usan la query (servidor), el
 * panel (cliente) y los tests.
 *
 * **La URL es la única fuente de verdad** (nuqs + `FilterShell`): un filtro
 * sobrevive al refresco, al back/forward y al enlace compartido. Por eso todo
 * valor que llega de ahí se valida antes de tocar una query: un uuid que no lo
 * es, una fecha mal escrita o un texto con comodines no llegan al filtro tal
 * cual.
 *
 * Cliente y VIN son las dos «macros» del Excel (filtrar la hoja por uno o por
 * el otro). Son filtros de **texto** y no listas: con cientos de clientes y de
 * VIN, una lista de checkboxes no se puede recorrer.
 */

import { parseList, type FilterSearchParams } from '@/lib/filter-params'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type {
  FilterGroupDef,
  FilterOptionItem,
} from '@/components/ui/filters/types'

/** Proyectos (vehículos) por página: una página nunca parte un vehículo. */
export const PEDIDOS_PAGE_SIZE = 25

export const PEDIDOS_FILTER_PARAMS = {
  search: 'q',
  cliente: 'cliente',
  vin: 'vin',
  fase: 'fase',
  taller: 'taller',
  proveedor: 'proveedor',
  transportista: 'transportista',
  via: 'via',
  contenedor: 'contenedor',
  pedidoDesde: 'pedido_desde',
  pedidoHasta: 'pedido_hasta',
  salidaDesde: 'salida_desde',
  salidaHasta: 'salida_hasta',
  etaDesde: 'llegada_desde',
  etaHasta: 'llegada_hasta',
  tallerDesde: 'taller_desde',
  tallerHasta: 'taller_hasta',
  /** `1` = mostrar también los proyectos cerrados (por defecto se ocultan). */
  cerrados: 'cerrados',
  /** `1` = mostrar también los repuestos en stock (por defecto salen de la hoja, B8). */
  stock: 'stock',
} as const

/** Todos los params que gobierna la pantalla (para «quitar filtros»). */
export const PEDIDOS_MANAGED_PARAMS: readonly string[] = [
  ...Object.values(PEDIDOS_FILTER_PARAMS),
  'page',
]

/** Un filtro de fecha: `desde`/`hasta` como `YYYY-MM-DD` (columnas `date`). */
export interface DateRange {
  from: string | null
  to: string | null
}

export interface PedidosFilters {
  /** Texto del buscador: descripción, tracking u orden de origen. */
  q: string | null
  cliente: string | null
  vin: string | null
  fases: string[]
  talleres: string[]
  proveedores: string[]
  transportistas: string[]
  vias: string[]
  contenedor: string | null
  pedido: DateRange
  salida: DateRange
  eta: DateRange
  llegadaTaller: DateRange
  /**
   * Los proyectos **cerrados** (archivados, `closed_at`) se ocultan por defecto:
   * son trabajo que ya se dejó de llevar. Con `?cerrados=1` vuelven a la hoja.
   * Es un filtro del proyecto, no del repuesto: no cuenta como `hasItemFilters`.
   */
  incluirCerrados: boolean
  /**
   * Los repuestos **en stock** (sobrantes, `surplus_at`, B8) salen de la hoja por
   * defecto: ya no son parte del trabajo de su proyecto. Con `?stock=1` vuelven,
   * con su marca. Es un filtro del repuesto, pero **no** cuenta como `hasItemFilters`:
   * un proyecto cuyos repuestos están todos en stock sigue apareciendo (con su
   * cuenta de stock), igual que uno sin repuestos todavía.
   */
  incluirStock: boolean
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TEXT = 100

/** Sólo uuids: un valor de otra forma no entra a un `in (...)`. */
function parseUuidList(value: string | undefined): string[] {
  return parseList(value).filter((v) => UUID_RE.test(v))
}

/** Texto recortado y acotado, o `null` si queda vacío. */
function parseText(value: string | undefined): string | null {
  const trimmed = (value ?? '').trim().slice(0, MAX_TEXT)
  return trimmed || null
}

/** `YYYY-MM-DD` válido (existe en el calendario), o `null`. */
export function parseDateValue(value: string | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }
  const [y, m, d] = value.split('-').map(Number) as [number, number, number]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
    ? value
    : null
}

function parseRange(from?: string, to?: string): DateRange {
  return { from: parseDateValue(from), to: parseDateValue(to) }
}

export function parsePedidosFilters(sp: FilterSearchParams): PedidosFilters {
  const P = PEDIDOS_FILTER_PARAMS
  return {
    q: parseText(sp[P.search]),
    cliente: parseText(sp[P.cliente]),
    vin: parseText(sp[P.vin]),
    fases: parseUuidList(sp[P.fase]),
    talleres: parseUuidList(sp[P.taller]),
    proveedores: parseUuidList(sp[P.proveedor]),
    transportistas: parseUuidList(sp[P.transportista]),
    vias: parseUuidList(sp[P.via]),
    contenedor: parseText(sp[P.contenedor]),
    pedido: parseRange(sp[P.pedidoDesde], sp[P.pedidoHasta]),
    salida: parseRange(sp[P.salidaDesde], sp[P.salidaHasta]),
    eta: parseRange(sp[P.etaDesde], sp[P.etaHasta]),
    llegadaTaller: parseRange(sp[P.tallerDesde], sp[P.tallerHasta]),
    incluirCerrados: sp[P.cerrados] === '1',
    incluirStock: sp[P.stock] === '1',
  }
}

/** `%texto%` con los comodines del usuario escapados (patrón de `ILIKE`). */
export function containsPattern(text: string): string {
  return `%${escapeLikePattern(text)}%`
}

/**
 * Una condición sobre una columna de `part_items`, en la forma que entiende
 * `.filter(columna, operador, valor)` de PostgREST. La misma lista se aplica a
 * las dos consultas de la hoja —la de proyectos (con el prefijo `part_items.`)
 * y la de ítems— para que el conteo y las filas nunca discrepen.
 */
export interface ItemCondition {
  column: string
  operator: 'in' | 'ilike' | 'gte' | 'lte' | 'is'
  value: string
}

function inList(ids: string[]): string {
  return `(${ids.join(',')})`
}

/**
 * El prefijo de las condiciones que no son de una columna de `part_items` sino de su
 * transporte **efectivo** (T2, `part_item_transport`, la relación computada
 * `part_items → part_item_transport`): el contenedor, la salida y la llegada estimada
 * de un repuesto que viaja con su vehículo son los del vehículo.
 */
export const TRANSPORT_PREFIX = 'part_item_transport.'

/** ¿Alguna condición pide el transporte efectivo? Entonces la consulta lo embebe con `!inner`. */
export function needsEffectiveTransport(conditions: ItemCondition[]): boolean {
  return conditions.some((c) => c.column.startsWith(TRANSPORT_PREFIX))
}

/** Las condiciones de columna de los filtros que viven en `part_items`. */
export function buildItemConditions(f: PedidosFilters): ItemCondition[] {
  const out: ItemCondition[] = []
  const lists: [string, string[]][] = [
    ['current_state_id', f.fases],
    ['workshop_company_id', f.talleres],
    ['supplier_company_id', f.proveedores],
    ['courier_company_id', f.transportistas],
    ['transport_mode_id', f.vias],
  ]
  for (const [column, ids] of lists) {
    if (ids.length > 0) {
      out.push({ column, operator: 'in', value: inList(ids) })
    }
  }
  if (f.contenedor) {
    out.push({
      column: `${TRANSPORT_PREFIX}container_number`,
      operator: 'ilike',
      value: containsPattern(f.contenedor),
    })
  }
  const ranges: [string, DateRange][] = [
    ['ordered_at', f.pedido],
    [`${TRANSPORT_PREFIX}departed_at`, f.salida],
    [`${TRANSPORT_PREFIX}eta`, f.eta],
    ['workshop_arrived_at', f.llegadaTaller],
  ]
  for (const [column, range] of ranges) {
    if (range.from) {
      out.push({ column, operator: 'gte', value: range.from })
    }
    if (range.to) {
      out.push({ column, operator: 'lte', value: range.to })
    }
  }
  return out
}

/**
 * La condición que esconde el stock (`surplus_at is null`), o ninguna con
 * `?stock=1`. Va **aparte** de `buildItemConditions`: no hace que un proyecto
 * necesite repuestos para aparecer (`hasItemFilters`), sólo decide cuáles de los
 * repuestos que ya se están trayendo se dibujan.
 */
export function buildStockCondition(f: PedidosFilters): ItemCondition[] {
  return f.incluirStock
    ? []
    : [{ column: 'surplus_at', operator: 'is', value: 'null' }]
}

/**
 * La expresión `.or(...)` del buscador sobre `part_items` (descripción,
 * tracking, orden de origen), o `null` sin búsqueda. El patrón va entre comillas
 * para que una coma o un punto del término no se lean como sintaxis del `.or()`.
 */
export function buildItemSearchOr(f: PedidosFilters): string | null {
  if (!f.q) {
    return null
  }
  const pattern = quoteFilterValue(containsPattern(f.q))
  return [
    `description.ilike.${pattern}`,
    `tracking_number.ilike.${pattern}`,
    `origin_order.ilike.${pattern}`,
  ].join(',')
}

/** ¿Algún filtro restringe QUÉ ÍTEMS cuentan? Si sí, un proyecto sin ítems no entra. */
export function hasItemFilters(f: PedidosFilters): boolean {
  return buildItemConditions(f).length > 0 || f.q != null
}

export interface PedidosFilterOptions {
  states: FilterOptionItem[]
  workshops: FilterOptionItem[]
  suppliers: FilterOptionItem[]
  couriers: FilterOptionItem[]
  modes: FilterOptionItem[]
}

/** El esquema del panel: lo que `FilterShell` dibuja. */
export function buildPedidosFilterGroups(
  options: PedidosFilterOptions,
): FilterGroupDef[] {
  const P = PEDIDOS_FILTER_PARAMS
  return [
    {
      id: 'cliente',
      label: 'Cliente y VIN',
      defaultOpen: true,
      fields: [
        {
          kind: 'text',
          label: 'Cliente',
          param: P.cliente,
          placeholder: 'Nombre del cliente…',
        },
        {
          kind: 'text',
          label: 'VIN',
          param: P.vin,
          placeholder: 'VIN o parte…',
        },
      ],
    },
    {
      id: 'proyectos',
      label: 'Proyectos cerrados',
      fields: [
        {
          kind: 'single',
          label: 'Proyectos cerrados',
          param: P.cerrados,
          options: [{ value: '1', label: 'Incluir cerrados' }],
        },
      ],
    },
    {
      id: 'stock',
      label: 'Stock',
      fields: [
        {
          kind: 'single',
          label: 'Stock',
          param: P.stock,
          options: [{ value: '1', label: 'Incluir stock' }],
        },
      ],
    },
    {
      id: 'fase',
      label: 'Fase',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi',
          label: 'Fase',
          param: P.fase,
          options: options.states,
        },
      ],
    },
    {
      id: 'empresas',
      label: 'Taller, proveedor y transportista',
      fields: [
        {
          kind: 'multi',
          label: 'Taller',
          param: P.taller,
          options: options.workshops,
          searchable: true,
          collapseAfter: 8,
        },
        {
          kind: 'multi',
          label: 'Proveedor',
          param: P.proveedor,
          options: options.suppliers,
          searchable: true,
          collapseAfter: 8,
        },
        {
          kind: 'multi',
          label: 'Transportista',
          param: P.transportista,
          options: options.couriers,
          searchable: true,
          collapseAfter: 8,
        },
      ],
    },
    {
      id: 'via',
      label: 'Vía y contenedor',
      fields: [
        {
          kind: 'multi',
          label: 'Vía',
          param: P.via,
          options: options.modes,
        },
        {
          kind: 'text',
          label: 'Contenedor',
          param: P.contenedor,
          placeholder: 'Número de contenedor…',
        },
      ],
    },
    {
      id: 'fechas',
      label: 'Fechas',
      fields: [
        {
          kind: 'date-range',
          label: 'Pedido',
          fromParam: P.pedidoDesde,
          toParam: P.pedidoHasta,
        },
        {
          kind: 'date-range',
          label: 'Salida',
          fromParam: P.salidaDesde,
          toParam: P.salidaHasta,
        },
        {
          kind: 'date-range',
          label: 'Llegada estimada',
          fromParam: P.etaDesde,
          toParam: P.etaHasta,
        },
        {
          kind: 'date-range',
          label: 'Llegada al taller',
          fromParam: P.tallerDesde,
          toParam: P.tallerHasta,
        },
      ],
    },
  ]
}

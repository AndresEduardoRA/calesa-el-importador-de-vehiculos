/**
 * Los campos de un repuesto que se editan a mano: cuál es su columna, de qué
 * tipo y de dónde salen sus opciones. **Un solo lugar** para la hoja del
 * proyecto, el drawer y la server action que guarda (que vuelve a validar todo:
 * lo que llega del cliente no se confía).
 *
 * Quedan afuera a propósito: la fase (`current_state_id`: sólo la mueve
 * `change_part_item_state`), `project_id` y `created_by` (sin `GRANT UPDATE`),
 * y los sobrantes (`surplus_*`, B8). Ningún costo: `price` es el precio al
 * cliente (§6.2), con su moneda en `priceCurrency` (B7).
 *
 * **`FieldDef` es la forma que entienden las celdas** (`ItemFieldCell` y las
 * tres de abajo): las compras y los pagos de B7 (`lib/cost-fields.ts`) definen
 * sus propios campos con la misma forma y se editan con las mismas celdas.
 *
 * Puro y sin React.
 */

import type { PhaseLock } from '@/lib/phase-lock'
import { PART_CURRENCIES } from './money'

export type ItemFieldKind =
  'text' | 'integer' | 'money' | 'date' | 'select' | 'currency'

/** De dónde salen las opciones de un campo `select`. */
export type ItemOptionsSource =
  | 'types'
  | 'conditions'
  | 'modes'
  | 'countries'
  | 'originPorts'
  | 'destinationPorts'
  | 'supplier'
  | 'usWarehouse'
  | 'courier'
  | 'carrier'
  | 'workshop'

export type ItemFieldKey =
  | 'description'
  | 'type'
  | 'condition'
  | 'quantity'
  | 'price'
  | 'priceCurrency'
  | 'orderedAt'
  | 'supplier'
  | 'usWarehouse'
  | 'courier'
  | 'tracking'
  | 'mode'
  | 'carrier'
  | 'originPort'
  | 'destinationPort'
  | 'container'
  | 'originCountry'
  | 'departedAt'
  | 'eta'
  | 'workshop'
  | 'workshopArrivedAt'
  | 'apExpiresAt'
  | 'originOrder'
  | 'notes'

/** El valor de un campo: texto, número, fecha ISO (`YYYY-MM-DD`) o el id de la opción. */
export type ItemFieldValue = string | number | null

/**
 * Un campo editable, de la tabla que sea: lo que una celda necesita saber. No
 * conoce de qué tabla es: sólo su columna, su tipo y sus reglas.
 */
export interface FieldDef {
  key: string
  /** La columna de la tabla. */
  column: string
  label: string
  kind: ItemFieldKind
  /** De dónde salen las opciones de un `select`. */
  source?: string
  required?: boolean
  maxLength?: number
  /** Sólo `money`: tiene que ser mayor que cero (el monto de un pago). */
  positive?: boolean
}

export interface ItemFieldDef extends FieldDef {
  key: ItemFieldKey
  /** Columna de `part_items`. */
  column: string
  source?: ItemOptionsSource
}

export const ITEM_FIELDS: readonly ItemFieldDef[] = [
  {
    key: 'description',
    column: 'description',
    label: 'Repuesto',
    kind: 'text',
    required: true,
    maxLength: 300,
  },
  {
    key: 'type',
    column: 'part_type_id',
    label: 'Tipo de pieza',
    kind: 'select',
    source: 'types',
  },
  {
    key: 'condition',
    column: 'condition_id',
    label: 'Condición',
    kind: 'select',
    source: 'conditions',
  },
  {
    key: 'quantity',
    column: 'quantity',
    label: 'Cantidad',
    kind: 'integer',
    required: true,
  },
  { key: 'price', column: 'price', label: 'Precio', kind: 'money' },
  {
    key: 'priceCurrency',
    column: 'price_currency',
    label: 'Moneda',
    kind: 'currency',
    required: true,
  },
  {
    key: 'orderedAt',
    column: 'ordered_at',
    label: 'Fecha pedido',
    kind: 'date',
  },
  {
    key: 'supplier',
    column: 'supplier_company_id',
    label: 'Proveedor',
    kind: 'select',
    source: 'supplier',
  },
  {
    key: 'usWarehouse',
    column: 'us_warehouse_company_id',
    label: 'Bodega EEUU',
    kind: 'select',
    source: 'usWarehouse',
  },
  {
    key: 'courier',
    column: 'courier_company_id',
    label: 'Transportista',
    kind: 'select',
    source: 'courier',
  },
  {
    key: 'tracking',
    column: 'tracking_number',
    label: 'Tracking',
    kind: 'text',
    maxLength: 120,
  },
  {
    key: 'mode',
    column: 'transport_mode_id',
    label: 'Vía de transporte',
    kind: 'select',
    source: 'modes',
  },
  {
    key: 'carrier',
    column: 'carrier_company_id',
    label: 'Naviera',
    kind: 'select',
    source: 'carrier',
  },
  {
    key: 'originPort',
    column: 'origin_port_id',
    label: 'Puerto origen',
    kind: 'select',
    source: 'originPorts',
  },
  {
    key: 'destinationPort',
    column: 'destination_port_id',
    label: 'Puerto destino',
    kind: 'select',
    source: 'destinationPorts',
  },
  {
    key: 'container',
    column: 'container_number',
    label: 'N° contenedor',
    kind: 'text',
    maxLength: 60,
  },
  {
    key: 'originCountry',
    column: 'origin_country_id',
    label: 'País origen',
    kind: 'select',
    source: 'countries',
  },
  {
    key: 'departedAt',
    column: 'departed_at',
    label: 'Fecha salida',
    kind: 'date',
  },
  { key: 'eta', column: 'eta', label: 'Llegada estimada', kind: 'date' },
  {
    key: 'workshop',
    column: 'workshop_company_id',
    label: 'Taller destino',
    kind: 'select',
    source: 'workshop',
  },
  {
    key: 'workshopArrivedAt',
    column: 'workshop_arrived_at',
    label: 'Llegada a taller',
    kind: 'date',
  },
  {
    key: 'apExpiresAt',
    column: 'ap_expires_at',
    label: 'Vencimiento AP',
    kind: 'date',
  },
  {
    key: 'originOrder',
    column: 'origin_order',
    label: 'Orden de origen',
    kind: 'text',
    maxLength: 120,
  },
  {
    key: 'notes',
    column: 'notes',
    label: 'Observaciones',
    kind: 'text',
    maxLength: 2000,
  },
]

const BY_KEY = new Map(ITEM_FIELDS.map((f) => [f.key, f]))

export function itemField(key: string): ItemFieldDef | null {
  return BY_KEY.get(key as ItemFieldKey) ?? null
}

/** Cómo agrupa el drawer los campos (el orden es el de lectura, no el de la hoja). */
export const ITEM_FIELD_GROUPS: readonly {
  title: string
  keys: readonly ItemFieldKey[]
}[] = [
  {
    title: 'El repuesto',
    keys: [
      'description',
      'type',
      'condition',
      'quantity',
      'price',
      'priceCurrency',
    ],
  },
  {
    title: 'Pedido',
    keys: ['orderedAt', 'supplier', 'usWarehouse', 'courier', 'tracking'],
  },
  {
    title: 'Transporte',
    keys: [
      'mode',
      'carrier',
      'originPort',
      'destinationPort',
      'container',
      'originCountry',
      'departedAt',
      'eta',
    ],
  },
  {
    title: 'Destino',
    keys: ['workshop', 'workshopArrivedAt', 'apExpiresAt', 'originOrder'],
  },
  { title: 'Observaciones', keys: ['notes'] },
]

/**
 * Las seis columnas de transporte que un repuesto puede **heredar** de su vehículo
 * (docs/flujos-por-origen.md §5.4): naviera, puerto de origen, puerto de destino,
 * contenedor, salida y llegada estimada. Un repuesto que viaja con su vehículo no las
 * lleva propias —la base lo impone con un CHECK— y las muestra de sólo lectura. La
 * vía, el transportista, el tracking y la bodega siguen siendo del repuesto: el tramo
 * hasta el puerto es suyo.
 */
export const INHERITED_TRANSPORT_FIELDS = [
  'carrier',
  'originPort',
  'destinationPort',
  'container',
  'departedAt',
  'eta',
] as const satisfies readonly ItemFieldKey[]

export type InheritedTransportField =
  (typeof INHERITED_TRANSPORT_FIELDS)[number]

export function isInheritedTransportField(
  key: string,
): key is InheritedTransportField {
  return (INHERITED_TRANSPORT_FIELDS as readonly string[]).includes(key)
}

/** De dónde sale el transporte efectivo de un repuesto (`part_item_transport.source`). */
export type TransportSource = 'own' | 'usa' | 'china' | 'missing'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_QUANTITY = 100_000
/** `numeric(12,2)`: 10 dígitos enteros. */
const MAX_PRICE = 9_999_999_999.99

export type CoerceResult =
  { ok: true; value: ItemFieldValue } | { ok: false; error: string }

/** ¿`YYYY-MM-DD` es una fecha que existe en el calendario? */
export function isRealIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) {
    return false
  }
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
  )
}

/**
 * Valida y normaliza lo que llega para un campo, según su tipo. Es la misma
 * función en el cliente (para no mandar basura) y en la server action (que no
 * confía en el cliente): devuelve el valor ya listo para la columna o un mensaje
 * legible.
 */
export function coerceItemFieldValue(
  def: FieldDef,
  raw: ItemFieldValue | undefined,
): CoerceResult {
  const empty = raw == null || (typeof raw === 'string' && raw.trim() === '')

  switch (def.kind) {
    case 'text': {
      if (empty) {
        return def.required
          ? { ok: false, error: `${def.label}: no puede quedar vacío.` }
          : { ok: true, value: null }
      }
      const text = String(raw).trim()
      if (def.maxLength != null && text.length > def.maxLength) {
        return {
          ok: false,
          error: `${def.label}: máximo ${def.maxLength} caracteres.`,
        }
      }
      return { ok: true, value: text }
    }
    case 'integer': {
      const n = Number(raw)
      if (empty || !Number.isInteger(n) || n < 1 || n > MAX_QUANTITY) {
        return {
          ok: false,
          error: `${def.label}: tiene que ser un entero entre 1 y ${MAX_QUANTITY}.`,
        }
      }
      return { ok: true, value: n }
    }
    case 'money': {
      if (empty) {
        return def.required
          ? { ok: false, error: `${def.label}: no puede quedar vacío.` }
          : { ok: true, value: null }
      }
      const n = Number(raw)
      if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) {
        return {
          ok: false,
          error: `${def.label}: tiene que ser un monto de 0 en adelante.`,
        }
      }
      const rounded = Math.round(n * 100) / 100
      if (def.positive && rounded <= 0) {
        return {
          ok: false,
          error: `${def.label}: tiene que ser mayor que 0.`,
        }
      }
      return { ok: true, value: rounded }
    }
    case 'currency': {
      const code = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
      if (!(PART_CURRENCIES as readonly string[]).includes(code)) {
        return {
          ok: false,
          error: `${def.label}: elegí USD o BOB.`,
        }
      }
      return { ok: true, value: code }
    }
    case 'date': {
      if (empty) {
        return def.required
          ? { ok: false, error: `${def.label}: no puede quedar vacía.` }
          : { ok: true, value: null }
      }
      const text = String(raw).trim()
      if (!isRealIsoDate(text)) {
        return { ok: false, error: `${def.label}: la fecha no es válida.` }
      }
      return { ok: true, value: text }
    }
    case 'select': {
      if (empty) {
        return { ok: true, value: null }
      }
      const id = String(raw)
      if (!UUID_RE.test(id)) {
        return { ok: false, error: `${def.label}: la opción no es válida.` }
      }
      return { ok: true, value: id }
    }
  }
}

/**
 * La clave de requisito (`item.*`, el catálogo `PART_FLOW_FIELDS`) de cada campo del drawer que una
 * fase puede pedir. Los `project.*` no figuran: no son datos del repuesto. Un test fija que sean
 * exactamente las claves `item.*` del catálogo.
 */
export const ITEM_REQUIREMENT_KEYS: Partial<Record<ItemFieldKey, string>> = {
  supplier: 'item.supplier',
  courier: 'item.courier',
  carrier: 'item.carrier',
  workshop: 'item.workshop',
  usWarehouse: 'item.us_warehouse',
  tracking: 'item.tracking_number',
  container: 'item.container_number',
  mode: 'item.transport_mode',
  originPort: 'item.origin_port',
  destinationPort: 'item.destination_port',
  departedAt: 'item.departed_at',
  eta: 'item.eta',
  workshopArrivedAt: 'item.workshop_arrived_at',
  price: 'item.price',
}

/**
 * H2: lo que la fase ACTUAL del repuesto pide como bloqueante y no se puede vaciar mientras siga
 * en ella. Sale de los requisitos de la fase (`blockingFieldKeysByState`), no de una copia. Un
 * repuesto en stock (`surplusAt`) está fuera del flujo y no tiene fase que mantener: `null`.
 */
export function itemPhaseLock(
  item: { stateId: string; surplusAt: string | null },
  states: readonly { id: string; name: string }[],
  blockingFieldKeysByState: Readonly<Record<string, readonly string[]>>,
): PhaseLock | null {
  const phase = states.find((s) => s.id === item.stateId)
  const fieldKeys = blockingFieldKeysByState[item.stateId] ?? []
  return item.surplusAt == null && phase && fieldKeys.length > 0
    ? { phaseName: phase.name, fieldKeys }
    : null
}

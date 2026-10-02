/**
 * Los campos de un repuesto que se editan a mano: cuál es su columna, de qué
 * tipo y de dónde salen sus opciones. **Un solo lugar** para la hoja del
 * proyecto, el drawer y la server action que guarda (que vuelve a validar todo:
 * lo que llega del cliente no se confía).
 *
 * Quedan afuera a propósito: la fase (`current_state_id`: sólo la mueve
 * `change_part_item_state`), `project_id` y `created_by` (sin `GRANT UPDATE`),
 * y los sobrantes (`surplus_*`, B8). Ningún costo: `price` es el precio al
 * cliente (§6.2).
 *
 * Puro y sin React.
 */

export type ItemFieldKind = 'text' | 'integer' | 'money' | 'date' | 'select'

/** De dónde salen las opciones de un campo `select`. */
export type ItemOptionsSource =
  | 'types'
  | 'conditions'
  | 'modes'
  | 'countries'
  | 'ports'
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

export interface ItemFieldDef {
  key: ItemFieldKey
  /** Columna de `part_items`. */
  column: string
  label: string
  kind: ItemFieldKind
  source?: ItemOptionsSource
  required?: boolean
  maxLength?: number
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
    source: 'ports',
  },
  {
    key: 'destinationPort',
    column: 'destination_port_id',
    label: 'Puerto destino',
    kind: 'select',
    source: 'ports',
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
    keys: ['description', 'type', 'condition', 'quantity', 'price'],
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
  def: ItemFieldDef,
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
        return { ok: true, value: null }
      }
      const n = Number(raw)
      if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) {
        return {
          ok: false,
          error: `${def.label}: tiene que ser un monto de 0 en adelante.`,
        }
      }
      return { ok: true, value: Math.round(n * 100) / 100 }
    }
    case 'date': {
      if (empty) {
        return { ok: true, value: null }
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

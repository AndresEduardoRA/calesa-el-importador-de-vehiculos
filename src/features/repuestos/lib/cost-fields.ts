/**
 * Los campos editables de las compras y de los pagos del cliente (B7): cuál es
 * su columna, su tipo y sus reglas. **Un solo lugar** para las hojas (la del
 * proyecto y `/repuestos/compras`) y para la server action que guarda, que
 * vuelve a validar todo (lo que llega del cliente no se confía).
 *
 * Tienen la forma de `FieldDef` (`item-fields.ts`), así que se editan con las
 * mismas celdas que los repuestos. Quedan afuera a propósito `project_id`,
 * `created_by`/`updated_by` y las fechas de auditoría: sin `GRANT UPDATE`, los
 * sella la base.
 *
 * Puro y sin React.
 */

import type { FieldDef, ItemFieldValue } from './item-fields'

export type PurchaseFieldKey =
  | 'purchasedOn'
  | 'description'
  | 'supplier'
  | 'quantity'
  | 'unitCost'
  | 'total'
  | 'currency'
  | 'item'
  | 'notes'

export type PaymentFieldKey = 'paidOn' | 'amount' | 'currency' | 'notes'

export interface PurchaseFieldDef extends FieldDef {
  key: PurchaseFieldKey
  /** `supplier`: las empresas con propósito proveedor; `item`: los repuestos del proyecto. */
  source?: 'supplier' | 'item'
}

export interface PaymentFieldDef extends FieldDef {
  key: PaymentFieldKey
}

/** Las columnas de la hoja de compras, en el orden del Excel. */
export const PURCHASE_FIELDS: readonly PurchaseFieldDef[] = [
  {
    key: 'purchasedOn',
    column: 'purchased_on',
    label: 'Fecha de compra',
    kind: 'date',
    required: true,
  },
  {
    key: 'description',
    column: 'description',
    label: 'Compra',
    kind: 'text',
    required: true,
    maxLength: 300,
  },
  {
    key: 'supplier',
    column: 'supplier_company_id',
    label: 'Proveedor',
    kind: 'select',
    source: 'supplier',
  },
  {
    key: 'quantity',
    column: 'quantity',
    label: 'Cant.',
    kind: 'integer',
    required: true,
  },
  {
    key: 'unitCost',
    column: 'unit_cost',
    label: 'Costo unitario',
    kind: 'money',
  },
  { key: 'total', column: 'total', label: 'Total', kind: 'money' },
  {
    key: 'currency',
    column: 'currency',
    label: 'Moneda',
    kind: 'currency',
    required: true,
  },
  {
    key: 'item',
    column: 'item_id',
    label: 'Repuesto ligado',
    kind: 'select',
    source: 'item',
  },
  {
    key: 'notes',
    column: 'notes',
    label: 'Notas',
    kind: 'text',
    maxLength: 2000,
  },
]

/** Las columnas de la lista de pagos del cliente. */
export const PAYMENT_FIELDS: readonly PaymentFieldDef[] = [
  {
    key: 'paidOn',
    column: 'paid_on',
    label: 'Fecha de pago',
    kind: 'date',
    required: true,
  },
  {
    key: 'amount',
    column: 'amount',
    label: 'Monto',
    kind: 'money',
    required: true,
    positive: true,
  },
  {
    key: 'currency',
    column: 'currency',
    label: 'Moneda',
    kind: 'currency',
    required: true,
  },
  {
    key: 'notes',
    column: 'notes',
    label: 'Notas',
    kind: 'text',
    maxLength: 2000,
  },
]

const PURCHASE_BY_KEY = new Map(PURCHASE_FIELDS.map((f) => [f.key, f]))
const PAYMENT_BY_KEY = new Map(PAYMENT_FIELDS.map((f) => [f.key, f]))

export function purchaseField(key: string): PurchaseFieldDef | null {
  return PURCHASE_BY_KEY.get(key as PurchaseFieldKey) ?? null
}

export function paymentField(key: string): PaymentFieldDef | null {
  return PAYMENT_BY_KEY.get(key as PaymentFieldKey) ?? null
}

function asNumber(value: ItemFieldValue | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** `cantidad × costo unitario` a centavos, o `null` si falta alguno. */
export function lineTotal(
  quantity: ItemFieldValue | undefined,
  unitCost: ItemFieldValue | undefined,
): number | null {
  const q = asNumber(quantity)
  const u = asNumber(unitCost)
  if (q == null || u == null) {
    return null
  }
  return Math.round(q * u * 100) / 100
}

/**
 * Qué pasa con el total cuando se edita la **cantidad** o el **costo unitario**:
 * el total los sigue **si era el derivado** (vacío, o igual a la cantidad de
 * antes × el costo de antes). Un total que alguien tecleó a mano —lo que se
 * pagó de verdad, con envío e impuestos— no se pisa nunca.
 *
 * Devuelve el total nuevo, o `undefined` si no hay que tocarlo.
 */
export function totalAfterEdit(
  before: {
    quantity: ItemFieldValue | undefined
    unitCost: ItemFieldValue | undefined
    total: ItemFieldValue | undefined
  },
  after: {
    quantity: ItemFieldValue | undefined
    unitCost: ItemFieldValue | undefined
  },
): number | undefined {
  const next = lineTotal(after.quantity, after.unitCost)
  if (next == null) {
    return undefined
  }
  const currentTotal = asNumber(before.total)
  const wasDerived =
    currentTotal == null ||
    currentTotal === lineTotal(before.quantity, before.unitCost)
  return wasDerived ? next : undefined
}

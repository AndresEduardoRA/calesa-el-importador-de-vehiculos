import { describe, expect, it } from 'vitest'
import { coerceItemFieldValue } from './item-fields'
import {
  PAYMENT_FIELDS,
  PURCHASE_FIELDS,
  lineTotal,
  paymentField,
  purchaseField,
  totalAfterEdit,
} from './cost-fields'

describe('PURCHASE_FIELDS y PAYMENT_FIELDS', () => {
  it('cada clave y cada columna aparecen una sola vez', () => {
    for (const fields of [PURCHASE_FIELDS, PAYMENT_FIELDS]) {
      expect(new Set(fields.map((f) => f.key)).size).toBe(fields.length)
      expect(new Set(fields.map((f) => f.column)).size).toBe(fields.length)
    }
  })

  it('ningún campo escribe el proyecto ni el autor (los cierra el GRANT por columna)', () => {
    for (const fields of [PURCHASE_FIELDS, PAYMENT_FIELDS]) {
      const columns = fields.map((f) => f.column)
      for (const forbidden of [
        'project_id',
        'created_by',
        'updated_by',
        'created_at',
        'id',
      ]) {
        expect(columns).not.toContain(forbidden)
      }
    }
  })

  it('las compras siguen el orden del Excel y cada monto tiene su moneda al lado', () => {
    expect(PURCHASE_FIELDS.map((f) => f.key)).toEqual([
      'purchasedOn',
      'description',
      'supplier',
      'quantity',
      'unitCost',
      'total',
      'currency',
      'item',
      'notes',
    ])
    expect(PAYMENT_FIELDS.map((f) => f.key)).toEqual([
      'paidOn',
      'amount',
      'currency',
      'notes',
    ])
  })

  it('la moneda es requerida; la descripción de una compra y el monto de un pago también', () => {
    expect(purchaseField('currency')?.required).toBe(true)
    expect(purchaseField('description')?.required).toBe(true)
    expect(paymentField('currency')?.required).toBe(true)
    expect(paymentField('amount')).toMatchObject({
      required: true,
      positive: true,
    })
  })

  it('todo selector declara su fuente, y ningún otro la declara', () => {
    for (const f of PURCHASE_FIELDS) {
      expect(f.kind === 'select').toBe(f.source != null)
    }
  })

  it('no conocen claves inventadas', () => {
    expect(purchaseField('nope')).toBeNull()
    expect(paymentField('nope')).toBeNull()
    expect(purchaseField('amount')).toBeNull()
  })

  it('el costo unitario y el total de una compra admiten vaciarse; el monto de un pago no', () => {
    const unit = purchaseField('unitCost')!
    const total = purchaseField('total')!
    expect(coerceItemFieldValue(unit, null)).toEqual({ ok: true, value: null })
    expect(coerceItemFieldValue(total, '')).toEqual({ ok: true, value: null })
    expect(coerceItemFieldValue(paymentField('amount')!, null).ok).toBe(false)
  })
})

describe('el total sigue a cantidad × costo unitario mientras sea el derivado', () => {
  it('lineTotal: a centavos, o null si falta alguno', () => {
    expect(lineTotal(3, 19.99)).toBe(59.97)
    expect(lineTotal(2, null)).toBeNull()
    expect(lineTotal(null, 5)).toBeNull()
    expect(lineTotal('2', 5)).toBeNull()
  })

  it('con el total vacío, cargar el costo unitario lo calcula', () => {
    expect(
      totalAfterEdit(
        { quantity: 2, unitCost: null, total: null },
        { quantity: 2, unitCost: 30 },
      ),
    ).toBe(60)
  })

  it('con el total derivado, cambiar la cantidad o el costo lo arrastra', () => {
    expect(
      totalAfterEdit(
        { quantity: 2, unitCost: 30, total: 60 },
        { quantity: 3, unitCost: 30 },
      ),
    ).toBe(90)
    expect(
      totalAfterEdit(
        { quantity: 2, unitCost: 30, total: 60 },
        { quantity: 2, unitCost: 35 },
      ),
    ).toBe(70)
  })

  it('un total escrito a mano (envío, impuestos) NO se pisa nunca', () => {
    expect(
      totalAfterEdit(
        { quantity: 2, unitCost: 30, total: 75 },
        { quantity: 3, unitCost: 30 },
      ),
    ).toBeUndefined()
  })

  it('si el resultado no se puede calcular (se vació el costo), el total queda como está', () => {
    expect(
      totalAfterEdit(
        { quantity: 2, unitCost: 30, total: 60 },
        { quantity: 2, unitCost: null },
      ),
    ).toBeUndefined()
  })
})

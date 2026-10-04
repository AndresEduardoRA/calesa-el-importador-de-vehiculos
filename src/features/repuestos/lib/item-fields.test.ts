import { describe, expect, it } from 'vitest'
import {
  ITEM_FIELDS,
  ITEM_FIELD_GROUPS,
  coerceItemFieldValue,
  isRealIsoDate,
  itemField,
} from './item-fields'

const UUID = '3f2b8c1e-1111-4222-8333-444455556666'

function coerce(key: string, raw: Parameters<typeof coerceItemFieldValue>[1]) {
  return coerceItemFieldValue(itemField(key)!, raw)
}

describe('ITEM_FIELDS', () => {
  it('cada clave y cada columna aparecen una sola vez', () => {
    expect(new Set(ITEM_FIELDS.map((f) => f.key)).size).toBe(ITEM_FIELDS.length)
    expect(new Set(ITEM_FIELDS.map((f) => f.column)).size).toBe(
      ITEM_FIELDS.length,
    )
  })

  it('ningún campo escribe la fase, el proyecto ni el autor (los cierra el GRANT por columna)', () => {
    const columns = ITEM_FIELDS.map((f) => f.column)
    expect(columns).not.toContain('current_state_id')
    expect(columns).not.toContain('project_id')
    expect(columns).not.toContain('created_by')
  })

  it('todo selector declara de dónde salen sus opciones, y ningún otro lo hace', () => {
    for (const f of ITEM_FIELDS) {
      expect(f.kind === 'select').toBe(f.source != null)
    }
  })

  it('el precio lleva su moneda (B7): un campo propio, requerido, junto al precio en el drawer', () => {
    const currency = itemField('priceCurrency')
    expect(currency).toMatchObject({
      column: 'price_currency',
      kind: 'currency',
      required: true,
    })
    const group = ITEM_FIELD_GROUPS.find((g) => g.keys.includes('price'))
    expect(group?.keys.indexOf('priceCurrency')).toBe(
      (group?.keys.indexOf('price') ?? -2) + 1,
    )
  })

  it('el drawer muestra todos los campos, cada uno una vez', () => {
    const grouped = ITEM_FIELD_GROUPS.flatMap((g) => g.keys)
    expect([...grouped].sort()).toEqual(ITEM_FIELDS.map((f) => f.key).sort())
  })

  it('origen y destino tienen cada uno su lista: la oferta de transporte los distingue (T1)', () => {
    expect(itemField('originPort')?.source).toBe('originPorts')
    expect(itemField('destinationPort')?.source).toBe('destinationPorts')
    expect(itemField('carrier')?.source).toBe('carrier')
  })

  it('itemField no conoce claves inventadas', () => {
    expect(itemField('current_state_id')).toBeNull()
    expect(itemField('__proto__')).toBeNull()
  })
})

describe('coerceItemFieldValue', () => {
  it('texto: recorta, vacío = sin valor, y la descripción no puede quedar vacía', () => {
    expect(coerce('tracking', '  ABC  ')).toEqual({ ok: true, value: 'ABC' })
    expect(coerce('tracking', '   ')).toEqual({ ok: true, value: null })
    expect(coerce('description', '  ')).toMatchObject({ ok: false })
    expect(coerce('description', 'x'.repeat(301))).toMatchObject({ ok: false })
  })

  it('cantidad: entero de 1 en adelante', () => {
    expect(coerce('quantity', 2)).toEqual({ ok: true, value: 2 })
    expect(coerce('quantity', '4')).toEqual({ ok: true, value: 4 })
    for (const bad of [0, -1, 1.5, 'x', null, '']) {
      expect(coerce('quantity', bad)).toMatchObject({ ok: false })
    }
  })

  it('precio: de 0 en adelante con dos decimales; vacío lo borra; un 0 es un valor', () => {
    expect(coerce('price', 23.456)).toEqual({ ok: true, value: 23.46 })
    expect(coerce('price', 0)).toEqual({ ok: true, value: 0 })
    expect(coerce('price', null)).toEqual({ ok: true, value: null })
    expect(coerce('price', -1)).toMatchObject({ ok: false })
    expect(coerce('price', 1e12)).toMatchObject({ ok: false })
  })

  it('fecha: ISO real o vacío', () => {
    expect(coerce('eta', '2026-10-05')).toEqual({
      ok: true,
      value: '2026-10-05',
    })
    expect(coerce('eta', '')).toEqual({ ok: true, value: null })
    expect(coerce('eta', '2026-02-30')).toMatchObject({ ok: false })
    expect(coerce('eta', '05/10/2026')).toMatchObject({ ok: false })
  })

  it('moneda (B7): USD o BOB, sin distinguir mayúsculas; cualquier otra o vacía se rechaza', () => {
    expect(coerce('priceCurrency', 'USD')).toEqual({ ok: true, value: 'USD' })
    expect(coerce('priceCurrency', ' bob ')).toEqual({ ok: true, value: 'BOB' })
    for (const bad of ['EUR', '', null, 5]) {
      expect(coerce('priceCurrency', bad).ok, String(bad)).toBe(false)
    }
  })

  it('un monto requerido no se puede vaciar y uno positivo no admite 0 (el pago de un cliente)', () => {
    const amount = {
      key: 'amount',
      column: 'amount',
      label: 'Monto',
      kind: 'money',
      required: true,
      positive: true,
    } as const
    expect(coerceItemFieldValue(amount, null).ok).toBe(false)
    expect(coerceItemFieldValue(amount, 0).ok).toBe(false)
    expect(coerceItemFieldValue(amount, -3).ok).toBe(false)
    expect(coerceItemFieldValue(amount, 0.004).ok).toBe(false)
    expect(coerceItemFieldValue(amount, '12.345')).toEqual({
      ok: true,
      value: 12.35,
    })
  })

  it('una fecha requerida no se puede vaciar', () => {
    const date = {
      key: 'paidOn',
      column: 'paid_on',
      label: 'Fecha de pago',
      kind: 'date',
      required: true,
    } as const
    expect(coerceItemFieldValue(date, '').ok).toBe(false)
    expect(coerceItemFieldValue(date, '2026-10-02')).toEqual({
      ok: true,
      value: '2026-10-02',
    })
  })

  it('selector: uuid o vacío', () => {
    expect(coerce('carrier', UUID)).toEqual({ ok: true, value: UUID })
    expect(coerce('carrier', null)).toEqual({ ok: true, value: null })
    expect(coerce('carrier', 'maersk')).toMatchObject({ ok: false })
  })
})

describe('isRealIsoDate', () => {
  it('distingue el calendario real', () => {
    expect(isRealIsoDate('2028-02-29')).toBe(true)
    expect(isRealIsoDate('2027-02-29')).toBe(false)
    expect(isRealIsoDate('2026-13-01')).toBe(false)
    expect(isRealIsoDate('26-10-05')).toBe(false)
  })
})

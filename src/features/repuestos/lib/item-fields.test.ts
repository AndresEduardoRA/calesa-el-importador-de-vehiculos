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

  it('el drawer muestra todos los campos, cada uno una vez', () => {
    const grouped = ITEM_FIELD_GROUPS.flatMap((g) => g.keys)
    expect([...grouped].sort()).toEqual(ITEM_FIELDS.map((f) => f.key).sort())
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

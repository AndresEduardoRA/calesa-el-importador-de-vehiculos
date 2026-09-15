import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../test/sql-parity/catalog'
import { reorderToSlots, type ReorderableState } from './state-reorder'

/**
 * El arrastre se escribe DOS veces —`reorderToSlots()` para repintar la lista
 * al soltar, `reorder_vehicle_states()` para guardarla— y este archivo existe
 * para que no puedan divergir: si divergen, la pantalla muestra un orden y la
 * base guarda otro, que es la peor de las fallas posibles acá porque nadie la
 * ve hasta que alguien recarga.
 *
 * Fija además las cuatro decisiones del camino de escritura que un refactor
 * bienintencionado podría deshacer sin que ningún test de comportamiento se
 * quejara: el permiso, la permutación (en vez de renumerar), el candado de
 * lista y la fila única de auditoría.
 *
 * No necesita una base levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

const REORDER = 'reorder_vehicle_states'

describe('SQL ↔ TS: la misma permutación de los dos lados', () => {
  it('SQL reparte los sort_order que el conjunto YA ocupa, no 0..N-1', () => {
    const { src } = sqlFunction(REORDER)
    // El `row_number()` numera los HUECOS leídos de la tabla y se los reparte a
    // los ids por posición. Si algún día esto se volviera un `ordinality`
    // suelto (`sort_order = t.ord`), el grupo arrastrado pasaría a ocupar
    // 1..N y se llevaría por delante a las fases que nadie tocó.
    expect(src).toMatch(
      /row_number\(\)\s+over\s*\(\s*order by sort_order, id\)/,
    )
    expect(src).toMatch(/set sort_order = huecos\.sort_order/)
    expect(src).not.toMatch(/sort_order\s*=\s*(destino\.ord|t\.ord)\b/)
  })

  it('SQL sólo escribe las filas que cambian, igual que reorderToSlots', () => {
    const { src } = sqlFunction(REORDER)
    expect(src).toMatch(/vs\.sort_order is distinct from huecos\.sort_order/)

    const rows: ReorderableState[] = [
      { id: 'a', sort_order: 10, updated_at: '2026-09-01T00:00:00+00:00' },
      { id: 'b', sort_order: 20, updated_at: '2026-09-01T00:00:00+00:00' },
      { id: 'c', sort_order: 30, updated_at: '2026-09-01T00:00:00+00:00' },
    ]
    const result = reorderToSlots(rows, ['b', 'a', 'c'])
    expect(result.ok && result.changes).toEqual([
      { id: 'b', sortOrder: 10 },
      { id: 'a', sortOrder: 20 },
    ])
  })

  it('los dos desempatan igual: (sort_order, id)', () => {
    // `sort_order` no tiene UNIQUE. Con un empate, el orden de los huecos tiene
    // que ser el mismo de los dos lados o el repintado miente.
    const { src } = sqlFunction(REORDER)
    expect(src).toMatch(/order by sort_order, id/)

    const empatadas: ReorderableState[] = [
      { id: 'b', sort_order: 10, updated_at: '2026-09-01T00:00:00+00:00' },
      { id: 'a', sort_order: 10, updated_at: '2026-09-01T00:00:00+00:00' },
      { id: 'c', sort_order: 30, updated_at: '2026-09-01T00:00:00+00:00' },
    ]
    // Huecos ordenados: (10,'a'), (10,'b'), (30,'c') → 10, 10, 30.
    const result = reorderToSlots(empatadas, ['c', 'a', 'b'])
    expect(result.ok && result.changes).toEqual([
      { id: 'c', sortOrder: 10 },
      { id: 'b', sortOrder: 30 },
    ])
  })

  it('los dos rechazan lo mismo: repetidos e inexistentes', () => {
    const { src } = sqlFunction(REORDER)
    expect(src).toMatch(/count\(distinct x\)/)
    expect(src).toMatch(/errcode = '23514'/)
    expect(src).toMatch(/errcode = '23503'/)

    const rows: ReorderableState[] = [
      { id: 'a', sort_order: 10, updated_at: '2026-09-01T00:00:00+00:00' },
      { id: 'b', sort_order: 20, updated_at: '2026-09-01T00:00:00+00:00' },
    ]
    expect(reorderToSlots(rows, ['a', 'a']).ok).toBe(false)
    expect(reorderToSlots(rows, ['a', 'nope']).ok).toBe(false)
  })

  it('NINGUNO exige la lista completa: se arrastra dentro de un grupo', () => {
    // El assert que caza el "arreglo" más tentador: agregar un chequeo de que
    // llegaron todas las fases rompería la pantalla, que arrastra la cadena,
    // las salidas o los jubilados por separado.
    const { src } = sqlFunction(REORDER)
    expect(src).not.toMatch(/from public\.vehicle_states\s*\)\s*<>\s*v_count/)
    expect(src).not.toMatch(/is_active/)

    const rows: ReorderableState[] = [
      { id: 'a', sort_order: 10, updated_at: '2026-09-01T00:00:00+00:00' },
      { id: 'b', sort_order: 20, updated_at: '2026-09-01T00:00:00+00:00' },
      { id: 'c', sort_order: 30, updated_at: '2026-09-01T00:00:00+00:00' },
    ]
    expect(reorderToSlots(rows, ['b', 'a']).ok).toBe(true)
  })
})

describe('SQL: el gate del arrastre es el de editar una fase', () => {
  it('reordenar pide la MISMA clave que update_vehicle_state', () => {
    // Reordenar es editar. No puede pedir ni más ni menos; en particular no
    // puede derivar a `logistics.catalog.write`, que es la del catálogo de
    // documentos y hoy da el mismo resultado por casualidad, no por diseño.
    const editar = sqlFunction('update_vehicle_state').src
    const reordenar = sqlFunction(REORDER).src
    expect(editar).toMatch(/has_permission\('logistics\.state_config\.write'\)/)
    expect(reordenar).toMatch(
      /has_permission\('logistics\.state_config\.write'\)/,
    )
    expect(reordenar).not.toMatch(/logistics\.catalog\.write/)
  })

  it('corre los tres candados antes de tocar nada', () => {
    const { src } = sqlFunction(REORDER)
    const permiso = src.indexOf('has_permission')
    expect(src.indexOf('assert_authenticated')).toBeLessThan(permiso)
    expect(src.indexOf('assert_not_blocked')).toBeLessThan(permiso)
    // El permiso se decide antes de leer o bloquear una sola fila.
    expect(permiso).toBeLessThan(src.indexOf('for update'))
  })

  it('es SECURITY DEFINER con search_path fijo', () => {
    // `audit_logs` tiene `WITH CHECK (false)` para `authenticated`, así que una
    // server action no puede auditar; por eso la escritura vive acá adentro, en
    // la misma transacción que la mutación.
    const fn = sqlFunction(REORDER)
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })
})

describe('SQL: el candado de lista contra dos arrastres simultáneos', () => {
  it('bloquea las filas ANTES de leer el updated_at que compara', () => {
    // Sin el FOR UPDATE el chequeo optimista no sirve: dos arrastres leen el
    // mismo máximo, los dos pasan, y sus UPDATE se intercalan en un orden que
    // no es ninguno de los dos pedidos.
    const { src } = sqlFunction(REORDER)
    const lock = src.indexOf('for update')
    const lee = src.indexOf('max(updated_at)')
    expect(lock).toBeGreaterThanOrEqual(0)
    expect(lock).toBeLessThan(lee)
  })

  it('toma los candados por id, para que dos arrastres no se abracen', () => {
    const { src } = sqlFunction(REORDER)
    const lock = src.indexOf('for update')
    expect(src.slice(0, lock)).toMatch(/order by id\s*$/m)
  })

  it('el conflicto sale por 40001 y con la frase que la pantalla busca', () => {
    // `flujos-screen.tsx` hace /cambió en otra pestaña/i sobre el mensaje para
    // levantar el botón «Recargar». Reescribir el texto sin esa frase deja al
    // usuario con el error y sin salida.
    const { src } = sqlFunction(REORDER)
    expect(src).toMatch(/errcode = '40001'/)
    expect(src).toMatch(/cambió en otra pestaña/)
  })

  it('el «esperado» es el máximo de la lista, no el de una fila', () => {
    const { src } = sqlFunction(REORDER)
    expect(src).toMatch(/max\(updated_at\)\s*\n\s*into v_found, v_max_upd/)
    expect(src).toMatch(
      /p_expected_updated_at is not null[\s\S]{0,120}v_max_upd is distinct from p_expected_updated_at/,
    )
  })
})

describe('SQL: un arrastre es UN acto y deja UNA fila de auditoría', () => {
  it('hay exactamente un insert a audit_logs, con el verbo propio', () => {
    const { src } = sqlFunction(REORDER)
    expect(src.match(/insert into public\.audit_logs/g)).toHaveLength(1)
    expect(src).toMatch(/'state_order_updated'/)
  })

  it('no inventa un target_id: el sujeto es la lista', () => {
    const { src } = sqlFunction(REORDER)
    const cols = src.match(/\(action, actor_id, target_table[^)]*\)/)?.[0] ?? ''
    expect(cols).not.toMatch(/target_id/)
  })

  it('guarda NOMBRES, para que la fila se lea sin joins y sobreviva un renombre', () => {
    const { src } = sqlFunction(REORDER)
    expect(src).toMatch(/string_agg\(name/)
    expect(src).toMatch(/string_agg\(vs\.name/)
    expect(src).toMatch(/jsonb_build_object\('order'/)
  })

  it('sin cambio real no audita', () => {
    const { src } = sqlFunction(REORDER)
    expect(src).toMatch(/get diagnostics v_changed = row_count/)
    expect(src).toMatch(/if v_changed = 0 then\s*\n?\s*return;/)
  })
})

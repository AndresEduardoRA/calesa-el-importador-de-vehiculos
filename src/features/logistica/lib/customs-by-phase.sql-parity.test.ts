import { describe, expect, it } from 'vitest'

import {
  readMigration,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'
import { FLOW_FIELDS } from '@/features/configuracion/lib/flow-fields'
import {
  CUSTOMS_TAXES_PURPOSE,
  CUSTOMS_TAX_RECEIPT_PURPOSE,
} from '@/features/configuracion/lib/catalog-purpose'

/**
 * El paso de Nacionalización: H8 y H13 de `docs/DECISIONES.md` › «Flujos por origen» (migración
 * `20261005160000`). La declaración sigue siendo una entidad (una DUI, varios vehículos), pero
 * queda atada a las fases y a los requisitos del flujo USA.
 *
 * Lo que este archivo fija —sin base levantada, del catálogo congelado y del texto de la
 * migración— es lo que la conducta necesita para no divergir:
 *
 *  1. **La ventana nace encendida** (`allows_customs_declaration DEFAULT true NOT NULL`) y la hacen
 *     cumplir dos triggers de FILA: meter, sacar o pasar de declaración, y borrar la declaración
 *     (el CASCADE no pasa por el de la composición).
 *  2. **Las dos claves son del catálogo y las evalúa el mismo motor**: `_vehicle_field_is_set` las
 *     delega en `_vehicle_customs_fact`, que es la regla de acceso Y la verdad. Así la RPC de cambio
 *     de fase, la permanencia de H2 y «fuera de regla» de H3 las cumplen sin código aparte, y para
 *     quien no ve la logística del vehículo la clave da siempre «no cumplida»: sin oráculo.
 *  3. **«Tributos pagados» es la DUI pagada ENTERA**: la verdad lee el `status` de
 *     `logistics_customs_tax_status` (lo fija también `customs-tax-paid.sql-parity.test.ts`).
 *  4. **La permanencia es de SENTENCIA** sobre las cuatro tablas que pueden quitar una clave, con la
 *     verdad (no la regla de acceso de quien escribe) antes y después.
 *  5. **Las marcas** son únicas por propósito y el vocabulario TS es el del `CHECK`.
 *  6. **Cerrado a `anon`** y lo interno, cerrado a `authenticated`.
 *
 * La conducta —rechaza por la API meter fuera de la ventana, entrar sin las claves, y sacar, vaciar
 * el número o anular el pago estando en la fase; sin oráculo para quien no ve— la mide
 * `pnpm verify:leaks`, bloque F40; la pantalla, `e2e/nacionalizacion-requisitos.spec.ts`.
 */

const MIGRATION = '20261005160000_customs_declaration_by_phase.sql'
const migrationText = readMigration(MIGRATION)
const code = migrationText
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')
const squash = (text: string) => text.replace(/\s+/g, ' ')

describe('H8 — la ventana de la declaración', () => {
  it('nace encendida en toda fase de USA, y sólo en USA', () => {
    expect(code).toContain(
      'ADD COLUMN allows_customs_declaration boolean DEFAULT true NOT NULL',
    )
    expect(code).not.toMatch(
      /ALTER TABLE public\.(china_unit_states|part_states)/,
    )
    expect(code).not.toMatch(/UPDATE public\.vehicle_states/)
  })

  it.each([
    {
      name: 'trg_customs_declaration_vehicles_window',
      table: 'customs_declaration_vehicles',
      events: ['DELETE', 'INSERT', 'UPDATE'],
      fn: 'customs_declaration_vehicle_window',
    },
    {
      name: 'trg_customs_declarations_delete_window',
      table: 'customs_declarations',
      events: ['DELETE'],
      fn: 'customs_declaration_delete_window',
    },
  ])('$name: BEFORE $events en $table, de fila', (t) => {
    const trigger = sqlTrigger(t.name)
    expect(trigger.table).toBe(t.table)
    expect(trigger.timing).toBe('BEFORE')
    expect([...trigger.events].sort()).toEqual(t.events)
    expect(trigger.execFunction).toBe(t.fn)
    expect(trigger.enabled).toBe(true)
    expect(squash(code)).toContain(
      `ON public.${t.table} FOR EACH ROW EXECUTE FUNCTION public.${t.fn}()`,
    )
  })

  it('meter, sacar y pasar de declaración se miran; una acción referencial no', () => {
    const { src } = sqlFunction('customs_declaration_vehicle_window')
    expect(src).toContain('pg_trigger_depth() > 1')
    for (const action of [
      'meterlo en una declaración',
      'sacarlo de la declaración',
      'pasarlo a otra declaración',
    ]) {
      expect(src).toContain(action)
    }
    // Borrar la declaración entera saca a todos sus vehículos activos: se mira antes del CASCADE.
    expect(sqlFunction('customs_declaration_delete_window').src).toContain(
      'c.removed_at is null',
    )
  })

  it('el rechazo es 23514, lee la marca de la fase y no frena un vehículo en la papelera ni sin fase', () => {
    const { src } = sqlFunction('_customs_window_assert')
    expect(src).toContain('s.allows_customs_declaration')
    expect(src).toContain('v.deleted_at is null')
    expect(src).toContain(
      'join public.vehicle_states s on s.id = v.current_state_id',
    )
    expect(src).toContain("errcode = '23514'")
  })

  it('set_phase_customs_window: la clave de configurar USA, PT409, sin cambio no audita', () => {
    const fn = sqlFunction('set_phase_customs_window')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.src).toContain("has_permission('logistics.state_config.write')")
    expect(fn.src).toContain("errcode = 'PT409'")
    expect(fn.src).not.toMatch(/errcode\s*=\s*'40001'/)
    expect(fn.src).toMatch(/if v_current = p_allows then\s+return;/)
    expect(fn.src).toContain("'allows_customs_declaration'")
  })
})

describe('H8 — las dos claves de dato las evalúa el mismo motor', () => {
  it('están en el catálogo de USA (y en su espejo TS) con su etiqueta', () => {
    for (const [key, label] of [
      ['customs.dui', 'Tiene DUI'],
      ['customs.taxes_paid', 'Tributos pagados'],
    ] as const) {
      expect(sqlFunction('_vehicle_state_requirement_fields').src).toContain(
        `('${key}',`,
      )
      expect(FLOW_FIELDS).toContainEqual({ fieldKey: key, label })
    }
  })

  it('_vehicle_field_is_set sigue siendo INVOKER y delega las dos en _vehicle_customs_fact', () => {
    const fn = sqlFunction('_vehicle_field_is_set')
    expect(fn.securityDefiner).toBe(false)
    expect(squash(fn.src)).toContain(
      "WHEN 'customs.dui' THEN public._vehicle_customs_fact(v.id, 'customs.dui')",
    )
    expect(squash(fn.src)).toContain(
      "WHEN 'customs.taxes_paid' THEN public._vehicle_customs_fact(v.id, 'customs.taxes_paid')",
    )
  })

  it('la clave es la regla de acceso, la guarda del bloqueo Y la verdad: para quien no ve, siempre false (sin oráculo)', () => {
    const fact = sqlFunction('_vehicle_customs_fact')
    expect(fact.securityDefiner).toBe(true)
    expect(squash(fact.src)).toContain(
      'select public.can_access_vehicle_logistics(p_vehicle_id) and (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1) and public._vehicle_customs_truth(p_vehicle_id, p_key)',
    )
  })

  it('la verdad: «Tiene DUI» = activa en una declaración con número; «Tributos pagados» = su DUI pagada', () => {
    const { src } = sqlFunction('_vehicle_customs_truth')
    expect(src).toContain("nullif(btrim(d.dui_number), '') is not null")
    expect(src).toContain(
      'logistics_customs_tax_status(array[c.declaration_id])',
    )
    expect(src.match(/c\.removed_at is null/g)?.length).toBe(2)
  })

  it('vehicle_customs_facts (la ficha) responde con la misma clave, acotada a los ids', () => {
    const { src } = sqlFunction('vehicle_customs_facts')
    expect(src).toContain("public._vehicle_customs_fact(v.id, 'customs.dui')")
    expect(src).toContain(
      "public._vehicle_customs_fact(v.id, 'customs.taxes_paid')",
    )
    expect(src).toContain('v.id = any (p_vehicle_ids)')
  })
})

describe('H8 — la permanencia de las dos claves', () => {
  const TABLES = [
    {
      table: 'customs_declaration_vehicles',
      events: ['DELETE', 'INSERT', 'UPDATE'],
      prefix: 'trg_customs_declaration_vehicles_keep',
    },
    {
      table: 'customs_declarations',
      events: ['DELETE', 'UPDATE'],
      prefix: 'trg_customs_declarations_keep',
    },
    {
      table: 'vehicle_expenses',
      events: ['DELETE', 'UPDATE'],
      prefix: 'trg_vehicle_expenses_customs_keep',
    },
    {
      table: 'expense_categories',
      events: ['DELETE', 'UPDATE'],
      prefix: 'trg_expense_categories_customs_keep',
    },
  ]

  it.each(TABLES)('$table: antes y después de cada SENTENCIA', (t) => {
    for (const [suffix, timing, fn] of [
      ['b', 'BEFORE', 'customs_keep_before'],
      ['a', 'AFTER', 'customs_keep_after'],
    ] as const) {
      const trigger = sqlTrigger(`${t.prefix}_${suffix}`)
      expect(trigger.table).toBe(t.table)
      expect(trigger.timing).toBe(timing)
      expect([...trigger.events].sort()).toEqual(t.events)
      expect(trigger.execFunction).toBe(fn)
      expect(squash(code)).toMatch(
        new RegExp(
          `CREATE TRIGGER ${t.prefix}_${suffix} ${timing} [^;]*ON public\\.${t.table} FOR EACH STATEMENT EXECUTE FUNCTION public\\.${fn}\\(\\);`,
        ),
      )
    }
  })

  it('las columnas que pueden quitar una clave, y sólo ésas', () => {
    expect(squash(code)).toContain(
      'UPDATE OF dui_number OR DELETE ON public.customs_declarations',
    )
    expect(squash(code)).toContain(
      'UPDATE OF deleted_at, expense_category_id, vehicle_id OR DELETE ON public.vehicle_expenses',
    )
    expect(squash(code)).toContain(
      'UPDATE OF purpose_key OR DELETE ON public.expense_categories',
    )
  })

  it('evalúa con la VERDAD, no con la regla de acceso de quien escribe, y sólo los que están en una fase que pide las claves', () => {
    for (const fn of ['_customs_keep_snapshot', '_customs_keep_check']) {
      const { src } = sqlFunction(fn)
      expect(src).toContain('public._vehicle_customs_truth(')
      expect(src).not.toContain('_vehicle_customs_fact')
      expect(src).not.toContain('_vehicle_field_is_set')
    }
    const snapshot = sqlFunction('_customs_keep_snapshot').src
    expect(snapshot).toContain('req.is_blocking')
    expect(snapshot).toContain(
      "req.field_key in ('customs.dui', 'customs.taxes_paid')",
    )
    expect(snapshot).toContain('v.deleted_at is null')
  })

  it('cambiar de fase no es perder: compara sólo si el vehículo sigue en la misma fase, y rechaza con 23514', () => {
    const { src } = sqlFunction('_customs_keep_check')
    expect(src).toContain("v.current_state_id = (e.value ->> 'state')::uuid")
    expect(src).toContain("errcode = '23514'")
    expect(src).toContain('No se guardó el cambio')
  })

  it('una sentencia anidada (el CASCADE) la cubre la de afuera', () => {
    expect(sqlFunction('customs_keep_before').src).toContain(
      'pg_trigger_depth() = 1',
    )
    expect(sqlFunction('customs_keep_after').src).toContain(
      'pg_trigger_depth() > 1',
    )
  })
})

describe('H13 — las marcas «Se usa como»', () => {
  it('el vocabulario TS es el del CHECK de cada catálogo', () => {
    expect(code).toContain(
      `CHECK (purpose_key IN ('${CUSTOMS_TAXES_PURPOSE}'))`,
    )
    expect(code).toContain(
      `CHECK (purpose_key IN ('${CUSTOMS_TAX_RECEIPT_PURPOSE}'))`,
    )
  })

  it('únicas por propósito, y la migración marca las dos de hoy', () => {
    expect(squash(code)).toContain(
      'CREATE UNIQUE INDEX expense_categories_purpose_key_uq ON public.expense_categories (purpose_key) WHERE purpose_key IS NOT NULL',
    )
    expect(squash(code)).toContain(
      'CREATE UNIQUE INDEX document_types_purpose_key_uq ON public.document_types (purpose_key) WHERE purpose_key IS NOT NULL',
    )
    expect(squash(code)).toContain(
      "UPDATE public.expense_categories SET purpose_key = 'customs_taxes' WHERE id = 'e2000000-0000-0000-0000-000000000011'",
    )
    expect(squash(code)).toContain(
      "UPDATE public.document_types SET purpose_key = 'customs_tax_receipt' WHERE id = 'e1000000-0000-0000-0000-000000000010'",
    )
  })

  it.each([
    ['set_expense_category_purpose', 'expense_category_updated'],
    ['set_document_type_purpose', 'document_type_updated'],
  ])(
    '%s: la clave del catálogo, otra con la marca es 23505, audita %s',
    (name, action) => {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner).toBe(true)
      expect(fn.src).toContain("has_permission('logistics.catalog.write')")
      expect(fn.src).toContain("errcode = '23505'")
      expect(fn.src).toContain(`'${action}'`)
    },
  )
})

describe('H8 y H13 — cerrada a anon, lo interno cerrado a authenticated', () => {
  const SIGNATURES: Record<string, string> = {
    _customs_tax_category_id: '()',
    _vehicle_customs_truth: '(uuid, text)',
    _vehicle_customs_fact: '(uuid, text)',
    vehicle_customs_facts: '(uuid[])',
    _customs_window_message: '(text, text, text)',
    _customs_window_assert: '(uuid, text)',
    customs_declaration_vehicle_window: '()',
    customs_declaration_delete_window: '()',
    _customs_keep_snapshot: '()',
    _customs_keep_check: '(jsonb)',
    customs_keep_before: '()',
    customs_keep_after: '()',
    set_phase_customs_window: '(uuid, boolean, timestamp with time zone)',
    set_expense_category_purpose: '(uuid, text)',
    set_document_type_purpose: '(uuid, text)',
    customs_declaration_list: '(text, text, boolean, integer)',
    logistics_customs_tax_status: '(uuid[])',
    _vehicle_field_is_set: '(uuid, text)',
    _vehicle_state_requirement_fields: '()',
  }
  const INTERNAL = [
    '_vehicle_customs_truth',
    '_customs_window_message',
    '_customs_window_assert',
    'customs_declaration_vehicle_window',
    'customs_declaration_delete_window',
    '_customs_keep_snapshot',
    '_customs_keep_check',
    'customs_keep_before',
    'customs_keep_after',
  ]

  it.each(Object.entries(SIGNATURES))(
    '%s: REVOKE estático a anon',
    (name, sig) => {
      expect(code).toContain(
        `REVOKE ALL ON FUNCTION public.${name}${sig} FROM anon;`,
      )
    },
  )

  it.each(INTERNAL)('%s: authenticated no la ejecuta', (name) => {
    expect(code).toContain(
      `REVOKE ALL ON FUNCTION public.${name}${SIGNATURES[name]} FROM authenticated;`,
    )
    expect(code).not.toContain(
      `GRANT ALL ON FUNCTION public.${name}${SIGNATURES[name]} TO authenticated;`,
    )
  })

  it('la verdad no es INVOKER-para-todos: sólo la ejecuta el motor, y la clave con su regla sí la ejecuta authenticated', () => {
    expect(code).toContain(
      'GRANT ALL ON FUNCTION public._vehicle_customs_fact(uuid, text) TO authenticated;',
    )
    expect(sqlFunction('_vehicle_customs_truth').securityDefiner).toBe(false)
  })

  it('la hoja de declaraciones es INVOKER: la RLS recorta', () => {
    expect(sqlFunction('customs_declaration_list').securityDefiner).toBe(false)
  })
})

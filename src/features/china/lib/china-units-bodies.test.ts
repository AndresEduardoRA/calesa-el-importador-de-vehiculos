import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'

import {
  readMigration,
  historyFiles,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'

/**
 * C2 (docs/flujos-por-origen.md §2.2, §9, §10.3): lo que C2 NO cambia de lo que ya existe.
 *
 *  1. **`quotes` no se toca.** Ni columna, ni `CHECK`, ni trigger sobre `quotes` (salvo lo que
 *     `DELIBERATE_QUOTE_ALTERS` y `DELIBERATE_QUOTE_TRIGGERS` listan por nombre: Compra dealer USA y su pareja
 *     20/40, que no son parte del plan de C2), y
 *     `enforce_final_quote_edit` no se redefine (decisión #9: la cantidad de una venta vive en
 *     `china_quote_units`, una tabla nueva y vacía). `quotes` está en producción con su RLS y sus
 *     triggers; el wizard y `saveChinaQuote` no cambian. Se fija sobre el TEXTO de las migraciones
 *     de C2 en adelante (el plan entero respeta lo mismo: §10.3) y sobre el catálogo (el cuerpo de
 *     `enforce_final_quote_edit` y los triggers de `quotes` son los de antes de C2).
 *  2. **`delete_china_unit_state`**, la única función de C1 que C2 redefine, conserva cada línea
 *     de código de su cuerpo vigente (20261003210000), entera y en orden, y las únicas líneas de
 *     código agregadas son las dos cuentas que C1 dejó prometidas. Los comentarios sí cambian: el
 *     de C1 anunciaba lo que este paso hace. No está en producción (C1 tampoco), pero la forma de
 *     garantizar que su comportamiento previo no cambió es la misma que en C1.
 *
 * Lo que las inserciones HACEN lo mide la sonda de `china-units.sql-parity.test.ts`.
 */

const FIRST_C2_MIGRATION = '20261003220000'

function read(file: string): string {
  return readMigration(file)
}

/** El texto de una migración sin sus comentarios de línea (`-- …`): lo que se ejecuta. */
function code(file: string): string {
  return read(file)
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
}

/**
 * Migraciones que REDECLARAN un cuerpo vigente que ya borraba cotizaciones, con la línea intacta: no es
 * una escritura nueva sobre `quotes`. 20261008210000 reemplaza `_trash_purge_one` (la purga de la
 * papelera, que borra las cotizaciones del lote desde §6.2) para sumar dos conteos de auditoría; su
 * `papelera-auditoria-notas.sql-parity.test.ts` fija que el resto del cuerpo no cambia.
 */
const CARRIED_QUOTE_DELETE: Record<string, string> = {
  '20261008210000_papelera_auditoria_notas.sql':
    '  delete from public.quotes           where trash_batch_id = p_batch_id;',
  // Compra dealer USA redeclara convert_quote_to_sale (para su rama de «sólo preventa») con su UPDATE
  // de siempre, intacto.
  '20261030120000_compra_directa_usa.sql':
    "  update public.quotes set kind = 'final', updated_at = now() where id = p_quote_id;",
  // 20261031130000 repite convert_quote_to_sale con un solo mensaje cambiado: el mismo UPDATE, intacto.
  '20261031130000_mensaje_preventa_compra_dealer.sql':
    "  update public.quotes set kind = 'final', updated_at = now() where id = p_quote_id;",
}

/**
 * Migraciones FUERA del plan de flujos por origen que cambian el esquema de `quotes` a propósito, con
 * la lista exacta de lo que le hacen. 20261030120000 agrega el cuarto origen (Compra dealer USA,
 * docs/DECISIONES.md 2026-10-30): amplía el CHECK de `import_source`, suma la columna
 * `dealer_container` y sus dos CHECK. Ni triggers, ni `enforce_final_quote_edit`, ni escrituras: eso
 * lo siguen mirando las aserciones de abajo, y cualquier otro `ALTER TABLE` sobre `quotes` sigue fallando.
 */
const DELIBERATE_QUOTE_ALTERS: Record<string, readonly string[]> = {
  '20261030120000_compra_directa_usa.sql': [
    'ALTER TABLE public.quotes DROP CONSTRAINT quotes_import_source_check;',
    'ALTER TABLE public.quotes ADD CONSTRAINT quotes_import_source_check',
    'ALTER TABLE public.quotes ADD COLUMN dealer_container smallint;',
    'ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_container_chk',
    'ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_preventa_chk',
  ],
  // La pareja 20/40 de Compra dealer USA (docs/dealer-pareja.md §1): dos columnas, sus dos CHECK (sólo existen en
  // una dealer) y, abajo, tres CONSTRAINT TRIGGER diferidos. Nada de lo que C2 promete conservar: ni las políticas, ni
  // los triggers de siempre, ni `enforce_final_quote_edit`.
  '20261104120000_dealer_pareja.sql': [
    'ALTER TABLE public.quotes ADD COLUMN dealer_pair_id uuid;',
    'ALTER TABLE public.quotes ADD COLUMN dealer_destination text;',
    'ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_pair_chk',
    'ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_destination_chk',
  ],
  // El catálogo dealer (docs/catalogo-dealer.md §1, D1): la columna del vínculo con la ficha, su FK RESTRICT y el CHECK
  // «sólo una dealer la lleva». Nada de lo que C2 promete conservar; y no hay relleno (ningún UPDATE de quotes).
  '20261105120000_catalogo_dealer.sql': [
    'ALTER TABLE public.quotes ADD COLUMN dealer_vehicle_id uuid;',
    'ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_vehicle_fkey',
    'ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_vehicle_chk',
  ],
}

/**
 * Migraciones FUERA del plan de flujos por origen que agregan triggers sobre `quotes` a propósito, por nombre. La
 * pareja dealer (20261104120000) los necesita: el chequeo «0 o 2 filas iguales» corre al commit, como CONSTRAINT
 * TRIGGER (DEFERRABLE INITIALLY DEFERRED) con un `WHEN` que deja afuera a las sueltas y a los otros orígenes. Los tres
 * triggers de siempre de `quotes` (abajo) siguen apuntando a las mismas funciones.
 */
const DELIBERATE_QUOTE_TRIGGERS: Record<string, readonly string[]> = {
  '20261104120000_dealer_pareja.sql': [
    'trg_quotes_dealer_pair_ins',
    'trg_quotes_dealer_pair_upd',
    'trg_quotes_dealer_pair_del',
  ],
}

describe('`quotes` no se toca', () => {
  const files = historyFiles().filter((f) => f >= FIRST_C2_MIGRATION)

  it('hay migraciones de C2 que mirar', () => {
    expect(files.length).toBeGreaterThanOrEqual(2)
    expect(files).toContain('20261003230000_china_units.sql')
  })

  it.each(files)(
    '%s: ni ALTER TABLE, ni trigger, ni escritura sobre quotes, y no redefine enforce_final_quote_edit',
    (file) => {
      const carried = CARRIED_QUOTE_DELETE[file]
      if (carried != null) {
        expect(code(file).split(carried).length - 1).toBe(1)
      }
      let sql = carried != null ? code(file).replace(carried, '') : code(file)
      for (const alter of DELIBERATE_QUOTE_ALTERS[file] ?? []) {
        expect(sql.split(alter).length - 1).toBe(1)
        sql = sql.replace(alter, '')
      }
      for (const trigger of DELIBERATE_QUOTE_TRIGGERS[file] ?? []) {
        const statement = new RegExp(
          `create\\s+constraint\\s+trigger\\s+${trigger}\\b[^;]*;`,
          'gi',
        )
        expect(sql.match(statement)?.length).toBe(1)
        sql = sql.replace(statement, '')
      }
      expect(sql).not.toMatch(
        /alter\s+table\s+(if\s+exists\s+)?(only\s+)?"?public"?\."?quotes"?(\s|;)/i,
      )
      expect(sql).not.toMatch(
        /create\s+(or\s+replace\s+)?(constraint\s+)?trigger[^;]*\bon\s+"?public"?\."?quotes"?\b/i,
      )
      expect(sql).not.toMatch(
        /create\s+(or\s+replace\s+)?function\s+"?public"?\."?enforce_final_quote_edit"?/i,
      )
      expect(sql).not.toMatch(/insert\s+into\s+"?public"?\."?quotes"?\b/i)
      expect(sql).not.toMatch(/update\s+"?public"?\."?quotes"?\b/i)
      expect(sql).not.toMatch(/delete\s+from\s+"?public"?\."?quotes"?\b/i)
    },
  )

  it('el cuerpo de enforce_final_quote_edit es el de antes de C2 (sha256 del catálogo)', () => {
    const digest = crypto
      .createHash('sha256')
      .update(sqlFunction('enforce_final_quote_edit').src)
      .digest('hex')
    expect(digest).toBe(
      '65c0f60327d2c31a6eaea3a864210bfeeed24a065f99e5be6ed31c3e705c9f7f',
    )
  })

  it('los triggers de quotes siguen apuntando a las mismas tres funciones', () => {
    expect(sqlTrigger('trg_quotes_enforce_final')).toMatchObject({
      table: 'quotes',
      timing: 'BEFORE',
      events: ['UPDATE'],
      execFunction: 'enforce_final_quote_edit',
    })
    expect(sqlTrigger('trg_quotes_upd').execFunction).toBe(
      'quotes_set_updated_at',
    )
    expect(sqlTrigger('trg_quote_revisions').execFunction).toBe(
      'log_quote_revision',
    )
  })

  it('lo único que C2 hace con una cotización es una FK desde sus tablas y un FOR UPDATE: ninguna columna de china_units guarda un precio', () => {
    const sql = read('20261003230000_china_units.sql')
    expect(sql).toMatch(
      /REFERENCES "public"\."quotes"\("id"\) ON DELETE CASCADE/,
    )
    expect(sql).toMatch(
      /REFERENCES "public"\."quotes"\("id"\) ON DELETE SET NULL/,
    )
    const table = sql.slice(
      sql.indexOf('CREATE TABLE "public"."china_units"'),
      sql.indexOf('ALTER TABLE "public"."china_units" OWNER'),
    )
    expect(table).not.toMatch(/price|cost|amount|total|usd|bob/i)
  })
})

// ── delete_china_unit_state ──────────────────────────────────────────────────

const PREVIOUS = '20261003210000_china_flow_config.sql'
const CURRENT = '20261003230000_china_units.sql'
const HEAD = 'CREATE OR REPLACE FUNCTION "public"."delete_china_unit_state"('

function bodyOf(file: string): string {
  const sql = read(file)
  const start = sql.indexOf(HEAD)
  expect(
    start,
    `${file} no define delete_china_unit_state`,
  ).toBeGreaterThanOrEqual(0)
  const open = sql.indexOf('AS $$', start)
  const end = sql.indexOf('\n$$;', open)
  return sql.slice(open + 'AS $$'.length, end)
}

const codeLines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('--'))

function insertions(before: string[], after: string[]) {
  const n = before.length
  const m = after.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  )
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] =
        before[i] === after[j]
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const added: string[] = []
  let i = 0
  let j = 0
  while (j < m) {
    if (i < n && before[i] === after[j]) {
      i++
      j++
    } else if (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      i++
    } else {
      added.push(after[j]!)
      j++
    }
  }
  return { added, survives: lcs[0]![0] === n }
}

/** Lo que agrega C2 a `delete_china_unit_state`: unidades en la fase y unidades con la fase en su historial. */
const ADDED: string[] = [
  'v_unit_count         integer;',
  'v_history_count      integer;',
  'select count(*) into v_unit_count',
  'from public.china_units where current_state_id = p_id;',
  'if v_unit_count > 0 then',
  "raise exception 'No se puede borrar «%»: % unidad(es) están en esta fase ahora mismo.',",
  "v_old.name, v_unit_count using errcode = '23514';",
  'end if;',
  'select count(distinct unit_id) into v_history_count',
  'from public.china_unit_state_history',
  'where from_state_id = p_id or to_state_id = p_id;',
  'if v_history_count > 0 then',
  "raise exception 'No se puede borrar «%»: % unidad(es) la tienen en su historial.',",
  "v_old.name, v_history_count using errcode = '23514';",
  'end if;',
]

describe('delete_china_unit_state: sólo inserciones sobre el cuerpo de C1', () => {
  it('nada entre C1 y C2 la vuelve a definir; después sólo C6 (las fases de Repuestos que la esperan)', () => {
    const files = historyFiles()
    const definers = files.filter(
      (f) =>
        read(f).includes(HEAD) ||
        read(f).includes('public.delete_china_unit_state('),
    )
    // C6 la redefine desde el cuerpo de C2 con sólo inserciones: china-parts-bodies.test.ts lo fija.
    expect(definers).toEqual([
      PREVIOUS,
      CURRENT,
      '20261004140000_china_parts.sql',
    ])
  })

  it('cada línea de código vigente sobrevive entera y en orden, y las agregadas son exactamente éstas', () => {
    const { added, survives } = insertions(
      codeLines(bodyOf(PREVIOUS)),
      codeLines(bodyOf(CURRENT)),
    )
    expect(survives).toBe(true)
    expect(added).toEqual(ADDED)
  })
})

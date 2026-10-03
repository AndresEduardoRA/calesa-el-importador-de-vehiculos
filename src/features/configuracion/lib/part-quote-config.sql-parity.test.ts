import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  columnUpdateGrants,
  partQuoteConfigProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePolicies,
} from '../../../../test/sql-parity/catalog'
import { PART_CURRENCIES } from '../../repuestos/lib/money'
import {
  BRACKET_OVERLAP_HINT,
  describeBracket,
  validateBracket,
} from './part-quote-config'

/**
 * B9 de `docs/repuestos-y-flujos.md` (§5.1, §5.3, §9.1, §12, §14 #4 y #9): la
 * configuración del cotizador de repuestos — `part_quote_settings`,
 * `part_logistics_brackets`, `part_type_box_rates` y la clave
 * `parts.quote_config.write`. Todo lo que se puede probar por comportamiento sale
 * de la sonda (`test/sql-parity/part-quote-config-probe.ts`: actores reales, dentro
 * de un `BEGIN … ROLLBACK`); lo que una sonda no puede probar —que la migración no
 * traiga valores, que cada moneda del CHECK tenga su EXCLUDE, las políticas por
 * nombre— se fija contra el catálogo y el texto.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const KEY = 'parts.quote_config.write'
const probe = partQuoteConfigProbe()
const OK = { sqlstate: null, message: null, hint: null }

const MIGRATION = '20261002330000_part_quote_config.sql'
const migrationText = fs.readFileSync(
  path.join(MIGRATIONS_DIR, MIGRATION),
  'utf8',
)

describe('la migración no trae ningún valor', () => {
  it('las tablas nacen vacías', () => {
    expect(probe.seedCounts).toEqual({ settings: 0, brackets: 0, boxes: 0 })
  })

  it('los únicos INSERT son la clave y su concesión por roles.key', () => {
    const inserts = [
      ...migrationText
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join('\n')
        .matchAll(/INSERT\s+INTO\s+"?public"?\."?(\w+)"?/gi),
    ].map((m) => m[1])
    expect(inserts.sort()).toEqual(['permissions', 'role_permissions'])
  })

  it('la clave y su concesión son idempotentes (ON CONFLICT DO NOTHING)', () => {
    const body = migrationText
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
    expect(body.match(/ON CONFLICT[^;]*DO NOTHING/gi)).toHaveLength(2)
    // Por roles.key, nunca por un uuid literal.
    expect(body).toContain(`"r"."key" = "m"."role_key"`)
  })

  it('la clave se concede a owner y admin, y a nadie más', () => {
    expect(probe.keyHolders).toEqual(['admin', 'owner'])
  })
})

describe('el límite superior pertenece al tramo (§9.1)', () => {
  it('(0, 100] y (100, 200] conviven: 100 es del primero y 100,01 del siguiente', () => {
    expect(probe.adjacent).toEqual(OK)
  })

  it('un tramo que pisa a otro se rechaza con el tramo en conflicto nombrado, no con el error crudo', () => {
    for (const outcome of [
      probe.overlapInsert,
      probe.overlapContained,
      probe.overlapUpdate,
      probe.reactivate,
    ]) {
      expect(outcome.sqlstate).toBe('23P01')
      expect(outcome.hint).toBe(BRACKET_OVERLAP_HINT)
      expect(outcome.message).not.toMatch(/exclusion constraint/)
      expect(outcome.message).toMatch(
        /^El tramo de .* se solapa con el tramo activo de /,
      )
    }
    // Los límites y el monto del OTRO tramo, tal como se lo diría a la persona.
    expect(probe.overlapInsert.message).toContain(
      'El tramo de 99 a 200 USD se solapa con el tramo activo de 0 a 100 USD (logística 30)',
    )
    expect(probe.overlapContained.message).toContain(
      'El tramo de 120,5 a 150 USD se solapa con el tramo activo de 100 a 200 USD (logística 45)',
    )
    // Editar el límite superior de un tramo hasta pisar al siguiente nombra al siguiente.
    expect(probe.overlapUpdate.message).toContain(
      'El tramo de 0 a 150 USD se solapa con el tramo activo de 100 a 200 USD (logística 45)',
    )
    // Reactivar uno desactivado nombra el activo que ahora estorba.
    expect(probe.reactivate.message).toContain(
      'El tramo de 0 a 100 USD se solapa con el tramo activo de 50 a 150 USD (logística 40)',
    )
  })

  it('un tramo inactivo no cuenta, y la moneda es por fila: el mismo rango en BOB y en USD conviven', () => {
    expect(probe.inactive).toEqual(OK)
    expect(probe.otherCurrency).toEqual(OK)
  })

  it('con el trigger apagado, el EXCLUDE de cada moneda rechaza igual: la garantía no depende del trigger', () => {
    expect(probe.backstopUsd.sqlstate).toBe('23P01')
    expect(probe.backstopUsd.message).toContain(
      'part_logistics_brackets_no_overlap_usd',
    )
    expect(probe.backstopBob.sqlstate).toBe('23P01')
    expect(probe.backstopBob.message).toContain(
      'part_logistics_brackets_no_overlap_bob',
    )
  })

  it('cada moneda que admite el CHECK tiene su propio EXCLUDE (una moneda nueva exige los dos)', () => {
    const check = sqlCheckConstraint('part_logistics_brackets_currency_chk')
    const inCheck = [...check.definition.matchAll(/'([A-Z]{3})'/g)]
      .map((m) => m[1])
      .sort()
    expect(inCheck).toEqual([...PART_CURRENCIES].sort())

    const excludes = [
      ...migrationText.matchAll(
        /"part_logistics_brackets_no_overlap_(\w+)"\s+EXCLUDE USING "gist"\s*\("numrange"\("min_cost", "max_cost", '\(\]'::"text"\) WITH &&\) WHERE \(\("is_active" AND \("currency" = '([A-Z]{3})'::"text"\)\)\)/g,
      ),
    ]
    // El sufijo del nombre es la moneda en minúscula, y cada una aparece una vez.
    expect(excludes.map((m) => m[2]).sort()).toEqual(inCheck)
    for (const [, suffix, currency] of excludes) {
      expect(suffix).toBe(currency?.toLowerCase())
    }
  })

  it('el rango es (min, max]: el espejo del límite superior es el del Excel', () => {
    expect(describeBracket({ minCost: 100, maxCost: 200 })).toBe(
      'Más de 100 hasta 200',
    )
  })
})

describe('los CHECK y las cajas', () => {
  it('rango vacío, negativos y moneda inválida se rechazan con 23514; el espejo de TS dice lo mismo', () => {
    for (const outcome of [
      probe.emptyRange,
      probe.negativeMin,
      probe.negativeAmount,
      probe.badCurrency,
      probe.badFactor,
      probe.negativeSurcharge,
      probe.boxNegative,
    ]) {
      expect(outcome.sqlstate).toBe('23514')
    }
    const base = { amount: 30, currency: 'USD', isActive: true } as const
    expect(
      validateBracket({ ...base, minCost: 100, maxCost: 100 }),
    ).not.toBeNull()
    expect(
      validateBracket({ ...base, minCost: -1, maxCost: 100 }),
    ).not.toBeNull()
    expect(
      validateBracket({ ...base, minCost: 0, maxCost: 100, amount: -5 }),
    ).not.toBeNull()
  })

  it('una caja por (tipo, moneda): la segunda en la misma moneda choca (23505), en otra no', () => {
    expect(probe.boxDuplicate.sqlstate).toBe('23505')
    expect(probe.boxOtherCurrency).toEqual(OK)
  })

  it('el tipo de una caja no cambia, y un tipo con caja no se borra', () => {
    expect(probe.boxTypeChange.sqlstate).toBe('42501')
    expect(probe.boxTypeDelete.sqlstate).toBe('23503')
  })
})

describe('part_quote_settings sólo se agrega (§9.1)', () => {
  it('ni el dueño la actualiza ni la borra', () => {
    expect(probe.settingsUpdate.sqlstate).toBe('42501')
    expect(probe.settingsDelete.sqlstate).toBe('42501')
  })

  it('quién la cargó lo pone la base, y la vigente es la última', () => {
    expect(probe.stampColumns.sqlstate).toBe('42501')
    expect(probe.stamped).toEqual({
      createdByIsActor: true,
      latestIsLastInserted: true,
    })
  })

  it('tiene exactamente dos políticas (leer, insertar): una de UPDATE o DELETE con otro nombre la abriría', () => {
    expect(
      tablePolicies('part_quote_settings')
        .map((p) => `${p.command} ${p.permissive}`)
        .sort(),
    ).toEqual(['INSERT PERMISSIVE', 'SELECT PERMISSIVE'])
  })
})

describe('quién lee y quién escribe: sólo parts.quote_config.write', () => {
  const WITH_KEY = ['owner', 'admin', 'keyOnly'] as const
  const WITHOUT_KEY = ['advisorNone', 'readerOnly'] as const

  it('con la clave: inserta en las tres tablas y lee las tres', () => {
    for (const actor of WITH_KEY) {
      const a = probe.actors[actor]
      expect(a.insertSettings, `${actor} settings`).toEqual(OK)
      expect(a.insertBracket, `${actor} tramo`).toEqual(OK)
      expect(a.insertBox, `${actor} caja`).toEqual(OK)
      expect(a.readSettings, actor).toBeGreaterThan(0)
      expect(a.readBrackets, actor).toBeGreaterThan(0)
      expect(a.readBoxes, actor).toBeGreaterThan(0)
    }
  })

  it('sin la clave —aunque lea repuestos—: no inserta (42501) y no lee ni una fila', () => {
    for (const actor of WITHOUT_KEY) {
      const a = probe.actors[actor]
      for (const w of [a.insertSettings, a.insertBracket, a.insertBox]) {
        expect(w.sqlstate, actor).toBe('42501')
      }
      expect(a.readSettings, actor).toBe(0)
      expect(a.readBrackets, actor).toBe(0)
      expect(a.readBoxes, actor).toBe(0)
    }
  })

  it('quien sólo tiene la clave ve los tipos de pieza (para ponerles caja); un asesor sin nada no', () => {
    expect(probe.actors.keyOnly.readPartTypes).toBe(2)
    expect(probe.actors.readerOnly.readPartTypes).toBe(2)
    expect(probe.actors.advisorNone.readPartTypes).toBe(0)
  })
})

describe('el catálogo: políticas, grants, triggers y funciones', () => {
  const TABLES = {
    part_quote_settings: ['leer', 'insertar'],
    part_logistics_brackets: ['leer', 'insertar', 'editar', 'borrar'],
    part_type_box_rates: ['leer', 'insertar', 'editar', 'borrar'],
  } as const

  it('toda política es TO authenticated y pide la clave, en USING o en WITH CHECK', () => {
    for (const [table, verbs] of Object.entries(TABLES)) {
      for (const verb of verbs) {
        const policy = sqlPolicy(`${table}: ${verb}`)
        expect(policy.table, `${table}: ${verb}`).toBe(table)
        expect(policy.roles, `${table}: ${verb}`).toEqual(['authenticated'])
        expect(policy.permissive).toBe('PERMISSIVE')
        const text = `${policy.using ?? ''}${policy.withCheck ?? ''}`
        expect(text, `${table}: ${verb}`).toContain(`has_permission('${KEY}'`)
      }
    }
  })

  it('«part_types: leer» suma la clave sin quitar la de leer repuestos', () => {
    const policy = sqlPolicy('part_types: leer')
    expect(policy.roles).toEqual(['authenticated'])
    expect(policy.using).toContain("has_permission('parts.project.read'")
    expect(policy.using).toContain(`has_permission('${KEY}'`)
  })

  it('las tablas tienen sólo esas políticas (una FOR ALL con otro nombre las abriría)', () => {
    for (const [table, verbs] of Object.entries(TABLES)) {
      expect(tablePolicies(table), table).toHaveLength(verbs.length)
    }
  })

  it('GRANT UPDATE por columna: sin created_by/updated_by; la caja no cambia de tipo', () => {
    expect(columnUpdateGrants('part_logistics_brackets')).toEqual(
      ['amount', 'currency', 'is_active', 'max_cost', 'min_cost'].sort(),
    )
    expect(columnUpdateGrants('part_type_box_rates')).toEqual([
      'amount',
      'currency',
    ])
  })

  it('el trigger del solape corre antes de cada alta o edición de límites, moneda o activo', () => {
    const t = sqlTrigger('trg_part_logistics_brackets_overlap')
    expect(t.table).toBe('part_logistics_brackets')
    expect(t.timing).toBe('BEFORE')
    expect([...t.events].sort()).toEqual(['INSERT', 'UPDATE'])
    expect(t.execFunction).toContain('enforce_part_logistics_bracket_overlap')
    expect(t.enabled).toBe(true)
  })

  it('quién registró un tramo o una caja lo pone la base', () => {
    expect(
      sqlTrigger('trg_part_logistics_brackets_stamp').execFunction,
    ).toContain('stamp_part_quote_config_row')
    expect(sqlTrigger('trg_part_type_box_rates_stamp').execFunction).toContain(
      'stamp_part_quote_config_row',
    )
  })

  it('las dos funciones son SECURITY INVOKER con search_path fijo: nada se saltea la RLS', () => {
    for (const name of [
      'stamp_part_quote_config_row',
      'enforce_part_logistics_bracket_overlap',
    ]) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner, name).toBe(false)
      expect(fn.config, name).toContain('search_path=public')
    }
  })

  it('el mensaje del solape nombra el tramo en conflicto y no es el error crudo', () => {
    const src = sqlFunction('enforce_part_logistics_bracket_overlap').src
    expect(src).toContain("errcode = '23P01'")
    expect(src).toContain(`hint = '${BRACKET_OVERLAP_HINT}'`)
    expect(src).toContain('se solapa con el tramo activo')
  })
})

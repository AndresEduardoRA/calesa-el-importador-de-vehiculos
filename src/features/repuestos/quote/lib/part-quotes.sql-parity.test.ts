import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  columnUpdateGrants,
  partQuotesProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePolicies,
} from '../../../../../test/sql-parity/catalog'
import { PART_CURRENCIES } from '../../lib/money'
import { resolveLine } from './quote-engine'
import { parseQuoteSnapshot } from './quote-snapshot'

/**
 * B10 (base) de `docs/repuestos-y-flujos.md` (§5.1, §6.7, §9.2, §12): las cotizaciones
 * de repuestos — `part_quotes`, `part_quote_lines`, `create_part_quote`,
 * `accept_part_quote` y la clave `parts.quote.write`. Lo que se puede probar por
 * comportamiento sale de la sonda (`test/sql-parity/part-quotes-probe.ts`: actores
 * reales, dentro de un `BEGIN … ROLLBACK`); lo que una sonda no puede probar —que la
 * migración no traiga valores, las políticas por nombre, los grants por columna— se fija
 * contra el catálogo y el texto.
 *
 * Y el CONTRATO con el motor: la foto que guarda la base (`config_snapshot`) es la que
 * lee `parseQuoteSnapshot` y sobre la que calcula `resolveLine`.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partQuotesProbe()
const OK = { sqlstate: null, message: null, hint: null }

const MIGRATIONS = [
  '20261002340000_part_quote_log_actions.sql',
  '20261002350000_part_quote_config_rounding_sizes.sql',
  '20261002360000_part_quotes.sql',
  '20261003100000_part_quote_warehouse.sql',
] as const

function code(file: string): string {
  return fs
    .readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
}

/** El texto de la migración sin los cuerpos de sus funciones (`$$ … $$`). */
function codeOutsideFunctions(file: string): string {
  return code(file).replace(/\$\$[\s\S]*?\$\$/g, '')
}

describe('las migraciones no traen ningún valor', () => {
  it('las tablas nacen vacías', () => {
    expect(probe.seedCounts).toEqual({ quotes: 0, lines: 0, sizes: 0 })
  })

  it('fuera de los cuerpos de las funciones, los únicos INSERT son la clave y su concesión por roles.key', () => {
    for (const file of MIGRATIONS) {
      const inserts = [
        ...codeOutsideFunctions(file).matchAll(
          /INSERT\s+INTO\s+"?public"?\."?(\w+)"?/gi,
        ),
      ]
        .map((m) => m[1])
        .sort()
      expect(inserts, file).toEqual(
        file === '20261002360000_part_quotes.sql'
          ? ['permissions', 'role_permissions']
          : [],
      )
    }
  })

  it('el único INSERT en part_quotes es el de create_part_quote (dentro de la función)', () => {
    const body = sqlFunction('create_part_quote').src
    expect(body).toMatch(/insert into public\.part_quotes/i)
  })

  it('la clave se concede a owner y admin, y a nadie más', () => {
    expect(probe.keyHolders).toEqual(['admin', 'owner'])
    const text = code('20261002360000_part_quotes.sql')
    expect(text).toContain(`"r"."key" = "m"."role_key"`)
    expect(text.match(/ON CONFLICT[^;]*DO NOTHING/gi)).toHaveLength(2)
  })
})

describe('la foto de la configuración (config_snapshot)', () => {
  it('sin ninguna versión del cotizador, no se cotiza', () => {
    expect(probe.noSettings.sqlstate).toBe('55000')
    expect(probe.noSettings.hint).toBe('cotizador_sin_configurar')
    expect(probe.noSettings.message).toMatch(
      /^Falta configurar el cotizador de repuestos/,
    )
  })

  it('con USD cargado y nada en BOB: «Falta configurar en BOB»', () => {
    expect(probe.noBobConfig.sqlstate).toBe('55000')
    expect(probe.noBobConfig.hint).toBe('moneda_sin_configurar')
    expect(probe.noBobConfig.message).toMatch(/^Falta configurar en BOB\./)
  })

  it('copia lo que el cálculo usa, de ESA moneda, sólo lo activo', () => {
    const usd = probe.snapshots.usd as Record<string, unknown>
    expect(usd).toEqual({
      version: 1,
      currency: 'USD',
      settings: {
        id: 0,
        import_factor: 1.15,
        local_surcharge: 0.04,
        local_rounding: 'integer',
      },
      // El tramo inactivo (300–500) y los de BOB no entran.
      brackets: [
        { min_cost: 0, max_cost: 100, amount: 30 },
        { min_cost: 100, max_cost: 300, amount: 40 },
      ],
      box_rates: [
        {
          part_type_id: 'tipo-a',
          part_type_name: 'Sonda B10 tipo A',
          amount: 150,
        },
      ],
      // El tamaño inactivo (99) y el de BOB (160) no entran.
      box_sizes: [{ amount: 20 }, { amount: 40 }],
    })
  })

  it('una cotización en BOB usa sólo los tramos, cajas y tamaños de BOB', () => {
    const bob = probe.snapshots.bob as {
      currency: string
      brackets: { amount: number }[]
      box_rates: { amount: number }[]
      box_sizes: { amount: number }[]
    }
    expect(bob.currency).toBe('BOB')
    expect(bob.brackets.map((b) => b.amount)).toEqual([210])
    expect(bob.box_rates.map((b) => b.amount)).toEqual([840])
    expect(bob.box_sizes.map((b) => b.amount)).toEqual([160])
  })

  it('cambiar la configuración después NO altera una cotización guardada', () => {
    // Entre la foto y la relectura se cambió el factor y el redondeo, el monto de un tramo,
    // se borró otro tramo y la caja del tipo, se desactivó un tamaño y se agregó otro.
    expect(probe.frozen).toBe(true)
    expect(probe.snapshots.usdAfterChange).toEqual(probe.snapshots.usd)
    // Y la configuración sí cambió: una cotización nueva ya toma lo nuevo.
    const fresh = probe.snapshots.fresh as {
      settings: { import_factor: number; local_rounding: string }
      brackets: unknown[]
      box_rates: unknown[]
    }
    expect(fresh.settings.import_factor).toBe(2)
    expect(fresh.settings.local_rounding).toBe('none')
    expect(fresh.brackets).toHaveLength(1)
    expect(fresh.box_rates).toEqual([])
  })

  it('el motor da el mismo total con la foto guardada antes y después de cambiar la configuración, y otro con la nueva', () => {
    const line = {
      block: 'import',
      partTypeId: 'tipo-a',
      cost: 50,
      logisticsOverride: null,
      boxOverride: null,
    } as const
    // Con la foto de la cotización: 50 × 1,15 + 30 (tramo 0–100) + 150 (caja del tipo).
    const before = resolveLine(parseQuoteSnapshot(probe.snapshots.usd), line)
    const after = resolveLine(
      parseQuoteSnapshot(probe.snapshots.usdAfterChange),
      line,
    )
    expect(after).toEqual(before)
    expect(before.total).toBe(237.5)

    const fresh = resolveLine(parseQuoteSnapshot(probe.snapshots.fresh), line)
    // La configuración nueva ya no tiene la caja del tipo (la línea pide el monto) y el
    // tramo cambió de monto.
    expect(fresh.total).toBeNull()
    expect(fresh.missing).toEqual(['box'])
    expect(fresh.logisticsSuggested).toBe(99)
  })

  it('un costo 0 cae en el tramo 0–100 de la foto que guarda la base: logística 30', () => {
    const zero = resolveLine(parseQuoteSnapshot(probe.snapshots.usd), {
      block: 'import',
      partTypeId: 'tipo-a',
      cost: 0,
      logisticsOverride: null,
      boxOverride: null,
    })
    expect(zero.logisticsSuggested).toBe(30)
    expect(zero.total).toBe(30 + 150)
  })

  it('lo que sigue sin poder armarse a mano: sin permiso, sin proyecto abierto, moneda válida', () => {
    for (const outcome of [
      probe.createWithoutKey,
      probe.createWithoutProjectRead,
    ]) {
      expect(outcome.sqlstate).toBe('42501')
    }
    expect(probe.createClosedProject.sqlstate).toBe('23514')
    expect(probe.createBadCurrency.sqlstate).toBe('22023')
  })
})

describe('aceptar: un ítem por línea, una sola vez', () => {
  const a = probe.accept

  it('crea un part_items por línea en la fase inicial, con precio = total y la moneda de la cotización', () => {
    expect(a.itemsReturned).toBe(2)
    expect(a.items).toEqual([
      {
        description: 'Sonda B10 local',
        price: 114,
        currency: 'USD',
        quantity: 1,
        inInitialState: true,
        hasPartType: false,
      },
      {
        description: 'Sonda B10 parachoque',
        price: 920,
        currency: 'USD',
        quantity: 2,
        inInitialState: true,
        hasPartType: true,
      },
    ])
    expect(a.bobCurrencies).toEqual(['BOB'])
  })

  it('los repuestos nacen en el orden de las líneas (la hoja ordena por created_at, id)', () => {
    expect(a.itemsInLineOrder).toBe(true)
  })

  it('cada línea guarda el ítem que creó, y la cotización queda aceptada con una fila de auditoría', () => {
    expect(a.linesLinkedToItems).toBe(2)
    expect(a.status).toBe('accepted')
    expect(a.auditRows).toBe(1)
    expect(a.auditItems).toBe(2)
    expect(a.auditTotal).toBe(920 + 114)
  })

  it('aceptar otra vez no duplica: PT409 con un mensaje legible, y nada nuevo', () => {
    expect(a.second.sqlstate).toBe('PT409')
    expect(a.second.message).toBe(
      'La cotización ya fue aceptada: sus repuestos ya están en el proyecto.',
    )
    expect(a.itemsAfterSecond).toBe(2)
    expect(a.auditRowsAfterSecond).toBe(1)
  })

  it('rechaza sin líneas, con una línea sin total, descartada, cerrada o inexistente', () => {
    expect(a.noLines.sqlstate).toBe('23514')
    expect(a.lineWithoutTotal.sqlstate).toBe('23514')
    expect(a.lineWithoutTotal.message).toContain('Sonda B10 sin total')
    expect(a.cancelled.sqlstate).toBe('23514')
    expect(a.closedProject.sqlstate).toBe('23514')
    expect(a.ghost.sqlstate).toBe('23503')
  })

  it('con varias fases iniciales pide cuál; una que no es inicial tampoco vale', () => {
    expect(a.twoInitialStates.sqlstate).toBe('22023')
    expect(a.twoInitialStatesWrongState.sqlstate).toBe('22023')
    expect(a.twoInitialStatesChosen).toEqual(OK)
  })

  it('pide parts.quote.write Y parts.project.write', () => {
    expect(a.withoutProjectWrite.sqlstate).toBe('42501')
    expect(a.withoutQuoteWrite.sqlstate).toBe('42501')
  })

  it('el conflicto es PT409 y nunca 40001 (PostgREST reintenta 40001)', () => {
    const src = sqlFunction('accept_part_quote').src
    expect(src).toContain("errcode = 'PT409'")
    expect(src).not.toMatch(/errcode\s*=\s*'40001'/)
  })
})

describe('lo que no se escribe directo', () => {
  const d = probe.direct

  it('no hay INSERT de cotización; la foto, el estado, el proyecto y la moneda no se tocan', () => {
    for (const outcome of [
      d.insertQuote,
      d.updateSnapshot,
      d.updateStatus,
      d.updateProject,
      d.updateCurrency,
    ]) {
      expect(outcome.sqlstate).toBe('42501')
    }
    expect(d.updateNotesDraft).toEqual(OK)
  })

  it('una línea no cambia de cotización ni escribe su ítem', () => {
    expect(d.moveLine.sqlstate).toBe('42501')
    expect(d.writePartItemId.sqlstate).toBe('42501')
  })

  it('lo aceptado no se edita ni se borra, ni se le agregan líneas', () => {
    expect(d.updateNotesAccepted).toBe(0)
    expect(d.updateLineAccepted).toBe(0)
    expect(d.deleteAccepted).toBe(0)
    expect(d.deleteLineAccepted).toBe(0)
    expect(d.insertLineAccepted.sqlstate).toBe('42501')
    expect(d.insertLineDraft).toEqual(OK)
  })

  it('borrar un borrador se lleva sus líneas', () => {
    expect(d.deleteDraftCascades).toEqual({ quotes: 0, lines: 0 })
  })

  it('un proyecto con cotizaciones no se borra', () => {
    expect(d.deleteProjectWithQuotes.sqlstate).toBe('23514')
    expect(d.deleteProjectWithQuotes.message).toMatch(/dependen de él/)
  })
})

describe('quién lee y quién escribe', () => {
  const { actors, writers } = probe

  it('quien cotiza (y el dueño y el admin) lee las cotizaciones, sus líneas y la configuración', () => {
    for (const actor of ['owner', 'admin', 'quoteOnly'] as const) {
      const a = actors[actor]
      expect(a.readQuotes, actor).toBeGreaterThan(0)
      expect(a.readLines, actor).toBeGreaterThan(0)
      expect(a.readSettings, actor).toBeGreaterThan(0)
      expect(a.readBrackets, actor).toBeGreaterThan(0)
      expect(a.readBoxes, actor).toBeGreaterThan(0)
      expect(a.readSizes, actor).toBeGreaterThan(0)
      expect(a.readPartTypes, actor).toBeGreaterThan(0)
    }
  })

  it('parts.cost.read abre las cotizaciones (llevan costos) pero no la configuración', () => {
    const a = actors.costOnly
    expect(a.readQuotes).toBeGreaterThan(0)
    expect(a.readLines).toBeGreaterThan(0)
    expect(a.readSettings).toBe(0)
    expect(a.readBrackets).toBe(0)
    expect(a.readBoxes).toBe(0)
    expect(a.readSizes).toBe(0)
  })

  it('leer repuestos, o escribirlos, no abre ni una cotización ni la configuración', () => {
    for (const actor of ['readerOnly', 'projectWriteOnly'] as const) {
      const a = actors[actor]
      expect(a.readQuotes, actor).toBe(0)
      expect(a.readLines, actor).toBe(0)
      expect(a.readSettings, actor).toBe(0)
      expect(a.readBrackets, actor).toBe(0)
      expect(a.readBoxes, actor).toBe(0)
      expect(a.readSizes, actor).toBe(0)
    }
  })

  it('sólo quien tiene parts.quote.write crea cotizaciones y escribe líneas', () => {
    expect(writers.quoteOnly.createQuote).toEqual(OK)
    expect(writers.quoteOnly.insertLine).toEqual(OK)
    for (const actor of ['costOnly', 'readerOnly'] as const) {
      expect(writers[actor].createQuote.sqlstate, actor).toBe('42501')
      expect(writers[actor].insertLine.sqlstate, actor).toBe('42501')
    }
  })
})

describe('el catálogo: políticas, grants, triggers y funciones', () => {
  it('toda política es TO authenticated y pide su clave', () => {
    const expectations: Record<string, string[]> = {
      'part_quotes: leer': ['parts.quote.write', 'parts.cost.read'],
      'part_quotes: editar': ['parts.quote.write'],
      'part_quotes: borrar': ['parts.quote.write'],
      'part_quote_lines: leer': ['parts.quote.write', 'parts.cost.read'],
      'part_quote_lines: insertar': ['parts.quote.write'],
      'part_quote_lines: editar': ['parts.quote.write'],
      'part_quote_lines: borrar': ['parts.quote.write'],
    }
    for (const [name, keys] of Object.entries(expectations)) {
      const policy = sqlPolicy(name)
      expect(policy.roles, name).toEqual(['authenticated'])
      expect(policy.permissive, name).toBe('PERMISSIVE')
      const text = `${policy.using ?? ''}${policy.withCheck ?? ''}`
      for (const key of keys) {
        expect(text, name).toContain(`has_permission('${key}'`)
      }
    }
  })

  it('escribir exige que la cotización sea un borrador', () => {
    for (const name of [
      'part_quotes: editar',
      'part_quotes: borrar',
      'part_quote_lines: insertar',
      'part_quote_lines: editar',
      'part_quote_lines: borrar',
    ]) {
      const policy = sqlPolicy(name)
      expect(`${policy.using ?? ''}${policy.withCheck ?? ''}`, name).toContain(
        "'draft'",
      )
    }
  })

  it('part_quotes NO tiene política de INSERT: se crea con create_part_quote', () => {
    expect(
      tablePolicies('part_quotes')
        .map((p) => p.command)
        .sort(),
    ).toEqual(['DELETE', 'SELECT', 'UPDATE'])
    expect(tablePolicies('part_quote_lines')).toHaveLength(4)
  })

  it('la configuración la lee también quien cotiza, sin quitarle la clave de configurar', () => {
    for (const name of [
      'part_quote_settings: leer',
      'part_logistics_brackets: leer',
      'part_type_box_rates: leer',
      'part_box_sizes: leer',
      'part_types: leer',
    ]) {
      const policy = sqlPolicy(name)
      expect(policy.roles, name).toEqual(['authenticated'])
      expect(policy.using, name).toContain("has_permission('parts.quote.write'")
    }
    for (const name of [
      'part_quote_settings: leer',
      'part_logistics_brackets: leer',
      'part_type_box_rates: leer',
      'part_box_sizes: leer',
      'part_types: leer',
    ]) {
      const using = sqlPolicy(name).using ?? ''
      expect(using, name).toMatch(
        /has_permission\('parts\.(quote_config\.write|project\.read)'/,
      )
    }
  })

  it('los tamaños de caja tienen las cuatro políticas por parts.quote_config.write', () => {
    expect(tablePolicies('part_box_sizes')).toHaveLength(4)
    for (const verb of ['insertar', 'editar', 'borrar']) {
      const policy = sqlPolicy(`part_box_sizes: ${verb}`)
      expect(policy.roles).toEqual(['authenticated'])
      expect(`${policy.using ?? ''}${policy.withCheck ?? ''}`).toContain(
        "has_permission('parts.quote_config.write'",
      )
    }
  })

  it('GRANT UPDATE por columna: de una cotización sólo la nota y la bodega; de una línea, no el quote_id ni el ítem', () => {
    // La nota y la bodega de origen (20261003100000); nada más.
    expect(columnUpdateGrants('part_quotes')).toEqual([
      'notes',
      'warehouse_company_id',
    ])
    const lines = columnUpdateGrants('part_quote_lines')
    for (const forbidden of [
      'id',
      'quote_id',
      'part_item_id',
      'created_by',
      'updated_by',
      'created_at',
    ]) {
      expect(lines, forbidden).not.toContain(forbidden)
    }
    expect(lines).toEqual(
      expect.arrayContaining(['cost', 'total', 'logistics_used', 'box_used']),
    )
    expect(columnUpdateGrants('part_box_sizes')).toEqual([
      'amount',
      'currency',
      'is_active',
    ])
  })

  it('quién registró lo pone la base', () => {
    for (const name of [
      'trg_part_quotes_stamp',
      'trg_part_quote_lines_stamp',
      'trg_part_box_sizes_stamp',
    ]) {
      expect(sqlTrigger(name).execFunction, name).toContain(
        'stamp_part_quote_config_row',
      )
    }
  })

  it('las dos funciones son SECURITY DEFINER con search_path fijo y el gate escrito adentro', () => {
    for (const name of ['create_part_quote', 'accept_part_quote']) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner, name).toBe(true)
      expect(fn.config, name).toContain('search_path=public')
      expect(fn.src, name).toContain('assert_authenticated')
      expect(fn.src, name).toContain('has_permission')
    }
    expect(sqlFunction('accept_part_quote').src).toContain(
      "has_permission('parts.project.write')",
    )
  })

  it('la moneda, el estado y el redondeo se limitan por CHECK', () => {
    const check = (name: string) => sqlCheckConstraint(name).definition
    expect(
      [...check('part_quotes_currency_chk').matchAll(/'([A-Z]{3})'/g)]
        .map((m) => m[1])
        .sort(),
    ).toEqual([...PART_CURRENCIES].sort())
    expect(check('part_box_sizes_currency_chk')).toContain('BOB')
    expect(check('part_quotes_status_chk')).toContain('draft')
    expect(check('part_quote_settings_local_rounding_check')).toMatch(
      /none.*integer|integer.*none/,
    )
    expect(check('part_quote_lines_block_chk')).toMatch(/import.*local/)
  })
})

describe('la bodega de origen de la cotización (20261003100000)', () => {
  const WAREHOUSE = '20261003100000_part_quote_warehouse.sql'

  it('la migración no trae datos ni políticas nuevas y repite el REVOKE de la función nueva', () => {
    const text = code(WAREHOUSE)
    expect(text).not.toMatch(/\bINSERT\s+INTO\b/i)
    expect(text).not.toMatch(/\bUPDATE\s+"?public"?\./i)
    expect(text).not.toMatch(/\bCREATE\s+POLICY\b/i)
    expect(text).toContain(
      'REVOKE ALL ("warehouse_company_id") ON TABLE "public"."part_quotes" FROM "anon"',
    )
    expect(text).toContain(
      'REVOKE ALL ON FUNCTION "public"."enforce_part_quote_warehouse"() FROM "anon"',
    )
    expect(text).toContain(
      'REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM "anon"',
    )
  })

  it('una empresa compartida entra; una privada o inexistente se rechaza; quitarla siempre se puede', () => {
    expect(probe.warehouse.setShared).toEqual(OK)
    expect(probe.warehouse.setNull).toEqual(OK)
    for (const outcome of [
      probe.warehouse.setPrivate,
      probe.warehouse.setGhost,
    ]) {
      expect(outcome.sqlstate).toBe('23514')
      expect(outcome.message).toMatch(
        /no existe o no es una empresa compartida/,
      )
    }
  })

  it('el trigger es DEFINER con search_path fijo, sin EXECUTE para nadie, y sólo mira cuando la columna cambia', () => {
    const fn = sqlFunction('enforce_part_quote_warehouse')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    expect(fn.src).toContain('is distinct from old.warehouse_company_id')
    expect(sqlTrigger('trg_part_quotes_warehouse').execFunction).toContain(
      'enforce_part_quote_warehouse',
    )
  })

  it('en una aceptada, o sin parts.quote.write, la bodega no cambia', () => {
    expect(probe.warehouse.updateAccepted).toBe(0)
    expect(probe.warehouse.updateWithoutQuoteWrite).toBe(0)
  })

  it('quien cotiza ve el nombre de la bodega (aunque pase a privada); quien sólo lee repuestos, no', () => {
    expect(probe.warehouse.namedFor).toEqual({ quoteOnly: 1, readerOnly: 0 })
    expect(probe.warehouse.namedForAfterPrivate).toEqual({
      quoteOnly: 1,
      readerOnly: 0,
    })
    const names = sqlFunction('parts_contact_names').src
    expect(names).toMatch(
      /has_permission\('parts\.quote\.write'\)\s+or\s+public\.has_permission\('parts\.cost\.read'\)/,
    )
    expect(names).toContain('part_quotes')
  })

  it('una cotización cuya bodega pasó a privada se sigue guardando; borrar la empresa deja la bodega sin elegir', () => {
    expect(probe.warehouse.updateNotesAfterPrivate).toEqual(OK)
    expect(probe.warehouse.afterCompanyDelete).toBeNull()
  })
})

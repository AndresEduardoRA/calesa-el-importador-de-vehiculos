import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  chinaScreensProbe,
  migrationFiles,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * C3 de `docs/flujos-por-origen.md` (§2.2, §2.4, §12): lo que las pantallas le piden a la base,
 * que son dos cosas ADITIVAS (migración `20261004100000_china_screens.sql`):
 *
 *  - **El cliente de una venta sin lead.** `create_china_units_from_quote` suma un cuarto
 *    argumento, `p_client_name`. Con lead se comporta exactamente igual que en C2 (el nombre se
 *    ignora); sin lead pide el nombre; sin nombre responde lo mismo que en C2. Los tests de C2
 *    (`china-units.sql-parity.test.ts`) no cambian y siguen pasando contra la firma nueva.
 *  - **`china_flow_counts()`**: cuántas unidades hay en cada fase y cuántas la tienen en su
 *    historial, para la pestaña China de `/configuracion/flujos` (gemela de `part_flow_counts`).
 *
 * Lee el catálogo congelado y la sonda `china-screens-probe.ts`; no necesita la base levantada.
 */

const probe = chinaScreensProbe()
const facts = probe.facts as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function call(name: string) {
  const outcome = probe.cases[name]
  if (outcome == null) {
    throw new Error(`La sonda no tiene el caso «${name}»`)
  }
  return outcome
}

const NO_NAME_MESSAGE =
  'La cotización no tiene un cliente (lead) vinculado: vinculalo antes de crear unidades, porque cada unidad lleva el nombre de su cliente.'

describe('create_china_units_from_quote: el cliente de una venta sin lead', () => {
  it('es UNA sola función, con el cuarto argumento: el DROP de la firma vieja no dejó dos candidatas', () => {
    expect(facts['signatures']).toEqual([
      'p_quote_id uuid, p_count integer, p_state_id uuid, p_client_name text',
    ])
    expect(sqlFunction('create_china_units_from_quote').args).toBe(
      'p_quote_id uuid, p_count integer, p_state_id uuid, p_client_name text',
    )
  })

  it('sin lead y sin nombre —nulo, vacío o en blanco, tabulaciones incluidas— responde lo MISMO que C2', () => {
    for (const name of ['noLeadNoName', 'noLeadEmptyName', 'noLeadBlankName']) {
      expect(call(name), name).toEqual({
        sqlstate: '23514',
        message: NO_NAME_MESSAGE,
      })
    }
  })

  it('un nombre de más de 200 caracteres se rechaza; uno de exactamente 200 pasa', () => {
    expect(call('noLeadLongName')).toEqual({
      sqlstate: '23514',
      message:
        'El nombre del cliente es demasiado largo (máximo 200 caracteres).',
    })
    expect(call('noLeadName200')).toEqual({ sqlstate: null, message: null })
  })

  it('quien no tiene china.unit.write no crea, con nombre o sin él', () => {
    for (const name of ['noLeadNameNoKeyReadOnly', 'noLeadNameNoKeyNone']) {
      expect(call(name), name).toEqual({
        sqlstate: '42501',
        message: 'No tenés permiso para crear unidades China.',
      })
    }
  })

  it('nada se creó con ninguno de los rechazos', () => {
    expect(facts['afterRejections']).toBe(0)
  })

  it('con nombre, la unidad nace con ese cliente (sin espacios sobrantes), sin lead y sin celular, y con su historial y su auditoría', () => {
    expect(facts['named']).toEqual({
      created: 1,
      // [cliente, tieneLead, celular]
      units: [['Cliente Tecleado', false, null]],
      state: 'Sonda C3 inicial',
      historyRows: 1,
      modelLabel: 'Sonda C3 Modelo 2025',
      quoteLinked: true,
      auditCreated: 1,
    })
  })

  it('quien la crea tiene sólo china.unit.write: no necesita leer unidades ni el lead', () => {
    // `named` lo creó a2, con esa única clave, y salió bien (arriba).
    expect(facts['named'].created).toBe(1)
  })

  it('la cota sigue siendo la de siempre: la segunda llamada con la venta completa no duplica nada', () => {
    expect(call('namedSecondCall')).toEqual({
      sqlstate: '23514',
      message: 'Esta venta ya tiene su unidad',
    })
  })

  it('las unidades de una venta sin lead nacen iguales: las dos con el nombre', () => {
    expect(facts['twoUnits']).toEqual({
      created: 2,
      units: [
        ['Cliente de dos', false, null],
        ['Cliente de dos', false, null],
      ],
    })
  })
})

describe('create_china_units_from_quote: con lead se comporta exactamente igual que en C2', () => {
  it('p_client_name se IGNORA: el nombre es el del lead y el vínculo, el lead de la cotización', () => {
    expect(facts['withLeadIgnoresName']).toEqual({
      created: 1,
      // El owner no tiene acceso al lead: el celular NO viaja.
      units: [['Sonda C3 Cliente del lead', true, null]],
    })
  })

  it('el celular sigue viajando sólo para quien tiene acceso al lead', () => {
    expect(facts['withLeadWriterSeesPhone']).toEqual({
      created: 1,
      units: [['Sonda C3 Cliente del lead', true, '+59170000333']],
    })
  })
})

// ── El cuerpo: sólo inserciones sobre el de C2 ────────────────────────────────

const PREVIOUS = '20261003230000_china_units.sql'
const CURRENT = '20261004100000_china_screens.sql'
const HEAD =
  'CREATE OR REPLACE FUNCTION "public"."create_china_units_from_quote"('

function read(file: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
}

function bodyOf(file: string): string {
  const sql = read(file)
  const start = sql.indexOf(HEAD)
  expect(
    start,
    `${file} no define create_china_units_from_quote`,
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
  return { added, removed: n - lcs[0]![0]!, survives: lcs[0]![0] === n }
}

/** La única línea de C2 que C3 reemplaza: el INSERT toma el nombre de `v_name`, no de `v_lead`. */
const REPLACED =
  '(p_quote_id, v_quote.catalog_vehicle_id, v_label, v_quote.lead_id, v_lead.full_name,'

const ADDED: string[] = [
  'v_name      text;',
  "v_name := nullif(btrim(coalesce(p_client_name, ''), E' \\t\\r\\n'), '');",
  'if v_name is null then',
  'if char_length(v_name) > 200 then',
  "raise exception 'El nombre del cliente es demasiado largo (máximo 200 caracteres).'",
  "using errcode = '23514';",
  'end if;',
  'v_phone := null;',
  'else',
  'v_name := v_lead.full_name;',
  'end if;',
  '(p_quote_id, v_quote.catalog_vehicle_id, v_label, v_quote.lead_id, v_name,',
]

describe('create_china_units_from_quote: el cuerpo de C3 es el de C2 con inserciones', () => {
  it('nada entre C2 y C3 la vuelve a definir, y C3 es la última definición', () => {
    const definers = migrationFiles().filter((f) => read(f).includes(HEAD))
    expect(definers).toEqual([PREVIOUS, CURRENT])
  })

  it('cada línea de código de C2, salvo UNA, sobrevive entera y en orden; las agregadas son exactamente éstas', () => {
    const before = codeLines(bodyOf(PREVIOUS)).filter((l) => l !== REPLACED)
    const { added, survives } = insertions(before, codeLines(bodyOf(CURRENT)))
    expect(survives).toBe(true)
    expect(added).toEqual(ADDED)
  })

  it('la rama del lead conserva el celular de get_lead_phone y el rechazo de un lead que ya no existe', () => {
    const { src } = sqlFunction('create_china_units_from_quote')
    expect(src).toMatch(/public\.get_lead_phone\(v_quote\.lead_id\)/)
    expect(src).toMatch(/is distinct from v_lead\.primary_phone/)
    expect(src).toContain('El cliente (lead) de la cotización ya no existe')
  })
})

// ── china_flow_counts ─────────────────────────────────────────────────────────

describe('china_flow_counts (conteos por fase de la pestaña China de flujos)', () => {
  it('SECURITY DEFINER con search_path fijo; candados de sesión y luego una de las dos claves', () => {
    const { src, securityDefiner, config } = sqlFunction('china_flow_counts')
    expect(securityDefiner).toBe(true)
    expect(config).toContain('search_path=public')
    const session = src.indexOf('assert_authenticated')
    const blocked = src.indexOf('assert_not_blocked')
    const flows = src.indexOf("has_permission('flows.china.write')")
    const read = src.indexOf("has_permission('china.unit.read')")
    expect(session).toBeGreaterThanOrEqual(0)
    expect(blocked).toBeGreaterThan(session)
    expect(flows).toBeGreaterThan(blocked)
    expect(read).toBeGreaterThan(blocked)
  })

  it('devuelve sólo agregados por fase: ningún id de unidad, cliente ni cotización', () => {
    const { src } = sqlFunction('china_flow_counts')
    expect(src).not.toMatch(/client_|lead_|vin\b|quote_id|model_label/)
    expect(src).not.toMatch(/select\s+u\.id\b/)
    expect(facts['counts'].columns).toEqual([
      'state_id',
      'unit_count',
      'history_count',
    ])
  })

  it('no nombra tablas de la papelera', () => {
    const { src } = sqlFunction('china_flow_counts')
    expect(src).not.toMatch(/\bvehicles\b|\bquotes\b|catalog_vehicles/)
  })

  it('cuenta unidades paradas e historial, una vez por unidad, con los mismos números con los que delete_china_unit_state rechaza', () => {
    // [paradas, con la fase en su historial]. La inicial: 3 paradas ahora (la entrada de alta de
    // las 5 que existen, una vez por unidad); «destino»: 1 parada y 2 que pasaron; «vacía»: 1.
    const expected = {
      'Sonda C3 inicial': [3, 5],
      'Sonda C3 destino': [1, 2],
      'Sonda C3 vacía': [1, 1],
    }
    expect(facts['counts'].owner).toEqual(expected)
    expect(call('deleteStateWithUnits')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C3 inicial»: 3 unidad(es) están en esta fase ahora mismo.',
    })
    expect(facts['counts'].rows).toBe(true)
  })

  it('quien sólo configura el flujo no lee unidades, pero ve los mismos números (la RLS le daría ceros)', () => {
    expect(facts['counts'].flowKeyOnlyReadsUnits).toBe(0)
    expect(facts['counts'].flowKeyOnly).toEqual(facts['counts'].owner)
  })

  it('quien sólo lee unidades ve los mismos números', () => {
    expect(facts['counts'].readKeyOnly).toEqual(facts['counts'].owner)
  })

  it('sin ninguna de las dos claves, 42501 (también con china.unit.write sola); anon no ejecuta', () => {
    for (const name of ['countsNoKey', 'countsWriteKeyOnly']) {
      expect(call(name), name).toEqual({
        sqlstate: '42501',
        message: 'No tenés permiso para ver el flujo China.',
      })
    }
    expect(call('countsAnon').sqlstate).toBe('42501')
  })
})

// ── china_contact_names ───────────────────────────────────────────────────────

describe('china_contact_names (la naviera de una unidad, para quien sólo la lee)', () => {
  it('SECURITY DEFINER con search_path fijo; candados de sesión y luego china.unit.read', () => {
    const { src, securityDefiner, config } = sqlFunction('china_contact_names')
    expect(securityDefiner).toBe(true)
    expect(config).toContain('search_path=public')
    const session = src.indexOf('assert_authenticated')
    const blocked = src.indexOf('assert_not_blocked')
    const read = src.indexOf("has_permission('china.unit.read')")
    expect(session).toBeGreaterThanOrEqual(0)
    expect(blocked).toBeGreaterThan(session)
    expect(read).toBeGreaterThan(blocked)
  })

  it('quien lee unidades pero no ve el directorio de contactos igual ve el nombre de la naviera usada, y no la que ninguna unidad usa', () => {
    expect(facts['contactNames'].readerSeesCompaniesDirectly).toBe(0)
    expect(facts['contactNames'].readerNames).toEqual([
      'Sonda C3 Naviera usada',
    ])
  })

  it('devuelve sólo id y name, acotada a los ids que se le pasan: sin ids no vuelca el directorio', () => {
    expect(facts['contactNames'].columns).toEqual(['p_ids', 'id', 'name'])
    expect(facts['contactNames'].noIds).toBe(0)
  })

  it('sigue nombrando a una empresa que pasó a privada después de usarse', () => {
    expect(facts['contactNames'].afterPrivate).toEqual([
      'Sonda C3 Naviera usada',
    ])
  })

  it('sin china.unit.read (también con china.unit.write sola) da 42501; anon no ejecuta', () => {
    for (const name of ['contactNamesWriteKeyOnly', 'contactNamesNoKey']) {
      expect(call(name), name).toEqual({
        sqlstate: '42501',
        message: 'No tenés permiso para ver las unidades China.',
      })
    }
    expect(call('contactNamesAnon').sqlstate).toBe('42501')
  })

  it('no nombra tablas de la papelera', () => {
    const { src } = sqlFunction('china_contact_names')
    expect(src).not.toMatch(/\bvehicles\b|\bquotes\b|catalog_vehicles/)
  })
})

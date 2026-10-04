import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  migrationFiles,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * D1 (docs/flujos-por-origen.md §9, §10.2, §12): **qué conserva y qué cambia cada objeto que D1
 * redefine** (`supabase/migrations/20261004160000_china_stalled_units.sql`). Es lo que garantiza que
 * la edición de una fase de China sigue siendo la de C6 y que la regla «soportada» de USA no se
 * movió: cada línea de código vigente sobrevive entera y en orden salvo las que se QUITAN, y las que
 * se AGREGAN son una lista literal.
 *
 * Ninguno de los dos objetos está en producción (la tanda de flujos tampoco). `update_china_unit_state`
 * se toca SÓLO con inserciones (la clave nueva, como en `update_vehicle_state`); `_flow_supports`
 * cambia la única expresión que decía «sólo USA». Los comentarios cambian y se ignoran, igual que los
 * espacios de alineación. Lo que las inserciones HACEN lo miden la sonda de D1 y
 * `china-stale.sql-parity.test.ts`.
 *
 * El cron de USA (`notify_stalled_logistics_vehicles`) NO está en esta lista: D1 no lo toca, y
 * `stale-threshold.sql-parity.test.ts` sigue fijando su cuerpo línea por línea contra el de F1.
 */

const CURRENT = '20261004160000_china_stalled_units.sql'

function read(file: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
}

/** El cuerpo (entre `AS $$` y `$$;`) de la definición que empieza con `head` en `file`. */
function bodyOf(file: string, head: string): string {
  const sql = read(file)
  const start = sql.indexOf(head)
  expect(start, `${file} no define ${head}`).toBeGreaterThanOrEqual(0)
  const open = sql.indexOf('AS $$', start)
  const end = sql.indexOf('\n$$;', open)
  return sql.slice(open + 'AS $$'.length, end)
}

/** Las líneas de código: sin comentarios de línea, sin líneas en blanco y con una sola forma de espacios. */
function codeLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l !== '' && !l.startsWith('--'))
}

/** Qué se quita y qué se agrega de `before` a `after` (subsecuencia común más larga). */
function diff(before: string[], after: string[]) {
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
  const removed: string[] = []
  const added: string[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      i++
      j++
    } else if (j >= m || (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) {
      removed.push(before[i]!)
      i++
    } else {
      added.push(after[j]!)
      j++
    }
  }
  return { removed, added }
}

interface BodyChange {
  /** La migración que definía el cuerpo vigente hasta C6 (o F1). */
  previous: string
  /** Cómo empieza su definición (sin el cuerpo), igual en las dos migraciones. */
  head: string
  /** Las líneas de código vigentes que D1 quita (o reescribe: entran de nuevo en `added`). */
  removed: string[]
  /** Las líneas de código que D1 agrega. */
  added: string[]
}

const CHANGES: Record<string, BodyChange> = {
  update_china_unit_state: {
    previous: '20261004140000_china_parts.sql',
    head: 'CREATE OR REPLACE FUNCTION public.update_china_unit_state(',
    removed: [],
    added: [
      'v_stale_after_days integer;',
      "'stale_after_days',",
      "v_stale_after_days := case when p_patch ? 'stale_after_days'",
      "then (p_patch ->> 'stale_after_days')::integer",
      'else v_old.stale_after_days end;',
      'and v_stale_after_days is not distinct from v_old.stale_after_days',
      "'stale_after_days', v_prev.stale_after_days,",
      'stale_after_days = v_stale_after_days,',
      "'stale_after_days', v_old.stale_after_days,",
      "'stale_after_days', v_stale_after_days,",
    ],
  },
  _flow_supports: {
    previous: '20261003140000_flow_rules.sql',
    head: 'CREATE OR REPLACE FUNCTION "public"."_flow_supports"(',
    // La única línea de código del cuerpo vigente es la expresión de «sólo USA».
    removed: [
      "select p_flow = 'usa'",
      "and p_rule in ('logistics', 'stale_alert', 'public_showcase', 'client_portal');",
    ],
    added: [
      "select (p_flow = 'usa'",
      "and p_rule in ('logistics', 'stale_alert', 'public_showcase', 'client_portal'))",
      "or (p_flow = 'china' and p_rule = 'stale_alert');",
    ],
  },
}

describe.each(Object.entries(CHANGES))(
  '%s en D1: el cuerpo de antes sobrevive salvo lo que D1 quita, y lo agregado es esto',
  (name, change) => {
    it('D1 es su última definición y la anterior es la que se dice (nada la redefine en el medio)', () => {
      const definers = migrationFiles().filter((f) =>
        read(f).includes(change.head),
      )
      expect(definers.slice(-2)).toEqual([change.previous, CURRENT])
    })

    it('cada línea de código vigente sobrevive entera y en orden, salvo las quitadas; las agregadas son una lista literal', () => {
      const { removed, added } = diff(
        codeLines(bodyOf(change.previous, change.head)),
        codeLines(bodyOf(CURRENT, change.head)),
      )
      expect(removed).toEqual(change.removed)
      expect(added).toEqual(change.added)
    })

    it('el cuerpo vigente de la base es el de D1', () => {
      expect(codeLines(sqlFunction(name).src)).toEqual(
        codeLines(bodyOf(CURRENT, change.head)),
      )
    })
  },
)

describe('lo que D1 NO borra de lo que ya funcionaba', () => {
  it('update_china_unit_state se toca con SÓLO inserciones: los gates, el PT409 y la desmarca de la fase de llegada son los de C6', () => {
    expect(CHANGES['update_china_unit_state']!.removed).toEqual([])
    const { src } = sqlFunction('update_china_unit_state')
    for (const kept of [
      "has_permission('flows.china.write')",
      "errcode = 'PT409'",
      'for update',
      'counts_as_parts_arrival = false',
      "'Campos no editables en la fase: %.'",
    ]) {
      expect(src, kept).toContain(kept)
    }
  })

  it('_flow_supports sigue diciendo que USA soporta las cuatro reglas, y sólo la demora en China', () => {
    const { src } = sqlFunction('_flow_supports')
    expect(src).toContain(
      "p_rule in ('logistics', 'stale_alert', 'public_showcase', 'client_portal')",
    )
    expect(src).toContain("p_flow = 'china' and p_rule = 'stale_alert'")
    // Repuestos no aparece: no soporta ninguna (el dueño decidió no avisar su demora, §13).
    expect(src).not.toContain("'parts'")
  })

  it('el valor por defecto NO cambia: la demora de China nace apagada', () => {
    const lines = codeLines(sqlFunction('_flow_rule_default').src)
    expect(lines).toEqual([
      "select p_flow = 'usa'",
      "and p_rule in ('logistics', 'stale_alert', 'public_showcase', 'client_portal');",
    ])
  })
})

describe('el cron de China cuerpo a cuerpo (la gemela del de USA)', () => {
  const { src } = sqlFunction('notify_stalled_china_units')
  const lines = codeLines(src)

  it('el umbral sale de flow_stale_threshold, no de una copia', () => {
    expect(src).toContain(
      "public.flow_stale_threshold('china', cs.stale_after_days)",
    )
    expect(src).not.toContain('logistics_stale_days_default')
    expect(src).not.toContain('coalesce(cs.stale_after_days')
  })

  it('mira fases activas y no finales, sin «fase de logística»', () => {
    for (const kept of ['where cs.is_active', 'and not cs.is_final']) {
      expect(lines, kept).toContain(kept)
    }
    expect(src).not.toContain('is_logistics_phase')
  })

  it('la ventana de 72 h, los días y el filtro de «ya pasó el umbral» son los del cron de USA', () => {
    for (const kept of [
      'continue when v_row.days_in_state <= v_row.threshold;',
      "and created_at > now() - interval '72 hours'",
      "and type = 'china_unit_stalled'",
    ]) {
      expect(lines, kept).toContain(kept)
    }
  })

  it('el destinatario es quien puede mover la unidad: activo, no bloqueado, con la clave y una salida ACTIVA que sus roles pasan (sin exención por rol de sistema)', () => {
    for (const kept of [
      'where p.is_active',
      'and not p.is_blocked',
      "and rp.permission_key = 'china.unit.advance'",
      'where t.from_state_id = v_row.state_id',
      'join public.china_unit_states d on d.id = t.to_state_id and d.is_active',
    ]) {
      expect(lines, kept).toContain(kept)
    }
    // El destino manda, como en change_china_unit_state, y no hay exención por dueño o admin.
    expect(src).toContain('public.china_unit_state_allowed_roles')
    expect(src).not.toMatch(/role\s+in\s+\('admin'/)
    expect(src).not.toContain('get_my_role')
  })

  it('el aviso apunta a la unidad y no nombra al cliente', () => {
    expect(src).toContain("'china_units'")
    expect(src).not.toContain('client_name')
    expect(src).not.toContain('client_phone')
  })
})

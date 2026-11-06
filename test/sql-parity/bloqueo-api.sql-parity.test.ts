import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { bloqueoApiProbe, readMigration } from './catalog'
import {
  BLOQUEO_ACTORS,
  BLOQUEO_READ_RPCS,
  BLOQUEO_BLOCKED_ACTORS,
  BLOQUEO_BLOCKED_WITH_PROFILE,
  BLOQUEO_BUCKETS,
  BLOQUEO_READ_EXCEPTION_BUCKETS,
  BLOQUEO_READ_EXCEPTION_TABLES,
  BLOQUEO_RPCS,
  BLOQUEO_UNCHANGED_ACTORS,
  type BloqueoApiProbeSnapshot,
} from './bloqueo-api-probe'
import {
  BLOQUEO_DEFINER_ANON,
  BLOQUEO_DEFINER_UNGUARDED,
} from './bloqueo-api-definer'
import { lockExpressionProblem } from './bloqueo-api-lock'

/**
 * Un usuario BLOQUEADO no escribe ni lee por la API de PostgREST ni por Storage (docs/DECISIONES.md, 2026-11-05, «el bloqueo
 * en toda la API»). Antes de `20261105140000_bloqueo_api.sql` sólo lo frenaba la interfaz (`requireProfile` → /bloqueado):
 * 202 políticas de escritura permisivas no miraban `is_blocked`, y diez RPC DEFINER que escriben tampoco llamaban a
 * `assert_not_blocked()`. Cuatro capas:
 *
 *  1. El COMPORTAMIENTO, que mide `bloqueo-api-probe.ts` con cada actor del seed: tablas, buckets, RPC y `profiles`.
 *  2. La DIFERENCIA contra `bloqueo-api.pre.json` (la misma sonda, capturada sobre la base de ANTES de la migración): lo
 *     único que puede cambiar son las celdas de un bloqueado. Dueño, admin y asesor activos, `anon` y la vitrina, ni una.
 *  3. La RED: toda puerta abierta (una política permisiva para `authenticated`) tiene su candado, también la de mañana.
 *  4. El texto de la migración.
 *
 * El catálogo de venta (China, Oficina, dealer: ocho tablas y tres buckets) queda fuera del candado de LECTURA, a propósito:
 * ver `BLOQUEO_READ_EXCEPTION_*` en la sonda. Su escritura ya la cierran sus propias políticas.
 *
 * No necesita una base levantada: lee el catálogo congelado.
 */

const FILE = '20261105140000_bloqueo_api.sql'

type Section =
  'rls' | 'storage' | 'rpc' | 'rpcRead' | 'profiles' | 'web' | 'facts'
const SECTIONS: Section[] = [
  'rls',
  'storage',
  'rpc',
  'rpcRead',
  'profiles',
  'web',
  'facts',
]

/**
 * Tablas creadas DESPUÉS de capturar `bloqueo-api.pre.json`: no tienen celda «de antes». Su candado lo miran los demás
 * invariantes (cada tabla con RLS lleva el suyo, un bloqueado no lee nada); sólo se las excluye de la comparación celda
 * por celda. Una tabla nueva de una migración posterior a `20261105140000` se agrega acá.
 */
const CREATED_AFTER_PRE: readonly string[] = ['team_invitations']
const isAfterPre = (key: string): boolean =>
  CREATED_AFTER_PRE.some((t) => key.split('/').includes(t))

const probe = bloqueoApiProbe()
const pre = JSON.parse(
  fs.readFileSync(
    path.resolve(import.meta.dirname, 'bloqueo-api.pre.json'),
    'utf8',
  ),
) as Pick<BloqueoApiProbeSnapshot, Section>

/** De qué actor es una celda: el primer tramo de la clave, salvo en `profiles` y `facts`, donde es el último. */
function actorOf(section: Section, key: string): string {
  const parts = key.split('/')
  return section === 'profiles' || section === 'facts'
    ? (parts.at(-1) as string)
    : (parts[0] as string)
}

const DENIED_WRITE = ['deny', 'nogrant', 'blocked', 'trigger']
const NO_ROWS = ['none', 'deny', 'nogrant', 'trigger', 'blocked']

/** Las tablas y los buckets cuya lectura queda abierta a un bloqueado. */
const READ_OPEN_TABLES: readonly string[] = BLOQUEO_READ_EXCEPTION_TABLES
const READ_OPEN_BUCKETS: readonly string[] = BLOQUEO_READ_EXCEPTION_BUCKETS

describe('la sonda recorre todo el inventario', () => {
  it('las 135 tablas de public, los nueve buckets y las diez RPC, para cada uno de los ocho actores', () => {
    expect(probe.coverage.tables).toBe(135)
    expect(Object.keys(probe.rls)).toHaveLength(135 * BLOQUEO_ACTORS.length)
    expect(Object.keys(probe.storage)).toHaveLength(
      BLOQUEO_BUCKETS.length * BLOQUEO_ACTORS.length,
    )
    // Las RPC se llaman con sesión: `anon` no tiene EXECUTE y no se mide.
    expect(Object.keys(probe.rpc)).toHaveLength(
      BLOQUEO_RPCS.length * (BLOQUEO_ACTORS.length - 1),
    )
    // Y las trece DEFINER de lectura, con sesión.
    expect(Object.keys(probe.rpcRead)).toHaveLength(
      BLOQUEO_READ_RPCS.length * (BLOQUEO_ACTORS.length - 1),
    )
  })

  it('las celdas sin medida (tablas vacías aun con fixtures) están a la vista y no son del catálogo de venta', () => {
    // Ahí editar y borrar dan `none` sin decir nada. La puerta de esas tablas la cubre la red de más abajo.
    expect(probe.coverage.emptyTables.length).toBeLessThan(50)
  })
})

describe('los activos y anon no cambian en nada (celda por celda contra pre.json)', () => {
  it.each(SECTIONS)(
    '%s: dueño, admin, asesor y anon, idénticos a antes de la migración',
    (section) => {
      const now = probe[section] as Record<string, unknown>
      const before = pre[section] as Record<string, unknown>
      expect(
        Object.keys(now)
          .filter((k) => !isAfterPre(k))
          .sort(),
      ).toEqual(Object.keys(before).sort())
      const changed: string[] = []
      for (const key of Object.keys(before)) {
        const actor = actorOf(section, key)
        const unchanged =
          (BLOQUEO_UNCHANGED_ACTORS as readonly string[]).includes(actor) ||
          actor === 'update' ||
          actor === 'rpc'
        if (unchanged && now[key] !== before[key]) {
          changed.push(`${key}: ${String(before[key])} → ${String(now[key])}`)
        }
      }
      expect(changed, changed.join('\n')).toEqual([])
    },
  )

  it('la vitrina: anon lee lo mismo por las vistas de web', () => {
    expect(probe.web).toEqual(pre.web)
  })

  it('get_my_role() sigue diciendo «admin» y «owner» de los bloqueados, y NULL del que no tiene perfil: lo que frena es la política', () => {
    expect(probe.facts).toEqual(pre.facts)
    expect(probe.facts).toMatchObject({
      'getMyRole/adminBlocked': 'admin',
      'getMyRole/ownerBlocked': 'owner',
      'getMyRole/advisorBlocked': 'advisor',
      'getMyRole/noProfile': null,
    })
  })

  it('un dueño activo sigue desbloqueando al dueño bloqueado, por el UPDATE y por la RPC', () => {
    expect(probe.profiles['otroDuenoDesbloquea/update']).toBe('rows')
    expect(probe.profiles['otroDuenoDesbloquea/rpc']).toBe('ok')
  })
})

describe('un bloqueado no escribe ni lee nada, salvo su fila de profiles y el catálogo de venta', () => {
  describe.each(BLOQUEO_BLOCKED_ACTORS)('%s: tablas', (actor) => {
    const tables = Object.keys(probe.rls)
      .filter((k) => k.startsWith(`${actor}/`))
      .map((k) => k.slice(actor.length + 1))

    it('no inserta, no edita y no borra en ninguna tabla', () => {
      const bad: string[] = []
      for (const table of tables) {
        const [, ins, upd, del] = (
          probe.rls[`${actor}/${table}`] as string
        ).split('|') as [string, string, string, string]
        if (!DENIED_WRITE.includes(ins)) {
          bad.push(`${table} insertar=${ins}`)
        }
        if (!NO_ROWS.includes(upd)) {
          bad.push(`${table} editar=${upd}`)
        }
        if (!NO_ROWS.includes(del)) {
          bad.push(`${table} borrar=${del}`)
        }
      }
      expect(bad, bad.join('\n')).toEqual([])
    })

    it('no lee ninguna tabla: sólo su propia fila de profiles y las ocho del catálogo de venta, que quedan como antes', () => {
      const bad: string[] = []
      for (const table of tables) {
        const sel = (probe.rls[`${actor}/${table}`] as string).split(
          '|',
        )[0] as string
        if (READ_OPEN_TABLES.includes(table)) {
          const before = (pre.rls[`${actor}/${table}`] as string).split('|')[0]
          if (sel !== before) {
            bad.push(`${table} leer=${sel} (antes ${before})`)
          }
        } else if (table === 'profiles') {
          // La fila propia (requireProfile → /bloqueado la necesita); sin perfil no hay fila que ver.
          const want = actor === 'noProfile' ? 'none' : 'rows'
          if (sel !== want) {
            bad.push(`profiles leer=${sel} (debía ser ${want})`)
          }
        } else if (!NO_ROWS.includes(sel)) {
          bad.push(`${table} leer=${sel}`)
        }
      }
      expect(bad, bad.join('\n')).toEqual([])
    })
  })

  describe.each(BLOQUEO_BLOCKED_ACTORS)('%s: storage', (actor) => {
    it.each(BLOQUEO_BUCKETS)(
      'bucket %s: no sube, no modifica, no borra; lee sólo si es del catálogo de venta',
      (bucket) => {
        const [sel, ins, upd, del] = (
          probe.storage[`${actor}/${bucket}`] as string
        ).split('|') as [string, string, string, string]
        expect(DENIED_WRITE, `subir ${ins}`).toContain(ins)
        expect(NO_ROWS, `modificar ${upd}`).toContain(upd)
        expect(NO_ROWS, `borrar ${del}`).toContain(del)
        if (READ_OPEN_BUCKETS.includes(bucket)) {
          expect(sel).toBe(
            (pre.storage[`${actor}/${bucket}`] as string).split('|')[0],
          )
        } else {
          expect(NO_ROWS, `leer ${sel}`).toContain(sel)
        }
      },
    )
  })

  describe('las diez RPC que escribían sin mirar el bloqueo', () => {
    it.each(BLOQUEO_BLOCKED_WITH_PROFILE)(
      '%s: las diez dan 42501 «bloqueada»',
      (actor) => {
        for (const fn of BLOQUEO_RPCS) {
          expect(probe.rpc[`${actor}/${fn}`], `${actor}/${fn}`).toBe('blocked')
        }
      },
    )

    it('el usuario sin perfil queda como estaba: assert_not_blocked() no lo trata (no está bloqueado, no tiene perfil)', () => {
      for (const fn of BLOQUEO_RPCS) {
        expect(probe.rpc[`noProfile/${fn}`], fn).toBe(
          pre.rpc[`noProfile/${fn}`],
        )
        expect(probe.rpc[`noProfile/${fn}`], fn).not.toBe('blocked')
      }
    })

    it('cada una llama al guardia como PRIMERA sentencia (antes de cualquier bloque con EXCEPTION)', () => {
      expect(Object.keys(probe.catalog.rpcGuardFirst).sort()).toEqual(
        [...BLOQUEO_RPCS].sort(),
      )
      for (const fn of BLOQUEO_RPCS) {
        expect(probe.catalog.rpcGuardFirst[fn], fn).toBe(true)
      }
    })
  })

  describe('las trece DEFINER de lectura que 20261105140000 dejó fuera (B1 e I1)', () => {
    const NOTHING = ['nada', 'vacío']

    it('la sonda mide algo: con fixtures, el dueño y el admin activos reciben datos de las trece', () => {
      for (const actor of ['owner', 'admin']) {
        for (const fn of BLOQUEO_READ_RPCS) {
          expect(probe.rpcRead[`${actor}/${fn}`], `${actor}/${fn}`).toBe('dato')
        }
      }
    })

    it.each([...BLOQUEO_BLOCKED_ACTORS])(
      '%s: las trece dan NULL, false o cero filas (nunca un dato, nunca un error)',
      (actor) => {
        const bad: string[] = []
        for (const fn of BLOQUEO_READ_RPCS) {
          const cell = probe.rpcRead[`${actor}/${fn}`] as string
          if (!NOTHING.includes(cell)) {
            bad.push(`${fn}: ${cell}`)
          }
        }
        expect(bad, bad.join('\n')).toEqual([])
      },
    )

    it('un lead del asesor bloqueado: ni get_lead_phone ni get_lead_phones le dan el teléfono (B1)', () => {
      expect(probe.rpcRead['advisorBlocked/get_lead_phone']).toBe('nada')
      expect(probe.rpcRead['advisorBlocked/get_lead_phones']).toBe('nada')
      // El mismo lead, con el mismo vínculo, sigue dándoselo al asesor activo.
      expect(probe.rpcRead['advisor/get_lead_phone']).toBe('dato')
      expect(probe.rpcRead['advisor/get_lead_phones']).toBe('dato')
    })

    it('un admin bloqueado conserva el permiso de margen y la lectura de vehículos, pero la RPC ya no le contesta', () => {
      expect(probe.rpcRead['adminBlocked/get_vehicle_margin']).toBe('nada')
      expect(probe.rpcRead['adminBlocked/get_vehicle_estimate']).toBe('nada')
      expect(probe.rpcRead['adminBlocked/storage_object_refcount']).toBe('nada')
    })
  })

  describe('profiles', () => {
    it.each(BLOQUEO_BLOCKED_WITH_PROFILE)(
      '%s ve su fila y ninguna otra',
      (actor) => {
        expect(probe.profiles[`propia/${actor}`]).toBe('rows')
        expect(probe.profiles[`otras/${actor}`]).toBe('none')
      },
    )

    it('el que no tiene perfil no ve ninguna', () => {
      expect(probe.profiles['propia/noProfile']).toBe('none')
      expect(probe.profiles['otras/noProfile']).toBe('none')
    })

    it.each(['advisorBlocked', 'adminBlocked', 'ownerBlocked'])(
      '%s no se desbloquea solo (UPDATE ni RPC), no edita su perfil ni el de otro',
      (actor) => {
        expect(NO_ROWS).toContain(
          probe.profiles[`desbloquearseUpdate/${actor}`],
        )
        expect(probe.profiles[`desbloquearseUpdate/${actor}`]).not.toBe('rows')
        expect(probe.profiles[`desbloquearseRpc/${actor}`]).toBe('blocked')
        expect(NO_ROWS).toContain(probe.profiles[`editarOtroUpdate/${actor}`])
        expect(NO_ROWS).toContain(probe.profiles[`editarAvatarPropio/${actor}`])
      },
    )
  })
})

describe('la diferencia contra la base de antes: sólo cambian celdas de un bloqueado', () => {
  it('cada celda que cambió es de un bloqueado (o sin perfil); se reporta cuántas por actor y sección', () => {
    const offenders: string[] = []
    const changedBy: Record<string, number> = {}
    for (const section of SECTIONS) {
      const now = probe[section] as Record<string, unknown>
      const before = pre[section] as Record<string, unknown>
      for (const key of Object.keys(before)) {
        if (now[key] === before[key]) {
          continue
        }
        const actor = actorOf(section, key)
        if (!(BLOQUEO_BLOCKED_ACTORS as readonly string[]).includes(actor)) {
          offenders.push(
            `${section}/${key}: ${String(before[key])} → ${String(now[key])}`,
          )
        }
        changedBy[`${actor}/${section}`] =
          (changedBy[`${actor}/${section}`] ?? 0) + 1
      }
    }
    // eslint-disable-next-line no-console
    console.info(
      'celdas que cambiaron (actor/sección → cantidad):',
      JSON.stringify(changedBy, null, 1),
    )
    expect(offenders, offenders.join('\n')).toEqual([])
    // Y la migración cambió algo: la sonda en rojo sobre la base de antes no pasa este assert.
    expect(Object.keys(changedBy).length).toBeGreaterThan(0)
  })
})

describe('la red: toda puerta abierta tiene su candado (también la de mañana)', () => {
  const { locks, unlockedDoors, helper } = probe.catalog
  const lockEntries = Object.entries(locks)

  it('el ayudante caller_is_blocked(): DEFINER, sin perfil cuenta como bloqueado (true), mira profiles', () => {
    expect(helper.exists).toBe(true)
    expect(helper.securityDefiner).toBe(true)
    expect(helper.body).toContain(
      'select coalesce((select p.is_blocked from public.profiles p where p.id = auth.uid()), true)',
    )
  })

  it('cada candado es RESTRICTIVE, TO authenticated y pide que caller_is_blocked() sea falso', () => {
    expect(lockEntries.length).toBe(171)
    for (const [name, p] of lockEntries) {
      expect(p, name).toMatchObject({
        permissive: 'RESTRICTIVE',
        roles: ['authenticated'],
      })
      // La expresión ENTERA, no una subcadena (m7): `(<la forma buena>) OR true` la contiene y deja pasar a todos.
      // La forma medida es una vez por sentencia (InitPlan) y con selectividad ~1 (`<> 1` sobre un entero); las dos
      // excepciones, el candado de leer de `profiles` y el de leer de `storage.objects`, están escritas en
      // `bloqueo-api-lock.ts`.
      expect(lockExpressionProblem(name, p), name).toBeNull()
    }
    const inStorage = lockEntries.filter(([n]) =>
      n.startsWith('storage.objects.'),
    )
    expect(inStorage).toHaveLength(4)
    expect(lockEntries.length - inStorage.length).toBe(167)
  })

  it('los candados de lectura de storage dejan pasar sólo los tres buckets del catálogo de venta', () => {
    const read = locks['storage.objects.no_bloqueado_leer']
    expect(read).toBeDefined()
    const text = (read?.using ?? '').replace(/\s+/g, ' ')
    for (const bucket of BLOQUEO_READ_EXCEPTION_BUCKETS) {
      expect(text).toContain(`'${bucket}'`)
    }
    for (const bucket of BLOQUEO_BUCKETS.filter(
      (b) => !READ_OPEN_BUCKETS.includes(b),
    )) {
      expect(text).not.toContain(`'${bucket}'`)
    }
  })

  it('profiles: la fila propia sigue visible; el candado de editar y borrar no tiene excepción', () => {
    const own = Object.entries(locks).filter(([n]) =>
      n.startsWith('public.profiles.'),
    )
    expect(own.length).toBeGreaterThan(0)
    const read = own.find(([, p]) => p.cmd === 'SELECT')
    expect(read?.[1].using?.replace(/\s+/g, ' ')).toContain('auth.uid()')
    for (const [name, p] of own.filter(([, q]) => q.cmd !== 'SELECT')) {
      expect(
        `${p.using ?? ''} ${p.withCheck ?? ''}`.replace(/\s+/g, ' '),
        name,
      ).not.toContain('auth.uid()')
    }
  })

  it('ninguna puerta abierta queda sin candado, salvo el catálogo de venta (cuya escritura cierran sus propias políticas)', () => {
    const open = unlockedDoors.filter((d) => {
      const [relation] = d.split(':') as [string]
      const table = relation.replace(/^public\./, '')
      return !(
        relation.startsWith('public.') && READ_OPEN_TABLES.includes(table)
      )
    })
    expect(open, open.join('\n')).toEqual([])
  })

  it('las ocho tablas del catálogo de venta no llevan candado: su escritura ya la cierran sus propias políticas (catalog-blocked, dealer-catalog)', () => {
    for (const table of BLOQUEO_READ_EXCEPTION_TABLES) {
      expect(
        lockEntries.filter(([name]) => name.startsWith(`public.${table}.`)),
        table,
      ).toEqual([])
    }
  })
})

describe('la red, tres invariantes más: tablas sin RLS, vistas sin security_invoker y DEFINER sin guarda (I3)', () => {
  const { invariants, invariantsSelfCheck } = probe.catalog

  it('toda tabla de los esquemas expuestos con algún privilegio para authenticated tiene RLS', () => {
    // Sin RLS, el GRANT por defecto de `public` (arwdDxtm a `authenticated`) deja a todo el mundo, bloqueado incluido,
    // leer y escribir. Los candados RESTRICTIVE no existen donde no hay RLS, y la red de «una puerta, un candado» se arma
    // desde `pg_policies`: no ve una tabla que nunca activó la RLS.
    expect(invariants.tablesWithoutRls).toEqual([])
  })

  it('toda vista de public es security_invoker, y ninguna materializada la puede leer authenticated', () => {
    // Una vista sin `security_invoker` corre con los permisos de su dueño y salta la RLS de las tablas base. Las nueve de
    // `web` son la vitrina y no entran: las lee `anon` a propósito.
    expect(invariants.viewsWithoutInvoker).toEqual([])
    expect(invariants.matviewsReadable).toEqual([])
  })

  it('toda DEFINER ejecutable por authenticated llama a assert_not_blocked() o a caller_is_blocked(), o está clasificada con su motivo', () => {
    const found = invariants.definerUnguarded
    const classified = Object.keys(BLOQUEO_DEFINER_UNGUARDED)
    const unclassified = found.filter((f) => !classified.includes(f))
    const stale = classified.filter((f) => !found.includes(f))
    expect(
      unclassified,
      `DEFINER sin guarda y sin decisión: ponele assert_not_blocked()/caller_is_blocked() o clasificala en bloqueo-api-definer.ts\n${unclassified.join('\n')}`,
    ).toEqual([])
    expect(
      stale,
      `clasificadas en bloqueo-api-definer.ts pero ya no son una DEFINER ejecutable sin guarda: sacalas\n${stale.join('\n')}`,
    ).toEqual([])
  })

  it('toda DEFINER que anon puede ejecutar (directo, por PUBLIC o por pg_default_acl) está clasificada con su motivo: las guardas dejan pasar sin auth.uid()', () => {
    const found = invariants.definerAnonExecutable
    const classified = Object.keys(BLOQUEO_DEFINER_ANON)
    const unclassified = found.filter((f) => !classified.includes(f))
    const stale = classified.filter((f) => !found.includes(f))
    expect(
      unclassified,
      `DEFINER ejecutable por anon sin decisión: quitale el EXECUTE (REVOKE ALL … FROM anon) o clasificala en bloqueo-api-definer.ts\n${unclassified.join('\n')}`,
    ).toEqual([])
    expect(
      stale,
      `clasificadas para anon pero ya no las ejecuta: sacalas\n${stale.join('\n')}`,
    ).toEqual([])
    for (const d of Object.values(BLOQUEO_DEFINER_ANON)) {
      expect(d.why.trim().length).toBeGreaterThan(10)
    }
  })

  it('anon NO ejecuta ninguna de las trece de lectura, ni get_lead_phone(s), ni caller_is_blocked, ni set_user_blocked', () => {
    const forbidden = [
      ...BLOQUEO_READ_RPCS,
      'caller_is_blocked',
      'set_user_blocked',
    ].map((n) => `public.${n}`)
    const leaked = invariants.definerAnonExecutable.filter((f) =>
      forbidden.includes(f),
    )
    expect(leaked, leaked.join('\n')).toEqual([])
  })

  it('cada decisión de la lista trae su categoría y un motivo', () => {
    for (const [name, d] of Object.entries(BLOQUEO_DEFINER_UNGUARDED)) {
      expect(d.why.trim().length, name).toBeGreaterThan(10)
    }
  })

  it('el autocontrol: con una tabla sin RLS, una vista sin invoker, una materializada y una DEFINER sin guarda de prueba, cada invariante los detecta', () => {
    // La sonda los crea dentro de su BEGIN … ROLLBACK, corre las mismas consultas y anota si aparecieron.
    expect(invariantsSelfCheck).toEqual({
      tableWithoutRls: true,
      viewWithoutInvoker: true,
      matviewReadable: true,
      definerUnguarded: true,
      definerAnonExecutable: true,
    })
  })
})

describe('el comparador de la forma del candado rechaza lo que una subcadena dejaría pasar (m7)', () => {
  const good =
    '((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1)'
  const using = (u: string) => ({ cmd: 'ALL', using: u, withCheck: null })

  it('acepta la expresión exacta, con espacios de más', () => {
    expect(
      lockExpressionProblem('public.t.t: no bloqueado', using(good)),
    ).toBeNull()
    expect(
      lockExpressionProblem(
        'public.t.t: no bloqueado',
        using(`  ${good.replaceAll(' ', '  ')}\n`),
      ),
    ).toBeNull()
  })

  it.each([
    ['OR true', `(${good} OR true)`],
    ['AND true', `(${good} AND true)`],
    ['<> 0', good.replace('<> 1', '<> 0')],
    ['NOT delante', `(NOT ${good})`],
    ['sin SELECT', '(caller_is_blocked()::integer <> 1)'],
    ['un sufijo', `${good} OR (id IS NOT NULL)`],
  ])('rechaza «%s»', (_label, expr) => {
    expect(
      lockExpressionProblem('public.t.t: no bloqueado', using(expr)),
    ).not.toBeNull()
  })

  it('un INSERT lleva sólo WITH CHECK, y un UPDATE o DELETE sólo USING', () => {
    expect(
      lockExpressionProblem('public.t.t', {
        cmd: 'INSERT',
        using: null,
        withCheck: good,
      }),
    ).toBeNull()
    expect(
      lockExpressionProblem('public.t.t', {
        cmd: 'INSERT',
        using: good,
        withCheck: good,
      }),
    ).not.toBeNull()
    expect(
      lockExpressionProblem('public.t.t', {
        cmd: 'UPDATE',
        using: good,
        withCheck: 'true',
      }),
    ).not.toBeNull()
  })

  it('las dos excepciones tienen su forma propia y no aceptan la general', () => {
    expect(
      lockExpressionProblem(
        'public.profiles.profiles: no bloqueado (leer)',
        using(good),
      ),
    ).not.toBeNull()
    expect(
      lockExpressionProblem('storage.objects.no_bloqueado_leer', using(good)),
    ).not.toBeNull()
  })
})

describe('la migración: un BEGIN … COMMIT, sólo candados, un ayudante y diez RPC', () => {
  const sql = (): string => readMigration(FILE)
  const code = (): string =>
    sql()
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')

  it('es un solo BEGIN … COMMIT y arranca con lock_timeout', () => {
    expect(sql().match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(sql().match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code()).toMatch(/SET LOCAL lock_timeout\s*=\s*'5s'/)
  })

  it('no toca get_my_role(), ni reescribe una política existente, ni da GRANT a anon', () => {
    expect(code()).not.toMatch(/FUNCTION\s+public\.get_my_role/i)
    expect(code()).not.toMatch(/ALTER POLICY/i)
    expect(code()).not.toMatch(/GRANT[^;]*\bTO\s+(anon|public)\b/i)
  })

  it('cada candado es `(SELECT caller_is_blocked())::integer <> 1` (una vez por sentencia, selectividad ~1); sólo el de leer de profiles va sin sublink', () => {
    const creates = code().match(/CREATE POLICY[\s\S]*?;/g) ?? []
    const plain = creates.filter(
      (c) => !/\(SELECT public\.caller_is_blocked\(\)\)::integer <> 1/.test(c),
    )
    expect(plain).toHaveLength(1)
    expect(plain[0]).toContain('"profiles: no bloqueado (leer)"')
    expect(code()).not.toMatch(
      /\bNOT\s*\(\s*SELECT\s+public\.caller_is_blocked/i,
    )
  })

  it('cada CREATE POLICY es RESTRICTIVE y TO authenticated', () => {
    const creates = code().match(/CREATE POLICY[\s\S]*?;/g) ?? []
    expect(creates).toHaveLength(170)
    for (const c of creates) {
      expect(c).toMatch(/AS RESTRICTIVE/)
      expect(c).toMatch(/TO authenticated/)
    }
  })

  it('cada CREATE FUNCTION trae su REVOKE ALL … FROM anon, estático, con la firma', () => {
    const created = [
      ...code().matchAll(
        /CREATE OR REPLACE FUNCTION\s+public\.(\w+)\(([^)]*)\)/g,
      ),
    ]
    expect(created).toHaveLength(11)
    for (const [, name] of created) {
      expect(code(), name).toMatch(
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM anon`,
        ),
      )
    }
  })
})

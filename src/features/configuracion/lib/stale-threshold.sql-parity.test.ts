import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  flowRulesProbe,
  MIGRATIONS_DIR,
} from '../../../../test/sql-parity/catalog'
import { effectiveStaleThreshold, resolveStalePolicy } from './stale-policy'

/**
 * El umbral de demora efectivo se decide en UN lugar (docs/DECISIONES.md,
 * 2026-10-03, F1): `flow_stale_threshold()` en SQL, `effectiveStaleThreshold()`
 * en TypeScript, y 0 significa «sin alerta» (regla apagada u opt-out de la fase),
 * así que ningún lector necesita una rama propia. Este archivo fija las cuatro
 * cosas que hacen que eso siga siendo cierto:
 *
 *  1. SQL y TypeScript dan lo mismo sobre la misma tabla de casos.
 *  2. El cron toma los mismos vehículos que antes de F1 con la demora encendida y
 *     ninguno con la demora apagada. Como el dashboard y el panel de logística
 *     calculan su umbral con el espejo de TypeScript (punto 1) y la MISMA
 *     condición `días > umbral` sobre el mismo `0 = sin alerta`, los tres dan el
 *     mismo número; la comparación contra las pantallas reales corre con datos
 *     reales en `e2e/demora-lectores.spec.ts`.
 *  3. El cron cambió sólo lo que dice la migración (línea por línea).
 *  4. Nadie más calcula un umbral: ningún archivo de `src/` fuera de la lista
 *     lee `logistics_stale_days_default` ni hace `stale_after_days ?? …`.
 */

const probe = flowRulesProbe()

describe('flow_stale_threshold (SQL) y effectiveStaleThreshold (TypeScript)', () => {
  it('la tabla de casos cubre regla encendida y apagada, dos valores por defecto y umbral propio nulo, 0 y 7', () => {
    expect(probe.thresholds).toHaveLength(12)
    expect(new Set(probe.thresholds.map((c) => c.enabled))).toEqual(
      new Set([true, false]),
    )
  })

  it.each(
    flowRulesProbe().thresholds.map((c) => [
      `alerta ${c.enabled ? 'encendida' : 'apagada'}, por defecto ${c.appDefault}, propio ${c.own ?? 'null'}`,
      c,
    ]),
  )('%s', (_label, c) => {
    const policy = resolveStalePolicy({
      stored: { stale_alert: c.enabled },
      appDefaultDays: c.appDefault,
    })
    expect(effectiveStaleThreshold(policy, c.own)).toBe(c.threshold)
  })

  it('con la alerta apagada TODA fase da 0, también la que tiene umbral propio', () => {
    for (const c of probe.thresholds.filter((x) => !x.enabled)) {
      expect(c.threshold).toBe(0)
    }
  })

  it('con la alerta encendida: 0 es opt-out, nulo hereda el por defecto, un valor es el propio', () => {
    for (const c of probe.thresholds.filter((x) => x.enabled)) {
      expect(c.threshold).toBe(c.own ?? c.appDefault)
    }
  })

  it('sin valor en app_settings el fallback es 15, el mismo del SQL', () => {
    expect(
      effectiveStaleThreshold(
        resolveStalePolicy({ stored: null, appDefaultDays: null }),
        null,
      ),
    ).toBe(15)
  })
})

describe('el cron notify_stalled_logistics_vehicles', () => {
  it.each(['seedDefault', 'defaultOne', 'ownThresholds'])(
    'con flow_settings vacía toma EXACTAMENTE los vehículos que tomaba antes de F1 (%s)',
    (name) => {
      const c = probe.cron[name]!
      expect(c.candidatesMatch).toBe(true)
      expect(c.notifiedMatchesOld).toBe(true)
      expect(c.notified).toBe(c.oldStalled)
      // No es una comparación vacía.
      expect(c.oldStalled).toBeGreaterThan(0)
    },
  )

  it('los umbrales propios se respetan: uno en 0 saca a su fase y uno alto la salva', () => {
    expect(probe.cron.ownThresholds!.oldStalled).toBeLessThan(
      probe.cron.defaultOne!.oldStalled,
    )
  })

  it('con la demora apagada no notifica a nadie, aunque antes hubiera vehículos trabados', () => {
    expect(probe.cron.alertOff).toMatchObject({
      newStalled: 0,
      notified: 0,
    })
    expect(probe.cron.alertOff!.oldStalled).toBeGreaterThan(0)
  })
})

/**
 * La migración reescribe el cálculo del umbral del cron y nada más. Es el único
 * objeto de producción de F1 que cambia líneas y no sólo gana inserciones
 * (docs/flujos-por-origen.md §10.3): el motivo está en la cabecera de la migración.
 */
describe('el cron cambió sólo el cálculo del umbral (línea por línea)', () => {
  const HEAD =
    'CREATE OR REPLACE FUNCTION "public"."notify_stalled_logistics_vehicles"('

  function bodyOf(file: string): string[] {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    const start = sql.indexOf(HEAD)
    expect(start, `${file} no define el cron`).toBeGreaterThanOrEqual(0)
    const bodyStart = sql.indexOf('AS $$', start)
    const end = sql.indexOf('\n$$;', bodyStart)
    return sql
      .slice(bodyStart + 5, end)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '')
  }

  const before = bodyOf('20260907123007_remote_schema.sql')
  const after = bodyOf('20261003140000_flow_rules.sql')

  /** Líneas de `a` que no están en `b`, como multiconjunto. */
  function minus(a: string[], b: string[]): string[] {
    const rest = [...b]
    const out: string[] = []
    for (const line of a) {
      const i = rest.indexOf(line)
      if (i === -1) {
        out.push(line)
      } else {
        rest.splice(i, 1)
      }
    }
    return out
  }

  it('desaparecen sólo las líneas que alimentaban el cálculo viejo', () => {
    expect(minus(before, after)).toEqual([
      'v_default_days int;',
      'select logistics_stale_days_default into v_default_days',
      'from public.app_settings where id = 1;',
      'v_default_days := coalesce(v_default_days, 15);',
      'coalesce(vs.stale_after_days, v_default_days) as threshold,',
      '-- 0 = opt-out explícito de este estado (ver COMMENT de la columna).',
      'and coalesce(vs.stale_after_days, v_default_days) > 0',
    ])
  })

  it('se agregan sólo las dos llamadas a flow_stale_threshold y su comentario', () => {
    expect(minus(after, before)).toEqual([
      "public.flow_stale_threshold('usa', vs.stale_after_days) as threshold,",
      '-- 0 = opt-out explícito de este estado (ver COMMENT de la columna) o la',
      '-- alerta por demora apagada en el flujo USA (flow_stale_threshold).',
      "and public.flow_stale_threshold('usa', vs.stale_after_days) > 0",
    ])
  })

  it('el filtro de fases, la ventana de 72 h, los destinatarios y el texto de la notificación siguen intactos', () => {
    for (const line of [
      'and vs.is_logistics_phase',
      'and vs.is_active',
      'and not vs.is_final',
      'continue when v_row.days_in_state <= v_row.threshold;',
      "where role in ('admin','owner') and is_active and not is_blocked",
      "and created_at   > now() - interval '72 hours'",
      "'Vehículo trabado',",
    ]) {
      expect(before).toContain(line)
      expect(after).toContain(line)
    }
  })
})

/**
 * Quién puede leer el umbral. La lista es CERRADA: agregar un lector nuevo es
 * decidirlo acá, no copiar `?? STALE_DAYS_FALLBACK` en otro archivo (que es como
 * el dashboard y el panel de logística llegaron a tener cada uno su copia).
 */
describe('nadie más calcula el umbral de demora', () => {
  const SRC = path.resolve(import.meta.dirname, '../../..')

  /** Sin tests ni tipos generados. */
  function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        return sourceFiles(full)
      }
      return /\.(ts|tsx)$/.test(e.name) &&
        !/\.(test|spec)\./.test(e.name) &&
        !e.name.startsWith('database.')
        ? [full]
        : []
    })
  }
  const files = sourceFiles(SRC).map((f) => ({
    rel: path.relative(SRC, f),
    text: fs.readFileSync(f, 'utf8'),
  }))

  /**
   * Quién lee `app_settings.logistics_stale_days_default`: la política y la pantalla de configuración
   * (la pestaña USA y, desde D1, la de China, que muestra el mismo umbral heredado).
   */
  const READ_THE_DEFAULT = [
    'features/configuracion/queries/stale-policy.ts',
    'features/configuracion/queries/stale-policy.client.ts',
    'features/configuracion/queries/flujos.ts',
    'features/configuracion/queries/flujos-china.ts',
  ]

  it('sólo la política de demora lee el valor por defecto de app_settings (y la pantalla de configuración, que lo muestra)', () => {
    const readers = files
      .filter((f) => /\.select\([^)]*logistics_stale_days_default/.test(f.text))
      .map((f) => f.rel)
    expect(readers.filter((r) => !READ_THE_DEFAULT.includes(r))).toEqual([])
  })

  /**
   * La pantalla de configuración muestra el umbral CONFIGURADO de una fase (el
   * propio, o «hereda el por defecto»), no el efectivo: con la alerta apagada esa
   * columna y esa sección ni se dibujan (`rules.stale_alert`).
   */
  const SHOW_THE_CONFIGURED_THRESHOLD = [
    'features/configuracion/lib/flow-model.ts',
    'features/configuracion/components/flujos/flow-inspector.tsx',
  ]

  it('ningún lector hace `stale_after_days ?? …`: el umbral sale de effectiveStaleThreshold', () => {
    const offenders = files
      .filter(
        (f) => !f.rel.startsWith('features/configuracion/lib/stale-policy'),
      )
      .filter((f) => !SHOW_THE_CONFIGURED_THRESHOLD.includes(f.rel))
      .filter((f) => /(stale_after_days|staleAfterDays)\s*\?\?/.test(f.text))
      .map((f) => f.rel)
    expect(offenders).toEqual([])
  })

  it('el fallback de 15 días vive en una sola constante', () => {
    const offenders = files
      .filter((f) => /STALE_DAYS_FALLBACK\s*=/.test(f.text))
      .map((f) => f.rel)
    expect(offenders).toEqual(['features/configuracion/lib/stale-policy.ts'])
  })

  it('los lectores del umbral usan effectiveStaleThreshold', () => {
    const readers = [
      'features/dashboard/queries/admin-operations.ts',
      'features/logistica/queries/logistics-metrics.ts',
      'features/logistica/lib/phase-bottleneck.ts',
      'features/logistica/queries/flow-explainer.client.ts',
      'app/(logistica)/logistica/medicion/page.tsx',
    ]
    for (const rel of readers) {
      const f = files.find((x) => x.rel === rel)
      expect(f, rel).toBeDefined()
      expect(f?.text, rel).toContain('effectiveStaleThreshold')
    }
  })
})

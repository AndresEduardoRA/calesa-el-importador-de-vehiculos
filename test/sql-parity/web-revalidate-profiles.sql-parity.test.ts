import { describe, expect, it } from 'vitest'

import { readMigration, webRevalidateProfilesProbe } from './catalog'

/**
 * 20261009120000: un cambio en `public.profiles` que afecta a la web pública le avisa al sitio, como ya
 * pasa con vehículos, ajustes y guías. `web.asesores` y `web.guias` leen `profiles`, pero la función
 * `notify_web_content_revalidate()` no tenía caso para esa tabla y no había trigger.
 *
 *  1. LA MIGRACIÓN: el caso `profiles` → ["asesores","guias"] (dos de las cinco etiquetas de
 *     ../elimportador-web/src/app/api/revalidar/esquemas/entrada.ts) y el trigger por sentencia.
 *  2. LA CONDUCTA (`web-revalidate-profiles-probe.ts`): un UPDATE de cada columna de `profiles` encola, o
 *     no, el aviso en net.http_request_queue. La lista de abajo es la de las dos vistas.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const FILE = '20261009120000_web_revalidate_profiles.sql'
const migration = readMigration(FILE)

/** Lo que leen web.asesores (SELECT + WHERE) y web.guias (SELECT + JOIN), por pg_get_viewdef. */
const LISTED = [
  'id',
  'handle',
  'full_name',
  'avatar_url',
  'public_title',
  'bio',
  'public_whatsapp',
  'public_specialties',
  'public_started_at',
  'social_fb',
  'social_tiktok',
  'public_sort_order',
  'is_public_profile',
  'is_active',
  'is_blocked',
  'role',
]

describe('la migración', () => {
  it('es un solo BEGIN … COMMIT y manda las etiquetas válidas del sitio', () => {
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(migration).toContain(
      `when 'profiles' then '["asesores","guias"]'::jsonb`,
    )
  })

  it('repite el REVOKE a anon de la función (red anon-grants)', () => {
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.notify_web_content_revalidate() FROM anon;',
    )
  })
})

describe('el trigger, medido', () => {
  const probe = webRevalidateProfilesProbe()

  it.each(LISTED)('UPDATE de %s encola el aviso', (col) => {
    expect(probe.columns[col]).toBe(1)
  })

  it('un UPDATE de cualquier otra columna de profiles no encola nada', () => {
    const others = Object.entries(probe.columns)
      .filter(([col]) => !LISTED.includes(col))
      .map(([, queued]) => queued)
    expect(others.length).toBeGreaterThan(0)
    expect(others.every((q) => q === 0)).toBe(true)
  })

  it('toda columna de la lista existe en profiles (no quedó un nombre muerto)', () => {
    for (const col of LISTED) {
      expect(Object.keys(probe.columns)).toContain(col)
    }
  })

  it('el cuerpo encolado son las etiquetas asesores y guias', () => {
    expect(probe.body).toEqual({ etiquetas: ['asesores', 'guias'] })
  })

  it('sin los secretos del vault no encola nada y no aborta el UPDATE', () => {
    expect(probe.noSecrets).toEqual({ updated: 1, queued: 0 })
  })
})

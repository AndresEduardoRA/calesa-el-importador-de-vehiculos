import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  baseDelRepo,
  CARRILES_DEL_ORQUESTADOR,
  DESFASES_DE_LOS_CARRILES,
  proyectoDelRepo,
  variablesDelCarril,
} from '../lib/stack-local.mjs'

// Cada carril (scripts/worktree/preparar.sh) corre la app y el e2e en sus puertos, y GoTrue sólo redirige a las URLs exactas
// de `additional_redirect_urls`: sin las del carril, la invitación y la recuperación de contraseña de su e2e caen a `/`.
// Los puertos salen del mismo cálculo que el carril, así que un cambio en el manifiesto o en los desfases avisa aquí.
const RAIZ = resolve(import.meta.dirname, '../..')
const toml = readFileSync(resolve(RAIZ, 'supabase/config.toml'), 'utf8')
const bloque =
  /^additional_redirect_urls = \[([\s\S]*?)^\]/m.exec(toml)?.[1] ?? ''
const urls = [...bloque.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? '')

describe('las redirecciones de Auth cubren los carriles', () => {
  const base = baseDelRepo(RAIZ)
  const proyecto = proyectoDelRepo(RAIZ)
  const esperadas = CARRILES_DEL_ORQUESTADOR.flatMap((carril) => {
    // Los puertos salen de Object.fromEntries: el JSDoc no los nombra.
    const v = variablesDelCarril(
      proyecto,
      carril,
      DESFASES_DE_LOS_CARRILES,
      base,
    ) as unknown as Record<string, number>
    return [v.PUERTO_APP, v.E2E_PORT].flatMap((puerto) =>
      ['localhost', '127.0.0.1'].flatMap((host) =>
        ['/auth/invitacion', '/auth/restablecer', '/auth/callback'].map(
          (ruta) => `http://${host}:${String(puerto)}${ruta}`,
        ),
      ),
    )
  })

  it.each(esperadas)('permite %s', (url) => {
    expect(urls).toContain(url)
  })

  it('no sobra ninguna: cada URL es de la principal (3000, 3210) o de un carril', () => {
    const principal = urls.filter((u) => /:(3000|3210)\//.test(u))
    expect([...principal, ...esperadas].sort()).toEqual([...urls].sort())
  })
})

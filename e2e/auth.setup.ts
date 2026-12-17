import { test as setup, expect } from '@playwright/test'

import { stashSeedConfig } from './fixtures/db'
import { CONTENEDOR_DB, URL_API } from './fixtures/stack'

/**
 * Login real (vía UI, no por API) como owner del seed local, una sola vez,
 * y guarda la sesión en `e2e/.auth/owner.json` para que el resto de los
 * specs la reusen (`storageState` del proyecto `chromium` en
 * `playwright.config.ts`).
 *
 * Credenciales fijas de `supabase/seed/01_base.sql` (`owner@importadora.bo`
 * / `password123`, línea ~20 y ~373-386 de ese archivo): no son secretas,
 * no existen fuera de `supabase start` local.
 *
 * NUNCA contra algo que no sea el stack local — mismo criterio que
 * `scripts/rbac-smoke.sh` (que aborta si `DATABASE_URL` no apunta a
 * localhost). Loguear con esta password fija contra cualquier otra cosa
 * sería un agujero de seguridad, no un atajo de test.
 */
const SUPABASE_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(SUPABASE_URL)) {
  throw new Error(
    `NEXT_PUBLIC_SUPABASE_URL ("${SUPABASE_URL}") no apunta al stack local (127.0.0.1/localhost). ` +
      'Este setup usa la password fija del seed local y nunca debe correr contra otra cosa.',
  )
}
// Y es el stack de ESTE árbol: las fixtures escriben por `psql` en el contenedor de `stackLocal()`
// (e2e/fixtures/stack.ts). Una app sobre la API de un stack y unas fixtures sobre la base de otro
// (un carril con el `.env` de la principal, o al revés) escribirían en una base que no es la que
// se prueba: la de la persona, en el peor caso.
const puertoDeLaApp = new URL(SUPABASE_URL).port
if (puertoDeLaApp !== new URL(URL_API).port) {
  throw new Error(
    `NEXT_PUBLIC_SUPABASE_URL ("${SUPABASE_URL}") no es la API del stack de este árbol (${URL_API}, ` +
      `contenedor ${CONTENEDOR_DB}). En un carril, el .env lo escribe scripts/worktree/preparar.sh.`,
  )
}

const OWNER_EMAIL = 'owner@importadora.bo'
const OWNER_PASSWORD = 'password123'

setup('login como owner', async ({ page }) => {
  await page.goto('/auth/login')

  // `panel-form.tsx` no asocia el `<label>` con el input (sin `htmlFor`, no
  // lo envuelve) — `getByLabel` no los encuentra. El placeholder sí es
  // estable: es parte de lo que ya describe el propio componente.
  await page.getByPlaceholder('tu@correo.com').fill(OWNER_EMAIL)
  await page.getByPlaceholder('••••••••').fill(OWNER_PASSWORD)

  // El botón nace `disabled` hasta que un `useEffect` marca `mounted`
  // (panel-form.tsx) — esperar explícito en vez de confiar en el reintento
  // automático de `.click()`.
  const submit = page.getByRole('button', { name: 'Ingresar' })
  await expect(submit).toBeEnabled()
  await submit.click()

  await page.waitForURL('**/dashboard')
  await page.context().storageState({ path: 'e2e/.auth/owner.json' })
})

/**
 * Guarda la copia de la configuración que trae el seed (la de producción) en el schema
 * `e2e_stash`: los fixtures que vacían tablas de configuración la devuelven al terminar.
 * Ver «La configuración sembrada» en `fixtures/db.ts`.
 */
setup('guardar la configuración sembrada', () => {
  stashSeedConfig()
})

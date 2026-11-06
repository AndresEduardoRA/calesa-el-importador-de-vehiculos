import { expect, test } from '@playwright/test'
import {
  isUserBlocked,
  resetUserBlockState,
  setPostgresCanDeleteAuthSessions,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Un bloqueo NUNCA falla por el cierre de sesiones (docs/DECISIONES.md, 2026-11-05). Si `postgres` (el dueño de la RPC
 * `set_user_blocked`) no puede borrar en `auth.sessions` —lo que en Supabase alojado no está comprobado—, la persona queda
 * bloqueada igual y la pantalla de Equipo le avisa al dueño que sus sesiones siguen abiertas: GoTrue no tiene un endpoint admin
 * que las cierre por id sin banear, así que el camino que queda es ese aviso.
 *
 * El permiso se quita con un `REVOKE` real como `supabase_admin` y se devuelve SIEMPRE en el `afterEach`.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const ADMIN = 'admin@importadora.bo'
const VICTIM = 'asesor5@importadora.bo'
const VICTIM_ID = '00000000-0000-0000-0000-000000000009'
const AVISO = 'bloqueo-sesiones-aviso'

test.beforeEach(() => resetUserBlockState(VICTIM_ID))
test.afterEach(() => {
  setPostgresCanDeleteAuthSessions(true)
  resetUserBlockState(VICTIM_ID)
})

async function bloquearDesdeEquipo(page: import('@playwright/test').Page) {
  await loginAs(page, ADMIN)
  await page.goto('/configuracion/equipo')
  await page.waitForLoadState('networkidle')
  await page
    .getByText(VICTIM, { exact: true })
    .filter({ visible: true })
    .first()
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Bloquear', exact: true }).click()
  await page.getByRole('button', { name: 'Bloquear sin motivo' }).click()
  return dialog
}

test('con permiso: queda bloqueada y la pantalla no avisa nada', async ({
  page,
}) => {
  const dialog = await bloquearDesdeEquipo(page)
  await expect(
    dialog.getByRole('button', { name: 'Desbloquear', exact: true }),
  ).toBeVisible()
  await expect(dialog.getByTestId(AVISO)).toHaveCount(0)
  expect(isUserBlocked(VICTIM_ID)).toBe(true)
})

test('sin permiso sobre auth.sessions: queda bloqueada igual y la pantalla de Equipo avisa que no se cerraron las sesiones', async ({
  page,
}) => {
  setPostgresCanDeleteAuthSessions(false)
  const dialog = await bloquearDesdeEquipo(page)
  await expect(dialog.getByTestId(AVISO)).toContainText(
    'no se pudieron cerrar sus sesiones',
  )
  await expect(dialog.getByTestId(AVISO)).toContainText('quedó bloqueada')
  // El bloqueo se aplicó: el botón ya dice Desbloquear y la base lo confirma.
  await expect(
    dialog.getByRole('button', { name: 'Desbloquear', exact: true }),
  ).toBeVisible()
  expect(isUserBlocked(VICTIM_ID)).toBe(true)
})

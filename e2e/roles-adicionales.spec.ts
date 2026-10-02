import { expect, test } from '@playwright/test'
import {
  cleanupRoleGrantFixture,
  createRoleGrantFixture,
  grantRoleOnTransition,
  vehicleStateOf,
  type RoleGrantFixture,
} from './fixtures/db'

/**
 * Verificación en vivo de A7 (`docs/repuestos-y-flujos.md` §12): «un rol
 * adicional concedido en una transición mueve un vehículo desde
 * `/vehiculos/usa/[id]` y sin concesión no». Como un ASESOR (no el owner del
 * `storageState` por defecto): el asesor tiene el rol aditivo, la transición
 * es `{owner,admin}` como todas las sembradas.
 *
 * Sin concesión, el espejo (`resolveStateTargets`) no le ofrece el destino —
 * y como es el único, «Cambiar estado» ni aparece—. Con la concesión hecha por
 * la RPC real, el destino aparece y `change_vehicle_state()` lo deja pasar.
 */
test.use({ storageState: { cookies: [], origins: [] } })

let fixture: RoleGrantFixture

test.beforeAll(() => {
  fixture = createRoleGrantFixture()
})

test.afterAll(() => {
  cleanupRoleGrantFixture(fixture)
})

test('un rol adicional concedido en la transición mueve el vehículo; sin la concesión, no', async ({
  page,
}) => {
  // Login como asesor (credenciales fijas del seed local; ver auth.setup.ts
  // para la guardia de «sólo contra el stack local», que corre antes).
  await page.goto('/auth/login')
  await page.getByPlaceholder('tu@correo.com').fill(fixture.advisorEmail)
  await page.getByPlaceholder('••••••••').fill('password123')
  const submit = page.getByRole('button', { name: 'Ingresar' })
  await expect(submit).toBeEnabled()
  await submit.click()
  await page.waitForURL('**/dashboard')

  // ── 1. Sin concesión: el destino no se ofrece ───────────────────────────
  await page.goto(`/vehiculos/usa/${fixture.vehicleId}`)
  await page.waitForLoadState('networkidle')
  await expect(page.getByText(fixture.toStateName)).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Cambiar estado' }),
  ).toHaveCount(0)

  // ── 2. Con la concesión (RPC real, como el dueño): se ofrece y mueve ────
  grantRoleOnTransition(fixture)
  await page.reload()
  await page.waitForLoadState('networkidle')

  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  const target = page.getByRole('button', {
    name: new RegExp(fixture.toStateName),
  })
  await expect(target).toBeEnabled()
  await target.click()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await page.waitForLoadState('networkidle')

  await expect
    .poll(() => vehicleStateOf(fixture.vehicleId))
    .toBe(fixture.toStateId)
})

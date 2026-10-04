import { expect, test } from '@playwright/test'
import {
  addBlockingCarrierRequirement,
  cleanupRoleGrantFixture,
  createRoleGrantFixture,
  grantTransitionAnyKey,
  vehicleStateOf,
  type RoleGrantFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * R2 de `docs/flujos-por-origen.md` (§6.2, §12), en vivo: un rol aditivo sobre
 * asesor con la clave `logistics.state.transition.any` mueve un vehículo desde
 * `/vehiculos/usa/[id]` a una fase «sólo dueño y admin» —la transición también
 * trae lista propia `{owner,admin}`—, y sin ella no; con la clave, un requisito
 * bloqueante frena igual; y el bloque de `/configuracion/roles` dice «Siempre
 * (por la clave)».
 *
 * La fixture es la de A7: dos fases propias con una transición `{owner,admin}`
 * entre ellas, un vehículo parado en el origen y un rol aditivo asignado a
 * `asesor1`. Sin concesión por fase ni por transición: lo único que cambia entre
 * «no» y «sí» es la clave.
 */
let fixture: RoleGrantFixture

test.beforeEach(() => {
  fixture = createRoleGrantFixture()
})

test.afterEach(() => {
  cleanupRoleGrantFixture(fixture)
})

test.describe('como asesor', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('sin la clave el destino no se ofrece; con la clave se ofrece y mueve', async ({
    page,
  }) => {
    await loginAs(page, fixture.advisorEmail)

    await page.goto(`/vehiculos/usa/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByText(fixture.toStateName)).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Cambiar estado' }),
    ).toHaveCount(0)

    grantTransitionAnyKey(fixture)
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

  test('con la clave, un requisito bloqueante frena igual: el selector lo muestra ANTES de confirmar (aunque el asesor no pueda leer el vehículo) y el vehículo no se mueve', async ({
    page,
  }) => {
    addBlockingCarrierRequirement(fixture.toStateId)
    grantTransitionAnyKey(fixture)
    await loginAs(page, fixture.advisorEmail)

    await page.goto(`/vehiculos/usa/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: 'Cambiar estado' }).click()
    const target = page.getByRole('button', {
      name: new RegExp(fixture.toStateName),
    })
    // E2 (docs/flujos-por-origen.md §12): el asesor trae la clave pero NO registró este vehículo
    // ni tiene un lead suyo, así que la pantalla no puede leer su transporte. Antes el destino
    // aparecía HABILITADO y la base lo rechazaba recién al confirmar («Faltan datos
    // obligatorios… Naviera»). Ahora el selector dice lo que la base diría, sin mover nada.
    await expect(target).toBeDisabled()
    await expect(target).toContainText(/Faltan datos obligatorios.*Naviera/)
    await expect(target).toHaveAttribute('title', /Naviera/)
    expect(vehicleStateOf(fixture.vehicleId)).toBe(fixture.fromStateId)
  })
})

test('como dueño: el bloque de roles dice «Siempre (por la clave)» para el rol que la tiene, y «Ninguna» sin ella', async ({
  page,
}) => {
  await page.goto('/configuracion/roles')
  await page.getByRole('button', { name: new RegExp(fixture.roleName) }).click()
  const usa = page.locator('[data-flow="usa"]')
  await expect(usa.getByText('Ninguna', { exact: true })).toBeVisible()

  grantTransitionAnyKey(fixture)
  await page.reload()
  await page.getByRole('button', { name: new RegExp(fixture.roleName) }).click()
  await expect(
    usa.getByText('Siempre (por la clave)', { exact: true }),
  ).toBeVisible()
  await expect(
    usa.getByText('Mover vehículos USA en cualquier fase').first(),
  ).toBeVisible()
})

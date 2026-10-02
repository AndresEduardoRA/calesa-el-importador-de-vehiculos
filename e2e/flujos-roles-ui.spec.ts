import { expect, test, type Page } from '@playwright/test'
import {
  cleanupRoleGrantFixture,
  createRoleGrantFixture,
  vehicleStateOf,
  type RoleGrantFixture,
} from './fixtures/db'

/**
 * Verificación en vivo de A7b (`docs/repuestos-y-flujos.md` §4.2, §12): el
 * inspector de `/configuracion/flujos` muestra la regla efectiva de cada
 * transición de entrada y permite conceder un rol adicional. Como OWNER (el
 * `storageState` por defecto) se concede el rol desde la pantalla, y un
 * ASESOR con ese rol mueve el vehículo desde `/vehiculos/usa/[id]`.
 *
 * Cada test arma y desmonta su propia fixture (fases, transición `{owner,admin}`,
 * rol aditivo asignado a `asesor1`, vehículo): `workers: 1`, base local.
 */
let fixture: RoleGrantFixture

test.beforeEach(() => {
  fixture = createRoleGrantFixture()
})

test.afterEach(() => {
  cleanupRoleGrantFixture(fixture)
})

async function openDestinationPhase(page: Page) {
  await page.goto('/configuracion/flujos')
  await page.getByRole('radio', { name: 'Lista' }).click()
  // `.last()`: el handle de arrastre lleva el nombre de la fase en su
  // aria-label; la fila en sí es el botón siguiente.
  await page
    .getByRole('button', { name: new RegExp(fixture.toStateName) })
    .last()
    .click()
}

function edgeCard(page: Page) {
  return page
    .locator('div.rounded-xl', { hasText: `Desde ${fixture.fromStateName}` })
    .last()
}

test('conceder un rol adicional desde la pantalla: se lee la regla, queda en el historial y un asesor con el rol mueve el vehículo', async ({
  page,
  browser,
}) => {
  await openDestinationPhase(page)

  // ── 1. La regla efectiva, sin ambigüedad ────────────────────────────────
  const card = edgeCard(page)
  await expect(card.getByText('Lista propia', { exact: true })).toBeVisible()
  await expect(card.getByText('Siempre pueden')).toBeVisible()
  await expect(card.getByText('Dueño y admin')).toBeVisible()
  await expect(card.getByText('No pueden', { exact: true })).toBeVisible()
  await expect(card.getByText('Ninguno', { exact: true })).toBeVisible()

  // ── 2. Conceder el rol desde la transición ─────────────────────────────
  await card
    .getByRole('button', {
      name: `Editar la regla de la transición desde ${fixture.fromStateName}`,
    })
    .click()
  await card.getByLabel(fixture.roleName).check()
  await card
    .getByRole('button', { name: 'Guardar regla de la transición' })
    .click()

  // El editor se cierra y la regla efectiva ya lista el rol.
  await expect(card.getByRole('button', { name: /Guardar regla/ })).toHaveCount(
    0,
  )
  await expect(card.getByText(fixture.roleName)).toBeVisible()

  // ── 3. El historial lo cuenta con el rol y la transición por nombre ────
  await page.getByRole('radio', { name: 'Historial de cambios' }).click()
  await expect(
    page.getByText(
      `«${fixture.roleName}» ahora puede mover un vehículo de «${fixture.fromStateName} → ${fixture.toStateName}».`,
    ),
  ).toBeVisible()

  // ── 4. Un asesor con ese rol mueve el vehículo desde su ficha ──────────
  const ctx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  })
  const advisor = await ctx.newPage()
  try {
    await advisor.goto('/auth/login')
    await advisor.getByPlaceholder('tu@correo.com').fill(fixture.advisorEmail)
    await advisor.getByPlaceholder('••••••••').fill('password123')
    const submit = advisor.getByRole('button', { name: 'Ingresar' })
    await expect(submit).toBeEnabled()
    await submit.click()
    await advisor.waitForURL('**/dashboard')

    await advisor.goto(`/vehiculos/usa/${fixture.vehicleId}`)
    await advisor.waitForLoadState('networkidle')
    await advisor.getByRole('button', { name: 'Cambiar estado' }).click()
    const target = advisor.getByRole('button', {
      name: new RegExp(fixture.toStateName),
    })
    await expect(target).toBeEnabled()
    await target.click()
    await advisor.getByRole('button', { name: 'Confirmar' }).click()
    await advisor.waitForLoadState('networkidle')

    await expect
      .poll(() => vehicleStateOf(fixture.vehicleId))
      .toBe(fixture.toStateId)
  } finally {
    await ctx.close()
  }
})

test('cerrar la transición avisa antes de guardar, y volver a la regla de la fase cuenta qué cambia', async ({
  page,
}) => {
  await openDestinationPhase(page)
  const card = edgeCard(page)

  // Abrirla a los asesores…
  await card
    .getByRole('button', {
      name: `Editar la regla de la transición desde ${fixture.fromStateName}`,
    })
    .click()
  await card.getByLabel('Los asesores pueden').check()
  await card
    .getByRole('button', { name: 'Guardar regla de la transición' })
    .click()
  await expect(card.getByText('Sí pueden', { exact: true })).toBeVisible()

  // …y cerrarla de nuevo: aviso en vivo + confirmación antes de escribir.
  await card
    .getByRole('button', {
      name: `Editar la regla de la transición desde ${fixture.fromStateName}`,
    })
    .click()
  await card.getByLabel('Los asesores pueden').uncheck()
  await expect(card.getByRole('alert')).toContainText('sólo dueño y admin')
  await card
    .getByRole('button', { name: 'Guardar regla de la transición' })
    .click()
  // El aviso en vivo del editor y el del diálogo de confirmación (el Modal no
  // tiene `role="dialog"`: se lo reconoce por su botón y por el texto doble).
  await expect(
    page.getByRole('button', { name: 'Guardar igual' }),
  ).toBeVisible()
  await expect(page.getByText('sólo dueño y admin van a poder')).toHaveCount(2)
  await page.getByRole('button', { name: 'Guardar igual' }).click()
  await expect(card.getByText('No pueden', { exact: true })).toBeVisible()

  // Volver a la regla de la fase (allowed_roles de la fase = {owner,admin}):
  // el diálogo dice qué pasa con el asesor antes de confirmar.
  await card.getByRole('button', { name: 'Usar la regla de la fase' }).click()
  await expect(
    page.getByText('Los asesores siguen sin poder mover un vehículo de'),
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Usar la regla de la fase' })
    .last()
    .click()
  await expect(
    card.getByText('Regla de la fase', { exact: true }),
  ).toBeVisible()
})

test.describe('en teléfono (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('se puede editar la regla de una transición sin desbordar la pantalla', async ({
    page,
  }, testInfo) => {
    await openDestinationPhase(page)
    const card = edgeCard(page)
    await card.scrollIntoViewIfNeeded()
    await card
      .getByRole('button', {
        name: `Editar la regla de la transición desde ${fixture.fromStateName}`,
      })
      .click()

    const roleBox = card.getByLabel(fixture.roleName)
    await roleBox.scrollIntoViewIfNeeded()
    const box = await roleBox.locator('xpath=ancestor::label').boundingBox()
    // Objetivo táctil de al menos 44 px de alto.
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    await roleBox.check()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
    await page.screenshot({
      path: testInfo.outputPath('flujos-roles-390.png'),
      fullPage: false,
    })

    await card
      .getByRole('button', { name: 'Guardar regla de la transición' })
      .click()
    await expect(card.getByText(fixture.roleName)).toBeVisible()
  })
})

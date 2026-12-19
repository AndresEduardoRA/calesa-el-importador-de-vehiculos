import { expect, test } from '@playwright/test'
import {
  cleanupCustomsKeyFixture,
  createCustomsKeyFixture,
  customsTaxStatus,
  payCustomsTaxes,
  type CustomsKeyFixture,
} from './fixtures/db'

/**
 * Paso de Nacionalización (H8 de `docs/DECISIONES.md` › «Flujos por origen»), como owner: se pide «Tributos
 * pagados» (bloqueante) en una fase desde `/configuracion/flujos`, y la ficha logística de un
 * vehículo cuya DUI todavía no está pagada lo frena con ese motivo. Pagada la DUI entera, el
 * mismo destino se libera. La clave la evalúa el mismo motor que la RPC de cambio de fase
 * (`vehicle_customs_facts` → `_vehicle_customs_fact`); la conducta por la API la mide F40 de
 * `pnpm verify:leaks`.
 *
 * `workers: 1` (`playwright.config.ts`): escribe estado real en la base local.
 */
let fixture: CustomsKeyFixture

test.beforeAll(() => {
  fixture = createCustomsKeyFixture()
})

test.afterAll(() => {
  cleanupCustomsKeyFixture(fixture)
})

test('pedir «Tributos pagados» desde la pantalla frena en la ficha al vehículo con la DUI sin pagar, y pagarla lo libera', async ({
  page,
}) => {
  // ── 1. Pedir «Tributos pagados», bloqueante, desde /configuracion/flujos ──
  await page.goto('/configuracion/flujos')
  await page.getByRole('radio', { name: 'Lista' }).click()
  await page
    .getByRole('button', { name: new RegExp(fixture.phaseName) })
    .last()
    .click()

  // El inspector trae la ventana de la declaración (H8), encendida como nace.
  await expect(
    page.getByRole('checkbox', {
      name: /Se puede meter o sacar de una declaración/,
    }),
  ).toBeChecked()

  const reqSection = page
    .locator('section', { hasText: 'Qué pide para entrar' })
    .last()
  await reqSection.getByRole('button', { name: 'Agregar', exact: true }).click()
  await reqSection.getByRole('radio', { name: 'Dato' }).click()
  await reqSection
    .getByLabel('Dato')
    .selectOption({ label: 'Tributos pagados' })
  await reqSection.locator('button:has-text("Agregar")').last().click()
  await expect(reqSection.getByText('Tributos pagados')).toBeVisible()

  await reqSection
    .getByRole('button', { name: 'Hacer que bloquee' })
    .first()
    .click()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
  await expect(
    reqSection.getByRole('button', { name: 'Hacer que bloquee' }),
  ).toHaveCount(0)

  // ── 2. La ficha frena: la DUI tiene número, pero no está pagada ─────────
  expect(customsTaxStatus(fixture.declarationId)).toBe('sin-pago')
  await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  // Anclada al inicio: con la DUI pagada aparece además «Avanzar a <fase>», que sin ancla
  // también matchea el nombre de la fase.
  const target = page.getByRole('button', {
    name: new RegExp(`^${fixture.phaseName}`),
  })
  await expect(target).toBeDisabled()
  await expect(target).toHaveAttribute('title', /Tributos pagados/)
  await page.keyboard.press('Escape')

  // ── 3. Pagada la DUI entera (un gasto de la categoría marcada), se libera ──
  payCustomsTaxes(fixture.vehicleId)
  expect(customsTaxStatus(fixture.declarationId)).toBe('pagado')
  await page.reload()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  await expect(target).toBeEnabled()
})

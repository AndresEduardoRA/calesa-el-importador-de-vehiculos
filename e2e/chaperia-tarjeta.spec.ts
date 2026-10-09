import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  bodyworkRow,
  cleanupBodyworkFixture,
  createBodyworkFixture,
  insertConfirmedVehiclePayment,
  paymentPurposes,
  type BodyworkFixture,
} from './fixtures/db'

/**
 * Verificación en vivo del paso 2 de «chapería, llegadas y vencimientos» (docs/DECISIONES.md
 * 2026-10-08): la tarjeta «Chapería» de `/logistica/vehiculo/[id]` y los pagos marcados de la ficha
 * comercial. Lo que cuenta como «pagado» lo decide la base (`_vehicle_bodywork_truth`, con su sonda
 * en `test/sql-parity`); acá se prueba lo que ve la persona:
 *
 *  - cargar presupuesto y chapista desde la tarjeta (el taller sin teléfono lo dice, con el enlace a
 *    Contactos);
 *  - marcar como chapería un pago que ya existía y registrar uno nuevo con la casilla: el % sube en la
 *    tarjeta, en la carátula de *Plata* y en la cabecera de Pagos, y lo convertido se dice;
 *  - dos pestañas editan a la vez: la segunda recibe el conflicto (PT409) y la pantalla invita a
 *    recargar, sin pisar lo de la primera.
 *
 * Corre como el dueño (registran pagos el dueño y el admin, por la RLS de `vehicle_payments`; el
 * camino del admin lo prueba `pagos-admin.spec.ts`). La tasa
 * es la del seed: dólar paralelo Bs 12,00.
 */

/** El texto visible con los espacios duros de `Intl` («Bs 1.200») como espacios comunes. */
async function visibleText(locator: Locator): Promise<string> {
  return ((await locator.textContent()) ?? '').replace(/ /g, ' ')
}

function card(page: Page): Locator {
  return page.getByTestId('bodywork-card')
}

/** El modal «Chapería del vehículo» (el `Modal` de la app no tiene rol: se lo ubica por su formulario). */
function modal(page: Page): Locator {
  return page.locator('form', {
    has: page.locator('select[name="budget_currency"]'),
  })
}

async function openEditor(page: Page): Promise<void> {
  await card(page).getByRole('button', { name: 'Editar' }).click()
  await expect(modal(page)).toBeVisible()
}

test.describe('USA: la tarjeta «Chapería» y los pagos marcados', () => {
  let fixture: BodyworkFixture
  test.beforeEach(() => {
    fixture = createBodyworkFixture()
  })
  test.afterEach(() => cleanupBodyworkFixture(fixture))

  test('presupuesto y chapista, un pago que ya existía marcado como chapería, uno nuevo con la casilla: el % sube', async ({
    page,
  }) => {
    // Un pago de antes, del vehículo (no de chapería).
    insertConfirmedVehiclePayment(fixture, 'Anticipo chapería', 300)

    // ── 1. La tarjeta arranca vacía ──────────────────────────────────────
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await expect(card(page)).toContainText('Sin presupuesto')
    await expect(card(page)).toContainText('Sin chapista')

    // ── 2. Cargar presupuesto y chapista ─────────────────────────────────
    await openEditor(page)
    await modal(page).locator('input[name="budget_amount"]').fill('1000')
    await modal(page)
      .locator('select[name="budget_currency"]')
      .selectOption('USD')
    await modal(page)
      .locator('select[name="shop_company_id"]')
      .selectOption({ label: 'ALEJO' })
    await modal(page)
      .locator('textarea[name="notes"]')
      .fill('Paragolpe y puerta')
    await modal(page).getByRole('button', { name: 'Guardar' }).click()
    await expect(modal(page)).toBeHidden()
    expect(bodyworkRow(fixture.vehicleId)).toBe('1000.00|USD|ALEJO')

    await expect(card(page)).toContainText('$1,000')
    await expect(card(page)).toContainText('ALEJO')
    // Los talleres de producción no tienen teléfono: lo dice, con el enlace a Contactos.
    await expect(card(page)).toContainText('Sin teléfono')
    await expect(
      card(page).getByRole('link', { name: 'cargalo en Contactos' }),
    ).toHaveAttribute('href', '/configuracion/contactos')
    // El pago de antes NO es de chapería: 0 %.
    await expect(card(page)).toContainText('Pagado 0 %')
    await expect(card(page)).not.toContainText('umbral')

    // ── 3. Marcar como chapería el pago que ya existía ───────────────────
    await page.goto(`/vehiculos/usa/${fixture.vehicleId}`)
    const pagos = page.locator('details', {
      has: page.locator('summary', { hasText: 'Pagos' }),
    })
    await pagos.locator('summary').click()
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $0 de $1,000',
    )
    await pagos.getByRole('button', { name: 'Marcar como chapería' }).click()
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $300 de $1,000',
    )
    expect(paymentPurposes(fixture.vehicleId)).toEqual([
      'Anticipo chapería=bodywork',
    ])
    await expect(
      pagos.locator('tbody tr', { hasText: 'Anticipo chapería' }),
    ).toContainText('Chapería')

    // ── 4. Registrar uno nuevo con la casilla, sólo en bolivianos ────────
    await pagos.getByRole('button', { name: 'Registrar pago' }).click()
    const alta = page.locator('form', {
      has: page.locator('input[name="concept"]'),
    })
    await alta.locator('input[name="concept"]').fill('Pintura')
    await alta.locator('input[name="amount_bob"]').fill('1200')
    await alta.getByLabel('Confirmado').check()
    await alta.getByLabel('Es pago de chapería').check()
    await alta.getByRole('button', { name: 'Guardar pago' }).click()
    await expect(alta).toBeHidden()
    expect(paymentPurposes(fixture.vehicleId)).toEqual([
      'Anticipo chapería=bodywork',
      'Pintura=bodywork',
    ])
    // 300 + 1200 / 12 = 400.
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $400 de $1,000',
    )

    // ── 5. La tarjeta y la carátula de Plata ─────────────────────────────
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await expect(card(page)).toContainText('Pagado 40 %')
    await expect(card(page)).toContainText('$400 de $1,000')
    expect(await visibleText(card(page))).toContain(
      'Incluye Bs 1.200 convertidos a Bs 12,00 por USD (dólar paralelo).',
    )
    await expect(
      card(page).getByRole('progressbar', { name: 'Chapería pagada' }),
    ).toHaveAttribute('aria-valuenow', '40')
    await expect(page.getByText('Chapería 40 %')).toBeVisible()
  })

  test('dos pestañas editan a la vez: la segunda recibe el conflicto y la pantalla invita a recargar', async ({
    context,
  }) => {
    const first = await context.newPage()
    const second = await context.newPage()
    await first.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await second.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await openEditor(first)
    await openEditor(second)

    await modal(first).locator('input[name="budget_amount"]').fill('2000')
    await modal(first).getByRole('button', { name: 'Guardar' }).click()
    await expect(modal(first)).toBeHidden()
    expect(bodyworkRow(fixture.vehicleId)).toBe('2000.00|USD|')

    // La segunda pestaña todavía cree que no había fila: guarda encima y la base dice que no.
    await modal(second).locator('input[name="budget_amount"]').fill('3000')
    await modal(second).getByRole('button', { name: 'Guardar' }).click()
    const alert = modal(second).getByRole('alert')
    await expect(alert).toContainText('cambió en otra pestaña')
    await expect(
      modal(second).getByRole('button', { name: 'Guardar' }),
    ).toBeDisabled()
    expect(bodyworkRow(fixture.vehicleId)).toBe('2000.00|USD|')

    // Recargar: el modal se cierra y la tarjeta muestra lo que guardó la primera.
    await alert.getByRole('button', { name: 'Recargar' }).click()
    await expect(modal(second)).toBeHidden()
    await expect(card(second)).toContainText('$2,000')

    // Y desde ahí sí se puede guardar (con el updated_at nuevo).
    await openEditor(second)
    await modal(second).locator('input[name="budget_amount"]').fill('3000')
    await modal(second).getByRole('button', { name: 'Guardar' }).click()
    await expect(modal(second)).toBeHidden()
    expect(bodyworkRow(fixture.vehicleId)).toBe('3000.00|USD|')
  })
})

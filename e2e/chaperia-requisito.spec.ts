import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupBodyworkRequirementFixture,
  createBodyworkRequirementFixture,
  phaseRequirementRow,
  usaRpcError,
  vehicleOutOfRuleFields,
  vehicleStateOf,
  waitForVehicleState,
  type BodyworkRequirementFixture,
} from './fixtures/db'

/**
 * Verificación en vivo del paso 3b de «chapería, llegadas y vencimientos»
 * (`docs/diseno-chaperia-llegadas-vencimientos.md` §2.2, §12.7): «Chapería pagada (umbral)» como
 * requisito de una fase, con el umbral POR FASE. Quien decide es la base (`_vehicle_bodywork_fact`,
 * con su sonda en `test/sql-parity`); acá se prueba lo que ve y hace la persona:
 *
 *  1. pedir la clave en una fase de prueba desde `/configuracion/flujos`, con «Mínimo pagado (%)»
 *     obligatorio (50 %), y hacerla bloquear viendo cuántos quedarían fuera de regla;
 *  2. el cambio de fase frena: la base sin cifras, la pantalla con el detalle («Pagado 30 % · esta
 *     fase pide 50 % (USD 600 de 2.000)»), la tarjeta y la carátula de *Plata* con el umbral;
 *  3. un pago de chapería confirmado en la ficha comercial lo destraba y el vehículo pasa;
 *  4. la devolución de ese pago NO se rechaza: el vehículo sigue en la fase y queda «fuera de regla».
 *
 * Corre como el dueño (registran pagos el dueño y el admin, por la RLS de `vehicle_payments`; el
 * camino del admin lo prueba `pagos-admin.spec.ts`).
 */

const LABEL = 'Chapería pagada (umbral)'

function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

function card(page: Page): Locator {
  return page.getByTestId('bodywork-card')
}

/** El acordeón «Pagos» de la ficha comercial, abierto. */
async function openPayments(page: Page, vehicleId: string): Promise<Locator> {
  await page.goto(`/vehiculos/usa/${vehicleId}`)
  const pagos = page.locator('details', {
    has: page.locator('summary', { hasText: 'Pagos' }),
  })
  await pagos.locator('summary').click()
  return pagos
}

test.describe('USA: «Chapería pagada (umbral)» como requisito de una fase', () => {
  let fixture: BodyworkRequirementFixture
  test.beforeEach(() => {
    fixture = createBodyworkRequirementFixture()
  })
  test.afterEach(() => cleanupBodyworkRequirementFixture(fixture))

  test('50 % → bloquea (cuántos quedarían) → frena → pago confirmado → pasa → devolución → fuera de regla sin moverse', async ({
    page,
  }) => {
    // ── 1. La fase pide «Chapería pagada (umbral)» con 50 % ───────────────
    await page.goto('/configuracion/flujos')
    await page.getByRole('radio', { name: 'Lista' }).click()
    await page
      .getByRole('button', { name: new RegExp(fixture.phaseName) })
      .last()
      .click()
    const reqSection = page
      .locator('section', { hasText: 'Qué pide para entrar' })
      .last()
    await reqSection
      .getByRole('button', { name: 'Agregar', exact: true })
      .click()
    await reqSection.getByRole('radio', { name: 'Dato' }).click()
    // Las tres claves salen solas del catálogo.
    for (const label of ['Presupuesto de chapería', 'Chapista', LABEL]) {
      await expect(
        reqSection
          .getByLabel('Dato')
          .getByRole('option', { name: label, exact: true }),
      ).toHaveCount(1)
    }
    await reqSection.getByLabel('Dato').selectOption({ label: LABEL })
    // Sin el %, no se agrega.
    await reqSection.locator('button:has-text("Agregar")').last().click()
    await expect(reqSection).toContainText(
      'Poné el mínimo pagado: un porcentaje mayor que 0 y hasta 100.',
    )
    await reqSection.getByLabel('Mínimo pagado (%)').fill('50')
    // El «cuántos quedarían» del alta ya cuenta con el %: el de adentro no tiene chapería.
    await expect(reqSection.getByTestId('impact-hint')).toContainText(
      'El único vehículo que está acá no lo cumple hoy: quedaría fuera de regla.',
    )
    await reqSection.locator('button:has-text("Agregar")').last().click()
    await expect(reqSection).toContainText(`${LABEL} · al menos 50 %`)
    expect(phaseRequirementRow(fixture.phaseId)).toBe(
      'bodywork.threshold_paid|50.00|false',
    )

    // ── 2. Hacer que bloquee: antes de confirmar, cuántos quedarían fuera ──
    await reqSection
      .getByRole('button', { name: 'Hacer que bloquee' })
      .first()
      .click()
    await expect(
      page.getByText(
        'El único vehículo que está acá no lo cumple hoy: quedaría fuera de regla.',
      ),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
    await expect(
      reqSection.getByRole('button', { name: 'Pasar a solo avisa' }),
    ).toHaveCount(1)
    expect(phaseRequirementRow(fixture.phaseId)).toBe(
      'bodywork.threshold_paid|50.00|true',
    )

    // ── 3. Con 30 % frena: la base, sin cifras; la pantalla, con el detalle ─
    expect(
      usaRpcError(
        'owner@importadora.bo',
        `select public.change_vehicle_state('${fixture.vehicleId}', '${fixture.phaseId}', null)`,
      ),
    ).toBe(`Faltan datos obligatorios para "${fixture.phaseName}": ${LABEL}`)

    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    await expect(card(page)).toContainText('Pagado 30 % · umbral 50 %')
    await expect(card(page)).toContainText(
      `Para entrar a «${fixture.phaseName}» · 50 %`,
    )
    await expect(card(page)).toContainText('No cumple el pago mínimo')
    await expect(page.getByText('Chapería 30 % de 50 %')).toBeVisible()
    await page.getByRole('button', { name: 'Cambiar estado' }).click()
    const target = page.getByRole('button', {
      name: new RegExp(fixture.phaseName),
    })
    await expect(target).toBeDisabled()
    await expect(target).toHaveAttribute(
      'title',
      `Falta: ${LABEL} — Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)`,
    )
    await page.keyboard.press('Escape')

    // ── 4. Un pago de chapería confirmado en la ficha comercial ────────────
    const pagos = await openPayments(page, fixture.vehicleId)
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $600 de $2,000',
    )
    await pagos.getByRole('button', { name: 'Registrar pago' }).click()
    const alta = page.locator('form', {
      has: page.locator('input[name="concept"]'),
    })
    await alta.locator('input[name="concept"]').fill('Saldo chapería')
    await alta.locator('input[name="amount_usd"]').fill('400')
    await alta.getByLabel('Confirmado').check()
    await alta.getByLabel('Es pago de chapería').check()
    await alta.getByRole('button', { name: 'Guardar pago' }).click()
    await expect(alta).toBeHidden()
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $1,000 de $2,000',
    )

    // ── 5. Ahora pasa ──────────────────────────────────────────────────────
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    await expect(card(page)).toContainText('Cumple el pago mínimo')
    await page.getByRole('button', { name: 'Cambiar estado' }).click()
    const ready = page.getByRole('button', {
      name: new RegExp(fixture.phaseName),
    })
    await expect(ready).toBeEnabled()
    await ready.click()
    await page.getByRole('button', { name: 'Confirmar' }).click()
    await waitForVehicleState(fixture.vehicleId, fixture.phaseId)

    // ── 6. La devolución no se rechaza: sigue en la fase, fuera de regla ───
    const pagos2 = await openPayments(page, fixture.vehicleId)
    // Las acciones de un pago van en la fila de abajo.
    await pagos2
      .locator('tbody tr', { hasText: 'Saldo chapería' })
      .locator('xpath=following-sibling::tr[1]')
      .getByRole('button', { name: 'Gestionar devolución' })
      .click()
    const refund = page.locator('form', {
      has: page.locator('select[name="refund_status"]'),
    })
    await refund
      .locator('select[name="refund_status"]')
      .selectOption('refunded')
    await refund.locator('input[name="amount_usd"]').fill('400')
    await refund.getByRole('button', { name: 'Guardar' }).click()
    await expect(toast(page, 'Devolución actualizada')).toBeVisible()
    await expect(pagos2.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $600 de $2,000',
    )
    expect(vehicleStateOf(fixture.vehicleId)).toBe(fixture.phaseId)
    expect(vehicleOutOfRuleFields(fixture.vehicleId)).toBe(LABEL)

    // La ficha de logística lo dice, con el detalle de esta fase.
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    const notice = page.getByTestId('phase-out-of-rule')
    await expect(notice).toContainText(
      `Fuera de regla en «${fixture.phaseName}»`,
    )
    await expect(notice).toContainText(
      `${LABEL}: Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)`,
    )
    await expect(card(page)).toContainText(
      `Fase actual «${fixture.phaseName}» · 50 %`,
    )
  })
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupBodyworkFixture,
  createBodyworkFixture,
  insertConfirmedVehiclePayment,
  insertPendingBodyworkPayment,
  paymentAuditActors,
  paymentConfirmationStamps,
  setBodyworkBudget,
  type BodyworkFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Confirmar un pago pendiente desde la ficha USA (docs/DECISIONES.md, 2026-10-08;
 * 20261008190000_pagos_confirmacion.sql). Un pago registrado sin «Confirmado» no cuenta para el %
 * de la chapería ni para el total «Confirmado»; antes no había cómo confirmarlo después. Ahora el
 * dueño y el admin ven «Confirmar» en la fila pendiente; quién y cuándo lo estampa la base (trigger),
 * y queda auditado. Lo que la base niega a cada rol, y el sello, lo fija la sonda
 * (`test/sql-parity/pagos-confirmacion-probe.ts`); acá se prueba lo que ve la persona:
 *
 *  - como admin: pendiente → «Confirmar» → diálogo → el % pasa de 0 a 30 en el panel y en la tarjeta
 *    de logística, sin recargar a mano; el sello es del admin y la auditoría lo nombra una sola vez;
 *  - una segunda pestaña con la vista vieja (todavía «pendiente») confirma otra vez: no da error y no
 *    deja otra auditoría;
 *  - como dueño, lo mismo; como asesor, el acordeón «Pagos» (y con él el botón) no está;
 *  - a 375 px, sin desborde horizontal.
 */

const ADMIN_EMAIL = 'admin@importadora.bo'
const OWNER_EMAIL = 'owner@importadora.bo'
const ADVISOR_EMAIL = 'asesor1@importadora.bo'

function pagosSection(page: Page): Locator {
  return page.locator('details', {
    has: page.locator('summary', { hasText: 'Pagos' }),
  })
}

async function openPagos(page: Page, vehicleId: string): Promise<Locator> {
  await page.goto(`/vehiculos/usa/${vehicleId}`)
  const pagos = pagosSection(page)
  await pagos.locator('summary').click()
  return pagos
}

test.describe('USA: confirmar un pago pendiente', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let fixture: BodyworkFixture
  test.beforeEach(() => {
    fixture = createBodyworkFixture()
    setBodyworkBudget(fixture.vehicleId, 1000, 'USD')
    // Uno ya confirmado (no de chapería: sin botón) y uno pendiente de chapería.
    insertConfirmedVehiclePayment(fixture, 'Anticipo', 500)
    insertPendingBodyworkPayment(fixture, 'Pintura', 300)
  })
  test.afterEach(() => cleanupBodyworkFixture(fixture))

  test('como admin: confirmar el pendiente sube el % sin recargar, lo sella la base y lo audita él', async ({
    page,
  }) => {
    await loginAs(page, ADMIN_EMAIL)
    const pagos = await openPagos(page, fixture.vehicleId)
    const line = pagos.getByTestId('bodywork-paid-line')
    await expect(line).toHaveText('Chapería: pagado $0 de $1,000')
    await expect(pagos.getByText('pendiente', { exact: true })).toHaveCount(1)
    // Sólo el pendiente tiene el botón; el ya confirmado, no.
    await expect(pagos.getByTestId('confirm-payment')).toHaveCount(1)
    // Y la base no lo selló: se cargó pendiente.
    expect(paymentConfirmationStamps(fixture.vehicleId)).toEqual([
      'Anticipo|true||true',
      'Pintura|false||',
    ])

    // ── Cancelar el diálogo no confirma nada ─────────────────────────────
    await pagos.getByTestId('confirm-payment').click()
    await expect(page.getByText('Desde acá no se puede deshacer')).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    await expect(line).toHaveText('Chapería: pagado $0 de $1,000')
    expect(paymentConfirmationStamps(fixture.vehicleId)).toContain(
      'Pintura|false||',
    )

    // ── Confirmar: el % y el total del panel se actualizan solos ─────────
    await pagos.getByTestId('confirm-payment').click()
    await page
      .getByRole('button', { name: 'Confirmar pago', exact: true })
      .click()
    await expect(page.getByText('Pago confirmado').first()).toBeVisible()
    await expect(line).toHaveText('Chapería: pagado $300 de $1,000')
    await expect(pagos.getByText('pendiente', { exact: true })).toHaveCount(0)
    await expect(pagos.getByTestId('confirm-payment')).toHaveCount(0)
    await expect(
      pagos.locator('.kicker', { hasText: 'Confirmado' }),
    ).toBeVisible()
    await expect(pagos.locator('.text-pine').first()).toHaveText('$800')

    // ── Lo estampó la base, y la auditoría nombra al admin ──────────────
    expect(paymentConfirmationStamps(fixture.vehicleId)).toEqual([
      'Anticipo|true||true',
      `Pintura|true|${ADMIN_EMAIL}|true`,
    ])
    expect(paymentAuditActors(fixture.vehicleId)).toEqual([
      'vehicle_payment_created=owner@importadora.bo',
      'vehicle_payment_created=owner@importadora.bo',
      `vehicle_payment_updated=${ADMIN_EMAIL}`,
    ])

    // ── La tarjeta de logística lee el mismo %: 0 → 30 ───────────────────
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    const card = page.getByTestId('bodywork-card')
    await expect(card).toContainText('Pagado 30 %')
    await expect(
      card.getByRole('progressbar', { name: 'Chapería pagada' }),
    ).toHaveAttribute('aria-valuenow', '30')
  })

  test('la vista vieja de otra pestaña confirma de nuevo: sin error y sin segunda auditoría', async ({
    page,
    context,
  }) => {
    await loginAs(page, ADMIN_EMAIL)
    const pagosA = await openPagos(page, fixture.vehicleId)
    // La segunda pestaña carga ahora, cuando el pago todavía está pendiente.
    const other = await context.newPage()
    const pagosB = await openPagos(other, fixture.vehicleId)
    await expect(pagosB.getByTestId('confirm-payment')).toHaveCount(1)

    await pagosA.getByTestId('confirm-payment').click()
    await page
      .getByRole('button', { name: 'Confirmar pago', exact: true })
      .click()
    await expect(pagosA.getByTestId('confirm-payment')).toHaveCount(0)

    // La vista vieja todavía lo ofrece: confirmar de nuevo es un éxito, no un error.
    await pagosB.getByTestId('confirm-payment').click()
    await other
      .getByRole('button', { name: 'Confirmar pago', exact: true })
      .click()
    await expect(other.getByText('Pago confirmado').first()).toBeVisible()
    await expect(pagosB.getByTestId('confirm-payment')).toHaveCount(0)

    expect(paymentConfirmationStamps(fixture.vehicleId)).toEqual([
      'Anticipo|true||true',
      `Pintura|true|${ADMIN_EMAIL}|true`,
    ])
    // Una sola edición auditada: el segundo intento no tocó la fila.
    expect(
      paymentAuditActors(fixture.vehicleId).filter((a) =>
        a.startsWith('vehicle_payment_updated'),
      ),
    ).toEqual([`vehicle_payment_updated=${ADMIN_EMAIL}`])
  })

  test('como dueño: confirma y el sello es suyo', async ({ page }) => {
    await loginAs(page, OWNER_EMAIL)
    const pagos = await openPagos(page, fixture.vehicleId)
    await pagos.getByTestId('confirm-payment').click()
    await page
      .getByRole('button', { name: 'Confirmar pago', exact: true })
      .click()
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $300 de $1,000',
    )
    expect(paymentConfirmationStamps(fixture.vehicleId)).toContain(
      `Pintura|true|${OWNER_EMAIL}|true`,
    )
  })

  test('como asesor: la ficha abre, sin acordeón «Pagos» ni botón «Confirmar»', async ({
    page,
  }) => {
    await loginAs(page, ADVISOR_EMAIL)
    await page.goto(`/vehiculos/usa/${fixture.vehicleId}`)
    await expect(
      page.getByRole('heading', { name: fixture.vehicleName }),
    ).toBeVisible()
    await expect(pagosSection(page)).toHaveCount(0)
    await expect(page.getByTestId('confirm-payment')).toHaveCount(0)
  })

  test('a 375 px: el botón y el diálogo entran sin desborde horizontal', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await loginAs(page, ADMIN_EMAIL)
    const pagos = await openPagos(page, fixture.vehicleId)
    const button = pagos.getByTestId('confirm-payment')
    await button.scrollIntoViewIfNeeded()
    await expect(button).toBeVisible()
    const overflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
    expect(await overflow()).toBeLessThanOrEqual(0)
    await page.screenshot({ path: testInfo.outputPath('pagos-375.png') })

    await button.click()
    const confirmButton = page.getByRole('button', {
      name: 'Confirmar pago',
      exact: true,
    })
    await expect(confirmButton).toBeVisible()
    expect(await overflow()).toBeLessThanOrEqual(0)
    await page.screenshot({
      path: testInfo.outputPath('pagos-375-dialogo.png'),
    })
    await confirmButton.click()
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $300 de $1,000',
    )
    expect(await overflow()).toBeLessThanOrEqual(0)
  })
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupBodyworkFixture,
  createBodyworkFixture,
  insertConfirmedVehiclePayment,
  paymentAuditActors,
  paymentPurposes,
  setBodyworkBudget,
  type BodyworkFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Decisión del dueño (docs/DECISIONES.md, 2026-10-08; 20261008180000_pagos_admin.sql): el admin
 * registra y edita pagos de vehículo como el dueño. Eliminar sigue siendo sólo del dueño (y la
 * pantalla no ofrece eliminar a nadie). Hasta esa migración el acordeón «Pagos» de la ficha USA
 * ya se le mostraba al admin, pero la base le rechazaba «Registrar pago» y «Marcar como chapería».
 * Lo que la base deja y niega a cada rol lo fija la sonda (`test/sql-parity/pagos-admin-probe.ts`);
 * acá se prueba que la pantalla es coherente con eso:
 *
 *  - como admin: marcar como chapería un pago que ya existía y registrar uno nuevo con la casilla;
 *    el % de la chapería sube en el panel y en la tarjeta de logística, y la auditoría lo nombra a él;
 *  - como asesor: la ficha abre, pero el acordeón «Pagos» (y con él «Registrar pago») no está.
 */

const ADMIN_EMAIL = 'admin@importadora.bo'
const ADVISOR_EMAIL = 'asesor1@importadora.bo'

function pagosSection(page: Page): Locator {
  return page.locator('details', {
    has: page.locator('summary', { hasText: 'Pagos' }),
  })
}

test.describe('USA: el admin registra y edita pagos', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let fixture: BodyworkFixture
  test.beforeEach(() => {
    fixture = createBodyworkFixture()
    setBodyworkBudget(fixture.vehicleId, 1000, 'USD')
    // Un pago de antes, cargado por el dueño y no de chapería.
    insertConfirmedVehiclePayment(fixture, 'Anticipo', 300)
  })
  test.afterEach(() => cleanupBodyworkFixture(fixture))

  test('como admin: marcar uno que ya existía y registrar uno de chapería; el % sube y la auditoría lo nombra', async ({
    page,
  }) => {
    await loginAs(page, ADMIN_EMAIL)
    await page.goto(`/vehiculos/usa/${fixture.vehicleId}`)
    const pagos = pagosSection(page)
    await pagos.locator('summary').click()
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $0 de $1,000',
    )
    // Nadie ve un «Eliminar» de pagos en la pantalla.
    await expect(pagos.getByRole('button', { name: /eliminar/i })).toHaveCount(
      0,
    )

    // ── Editar: marcar como chapería el pago que ya existía ──────────────
    await pagos.getByRole('button', { name: 'Marcar como chapería' }).click()
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $300 de $1,000',
    )
    expect(paymentPurposes(fixture.vehicleId)).toEqual(['Anticipo=bodywork'])

    // ── Registrar uno nuevo, confirmado y de chapería ─────────────────────
    await pagos.getByRole('button', { name: 'Registrar pago' }).click()
    const alta = page.locator('form', {
      has: page.locator('input[name="concept"]'),
    })
    await alta.locator('input[name="concept"]').fill('Pintura')
    await alta.locator('input[name="amount_usd"]').fill('200')
    await alta.getByLabel('Confirmado').check()
    await alta.getByLabel('Es pago de chapería').check()
    await alta.getByRole('button', { name: 'Guardar pago' }).click()
    await expect(alta).toBeHidden()
    await expect(page.getByText('Pago registrado')).toBeVisible()
    expect(paymentPurposes(fixture.vehicleId)).toEqual([
      'Anticipo=bodywork',
      'Pintura=bodywork',
    ])
    await expect(pagos.getByTestId('bodywork-paid-line')).toHaveText(
      'Chapería: pagado $500 de $1,000',
    )

    // ── La auditoría: el alta del dueño, y el alta y la edición del admin ─
    expect(paymentAuditActors(fixture.vehicleId)).toEqual([
      `vehicle_payment_created=${ADMIN_EMAIL}`,
      'vehicle_payment_created=owner@importadora.bo',
      `vehicle_payment_updated=${ADMIN_EMAIL}`,
    ])

    // ── La tarjeta de logística lee el mismo % ────────────────────────────
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    const card = page.getByTestId('bodywork-card')
    await expect(card).toContainText('Pagado 50 %')
    await expect(
      card.getByRole('progressbar', { name: 'Chapería pagada' }),
    ).toHaveAttribute('aria-valuenow', '50')
  })

  test('como asesor: la ficha abre y el acordeón «Pagos» no está', async ({
    page,
  }) => {
    await loginAs(page, ADVISOR_EMAIL)
    await page.goto(`/vehiculos/usa/${fixture.vehicleId}`)
    await expect(
      page.getByRole('heading', { name: fixture.vehicleName }),
    ).toBeVisible()
    await expect(pagosSection(page)).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Registrar pago' }),
    ).toHaveCount(0)
  })
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupEmbarqueGrupo,
  cleanupTestPhaseFixture,
  createEmbarqueGrupo,
  createTestPhaseFixture,
  setChileArrivalBehindTheApp,
  vehicleTransportDates,
  waitForVehicleState,
  type EmbarqueGrupoFixture,
  type TestPhaseFixture,
} from './fixtures/db'

/**
 * Verificación en vivo del paso 1 de «chapería, llegadas y vencimientos»
 * (`docs/diseno-chaperia-llegadas-vencimientos.md` §3): las dos fechas REALES de `vehicle_transport`,
 * «Llegada a Chile» y «Llegada al chapista». El rechazo lo decide la base (el trigger
 * `vehicle_transport_real_dates_guard`, con su sonda en `test/sql-parity`); lo que se prueba acá es lo
 * que ve la persona:
 *
 *  - una fase puede PEDIR «Llegada a Chile» desde `/configuracion/flujos` («Qué pide para entrar» →
 *    «Dato»): el vehículo no puede entrar hasta cargarla en la tarjeta «Transporte», y después pasa;
 *  - el orden inverso se rechaza con las dos fechas en el mensaje y no se guarda nada;
 *  - con la fase actual pidiéndola, vaciarla no se deja (H2) y el aviso lo anticipa;
 *  - en la edición en grupo del embarque (que NO aprende las llegadas), una salida posterior a una
 *    llegada ya cargada la rechaza la base y el mensaje llega legible, nombrando el vehículo.
 *
 * Las fechas se arman en el mes ANTERIOR (siempre pasado, cualquiera sea el día en que corra): el
 * selector se navega con «mes anterior». El navegador va en la hora de La Paz, la del negocio.
 */
test.use({ timezoneId: 'America/La_Paz' })

function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** `YYYY-MM-DD` del día `day` del mes anterior al de hoy en La Paz. */
function lastMonthDay(day: number): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
  }).format(new Date())
  const [y = 0, m = 1] = today.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 2, day))
  return d.toISOString().slice(0, 10)
}

/** `dd/mm/aaaa`, como lo dicen los mensajes de la base. */
function ddmmyyyy(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/**
 * Elige un día del MES ANTERIOR en el selector de fecha cuyo rótulo es `label`: abre el calendario,
 * va un mes atrás y toca el día. Sirve para el modal de la tarjeta y para el del embarque.
 */
async function pickLastMonthDay(
  page: Page,
  label: string,
  iso: string,
): Promise<void> {
  await page
    .locator(`label:text-is("${label}")`)
    .locator('xpath=..')
    .locator('button[aria-haspopup="dialog"]')
    .click()
  await page.getByRole('button', { name: /mes anterior/i }).click()
  await page.locator(`[data-day="${iso}"] button`).click()
}

/** Quita la fecha de un selector (el botón «Limpiar» de su calendario). */
async function clearPicker(page: Page, label: string): Promise<void> {
  await page
    .locator(`label:text-is("${label}")`)
    .locator('xpath=..')
    .locator('button[aria-haspopup="dialog"]')
    .click()
  await page
    .getByRole('button', { name: 'Limpiar', exact: true })
    .last()
    .click()
}

test.describe('USA: pedir «Llegada a Chile» como requisito de una fase', () => {
  let fixture: TestPhaseFixture
  test.beforeEach(() => {
    fixture = createTestPhaseFixture()
  })
  test.afterEach(() => cleanupTestPhaseFixture(fixture))

  test('frena, se carga en la tarjeta y pasa; el orden inverso se rechaza y vaciarla en la fase que la pide, también', async ({
    page,
  }) => {
    const chile = lastMonthDay(25)

    // ── 1. La fase pide «Llegada a Chile» (dato, bloqueante) ───────────────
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
    // La etiqueta sale del catálogo: una clave nueva aparece sola, y las dos llegadas están.
    const options = reqSection.getByLabel('Dato').locator('option')
    await expect(
      options.filter({ hasText: 'Llegada al chapista' }),
    ).toHaveCount(1)
    await reqSection
      .getByLabel('Dato')
      .selectOption({ label: 'Llegada a Chile' })
    await reqSection.locator('button:has-text("Agregar")').last().click()
    await reqSection
      .getByRole('button', { name: 'Hacer que bloquee' })
      .first()
      .click()
    await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
    await expect(
      reqSection.getByRole('button', { name: 'Pasar a solo avisa' }),
    ).toHaveCount(1)

    // ── 2. El vehículo no puede entrar: el destino nombra el dato ──────────
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: 'Cambiar estado' }).click()
    const target = page.getByRole('button', {
      name: new RegExp(fixture.phaseName),
    })
    await expect(target).toBeDisabled()
    await expect(target).toHaveAttribute('title', /Llegada a Chile/)
    await page.keyboard.press('Escape')

    // ── 3. Cargarla en «Transporte» (el vehículo ni tenía fila; la salida queda vacía) ──
    // Acotado a la tarjeta: desde el paso 2 la ficha tiene también el «Editar» de «Chapería».
    await page
      .getByTestId('transport-card')
      .getByRole('button', { name: /Completar transporte|Editar/ })
      .click()
    await pickLastMonthDay(page, 'Llegada a Chile', chile)
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(toast(page, 'Transporte actualizado')).toBeVisible()
    expect(vehicleTransportDates(fixture.vehicleId)).toEqual({
      departed: null,
      chile,
      workshop: null,
    })
    await page.waitForLoadState('networkidle')
    // La tarjeta muestra las dos filas nuevas después de «Llegada estimada». Acotado a «Transporte»:
    // desde el paso 2 la tarjeta «Chapería» repite «Llegada al chapista» en sólo lectura.
    const transport = page.getByTestId('transport-card')
    await expect(
      transport.getByText('Llegada a Chile', { exact: true }),
    ).toBeVisible()
    await expect(
      transport.getByText('Llegada al chapista', { exact: true }),
    ).toBeVisible()

    // ── 4. Ahora pasa ──────────────────────────────────────────────────────
    await page.getByRole('button', { name: 'Cambiar estado' }).click()
    const ready = page.getByRole('button', {
      name: new RegExp(fixture.phaseName),
    })
    await expect(ready).toBeEnabled()
    await ready.click()
    await page.getByRole('button', { name: 'Confirmar' }).click()
    await waitForVehicleState(fixture.vehicleId, fixture.phaseId)

    // ── 5. El orden inverso se rechaza, con las dos fechas y sin guardar nada ──
    const openEditor = async () => {
      await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
      await page.waitForLoadState('networkidle')
      await page
        .getByTestId('transport-card')
        .getByRole('button', { name: 'Editar', exact: true })
        .click()
    }

    // 5a. Una salida posterior a la llegada a Chile ya cargada.
    const departedAfter = lastMonthDay(28)
    await openEditor()
    await pickLastMonthDay(page, 'Fecha de salida', departedAfter)
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    const departedError = toast(page, 'no puede ser anterior a la salida')
    await expect(departedError).toBeVisible()
    await expect(departedError).toContainText(
      `La llegada a Chile (${ddmmyyyy(chile)})`,
    )
    await expect(departedError).toContainText(
      `la salida (${ddmmyyyy(departedAfter)})`,
    )
    expect(vehicleTransportDates(fixture.vehicleId).departed).toBeNull()
    await page.getByRole('button', { name: 'Cancelar' }).click()

    // 5b. Una llegada al chapista anterior a la de Chile.
    const workshopBefore = lastMonthDay(20)
    await openEditor()
    await pickLastMonthDay(page, 'Llegada al chapista', workshopBefore)
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    const workshopError = toast(
      page,
      'no puede ser anterior a la llegada a Chile',
    )
    await expect(workshopError).toBeVisible()
    await expect(workshopError).toContainText(
      `La llegada al chapista (${ddmmyyyy(workshopBefore)})`,
    )
    expect(vehicleTransportDates(fixture.vehicleId).workshop).toBeNull()
    await page.getByRole('button', { name: 'Cancelar' }).click()

    // ── 6. El vehículo está en la fase que la pide: vaciarla no se deja (H2) ──
    await openEditor()
    await expect(
      page.getByText(
        `Lo pide la fase «${fixture.phaseName}»: no se puede dejar vacío.`,
      ),
    ).toHaveCount(1)
    await clearPicker(page, 'Llegada a Chile')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    const lockError = toast(page, 'No se guardó el cambio')
    await expect(lockError).toBeVisible()
    await expect(lockError).toContainText(fixture.phaseName)
    await expect(lockError).toContainText('el dato Llegada a Chile')
    expect(vehicleTransportDates(fixture.vehicleId).chile).toBe(chile)
  })
})

test.describe('la página de un embarque: la salida no puede quedar después de una llegada ya cargada', () => {
  let fx: EmbarqueGrupoFixture
  test.beforeEach(() => {
    fx = createEmbarqueGrupo()
  })
  test.afterEach(() => cleanupEmbarqueGrupo())

  test('la base rechaza el grupo entero y el mensaje llega legible, nombrando el vehículo', async ({
    page,
  }) => {
    const [first, second] = fx.members
    const chile = lastMonthDay(10)
    const departed = lastMonthDay(20)
    setChileArrivalBehindTheApp(first?.id ?? '', chile)

    await page.goto(
      `/logistica/embarques/grupo?ref=${encodeURIComponent(fx.reference)}`,
    )
    await page.getByRole('button', { name: 'Editar transporte' }).click()
    await expect(
      page.getByRole('form', {
        name: `Editar el transporte del embarque ${fx.reference}`,
      }),
    ).toBeVisible()
    await pickLastMonthDay(page, 'Fecha de salida', departed)
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()

    const message = toast(page, 'no puede ser anterior a la salida')
    await expect(message).toBeVisible()
    await expect(message).toContainText(
      `La llegada a Chile (${ddmmyyyy(chile)})`,
    )
    await expect(message).toContainText(`la salida (${ddmmyyyy(departed)})`)
    await expect(message).toContainText(`«${first?.name}» (lote ${first?.lot})`)
    // La sentencia entera se rechazó: ni ese vehículo ni el otro del grupo cambió de salida.
    expect(vehicleTransportDates(first?.id ?? '').departed).toBeNull()
    expect(vehicleTransportDates(second?.id ?? '').departed).toBeNull()
  })
})

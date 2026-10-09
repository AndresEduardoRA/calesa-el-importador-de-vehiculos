import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDocumentoVencidoFixture,
  createDocumentoVencidoFixture,
  documentExpiryAudits,
  placeVehicleWithExpiredDocument,
  placeVehicleWithOnlyExpiredDocument,
  vehicleDocumentExpiries,
  waitForVehicleState,
  type DocumentoVencidoFixture,
} from './fixtures/db'

/**
 * Verificación en vivo del paso 4 de «chapería, llegadas y vencimientos»
 * (`docs/diseno-chaperia-llegadas-vencimientos.md` §4 y §13): UN DOCUMENTO VENCIDO NO CUENTA. La
 * regla la decide la base (la línea en cada copia de la cuenta, con su sonda en `test/sql-parity`);
 * lo que se prueba acá es lo que ve y hace la persona:
 *
 *  - subir un documento con «Vence el» en el pasado desde el cajón Documentos, aprobarlo (el
 *    diálogo muestra la fecha), y que el cambio a una fase que lo pide de forma bloqueante quede
 *    frenado; corregir la fecha a una futura («Corregir vencimiento», auditado) y que pase;
 *  - un documento que vence con el vehículo adentro: no se mueve, la ficha lo dice «fuera de
 *    regla» y el cajón «Vencido el … · no cuenta para pasar de fase», a 375 px y en escritorio.
 *
 * Las fechas se arman relativas al mes de hoy en La Paz (el mes anterior siempre es pasado y el
 * siguiente siempre futuro): el selector se navega con «mes anterior» / «mes siguiente».
 */
test.use({ timezoneId: 'America/La_Paz' })

const FIXTURE_PDF = path.join(__dirname, 'fixtures', 'sample.pdf')

function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** `YYYY-MM-DD` del día `day` del mes de hoy en La Paz corrido `offset` meses. */
function monthDay(offset: number, day: number): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
  }).format(new Date())
  const [y = 0, m = 1] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + offset, day)).toISOString().slice(0, 10)
}

/** `YYYY-MM-DD` de hoy en La Paz más `days` días. */
function daysFromToday(days: number): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
  }).format(new Date())
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** `dd/mm/aaaa`, como lo dice la pantalla. */
function ddmmyyyy(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/**
 * Elige `iso` en el selector de fecha cuyo rótulo es `label`, dentro de `scope`: abre el calendario,
 * se mueve `months` meses (negativo = hacia atrás) y toca el día. El calendario abre en el mes de la
 * fecha que el campo ya tiene, o en el de hoy si está vacío: quien llama sabe cuántos son.
 */
async function pickDay(
  page: Page,
  scope: Locator,
  label: string,
  months: number,
  iso: string,
): Promise<void> {
  await scope
    .locator(`label:text-is("${label}")`)
    .locator('xpath=..')
    .locator('button[aria-haspopup="dialog"]')
    .click()
  const nav = page.getByRole('button', {
    name: months < 0 ? /mes anterior/i : /mes siguiente/i,
  })
  for (let i = 0; i < Math.abs(months); i++) {
    await nav.click()
  }
  await page.locator(`[data-day="${iso}"] button`).click()
}

/** El panel de un `Modal` (no lleva rol): el que contiene su título. */
function modal(page: Page, title: string): Locator {
  return page.getByRole('heading', { name: title }).locator('xpath=../../..')
}

test.describe('USA: un documento vencido no cuenta para pasar de fase', () => {
  let fixture: DocumentoVencidoFixture
  test.beforeEach(() => {
    fixture = createDocumentoVencidoFixture()
  })
  test.afterEach(() => cleanupDocumentoVencidoFixture(fixture))

  test('subir con «Vence el» en el pasado → aprobar → la fase que lo pide frena → corregir la fecha → pasa', async ({
    page,
  }) => {
    const past = monthDay(-1, 10)
    const future = monthDay(1, 20)

    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')

    // ── 1. Subir con «Vence el» en el pasado, desde el historial del cajón Documentos ──
    await page.getByRole('button', { name: /^Documentos/ }).click()
    const drawer = page.getByRole('dialog')
    const history = drawer.getByRole('heading', {
      name: 'Historial de documentos',
    })
    await history
      .locator('xpath=following::select[1]')
      .selectOption({ label: fixture.documentTypeName })
    await pickDay(page, drawer, 'Vence el (opcional)', -1, past)
    await history
      .locator('xpath=following::input[@type="file"][1]')
      .setInputFiles(FIXTURE_PDF)
    const row = drawer.locator('tr').filter({ hasText: 'Por revisar' })
    await expect(row).toHaveCount(1)
    await expect(row).toContainText(`Venció el ${ddmmyyyy(past)}`)
    expect(
      vehicleDocumentExpiries(fixture.vehicleId, fixture.documentTypeName),
    ).toEqual([{ status: 'uploaded', expiresOn: past }])

    // ── 2. Aprobar: el diálogo muestra la fecha (y avisa que con ella ya está vencido) ──
    await row.getByRole('button', { name: 'Aprobar' }).click()
    const approve = modal(page, 'Aprobar documento')
    await expect(approve).toContainText(fixture.documentTypeName)
    await expect(approve).toContainText('Con esta fecha ya está vencido')
    await approve.getByRole('button', { name: 'Aprobar', exact: true }).click()
    await expect(toast(page, 'Documento aprobado')).toBeVisible()
    const approved = drawer.locator('tr').filter({ hasText: 'Aprobado' })
    await expect(approved).toContainText(
      `Vencido el ${ddmmyyyy(past)} · no cuenta para pasar de fase`,
    )
    await expect(approved.locator('.badge-rust')).toHaveText('Vencido')
    expect(
      vehicleDocumentExpiries(fixture.vehicleId, fixture.documentTypeName),
    ).toEqual([{ status: 'approved', expiresOn: past }])
    await page.keyboard.press('Escape')

    // La carátula del cajón lo cuenta.
    await expect(
      page.getByRole('button', { name: /^Documentos/ }),
    ).toContainText('1 vencido')

    // ── 3. El cambio a la fase que lo pide (bloqueante) queda frenado, con el documento como motivo ──
    await page.getByRole('button', { name: 'Cambiar estado' }).click()
    const target = page.getByRole('button', {
      name: new RegExp(fixture.phaseName),
    })
    await expect(target).toHaveAttribute(
      'title',
      new RegExp(fixture.documentTypeName),
    )
    await expect(target).toBeDisabled()
    await page.keyboard.press('Escape')

    // ── 4. Corregir el vencimiento a una fecha futura: queda auditado con el antes y el después ──
    await page.getByRole('button', { name: /^Documentos/ }).click()
    await drawer
      .locator('tr')
      .filter({ hasText: 'Aprobado' })
      .getByRole('button', { name: 'Corregir vencimiento' })
      .click()
    const correct = modal(page, 'Corregir vencimiento')
    // El campo abre en el mes de la fecha que tiene (el anterior): dos meses adelante.
    await pickDay(page, correct, 'Vence el', 2, future)
    await correct.getByRole('button', { name: 'Guardar' }).click()
    await expect(toast(page, 'Vencimiento guardado')).toBeVisible()
    await expect(
      drawer.locator('tr').filter({ hasText: 'Aprobado' }),
    ).toContainText(`Vence el ${ddmmyyyy(future)}`)
    expect(
      vehicleDocumentExpiries(fixture.vehicleId, fixture.documentTypeName),
    ).toEqual([{ status: 'approved', expiresOn: future }])
    // Aprobar con la fecha que traía no la cambió: la única auditoría es la corrección.
    expect(documentExpiryAudits(fixture.vehicleId)).toEqual([
      { before: past, after: future },
    ])
    await page.keyboard.press('Escape')

    // ── 5. Ahora sí pasa: la base lo mueve ──
    await page.getByRole('button', { name: 'Cambiar estado' }).click()
    const ready = page.getByRole('button', {
      name: new RegExp(fixture.phaseName),
    })
    await expect(ready).toBeEnabled()
    await ready.click()
    await page.getByRole('button', { name: 'Confirmar' }).click()
    await waitForVehicleState(fixture.vehicleId, fixture.phaseId)
  })

  for (const viewport of [
    { name: '375 px', width: 375, height: 812 },
    { name: 'escritorio', width: 1440, height: 900 },
  ]) {
    test(`vence estando adentro: no se mueve, la ficha lo dice «fuera de regla» y el cajón lo explica (${viewport.name})`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      })
      const expired = monthDay(-1, 3)
      const soon = daysFromToday(10)
      placeVehicleWithExpiredDocument(fixture, { expired, soon })

      await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
      await page.waitForLoadState('networkidle')

      // La ficha: sigue en la fase, y está fuera de regla por el documento.
      const notice = page.getByTestId('phase-out-of-rule')
      await expect(notice).toBeVisible()
      await expect(notice).toContainText(fixture.documentTypeName)

      await page.getByRole('button', { name: /^Documentos/ }).click()
      const drawer = page.getByRole('dialog')
      await expect(drawer).toContainText(
        `Vencido el ${ddmmyyyy(expired)} · no cuenta para pasar de fase`,
      )
      await expect(drawer.locator('.badge-rust').first()).toHaveText('Vencido')
      await expect(drawer).toContainText(`Vence el ${ddmmyyyy(soon)}`)
      await expect(
        drawer.locator('.badge-copper', { hasText: /^Vence en \d+ d$/ }),
      ).toHaveCount(1)
      // Sin desborde horizontal de la página.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
      // El cajón primero: la captura de un elemento espera a que deje de moverse (entra animado).
      await drawer.screenshot({
        path: testInfo.outputPath(`documentos-${viewport.width}-cajon.png`),
      })
      await page.screenshot({
        path: testInfo.outputPath(`documentos-${viewport.width}.png`),
      })
      // Y el historial, con la fecha bajo el estado y la acción de corregirla.
      const correct = drawer.getByRole('button', {
        name: 'Corregir vencimiento',
      })
      await correct.scrollIntoViewIfNeeded()
      await expect(correct).toBeVisible()
      await drawer.screenshot({
        path: testInfo.outputPath(`documentos-${viewport.width}-historial.png`),
      })
    })
  }
})

/**
 * 20261008170000: el aviso «Fuera de regla» distingue el vencido del faltante. Con el único aprobado
 * vencido, las dos fichas que montan el aviso dicen «venció el dd/mm, subí uno nuevo…» (no «falta»); al
 * subir y aprobar uno vigente, el aviso se va. La regla y sus casos los mide
 * `fuera-de-regla-vencidos.sql-parity.test.ts`; acá, lo que ve la persona. Las dos fichas se miran a
 * 375 px (que el aviso no desborde); la subida y la aprobación, en escritorio, como las del paso 4.
 */
test.describe('USA: el aviso «Fuera de regla» dice que el documento venció', () => {
  let fixture: DocumentoVencidoFixture
  test.beforeEach(() => {
    fixture = createDocumentoVencidoFixture()
  })
  test.afterEach(() => cleanupDocumentoVencidoFixture(fixture))

  test('aprobado vencido → «venció el dd/mm» en las dos fichas → subir y aprobar uno vigente → el aviso desaparece (fichas a 375 px)', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 })
    const expired = daysFromToday(-3)
    const future = monthDay(1, 20)
    const [, mm, dd] = expired.split('-')
    const line = `${fixture.documentTypeName}: venció el ${dd}/${mm}, subí uno nuevo y aprobalo en Documentos`
    placeVehicleWithOnlyExpiredDocument(fixture, expired)

    for (const url of [
      `/vehiculos/usa/${fixture.vehicleId}`,
      `/logistica/vehiculo/${fixture.vehicleId}`,
    ]) {
      await page.goto(url)
      await page.waitForLoadState('networkidle')
      const notice = page.getByTestId('phase-out-of-rule')
      await expect(notice).toContainText(line)
      await expect(notice).not.toContainText('falta, subilo')
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, url).toBeLessThanOrEqual(0)
      const noticeOverflow = await notice.evaluate(
        (el) => el.scrollWidth - el.clientWidth,
      )
      expect(noticeOverflow, url).toBeLessThanOrEqual(0)
      await notice.screenshot({
        path: testInfo.outputPath(`aviso-vencido-${url.split('/')[1]}-375.png`),
      })
    }

    // Subir uno vigente desde el historial del cajón Documentos (el tipo vence: «Vence el *») y aprobarlo.
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.getByTestId('phase-out-of-rule')).toContainText(line)
    await page.getByRole('button', { name: /^Documentos/ }).click()
    const drawer = page.getByRole('dialog')
    const history = drawer.getByRole('heading', {
      name: 'Historial de documentos',
    })
    await history
      .locator('xpath=following::select[1]')
      .selectOption({ label: fixture.documentTypeName })
    // El selector centrado y quieto ANTES del clic: con el tipo que vence aparece «Emitido el» y el
    // campo queda al borde del cajón; el clic lo acomodaba desplazando el cuerpo del cajón, y ese scroll
    // (que llega un frame después) cierra el calendario recién abierto (`DateTimePicker` se cierra con
    // cualquier scroll). Centrarlo y esperar dos frames deja al clic sin nada que desplazar.
    await drawer
      .locator('label:text-is("Vence el *")')
      .locator('xpath=..')
      .locator('button[aria-haspopup="dialog"]')
      .evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    await pickDay(page, drawer, 'Vence el *', 1, future)
    await history
      .locator('xpath=following::input[@type="file"][1]')
      .setInputFiles(FIXTURE_PDF)
    const row = drawer.locator('tr').filter({ hasText: 'Por revisar' })
    await expect(row).toHaveCount(1)
    await row.getByRole('button', { name: 'Aprobar' }).click()
    const approve = modal(page, 'Aprobar documento')
    await approve.getByRole('button', { name: 'Aprobar', exact: true }).click()
    await expect(toast(page, 'Documento aprobado')).toBeVisible()
    await page.keyboard.press('Escape')

    // El aviso se va: cumple la fase con el vigente (el vencido sigue ahí, pero ya no hace falta).
    await expect(page.getByTestId('phase-out-of-rule')).toHaveCount(0)
    expect(
      vehicleDocumentExpiries(fixture.vehicleId, fixture.documentTypeName),
    ).toEqual([
      { status: 'approved', expiresOn: expired },
      { status: 'approved', expiresOn: future },
    ])
  })
})

import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import {
  cleanupRenovacionFixture,
  createRenovacionFixture,
  documentTypeExpiryOf,
  placeRenovacionScreen,
  renewalRequestsOf,
  vehicleDocumentExpiries,
  type RenovacionFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo del paso 5 de «chapería, llegadas y vencimientos»
 * (`docs/diseno-chaperia-llegadas-vencimientos.md` §4.3, §4.4 y §14): QUÉ DOCUMENTOS VENCEN Y PEDIR LA
 * RENOVACIÓN. Las reglas las decide la base (`set_document_type_expiry`, el trigger de la fecha
 * obligatoria, `request_vehicle_document_renewal`, con su sonda en `test/sql-parity`); lo que se prueba
 * acá es lo que ve y hace cada persona:
 *
 *  - el dueño marca un tipo «Vence / Pedir la renovación» en el Catálogo de documentos (queda
 *    guardado y auditado), sube uno con «Vence el» obligatorio y prellenado, lo aprueba (el diálogo
 *    pide la fecha) y le pide la renovación a quien registró el vehículo, con una nota;
 *  - el destinatario ve el aviso en /notificaciones;
 *  - el pedido queda como nota en la Bitácora, con autor quien pidió;
 *  - y la pantalla, a 375 px y en escritorio: el catálogo y el cajón Documentos con «Vencimiento sin
 *    cargar», «Vence en N d» y «Renovar».
 */
test.use({ timezoneId: 'America/La_Paz' })

const FIXTURE_PDF = path.join(__dirname, 'fixtures', 'sample.pdf')

function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** `YYYY-MM-DD` de hoy en La Paz más `days` días. */
function daysFromToday(days: number): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
  }).format(new Date())
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** `dd/mm/aaaa`, como lo dice la fila del documento. */
function ddmmyyyy(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** `8 oct 2027`, como lo muestra el selector de fecha. */
function pickerText(iso: string): string {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number)
  return format(new Date(y, m - 1, d), 'd MMM yyyy', { locale: es })
}

/** El panel de un `Modal` (no lleva rol): el que contiene su título. */
function modal(page: Page, title: string): Locator {
  return page.getByRole('heading', { name: title }).locator('xpath=../../..')
}

test.describe('USA: qué documentos vencen y pedir la renovación', () => {
  let fixture: RenovacionFixture
  test.beforeEach(() => {
    fixture = createRenovacionFixture()
  })
  test.afterEach(() => cleanupRenovacionFixture(fixture))

  test('marcar «vence / pedir» → subir con fecha → aprobar → pedir la renovación a otra persona → la ve en la campanita y queda en la Bitácora', async ({
    page,
    browser,
  }) => {
    const suggested = daysFromToday(365)

    // ── 1. El Catálogo de documentos: «Vence», «Pedir la renovación», 365 días, aviso a 30 ──
    await page.goto('/configuracion/flujos')
    await page.getByRole('button', { name: 'Catálogo de documentos' }).click()
    const catalog = modal(page, 'Catálogo de tipos de documento')
    await expect(catalog).toContainText('Documentos que vencen')
    await expect(catalog).toContainText('(alerta bloqueante)')
    await catalog
      .getByRole('switch', { name: `Vence: ${fixture.documentTypeName}` })
      .click()
    await catalog
      .getByLabel('Pedir la renovación (avisarle a alguien)')
      .first()
      .check()
    await catalog
      .getByLabel(`Vigencia sugerida en días: ${fixture.documentTypeName}`)
      .fill('365')
    await catalog
      .getByLabel(`Días de aviso: ${fixture.documentTypeName}`)
      .fill('30')
    await catalog.getByRole('button', { name: 'Guardar' }).click()
    await expect
      .poll(() => documentTypeExpiryOf(fixture.documentTypeName))
      .toEqual({ mode: 'request', validityDays: 365, warnDays: 30, audits: 1 })
    // Guardado: el borrador vuelve a lo guardado y «Guardar» desaparece.
    await expect(catalog.getByRole('button', { name: 'Guardar' })).toHaveCount(
      0,
    )
    await page.keyboard.press('Escape')

    // ── 2. Subir: «Vence el» obligatorio y prellenado con hoy + 365 ──
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: /^Documentos/ }).click()
    const drawer = page.getByRole('dialog')
    const history = drawer.getByRole('heading', {
      name: 'Historial de documentos',
    })
    await history
      .locator('xpath=following::select[1]')
      .selectOption({ label: fixture.documentTypeName })
    await expect(drawer).toContainText('Vence el *')
    await expect(drawer).toContainText('Emitido el (opcional)')
    await expect(drawer).toContainText(pickerText(suggested))
    await drawer.getByLabel('Archivo del documento').setInputFiles(FIXTURE_PDF)
    const uploaded = drawer.locator('tr').filter({ hasText: 'Por revisar' })
    await expect(uploaded).toHaveCount(1)
    await expect(uploaded).toContainText(`Vence el ${ddmmyyyy(suggested)}`)
    expect(
      vehicleDocumentExpiries(fixture.vehicleId, fixture.documentTypeName),
    ).toEqual([{ status: 'uploaded', expiresOn: suggested }])

    // ── 3. Aprobar: el diálogo pide la fecha (obligatoria) y la trae ──
    await uploaded.getByRole('button', { name: 'Aprobar' }).click()
    const approve = modal(page, 'Aprobar documento')
    await expect(approve).toContainText('Vence el *')
    await approve.getByRole('button', { name: 'Aprobar', exact: true }).click()
    await expect(toast(page, 'Documento aprobado')).toBeVisible()
    const approved = drawer.locator('tr').filter({ hasText: 'Aprobado' })
    await expect(approved).toHaveCount(1)

    // ── 4. Pedir la renovación: por defecto, quien registró el vehículo ──
    await approved
      .getByRole('button', {
        name: `Pedir renovación de ${fixture.documentTypeName}`,
      })
      .click()
    const ask = modal(page, 'Pedir renovación')
    const who = ask.getByLabel('A quién se lo pedís')
    await expect(who).toContainText(
      `${fixture.creatorName} (registró el vehículo)`,
    )
    await expect(who.locator('option:checked')).toHaveText(
      `${fixture.creatorName} (registró el vehículo)`,
    )
    await ask.getByLabel('Nota (opcional)').fill('Llamar a la aseguradora')
    await ask
      .getByRole('button', { name: 'Pedir renovación', exact: true })
      .click()
    await expect(
      toast(page, `Le pediste la renovación a ${fixture.creatorName}`),
    ).toBeVisible()
    const shortDate = ddmmyyyy(suggested).slice(0, 5)
    const noteText = `Pedí la renovación de «${fixture.documentTypeName}» (vence el ${shortDate}) a ${fixture.creatorName}: Llamar a la aseguradora`
    expect(renewalRequestsOf(fixture.vehicleId)).toEqual({
      notifications: [
        {
          to: fixture.creatorEmail,
          title: 'Te pidieron renovar un documento',
        },
      ],
      notes: [{ author: 'owner@importadora.bo', body: noteText }],
    })
    await page.keyboard.press('Escape')

    // ── 5. La nota está en la Bitácora, con autor quien pidió ──
    await page.getByRole('button', { name: /Bitácora/ }).click()
    const bloc = page.getByRole('region', { name: 'Bloc de notas' })
    const entry = bloc.getByRole('listitem').filter({ hasText: noteText })
    await expect(entry).toBeVisible()
    await expect(entry).toContainText('Carlos Mendoza')

    // ── 6. El destinatario ve el aviso en /notificaciones y abre la ficha ──
    const ctx = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const recipient = await ctx.newPage()
    try {
      await loginAs(recipient, fixture.creatorEmail)
      await recipient.goto('/notificaciones')
      const aviso = recipient
        .getByRole('link')
        .filter({ hasText: 'Te pidieron renovar un documento' })
        .filter({ hasText: fixture.documentTypeName })
      await expect(aviso).toBeVisible()
      await expect(aviso).toContainText('Renovación pedida')
      await expect(aviso).toContainText(
        `Carlos Mendoza te pidió la renovación de «${fixture.documentTypeName}» (vence el ${ddmmyyyy(suggested)}) del vehículo "${fixture.vehicleName}": Llamar a la aseguradora`,
      )
      await aviso.click()
      await expect(recipient).toHaveURL(
        new RegExp(`/vehiculos/usa/${fixture.vehicleId}(\\?|$)`),
      )
    } finally {
      await ctx.close()
    }
  })

  for (const viewport of [
    { name: '375 px', width: 375, height: 812 },
    { name: 'escritorio', width: 1440, height: 900 },
  ]) {
    test(`la pantalla con un tipo que vence: el catálogo y el cajón Documentos (${viewport.name})`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      })
      const soon = daysFromToday(12)
      placeRenovacionScreen(fixture, soon)

      // El catálogo: la explicación y el tipo con su configuración.
      await page.goto('/configuracion/flujos')
      await page.getByRole('button', { name: 'Catálogo de documentos' }).click()
      const catalog = modal(page, 'Catálogo de tipos de documento')
      await expect(catalog).toContainText('Documentos que vencen')
      await expect(
        catalog.getByRole('switch', {
          name: `Vence: ${fixture.documentTypeName}`,
        }),
      ).toHaveAttribute('aria-checked', 'true')
      const overflowCatalog = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflowCatalog).toBeLessThanOrEqual(0)
      await catalog
        .getByRole('switch', { name: `Vence: ${fixture.documentTypeName}` })
        .scrollIntoViewIfNeeded()
      await page.screenshot({
        path: testInfo.outputPath(`catalogo-${viewport.width}.png`),
      })
      await page.keyboard.press('Escape')

      // El cajón: «Vencimiento sin cargar», «Vence en 12 d» y «Renovar».
      await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
      await page.waitForLoadState('networkidle')
      await page.getByRole('button', { name: /^Documentos/ }).click()
      const drawer = page.getByRole('dialog')
      await expect(drawer).toContainText('Vencimiento sin cargar')
      await expect(drawer).toContainText(`Vence el ${ddmmyyyy(soon)}`)
      await expect(
        drawer.locator('.badge-copper', { hasText: 'Vence en 12 d' }).first(),
      ).toBeVisible()
      await expect(
        drawer
          .getByRole('button', {
            name: `Renovar ${fixture.documentTypeName}`,
          })
          .first(),
      ).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
      await drawer.screenshot({
        path: testInfo.outputPath(`documentos-${viewport.width}-cajon.png`),
      })
      // «Renovar» abre la subida con la fecha obligatoria y prellenada.
      await drawer
        .getByRole('button', { name: `Renovar ${fixture.documentTypeName}` })
        .first()
        .click()
      const renew = modal(page, 'Renovar documento')
      await expect(renew).toContainText('Vence el *')
      await expect(renew).toContainText(pickerText(daysFromToday(365)))
      await page.screenshot({
        path: testInfo.outputPath(`renovar-${viewport.width}.png`),
      })
    })
  }
})

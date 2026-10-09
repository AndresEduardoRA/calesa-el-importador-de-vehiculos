import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import {
  addVehicleToDeclaration,
  cleanupDeclaracionFicha,
  cleanupEmbarqueGrupo,
  commonDocumentRows,
  createDeclaracionFicha,
  createDocumentTypeNamed,
  createEmbarqueGrupo,
  declarationIdByDui,
  deleteDocumentTypeNamed,
  setDocumentTypeExpires,
  type DeclaracionFichaFixture,
  type EmbarqueGrupoFixture,
} from './fixtures/db'

/**
 * El «Documento común» de un embarque y de una declaración con un tipo que VENCE (paso 5 de «chapería,
 * llegadas y vencimientos», `docs/DECISIONES.md`): el diálogo pide «Vence el» (prellenado con la
 * vigencia sugerida del tipo) y «Emitido el (opcional)», y escribe las MISMAS fechas en las N filas que
 * crea, que apuntan al mismo objeto. Un tipo que no vence sube como siempre. El INSERT que falla y la
 * validación fina de las fechas están en los tests unitarios (`common-document-upload.client.test.ts`,
 * `common-document-modal.test.tsx`); acá, lo que hace la persona en las dos pantallas.
 */
test.use({ timezoneId: 'America/La_Paz' })

const FIXTURE_PDF = path.join(__dirname, 'fixtures', 'sample.pdf')
const TS = Date.now()
const WITH_DAYS = `E2E Común con vigencia ${TS}`
const NO_DAYS = `E2E Común sin vigencia ${TS}`
const PLAIN = `E2E Común que no vence ${TS}`

test.beforeAll(() => {
  for (const name of [WITH_DAYS, NO_DAYS, PLAIN]) {
    createDocumentTypeNamed(name)
  }
  setDocumentTypeExpires(WITH_DAYS, 365)
  setDocumentTypeExpires(NO_DAYS, null)
})
test.afterAll(() => {
  // Los vehículos (y con ellos sus documentos) caen en la limpieza de cada fixture.
  for (const name of [WITH_DAYS, NO_DAYS, PLAIN]) {
    deleteDocumentTypeNamed(name)
  }
})

function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** El panel de un `Modal` (no lleva rol): el que contiene su título. */
function modal(page: Page, title: string): Locator {
  return page.getByRole('heading', { name: title }).locator('xpath=../../..')
}

function todayLaPaz(): [number, number, number] {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
  }).format(new Date())
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number)
  return [y, m, d]
}

/** `YYYY-MM-DD` de hoy en La Paz más `days` días. */
function daysFromToday(days: number): string {
  const [y, m, d] = todayLaPaz()
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** `YYYY-MM-DD` del día `day` del mes de hoy en La Paz corrido `offset` meses. */
function monthDay(offset: number, day: number): string {
  const [y, m] = todayLaPaz()
  return new Date(Date.UTC(y, m - 1 + offset, day)).toISOString().slice(0, 10)
}

/** `8 oct 2027`, como lo muestra el selector de fecha. */
function pickerText(iso: string): string {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number)
  return format(new Date(y, m - 1, d), 'd MMM yyyy', { locale: es })
}

/** Elige `iso` en el selector cuyo rótulo es `label`, `months` meses desde el que ya muestra. */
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

/** Abre «Documento común» y elige el tipo. */
async function openCommonDocument(
  page: Page,
  typeName: string,
): Promise<Locator> {
  await page.getByRole('button', { name: 'Documento común' }).click()
  const dialog = modal(page, 'Documento común')
  await dialog.getByRole('combobox').selectOption({ label: typeName })
  return dialog
}

/** Que una página no desborde de lado: ni el documento ni el panel. */
async function expectNoHorizontalOverflow(
  page: Page,
  panel: Locator,
): Promise<void> {
  const doc = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  expect(doc).toBeLessThanOrEqual(0)
  const inner = await panel.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(inner).toBeLessThanOrEqual(0)
}

test.describe('embarque', () => {
  let fx: EmbarqueGrupoFixture
  test.beforeEach(() => {
    fx = createEmbarqueGrupo()
  })
  test.afterEach(() => cleanupEmbarqueGrupo())

  const ids = () => fx.members.map((m) => m.id)
  const groupUrl = () =>
    `/logistica/embarques/grupo?ref=${encodeURIComponent(fx.reference)}`

  test('tipo que vence con vigencia sugerida: el diálogo pide la fecha prellenada y las 2 filas quedan con la misma', async ({
    page,
  }) => {
    const suggested = daysFromToday(365)
    await page.goto(groupUrl())
    const dialog = await openCommonDocument(page, WITH_DAYS)
    await expect(dialog).toContainText('Vence el *')
    await expect(dialog).toContainText('Emitido el (opcional)')
    await expect(dialog).toContainText(pickerText(suggested))

    await dialog.locator('input[type="file"]').setInputFiles(FIXTURE_PDF)
    await dialog
      .getByRole('button', { name: 'Subir y aplicar a todos' })
      .click()
    await expect(
      toast(page, 'Documento cargado en 2 vehículo(s)'),
    ).toBeVisible()

    const rows = commonDocumentRows(ids(), WITH_DAYS)
    expect(rows).toHaveLength(2)
    expect(new Set(rows.map((r) => r.expiresOn))).toEqual(new Set([suggested]))
    expect(new Set(rows.map((r) => r.issuedAt))).toEqual(new Set([null]))
    expect(new Set(rows.map((r) => r.storagePath)).size).toBe(1)
    expect(rows.every((r) => r.status === 'uploaded')).toBe(true)
  })

  test('sin vigencia sugerida: «Vence el» arranca vacío y es obligatorio; la emisión posterior al vencimiento no pasa; con ambas fechas, las 2 filas las llevan', async ({
    page,
  }) => {
    await page.goto(groupUrl())
    const dialog = await openCommonDocument(page, NO_DAYS)
    await expect(dialog).toContainText('Elegí la fecha')
    await dialog.locator('input[type="file"]').setInputFiles(FIXTURE_PDF)
    const upload = dialog.getByRole('button', {
      name: 'Subir y aplicar a todos',
    })

    // Vacía: se pide, y nada se subió.
    await upload.click()
    await expect(dialog).toContainText(
      'Cargá la fecha de vencimiento: este tipo de documento vence.',
    )
    expect(commonDocumentRows(ids(), NO_DAYS)).toEqual([])

    // Emisión posterior al vencimiento: el mismo mensaje de la subida individual.
    const issued = monthDay(1, 25)
    const expires = monthDay(1, 20)
    await pickDay(page, dialog, 'Vence el *', 1, expires)
    await pickDay(page, dialog, 'Emitido el (opcional)', 1, issued)
    await upload.click()
    await expect(dialog).toContainText(
      'El vencimiento no puede ser anterior a la fecha de emisión.',
    )
    expect(commonDocumentRows(ids(), NO_DAYS)).toEqual([])

    // Corregida la emisión, sube con las dos fechas en las dos filas.
    const okIssued = monthDay(0, 1)
    await pickDay(page, dialog, 'Emitido el (opcional)', -1, okIssued)
    await upload.click()
    await expect(
      toast(page, 'Documento cargado en 2 vehículo(s)'),
    ).toBeVisible()
    const rows = commonDocumentRows(ids(), NO_DAYS)
    expect(rows).toHaveLength(2)
    expect(new Set(rows.map((r) => r.expiresOn))).toEqual(new Set([expires]))
    expect(new Set(rows.map((r) => r.issuedAt))).toEqual(new Set([okIssued]))
  })

  test('tipo que no vence: el diálogo no tiene fechas y las filas nacen sin vencimiento', async ({
    page,
  }) => {
    await page.goto(groupUrl())
    const dialog = await openCommonDocument(page, PLAIN)
    await expect(dialog).not.toContainText('Vence el')
    await expect(dialog).not.toContainText('Emitido el')
    await dialog.locator('input[type="file"]').setInputFiles(FIXTURE_PDF)
    await dialog
      .getByRole('button', { name: 'Subir y aplicar a todos' })
      .click()
    await expect(
      toast(page, 'Documento cargado en 2 vehículo(s)'),
    ).toBeVisible()
    const rows = commonDocumentRows(ids(), PLAIN)
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.expiresOn == null && r.issuedAt == null)).toBe(
      true,
    )
  })

  test('a 375 px el diálogo de un tipo que vence cabe sin desborde', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto(groupUrl())
    const dialog = await openCommonDocument(page, WITH_DAYS)
    await expect(dialog).toContainText('Vence el *')
    await expect(
      dialog.getByRole('button', { name: 'Subir y aplicar a todos' }),
    ).toBeVisible()
    await expectNoHorizontalOverflow(page, dialog)
    await page.screenshot({
      path: testInfo.outputPath('documento-comun-375.png'),
    })
  })
})

test.describe('declaración', () => {
  let fx: DeclaracionFichaFixture
  let declarationId: string
  test.beforeEach(() => {
    fx = createDeclaracionFicha()
    declarationId = declarationIdByDui(fx.existingDui)
    // La declaración nace con un vehículo; con dos, «la misma fecha en todas» se puede comprobar.
    addVehicleToDeclaration(declarationId, fx.open.id)
  })
  test.afterEach(() => cleanupDeclaracionFicha())

  test('tipo que vence: el diálogo pide la fecha prellenada y las 2 filas quedan con la misma', async ({
    page,
  }) => {
    const suggested = daysFromToday(365)
    await page.goto(`/logistica/declaraciones/${declarationId}`)
    const dialog = await openCommonDocument(page, WITH_DAYS)
    await expect(dialog).toContainText('Vence el *')
    await expect(dialog).toContainText(pickerText(suggested))

    await dialog.locator('input[type="file"]').setInputFiles(FIXTURE_PDF)
    await dialog
      .getByRole('button', { name: 'Subir y aplicar a todos' })
      .click()
    await expect(
      toast(page, 'Documento cargado en 2 vehículo(s)'),
    ).toBeVisible()

    const rows = commonDocumentRows([fx.open.id, fx.other.id], WITH_DAYS)
    expect(rows).toHaveLength(2)
    expect(new Set(rows.map((r) => r.expiresOn))).toEqual(new Set([suggested]))
    expect(new Set(rows.map((r) => r.storagePath)).size).toBe(1)
  })

  test('tipo que no vence: sin fechas, como siempre', async ({ page }) => {
    await page.goto(`/logistica/declaraciones/${declarationId}`)
    const dialog = await openCommonDocument(page, PLAIN)
    await expect(dialog).not.toContainText('Vence el')
    await dialog.locator('input[type="file"]').setInputFiles(FIXTURE_PDF)
    await dialog
      .getByRole('button', { name: 'Subir y aplicar a todos' })
      .click()
    await expect(
      toast(page, 'Documento cargado en 2 vehículo(s)'),
    ).toBeVisible()
    const rows = commonDocumentRows([fx.open.id, fx.other.id], PLAIN)
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.expiresOn == null)).toBe(true)
  })

  test('a 375 px el diálogo de un tipo que vence cabe sin desborde', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto(`/logistica/declaraciones/${declarationId}`)
    const dialog = await openCommonDocument(page, WITH_DAYS)
    await expect(dialog).toContainText('Vence el *')
    await expectNoHorizontalOverflow(page, dialog)
    await page.screenshot({
      path: testInfo.outputPath('documento-comun-declaracion-375.png'),
    })
  })
})

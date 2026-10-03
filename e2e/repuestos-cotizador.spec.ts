import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  changeWarehouseCompany,
  cleanupCotizadorFixture,
  cleanupPartsKeysRoleFixture,
  clearBobConfig,
  clearQuoteSettings,
  createCotizadorFixture,
  createPartsKeysRoleFixture,
  markQuoteAccepted,
  partItemsOfProject,
  quotesOfProject,
  quoteWarehouseOf,
  seedRavQuote,
  setQuoteWarehouse,
  type CotizadorFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B10b (`docs/repuestos-y-flujos.md` §9.2, §9.3, §12): el
 * cotizador de repuestos, `/cotizaciones-repuestos/nuevo` y `/[id]`, que tiene que verse
 * y usarse como la planilla «REPUESTO <vehículo>.xlsx».
 *
 * Una fixture por test: el RAV4 de la planilla con su proyecto y su cliente, una fase
 * inicial propia y la configuración de la planilla (factor ×1,15; recargo 4 % al entero;
 * los diez tramos; cajas de 150, 100 y 30; tamaños estándar). Los números de abajo son los
 * de las filas reales: importado 600 Parachoque → 920 y 240 Fender con la logística
 * pisada a 80 → 456; local 200 + 40 + 30 → 281.
 */

let fx: CotizadorFixture

test.beforeEach(() => {
  fx = createCotizadorFixture()
})
test.afterEach(() => {
  cleanupCotizadorFixture()
})
test.afterAll(() => cleanupCotizadorFixture())

type Block = 'import' | 'local'

function block(page: Page, b: Block) {
  return page.locator(`[data-quote-block="${b}"]`)
}

function rows(page: Page, b: Block) {
  return block(page, b).locator('tr[data-quote-line]')
}

function addInput(page: Page, b: Block) {
  return page.getByLabel(
    b === 'import'
      ? 'Agregar un repuesto importado'
      : 'Agregar un repuesto local',
  )
}

/** El valor de una columna de la fila: «total», «logistics»… (`data-field`). */
function field(row: Locator, name: string) {
  return row.locator(`[data-field="${name}"]`)
}

/** El botón de una celda de monto de una fila (`data-col`: 1 costo, 2 logística, 4 caja). */
function amount(row: Locator, col: 1 | 2 | 4) {
  return row.locator(`[data-cell][data-col="${col}"] button`).first()
}

function typeSelect(row: Locator) {
  return row.locator('[data-cell][data-col="3"] select')
}

/**
 * Una línea cargada **sólo con el teclado**, como en el Excel. El foco arranca en la fila
 * de «agregar» del bloque (y vuelve ahí al terminar):
 * nombre + Tab (crea la línea y cae en su costo) · costo + Tab (→ logística, que muestra
 * lo sugerido) · [logística pisada] + Tab (→ tipo) · tipo + Tab (→ caja, que sugiere la
 * del tipo) · Tab (→ fila de «agregar»).
 */
async function typeLine(
  page: Page,
  b: Block,
  line: {
    name: string
    cost: string
    logistics?: string
    type: string
    /** Un tipo sin caja: después de la caja hay una parada más, el tamaño estándar. */
    sizeStop?: boolean
  },
) {
  await expect(addInput(page, b)).toBeFocused()
  await page.keyboard.type(line.name)
  await page.keyboard.press('Tab')
  await page.keyboard.type(line.cost)
  await page.keyboard.press('Tab')
  if (line.logistics) {
    await page.keyboard.type(line.logistics)
  }
  await page.keyboard.press('Tab')
  await page.keyboard.type(line.type)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  if (line.sizeStop) {
    await expect(
      page.locator('select[aria-label^="Tamaño de caja estándar"]').last(),
    ).toBeFocused()
    await page.keyboard.press('Tab')
  }
  await expect(addInput(page, b)).toBeFocused()
}

async function openNewQuote(page: Page) {
  await page.goto(`/repuestos/proyectos/${fx.projectId}`)
  await page.getByTestId('cotizar-repuestos').click()
  await expect(page).toHaveURL(/\/cotizaciones-repuestos\/nuevo\?proyecto=/)
  await expect(block(page, 'import')).toBeVisible()
}

test.describe('armar la cotización del RAV4 como en la planilla', () => {
  test('sólo con el teclado, con los totales de la planilla; guardar vuelve al proyecto', async ({
    page,
  }) => {
    await openNewQuote(page)
    // «Cotizar repuestos» abre /nuevo con el proyecto y con returnTo (de donde se salió).
    const url = new URL(page.url())
    expect(url.searchParams.get('proyecto')).toBe(fx.projectId)
    expect(url.searchParams.get('returnTo')).toBe(
      `/repuestos/proyectos/${fx.projectId}`,
    )

    // El encabezado de la planilla: año, marca, modelo, versión; VIN; origen.
    const header = page.getByTestId('quote-header')
    await expect(header).toContainText('2022')
    await expect(header).toContainText('TOYOTA')
    await expect(header).toContainText('RAV4')
    await expect(header).toContainText('XLE')
    await expect(header).toContainText('E2EB10BVIN0000001')
    // El origen ya no es una etiqueta fija «Bodega EEUU»: es la bodega elegida (abajo).
    await expect(header).not.toContainText('Bodega EEUU')
    await expect(page.getByTestId('quote-origin')).toBeVisible()

    // Las columnas de cada bloque, en el orden de la planilla.
    await expect(block(page, 'import').locator('thead th')).toHaveText([
      'Repuesto',
      'Costo',
      'Costo × factor',
      'Logística',
      'Tamaño de caja',
      'Total',
      'Borrar',
    ])
    await expect(block(page, 'local').locator('thead th')).toHaveText([
      'Repuesto',
      'Costo',
      'Logística',
      'Tamaño de caja',
      'Total',
      'Total + recargo',
      'Borrar',
    ])

    // ── Importado ────────────────────────────────────────────────────────────
    await addInput(page, 'import').focus()
    await typeLine(page, 'import', {
      name: 'E2E B10b Parachoque',
      cost: '600',
      type: fx.types.parachoque,
    })
    // 600 × 1,15 = 690 · logística 80 (tramo 501–700) · caja 150 (la del tipo) → 920.
    const first = rows(page, 'import').nth(0)
    await expect(field(first, 'cost-factor')).toHaveText('690,00')
    await expect(amount(first, 2)).toHaveText('80,00')
    await expect(amount(first, 4)).toHaveText('150,00')
    await expect(field(first, 'total')).toHaveText('920,00')

    // El Fender de 240: la tabla da 40, se pisa a 80 → 240 × 1,15 + 80 + 100 = 456.
    await typeLine(page, 'import', {
      name: 'E2E B10b Fender',
      cost: '240',
      logistics: '80',
      type: fx.types.fender,
    })
    const second = rows(page, 'import').nth(1)
    await expect(amount(second, 2)).toHaveText('80,00')
    await expect(field(second, 'logistics')).toContainText('modificado')
    await expect(field(second, 'total')).toHaveText('456,00')
    await expect(page.getByTestId('quote-total-import')).toHaveText('1.376,00')

    // ── Local ────────────────────────────────────────────────────────────────
    await addInput(page, 'local').focus()
    await typeLine(page, 'local', {
      name: 'E2E B10b Retrovisor',
      cost: '200',
      type: fx.types.retrovisor,
    })
    // (200 + 40 + 30) = 270 · × 1,04 = 280,8 → 281.
    const local = rows(page, 'local').nth(0)
    await expect(field(local, 'subtotal')).toHaveText('270,00')
    await expect(field(local, 'total')).toHaveText('281,00')
    await expect(page.getByTestId('quote-subtotal-local')).toHaveText('270,00')
    await expect(page.getByTestId('quote-total-local')).toHaveText('281,00')

    // ── Guardar vuelve al proyecto de origen ────────────────────────────────
    await page.getByTestId('quote-save').click()
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}$`),
    )
    const quotes = quotesOfProject(fx.projectId)
    expect(quotes).toHaveLength(1)
    expect(quotes[0]?.status).toBe('draft')
    expect(quotes[0]?.currency).toBe('USD')
    expect(quotes[0]?.lines).toEqual([
      {
        block: 'import',
        description: 'E2E B10b Parachoque',
        cost: 600,
        logisticsSuggested: 80,
        logisticsUsed: 80,
        boxUsed: 150,
        total: 920,
        hasItem: false,
      },
      {
        block: 'import',
        description: 'E2E B10b Fender',
        cost: 240,
        logisticsSuggested: 40,
        logisticsUsed: 80,
        boxUsed: 100,
        total: 456,
        hasItem: false,
      },
      {
        block: 'local',
        description: 'E2E B10b Retrovisor',
        cost: 200,
        logisticsSuggested: 40,
        logisticsUsed: 40,
        boxUsed: 30,
        total: 281,
        hasItem: false,
      },
    ])

    // En el proyecto, la sección «Cotizaciones» la lista con su estado y el total por bloque.
    const row = page.locator('tr[data-quote-row]')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('Borrador')
    await expect(row.locator('[data-field="import-total"]')).toHaveText(
      'USD 1.376,00',
    )
    await expect(row.locator('[data-field="local-total"]')).toHaveText(
      'USD 281,00',
    )
  })

  test('un costo 0 («Prov. Cliente») paga logística y caja; sobre el último tramo la logística se pide', async ({
    page,
  }) => {
    await openNewQuote(page)
    await addInput(page, 'import').focus()
    await typeLine(page, 'import', {
      name: 'E2E B10b Prov. Cliente',
      cost: '0',
      type: fx.types.parachoque,
    })
    const zero = rows(page, 'import').nth(0)
    // El «0 – 100» incluye el 0: logística 30, caja 150, total 180.
    await expect(amount(zero, 2)).toHaveText('30,00')
    await expect(field(zero, 'total')).toHaveText('180,00')

    // Por encima del último tramo (6.000) no hay sugerencia: la celda pide el monto.
    await typeLine(page, 'import', {
      name: 'E2E B10b Motor',
      cost: '7000',
      type: fx.types.parachoque,
    })
    const big = rows(page, 'import').nth(1)
    await expect(amount(big, 2)).toHaveText('pide el monto')
    await expect(field(big, 'total')).toHaveText('—')
    await expect(page.locator('[data-incomplete]').first()).toContainText(
      'faltan montos en 1 línea',
    )
    // Escribir el monto la completa: 7000 × 1,15 + 650 + 150 = 8850.
    await amount(big, 2).focus()
    await page.keyboard.type('650')
    await page.keyboard.press('Enter')
    await expect(field(big, 'total')).toHaveText('8.850,00')
  })

  test('«Volver» con cambios sin guardar pregunta antes; sin cambios, vuelve sin preguntar', async ({
    page,
  }) => {
    await openNewQuote(page)
    const back = page.getByRole('link', { name: /Volver/ })
    // Sin cambios: vuelve directo.
    await back.click()
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}$`),
    )

    await openNewQuote(page)
    await addInput(page, 'import').focus()
    await page.keyboard.type('E2E B10b Faro')
    await page.keyboard.press('Enter')
    await expect(rows(page, 'import')).toHaveCount(1)
    await back.click()
    await expect(page.getByText('Hay cambios sin guardar')).toBeVisible()
    // Cancelar se queda con lo armado…
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page).toHaveURL(/\/cotizaciones-repuestos\/nuevo/)
    await expect(rows(page, 'import')).toHaveCount(1)
    // …y confirmar sale sin guardar nada.
    await back.click()
    await page.getByRole('button', { name: 'Salir sin guardar' }).click()
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}$`),
    )
    expect(quotesOfProject(fx.projectId)).toHaveLength(0)
  })

  test('la logística pisada queda «modificado» y «Volver al sugerido» la devuelve; Esc cancela', async ({
    page,
  }) => {
    await openNewQuote(page)
    await addInput(page, 'import').focus()
    await typeLine(page, 'import', {
      name: 'E2E B10b Fender',
      cost: '240',
      type: fx.types.fender,
    })
    const row = rows(page, 'import').nth(0)
    await expect(amount(row, 2)).toHaveText('40,00')
    await expect(row.locator('[data-modified]')).toHaveCount(0)

    await amount(row, 2).focus()
    await page.keyboard.type('80')
    await page.keyboard.press('Enter')
    await expect(amount(row, 2)).toHaveText('80,00')
    await expect(row.locator('[data-modified]')).toContainText('sugerido 40,00')

    await row
      .getByRole('button', { name: 'Volver al sugerido' })
      .first()
      .click()
    await expect(amount(row, 2)).toHaveText('40,00')
    await expect(row.locator('[data-modified]')).toHaveCount(0)

    // Esc cancela la edición: el valor no cambia.
    await amount(row, 2).focus()
    await page.keyboard.type('99')
    await page.keyboard.press('Escape')
    await expect(amount(row, 2)).toHaveText('40,00')
  })

  test('elegir el tipo sugiere su caja; un tipo sin caja ofrece los tamaños estándar', async ({
    page,
  }) => {
    await openNewQuote(page)
    await addInput(page, 'import').focus()
    await typeLine(page, 'import', {
      name: 'E2E B10b Faro',
      cost: '100',
      type: fx.types.sinCaja,
      sizeStop: true,
    })
    const row = rows(page, 'import').nth(0)
    // El tipo no tiene caja: la celda la pide y aparecen los tamaños de la lista.
    await expect(amount(row, 4)).toHaveText('pide el monto')
    await expect(field(row, 'total')).toHaveText('—')
    const sizes = row.getByLabel(/^Tamaño de caja estándar/)
    await expect(sizes.locator('option')).toHaveText([
      'Tamaño estándar…',
      '20,00',
      '40,00',
      '50,00',
      '60,00',
      '100,00',
      '150,00',
      '200,00',
    ])
    await sizes.selectOption({ label: '60,00' })
    await expect(amount(row, 4)).toHaveText('60,00')
    // 100 × 1,15 + 30 + 60 = 205.
    await expect(field(row, 'total')).toHaveText('205,00')

    // Cambiar a un tipo con caja sugiere la suya y suelta lo pisado.
    await typeSelect(row).selectOption({ label: fx.types.parachoque })
    await expect(amount(row, 4)).toHaveText('150,00')
    await expect(sizes).toHaveCount(0)
  })
})

test.describe('aceptar la cotización', () => {
  test('muestra antes qué ítems se crean y después lleva al proyecto con los tres resaltados', async ({
    page,
  }) => {
    const quoteId = seedRavQuote(fx)
    await page.goto(`/repuestos/proyectos/${fx.projectId}`)
    await page.locator(`tr[data-quote-id="${quoteId}"] a`).click()
    await expect(page).toHaveURL(
      new RegExp(`/cotizaciones-repuestos/${quoteId}`),
    )
    await expect(block(page, 'import')).toBeVisible()

    await page.getByTestId('quote-accept').click()
    const dialog = page.getByTestId('quote-accept-dialog')
    await expect(dialog).toBeVisible()
    // Antes de crear nada: descripción, precio y moneda de cada ítem.
    const items = dialog.locator('tr[data-accept-item]')
    await expect(items).toHaveCount(3)
    await expect(items.nth(0)).toContainText('E2E B10b Parachoque')
    await expect(items.nth(0)).toContainText('920,00')
    await expect(items.nth(1)).toContainText('456,00')
    await expect(items.nth(2)).toContainText('281,00')
    await expect(items.nth(2)).toContainText('USD')
    expect(partItemsOfProject(fx.projectId)).toHaveLength(0)

    await dialog
      .getByRole('button', { name: 'Aceptar y crear los repuestos' })
      .click()

    // Lleva al proyecto, con los tres ítems nuevos resaltados y con su precio.
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}\\?resaltar=`),
    )
    await expect(page.locator('tr[data-highlighted="true"]')).toHaveCount(3)
    await expect(page.getByTestId('highlight-note')).toContainText(
      'Se crearon 3 repuestos',
    )
    const created = partItemsOfProject(fx.projectId)
    expect(created.map((i) => [i.description, Number(i.price)])).toEqual([
      ['E2E B10b Parachoque', 920],
      ['E2E B10b Fender', 456],
      ['E2E B10b Retrovisor', 281],
    ])
    expect(created.every((i) => i.stateName === fx.stateName)).toBe(true)
    expect(quotesOfProject(fx.projectId)[0]?.status).toBe('accepted')

    // Una cotización aceptada queda en solo lectura.
    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    await expect(page.getByTestId('quote-accepted-note')).toBeVisible()
    await expect(page.getByTestId('quote-save')).toHaveCount(0)
    await expect(page.getByTestId('quote-accept')).toHaveCount(0)
    await expect(page.locator('[data-add-input]')).toHaveCount(0)
    await expect(rows(page, 'import')).toHaveCount(2)
    await expect(page.getByTestId('quote-total-import')).toHaveText('1.376,00')
  })

  test('aceptar dos veces da el mensaje legible, sin duplicar los repuestos', async ({
    page,
    context,
  }) => {
    const quoteId = seedRavQuote(fx)
    // Dos pestañas abiertas sobre el mismo borrador.
    const other = await context.newPage()
    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    await other.goto(`/cotizaciones-repuestos/${quoteId}`)
    await expect(other.getByTestId('quote-accept')).toBeEnabled()

    await page.getByTestId('quote-accept').click()
    await page
      .getByTestId('quote-accept-dialog')
      .getByRole('button', { name: 'Aceptar y crear los repuestos' })
      .click()
    await expect(page).toHaveURL(/\/repuestos\/proyectos\/.+\?resaltar=/)
    expect(partItemsOfProject(fx.projectId)).toHaveLength(3)

    // La otra pestaña todavía ve un borrador: aceptar da el mensaje de PT409.
    await other.getByTestId('quote-accept').click()
    const dialog = other.getByTestId('quote-accept-dialog')
    await dialog
      .getByRole('button', { name: 'Aceptar y crear los repuestos' })
      .click()
    await expect(dialog.getByRole('alert')).toContainText(
      'La cotización ya fue aceptada: sus repuestos ya están en el proyecto.',
    )
    // Y no se duplicó nada.
    expect(partItemsOfProject(fx.projectId)).toHaveLength(3)
    // La pantalla pasa a solo lectura sola.
    await dialog.getByRole('button', { name: 'Cerrar' }).click()
    await expect(other.getByTestId('quote-accepted-note')).toBeVisible()
  })

  test('una línea sin monto no se acepta', async ({ page }) => {
    await openNewQuote(page)
    await addInput(page, 'import').focus()
    await typeLine(page, 'import', {
      name: 'E2E B10b Motor',
      cost: '7000',
      type: fx.types.parachoque,
    })
    await page.getByTestId('quote-save').click()
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}$`),
    )
    await page.locator('tr[data-quote-row] a').click()
    await expect(page.getByTestId('quote-accept')).toBeDisabled()
    await expect(page.getByTestId('quote-accept')).toHaveAttribute(
      'title',
      /Falta la logística de «E2E B10b Motor»/,
    )
  })
})

test.describe('cambiar la configuración no cambia lo guardado', () => {
  test('cambiar un tramo en la configuración deja la cotización guardada como estaba; una nueva ya toma el cambio', async ({
    page,
  }) => {
    const quoteId = seedRavQuote(fx)
    // Un tramo cambia en la configuración, desde su pantalla (501–700: de 80 a 99).
    await page.goto('/configuracion/cotizacion')
    const brackets = page.getByRole('region', {
      name: 'Logística por tramo de costo',
    })
    const tramo = brackets.locator('tr[data-bracket-row]').nth(3)
    await expect(
      tramo.getByRole('group', { name: 'Hasta', exact: true }),
    ).toContainText('700,00')
    const logistica = tramo
      .getByRole('group', { name: 'Logística', exact: true })
      .getByRole('button')
    await logistica.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await expect(logistica).toHaveText('99,00')

    // La cotización guardada sigue con 80: la hoja, los totales y la referencia.
    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    const first = rows(page, 'import').nth(0)
    await expect(amount(first, 2)).toHaveText('80,00')
    await expect(field(first, 'total')).toHaveText('920,00')
    await expect(page.getByTestId('quote-total-import')).toHaveText('1.376,00')
    await expect(page.getByTestId('quote-reference-side')).toContainText(
      '80,00',
    )
    expect(quotesOfProject(fx.projectId)[0]?.snapshotBracket700).toBe(80)

    // Una cotización nueva ya toma el tramo cambiado.
    await page.goto(`/cotizaciones-repuestos/nuevo?proyecto=${fx.projectId}`)
    await addInput(page, 'import').focus()
    await typeLine(page, 'import', {
      name: 'E2E B10b Parachoque',
      cost: '600',
      type: fx.types.parachoque,
    })
    await expect(amount(rows(page, 'import').nth(0), 2)).toHaveText('99,00')
  })
})

test.describe('sin configuración, y por moneda', () => {
  test('sin ninguna versión de factores: la tarjeta «Falta configurar el cotizador de repuestos»', async ({
    page,
  }) => {
    clearQuoteSettings()
    await page.goto(`/cotizaciones-repuestos/nuevo?proyecto=${fx.projectId}`)
    const card = page.getByTestId('part-quote-not-configured')
    await expect(card).toContainText(
      'Falta configurar el cotizador de repuestos',
    )
    await expect(
      card.getByRole('link', { name: 'Configurar el cotizador' }),
    ).toBeVisible()
    await expect(block(page, 'import')).toHaveCount(0)
  })

  test('una moneda sin nada cargado dice «Falta configurar en BOB»; volver a USD deja cotizar', async ({
    page,
  }) => {
    clearBobConfig()
    await page.goto(`/cotizaciones-repuestos/nuevo?proyecto=${fx.projectId}`)
    await expect(block(page, 'import')).toBeVisible()
    await page
      .getByRole('radiogroup', { name: 'Moneda de la cotización' })
      .getByRole('radio', { name: 'BOB' })
      .click()
    await expect(
      page.getByTestId('part-quote-currency-not-configured'),
    ).toContainText('Falta configurar en BOB')
    await expect(block(page, 'import')).toHaveCount(0)
    await page
      .getByRole('radiogroup', { name: 'Moneda de la cotización' })
      .getByRole('radio', { name: 'USD' })
      .click()
    await expect(block(page, 'import')).toBeVisible()
  })
})

test.describe('quién ve qué', () => {
  async function asKeys(
    browser: import('@playwright/test').Browser,
    keys: readonly string[],
    tag: string,
    run: (page: Page) => Promise<void>,
  ) {
    const role = createPartsKeysRoleFixture('asesor1@importadora.bo', keys, tag)
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const page = await context.newPage()
    try {
      await loginAs(page, role.advisorEmail)
      await run(page)
    } finally {
      await context.close()
      cleanupPartsKeysRoleFixture(role)
    }
  }

  test('sin parts.quote.write: no hay «Cotizar repuestos», la ruta es 404 y no hay sección', async ({
    browser,
  }) => {
    const quoteId = seedRavQuote(fx)
    await asKeys(browser, ['parts.project.read'], 'b10a', async (page) => {
      await page.goto(`/repuestos/proyectos/${fx.projectId}`)
      await expect(page.getByTestId('client-name')).toBeVisible()
      await expect(page.getByTestId('cotizar-repuestos')).toHaveCount(0)
      await expect(page.locator('[data-quotes-section]')).toHaveCount(0)
      await expect(
        page.getByRole('link', { name: 'Cotizar repuestos' }),
      ).toHaveCount(0)

      const nuevo = await page.goto(
        `/cotizaciones-repuestos/nuevo?proyecto=${fx.projectId}`,
      )
      expect(nuevo?.status()).toBe(404)
      // Sin ninguna de las dos claves, abrir una cotización por enlace no muestra NADA
      // (ni siquiera los totales): 404.
      const abierta = await page.goto(`/cotizaciones-repuestos/${quoteId}`)
      expect(abierta?.status()).toBe(404)
      await expect(page.getByText('920,00')).toHaveCount(0)
    })
  })

  test('con parts.cost.read y sin parts.quote.write: la ve, de sólo lectura y sin botones', async ({
    browser,
  }) => {
    const quoteId = seedRavQuote(fx)
    await asKeys(
      browser,
      ['parts.project.read', 'parts.cost.read'],
      'b10b',
      async (page) => {
        await page.goto(`/repuestos/proyectos/${fx.projectId}`)
        // La sección está (lleva costos y esta persona los lee) pero sin «Cotizar repuestos».
        await expect(page.locator('tr[data-quote-row]')).toHaveCount(1)
        await expect(page.getByTestId('cotizar-repuestos')).toHaveCount(0)

        const abierta = await page.goto(`/cotizaciones-repuestos/${quoteId}`)
        expect(abierta?.status()).toBe(200)
        await expect(page.getByTestId('quote-total-import')).toHaveText(
          '1.376,00',
        )
        await expect(page.getByTestId('quote-save')).toHaveCount(0)
        await expect(page.getByTestId('quote-accept')).toHaveCount(0)
        await expect(page.locator('[data-add-input]')).toHaveCount(0)
        await expect(page.locator('[data-cell]')).toHaveCount(0)
        // /nuevo sigue siendo 404 sin parts.quote.write.
        const nuevo = await page.goto(
          `/cotizaciones-repuestos/nuevo?proyecto=${fx.projectId}`,
        )
        expect(nuevo?.status()).toBe(404)
      },
    )
  })

  test('con parts.quote.write y sin parts.project.write: arma y guarda, pero no acepta', async ({
    browser,
  }) => {
    const quoteId = seedRavQuote(fx)
    await asKeys(
      browser,
      ['parts.project.read', 'parts.quote.write'],
      'b10c',
      async (page) => {
        await page.goto(`/cotizaciones-repuestos/${quoteId}`)
        await expect(page.getByTestId('quote-save')).toBeVisible()
        await expect(page.getByTestId('quote-accept')).toHaveCount(0)
      },
    )
  })
})

test.describe('en el teléfono (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('los bloques scrollean dentro de su contenedor y la referencia pasa abajo, plegada', async ({
    page,
  }) => {
    const quoteId = seedRavQuote(fx)
    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    await expect(block(page, 'import')).toBeVisible()

    // La página no se desplaza de lado…
    const pageOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(pageOverflow).toBeLessThanOrEqual(0)
    // …pero cada bloque sí, dentro de su contenedor.
    for (const b of ['import', 'local'] as const) {
      const scroller = block(page, b).locator('.overflow-x-auto')
      const { scrollWidth, clientWidth } = await scroller.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }))
      expect(scrollWidth, b).toBeGreaterThan(clientWidth)
    }

    // La referencia lateral no se ve; la de abajo está plegada y se abre.
    await expect(page.getByTestId('quote-reference-side')).toBeHidden()
    const folded = page.getByTestId('quote-reference-folded')
    await expect(folded).toBeVisible()
    await expect(folded).not.toHaveAttribute('open', '')
    await expect(folded.getByText('Logística por tramo de costo')).toBeHidden()
    await folded.getByText(/^Referencia/).click()
    await expect(folded.getByText('Logística por tramo de costo')).toBeVisible()
  })
})

test.describe('la referencia lateral', () => {
  test('en escritorio: la tabla de tramos, los tamaños y las cajas por tipo, en la moneda de la cotización', async ({
    page,
  }) => {
    const quoteId = seedRavQuote(fx)
    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    const side = page.getByTestId('quote-reference-side')
    await expect(side).toBeVisible()
    await expect(side).toContainText('Referencia · USD')
    const tramos = side.getByRole('region', {
      name: 'Logística por tramo de costo',
    })
    await expect(tramos.locator('tbody tr')).toHaveCount(10)
    await expect(tramos.locator('tbody tr').first()).toContainText('0 – 100')
    await expect(tramos.locator('tbody tr').first()).toContainText('30,00')
    await expect(tramos.locator('tbody tr').last()).toContainText(
      '> 5.000 – 6.000',
    )
    await expect(
      side
        .getByRole('region', { name: 'Tamaños de caja estándar' })
        .locator('li'),
    ).toHaveCount(7)
    await expect(
      side.getByRole('region', { name: 'Cajas por tipo de pieza' }),
    ).toContainText(fx.types.parachoque)
    // Sólo de lectura: ni un campo en la referencia.
    await expect(side.locator('input, select, button')).toHaveCount(0)
  })
})

test.describe('la bodega de origen (como la planilla: «MIAMI»)', () => {
  /** Las opciones del selector de origen, tal como las ve quien cotiza. */
  async function originOptions(page: Page) {
    return page.getByTestId('quote-origin').locator('option').allTextContents()
  }

  test('el selector ofrece las bodegas compartidas de la categoría, sin la privada; elegir una la guarda y el encabezado la muestra en mayúsculas', async ({
    page,
  }) => {
    await openNewQuote(page)
    const origin = page.getByTestId('quote-origin')
    await expect(origin).toHaveValue('')
    expect(await originOptions(page)).toEqual([
      'Sin elegir',
      'E2E B10C HOUSTON',
      'E2E B10C MIAMI',
    ])
    // La categoría está marcada: no hay aviso.
    await expect(page.getByTestId('quote-origin-notice')).toHaveCount(0)

    await origin.selectOption({ label: 'E2E B10C MIAMI' })
    await addInput(page, 'import').focus()
    await typeLine(page, 'import', {
      name: 'E2E B10b Parachoque',
      cost: '600',
      type: fx.types.parachoque,
    })
    await page.getByTestId('quote-save').click()
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}`),
    )

    const [saved] = quotesOfProject(fx.projectId)
    expect(saved?.warehouse).toBe(fx.warehouses.miami.name)

    // Abierta de nuevo (un borrador): el selector trae la elegida, y se puede cambiar.
    await page.goto(`/cotizaciones-repuestos/${saved?.id}`)
    await expect(page.getByTestId('quote-origin')).toHaveValue(
      fx.warehouses.miami.id,
    )
    await page
      .getByTestId('quote-origin')
      .selectOption({ label: 'E2E B10C HOUSTON' })
    await page.getByTestId('quote-save').click()
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}`),
    )
    expect(quoteWarehouseOf(saved?.id ?? '').name).toBe(
      fx.warehouses.houston.name,
    )
  })

  test('sin elegir bodega se guarda igual, y la pantalla de sólo lectura lo dice en vez de inventar una', async ({
    page,
  }) => {
    const quoteId = seedRavQuote(fx)
    markQuoteAccepted(quoteId)
    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    // De sólo lectura no hay selector: el origen es texto.
    await expect(page.getByTestId('quote-origin')).toHaveText(
      'Sin bodega elegida',
    )
    await expect(
      page.locator('select[data-testid="quote-origin"]'),
    ).toHaveCount(0)
    expect(quoteWarehouseOf(quoteId).name).toBeNull()
  })

  test('una aceptada muestra la bodega en mayúsculas, aunque la empresa haya pasado a privada; si se borró, queda sin elegir', async ({
    page,
  }) => {
    const quoteId = seedRavQuote(fx)
    setQuoteWarehouse(quoteId, fx.warehouses.miami.id)
    markQuoteAccepted(quoteId)

    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    await expect(page.getByTestId('quote-origin')).toHaveText('E2E B10C MIAMI')

    // Pasa a privada: la cotización sigue nombrándola (no deja un uuid ni «Sin elegir»).
    changeWarehouseCompany(fx.warehouses.miami.id, 'private')
    await page.reload()
    await expect(page.getByTestId('quote-origin')).toHaveText('E2E B10C MIAMI')

    // Se borra: la FK la deja en NULL y la pantalla lo dice.
    changeWarehouseCompany(fx.warehouses.miami.id, 'delete')
    await page.reload()
    await expect(page.getByTestId('quote-origin')).toHaveText(
      'Sin bodega elegida',
    )
    expect(quoteWarehouseOf(quoteId).id).toBeNull()
  })

  test('el borrador cuya bodega pasó a privada se sigue guardando sin tocarla', async ({
    page,
  }) => {
    const quoteId = seedRavQuote(fx)
    setQuoteWarehouse(quoteId, fx.warehouses.miami.id)
    changeWarehouseCompany(fx.warehouses.miami.id, 'private')

    await page.goto(`/cotizaciones-repuestos/${quoteId}`)
    // Ya no figura entre las opciones del selector, pero sigue elegida y con su nombre.
    await expect(page.getByTestId('quote-origin')).toHaveValue(
      fx.warehouses.miami.id,
    )
    expect(await originOptions(page)).toContain('E2E B10C MIAMI')
    await addInput(page, 'local').focus()
    await page.keyboard.type('E2E B10b Otro')
    await page.keyboard.press('Tab')
    await page.keyboard.type('10')
    await page.getByTestId('quote-save').click()
    await expect(page).toHaveURL(
      new RegExp(`/repuestos/proyectos/${fx.projectId}`),
    )
    expect(quoteWarehouseOf(quoteId).name).toBe(fx.warehouses.miami.name)
  })
})

test.describe('la bodega de origen sin categoría «Bodega EEUU» marcada', () => {
  test.beforeEach(() => {
    fx = createCotizadorFixture({ warehouseCategory: false })
  })

  test('avisa qué marcar en Contactos y ofrece todas las empresas compartidas', async ({
    page,
  }) => {
    await openNewQuote(page)
    await expect(page.getByTestId('quote-origin-notice')).toContainText(
      'Marcá qué categoría son las bodegas de EEUU en Contactos',
    )
    const options = await page
      .getByTestId('quote-origin')
      .locator('option')
      .allTextContents()
    // Caen todas las compartidas (las del seed y las dos de la fixture), nunca la privada.
    expect(options).toContain('E2E B10C MIAMI')
    expect(options).toContain('E2E B10C HOUSTON')
    expect(options).not.toContain('E2E B10C PRIVADA')
  })
})

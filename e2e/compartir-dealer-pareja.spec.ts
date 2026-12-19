import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerPairs,
  cleanupShareUsa,
  DEALER_PAIR_PREFIX,
  seedDealerPair,
  seedShareUsaQuote,
} from './fixtures/db'

/**
 * Compartir la pareja 20/40 pies de Compra dealer USA (`docs/DECISIONES.md` › «Compra dealer USA» P3).
 *
 * La pantalla no crea parejas hasta P4: todo se prueba con una pareja sembrada por SQL, en su propia ventana de
 * fechas (2032) y aislada con `fuente=…&creado_desde/hasta`, como `cotizaciones-dealer-pareja-listado`. Lo que se
 * mira es lo que de verdad sale: las tarjetas del nodo que se rasteriza, el texto base y el PNG (descargado y
 * copiado, que son dos nodos distintos).
 *
 * Corre en `chromium` (escritorio) y en `movil` (390 px, táctil): en el celular sólo el caso del ancho de la página
 * (lo que en escritorio no se ve); el resto es de escritorio.
 */

const SHOTS = 'e2e/.screenshots/compartir-dealer-pareja'
const TITLE = `${DEALER_PAIR_PREFIX} compartir`
const USA_TITLE = `${DEALER_PAIR_PREFIX} compartir usa`
const FROM = '2032-01-01'
const TO = '2032-01-31'

let id40 = ''

test.beforeAll(() => {
  cleanupDealerPairs()
  cleanupShareUsa()
  const pair = seedDealerPair({
    title: TITLE,
    createdAt: '2032-01-10T12:00:00Z',
    total20: 109600,
    total40: 63460,
  })
  id40 = pair.id40
  seedShareUsaQuote({ title: USA_TITLE, createdAt: '2032-02-10T12:00:00Z' })
})
test.afterAll(() => {
  cleanupDealerPairs()
  cleanupShareUsa()
})

function listUrl(fuente: 'dealer' | 'usa', from: string, to: string): string {
  return `/cotizaciones?fuente=${fuente}&creado_desde=${from}&creado_hasta=${to}`
}

function cardOf(page: Page, title: string, container?: 20 | 40): Locator {
  const base = page.getByRole('button').filter({ hasText: title })
  return container === undefined
    ? base
    : base.filter({
        has: page.locator('span.badge', {
          hasText: new RegExp(`^${container} pies$`),
        }),
      })
}

/** El selector «Las dos · 20 pies · 40 pies» del modal. */
function selector(page: Page): Locator {
  return page.getByRole('radiogroup', { name: 'Versión a compartir' })
}

/** Las tarjetas del nodo que se rasteriza al descargar (el visible del modal). */
function exportCards(page: Page): Locator {
  return page.locator('[data-share-export] [data-share-card]')
}

async function openFromCard(page: Page, container: 20 | 40): Promise<void> {
  await page.goto(listUrl('dealer', FROM, TO))
  await cardOf(page, TITLE, container)
    .getByRole('button', { name: 'Compartir cotización' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Compartir', exact: true }),
  ).toBeVisible()
}

async function showText(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^texto$/i }).click()
  const text = page.locator(
    'textarea[placeholder="Tu mensaje aparecerá aquí…"]',
  )
  await expect(text).toBeVisible()
  return text
}

/** Ancho y alto de un PNG, de su cabecera IHDR. */
function pngSize(buf: Buffer): { width: number; height: number } {
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

async function downloadedPng(page: Page): Promise<{
  name: string
  width: number
  height: number
}> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descargar imagen' }).click(),
  ])
  const path = await download.path()
  const size = pngSize(await readFile(path))
  return { name: download.suggestedFilename(), ...size }
}

test.describe('escritorio', () => {
  test.skip(({ isMobile }) => isMobile, 'el celular tiene su propio caso')

  test('abre en «Las dos»: dos tarjetas en el nodo exportado, la de 20 arriba', async ({
    page,
  }) => {
    await openFromCard(page, 20)
    const group = selector(page)
    await expect(group.getByRole('radio', { name: 'Las dos' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(group.getByRole('radio')).toHaveText([
      'Las dos',
      '20 pies',
      '40 pies',
    ])
    await expect(exportCards(page)).toHaveCount(2)
    // La plantilla v2 rotula el contenedor: la de 20 arriba de la de 40.
    await expect(exportCards(page).nth(0)).toContainText(/20 PIES/i)
    await expect(exportCards(page).nth(1)).toContainText(/40 PIES/i)
    await expect(exportCards(page).nth(0)).toContainText(/109[.,]600/)
    await expect(exportCards(page).nth(1)).toContainText(/63[.,]460/)
    // El total dice «TOTAL DÓLARES:» sin «aprox.» (la tarjeta conserva otros «aprox.» en sus descripciones).
    for (const i of [0, 1]) {
      const card = exportCards(page).nth(i)
      await expect(card).toContainText('TOTAL DÓLARES:')
      await expect(card).not.toContainText('TOTAL DÓLARES (APROX')
      await expect(card).not.toContainText(/TOTAL[^\n]{0,12}APROX/i)
    }
    await page.screenshot({ path: `${SHOTS}/escritorio-las-dos.png` })
  })

  test('el texto trae los dos bloques y los dos totales; «40 pies» deja uno', async ({
    page,
  }) => {
    await openFromCard(page, 20)
    const text = await showText(page)
    await expect(text).toHaveValue(/TOTAL DÓLARES: \$109,600/)
    await expect(text).toHaveValue(/TOTAL DÓLARES: \$63,460/)
    const both = await text.inputValue()
    expect(both.indexOf('1 VEHÍCULO CONTENEDOR DE 20 PIES')).toBeGreaterThan(-1)
    expect(both.indexOf('1 VEHÍCULO CONTENEDOR DE 20 PIES')).toBeLessThan(
      both.indexOf('2 VEHÍCULOS CONTENEDOR DE 40 PIES'),
    )
    expect(both.match(/TOTAL DÓLARES/g)).toHaveLength(2)
    expect(both).not.toMatch(/TOTAL DÓLARES \(APROX/i)

    await selector(page).getByRole('radio', { name: '40 pies' }).click()
    await expect(text).toHaveValue(/\$63,460/)
    const only40 = await text.inputValue()
    expect(only40).not.toContain('$109,600')
    expect(only40).not.toContain('1 VEHÍCULO CONTENEDOR DE 20 PIES')
    expect(only40.match(/TOTAL DÓLARES/g)).toHaveLength(1)

    await selector(page).getByRole('radio', { name: '20 pies' }).click()
    await expect(text).toHaveValue(/\$109,600/)
    expect(await text.inputValue()).not.toContain('$63,460')
  })

  test('elegir «40 pies» deja una tarjeta; cerrar y volver a abrir arranca en «Las dos»', async ({
    page,
  }) => {
    await openFromCard(page, 20)
    await selector(page).getByRole('radio', { name: '40 pies' }).click()
    await expect(exportCards(page)).toHaveCount(1)
    await expect(exportCards(page).first()).toContainText(/63[.,]460/)
    await expect(exportCards(page).first()).not.toContainText(/109[.,]600/)
    await page.screenshot({ path: `${SHOTS}/escritorio-40-tn.png` })

    await page.getByRole('button', { name: 'Cerrar' }).click()
    await expect(
      page.getByRole('heading', { name: 'Compartir', exact: true }),
    ).toHaveCount(0)
    await cardOf(page, TITLE, 20)
      .getByRole('button', { name: 'Compartir cotización' })
      .click()
    await expect(
      selector(page).getByRole('radio', { name: 'Las dos' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(exportCards(page)).toHaveCount(2)
  })

  test('descargar produce un PNG por opción: el nombre la distingue y «Las dos» mide el doble', async ({
    page,
  }) => {
    await openFromCard(page, 20)
    const both = await downloadedPng(page)
    expect(both.name).toMatch(/ · 20 y 40 pies\.png$/)

    await selector(page).getByRole('radio', { name: '40 pies' }).click()
    const only40 = await downloadedPng(page)
    expect(only40.name).toMatch(/ · 40 pies\.png$/)

    expect(both.width).toBe(only40.width)
    // Dos tarjetas del mismo alto más el hueco entre ellas.
    expect(both.height).toBeGreaterThan(only40.height * 1.9)
    expect(both.height).toBeLessThan(only40.height * 2.3)
  })

  test('copiar usa el nodo de fuera de pantalla: también lleva las dos (y una sola si se elige)', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await openFromCard(page, 20)

    const copied = async () => {
      await page.getByRole('button', { name: 'Copiar al portapapeles' }).click()
      await expect(page.getByText('Imagen copiada')).toBeVisible()
      return page.evaluate(async () => {
        const [item] = await navigator.clipboard.read()
        const blob = await item!.getType('image/png')
        const bitmap = await createImageBitmap(blob)
        return { width: bitmap.width, height: bitmap.height }
      })
    }

    const both = await copied()
    await selector(page).getByRole('radio', { name: '40 pies' }).click()
    // El aviso anterior se va solo; se espera a que el botón vuelva a estar libre.
    await expect(
      page.getByRole('button', { name: 'Copiar al portapapeles' }),
    ).toBeEnabled()
    await expect(page.getByText('Imagen copiada')).toHaveCount(0, {
      timeout: 15_000,
    })
    const only40 = await copied()

    expect(both.width).toBe(only40.width)
    expect(both.height).toBeGreaterThan(only40.height * 1.9)
    expect(both.height).toBeLessThan(only40.height * 2.3)
  })

  test('abrir desde el drawer de la de 40 también arranca en «Las dos», con la de 20 arriba', async ({
    page,
  }) => {
    await page.goto(`${listUrl('dealer', FROM, TO)}&quote=${id40}`)
    const drawer = page.getByRole('dialog')
    await expect(
      drawer.getByRole('radiogroup', { name: 'Versión de la pareja dealer' }),
    ).toBeVisible()
    await expect(
      drawer
        .getByRole('radiogroup', { name: 'Versión de la pareja dealer' })
        .getByRole('radio', { name: '40 pies' }),
    ).toHaveAttribute('aria-checked', 'true')

    await drawer.getByRole('button', { name: 'Compartir', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Compartir', exact: true }),
    ).toBeVisible()
    await expect(
      selector(page).getByRole('radio', { name: 'Las dos' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(exportCards(page)).toHaveCount(2)
    await expect(exportCards(page).nth(0)).toContainText(/109[.,]600/)
    await expect(exportCards(page).nth(1)).toContainText(/63[.,]460/)
    // El editor sigue siendo el de la cotización que se abrió.
    await expect(
      page.getByRole('link', { name: /Abrir editor de imagen/ }),
    ).toHaveAttribute('href', `/compartir/${id40}`)
  })

  test('humo: una cotización USA abre con una tarjeta y sin selector', async ({
    page,
  }) => {
    await page.goto(listUrl('usa', '2032-02-01', '2032-02-28'))
    await cardOf(page, USA_TITLE)
      .getByRole('button', { name: 'Compartir cotización' })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Compartir', exact: true }),
    ).toBeVisible()
    await expect(exportCards(page)).toHaveCount(1)
    await expect(selector(page)).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/usa-sin-selector.png` })
  })
})

test('en el celular (390 px) el modal con «Las dos» no ensancha la página', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'sólo tiene sentido en el proyecto móvil')
  await openFromCard(page, 20)
  await expect(exportCards(page)).toHaveCount(2)
  const overflow = () =>
    page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }))
  const open = await overflow()
  expect(open.scroll).toBeLessThanOrEqual(open.client)
  await page.screenshot({ path: `${SHOTS}/movil-las-dos.png` })

  await selector(page).getByRole('radio', { name: '40 pies' }).click()
  await expect(exportCards(page)).toHaveCount(1)
  const one = await overflow()
  expect(one.scroll).toBeLessThanOrEqual(one.client)
  await page.screenshot({ path: `${SHOTS}/movil-40-tn.png` })
})

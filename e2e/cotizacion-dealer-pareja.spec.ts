import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupCotizadorPareja,
  COTIZADOR_PAREJA_PREFIX,
  readDealerPairColumns,
  readDealerRate,
  restoreDealerTransport,
  seedDealerSingle,
  seedDealerTransport,
  type DealerRateSeed,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * El cotizador de la PAREJA 20/40 pies de Compra dealer USA (docs/dealer-pareja.md §3, §4, §5, §8 y
 * §11 P4): desde `/cotizaciones/nuevo?source=dealer` sólo se crean parejas, con las dos versiones a
 * la vez y sin selector de contenedor; editar cualquiera de las dos abre la pareja y la guarda junta,
 * con control de concurrencia; la tabla de destinos llena las dos celdas y guarda el destino; una
 * dealer suelta (anterior a la pareja) se sigue editando con su selector.
 *
 * Los dorados de la hoja COTIZACIÓN del Excel (TCO 11,84 · TCP 12,30, póliza manual) vuelven acá como
 * dos parejas distintas: 65.000/23.000 → 20 pies $109.600 y 36.000/14.000 → 40 pies $63.460 (el total de
 * la OTRA versión de cada pareja es el que sale de su propio transporte y export).
 */

const SHOTS = 'e2e/.screenshots/cotizacion-dealer-pareja'

const MIAMI = 'Miami → Santa Cruz'
const HOUSTON = 'Houston → Santa Cruz'
const ORLANDO = 'Orlando → Santa Cruz'

/** Houston no tiene precio de 40 pies y Orlando no tiene el de 20: destinos deshabilitados con su motivo. */
const DESTINOS: readonly DealerRateSeed[] = [
  { category: MIAMI, price_20: 9600, price_40: 5800 },
  { category: HOUSTON, price_20: 9900, price_40: null },
  { category: ORLANDO, price_20: null, price_40: 6100 },
]

const ASESOR = 'asesor1@importadora.bo'
const ADMIN = 'admin@importadora.bo'

/** El 20 pies de la pareja de 65.000 sin destino: el dorado de la hoja. */
const GOLDEN_20 = 109600
/** El 40 pies de esa pareja con el transporte y el export de la fórmula: 5.300 y 600. */
const GOLDEN_A_40 = 105300
/** Los totales con el destino Miami (9.600 / 5.800): +600 en 20 pies y +500 en 40 pies. */
const MIAMI_20 = 110200
const MIAMI_40 = 105800

let counter = 0
/** Un título único por caso: el prefijo limpia, el contador y la hora separan. */
function titleOf(name: string): string {
  counter += 1
  return `${COTIZADOR_PAREJA_PREFIX} ${name} ${Date.now()}-${counter}`
}

test.beforeAll(() => cleanupCotizadorPareja())
test.afterAll(() => {
  cleanupCotizadorPareja()
  restoreDealerTransport()
})

/** `$109,600`: el formato del total en la tarjeta. */
function usd(n: number): string {
  return `$${n.toLocaleString('en-US')}`
}

/** Edita un XCell: clic en la celda (botón con su rótulo) → input → Enter. */
async function setCell(page: Page, label: string, value: number) {
  await page.getByRole('button', { name: label, exact: true }).click()
  const input = page.getByRole('spinbutton', { name: label, exact: true })
  await input.fill(String(value))
  await input.press('Enter')
}

function cell(page: Page, label: string): Locator {
  return page.getByRole('button', { name: label, exact: true })
}

/** El total de un contenedor: en la pareja hay una tarjeta por contenedor. */
function totalOf(page: Page, container: 20 | 40): Locator {
  return page.locator(
    `[data-testid="dealer-total-card"][data-container="${container}"]`,
  )
}

function hybridSwitch(page: Page): Locator {
  return page.getByRole('checkbox', { name: 'Export híbrido / eléctrico' })
}

function destination(page: Page): Locator {
  return page.getByTestId('dealer-destination')
}

async function openDealer(page: Page) {
  await page.goto('/cotizaciones/nuevo?source=dealer')
  await expect(
    page.getByRole('radio', { name: /dealer USA$/i }),
  ).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
}

/** Llena la pareja con el dorado A (dealer 65.000, póliza manual 23.000, con el export puesto). */
async function fillPair(
  page: Page,
  q: {
    title: string
    price?: number
    policy?: number
    /** `false` deja el export híbrido apagado (por defecto se enciende, como los dorados). */
    hybrid?: boolean
  },
) {
  await page.getByRole('textbox', { name: 'Vehículo (título)' }).fill(q.title)
  await setCell(page, 'Dólar oficial (Bs)', 11.84)
  await setCell(page, 'Dólar paralelo (Bs)', 12.3)
  await setCell(page, 'Precio del dealer', q.price ?? 65000)
  if (q.hybrid !== false) {
    await hybridSwitch(page).setChecked(true, { force: true })
  }
  // Póliza manual: editar la celda pregunta si pasa a ser independiente.
  await setCell(page, 'Nacionalización (USD)', q.policy ?? 23000)
  await page.getByRole('button', { name: 'Sí', exact: true }).click()
  await expect(
    page.getByText(
      'La póliza es manual: no depende del valor tabla ni de la fórmula.',
    ),
  ).toBeVisible()
}

function modalTitle(page: Page): Locator {
  return page.getByRole('heading', {
    name: 'Precio de transporte · dealer USA',
  })
}

function ratesTable(page: Page): Locator {
  return page.getByTestId('dealer-rates-table')
}

async function openDestinos(page: Page) {
  await page.getByRole('button', { name: 'Elegir destino' }).click()
  await expect(modalTitle(page)).toBeVisible()
  await expect(ratesTable(page)).toBeVisible()
}

/** Elige un destino de la tabla: la fila entera aplica los dos precios y se guarda el nombre. */
async function pickDestino(page: Page, name: string) {
  await openDestinos(page)
  await ratesTable(page)
    .getByRole('button', { name: new RegExp(`^Aplicar ${name}:`) })
    .click()
  await expect(modalTitle(page)).toBeHidden()
}

/**
 * Guarda la pareja nueva y devuelve el `quote` de la URL a la que vuelve: el id de la de 20 pies, o el de
 * donde se salió si el cotizador se abrió con `returnTo` («Cotizar de nuevo» desde el drawer).
 */
async function savePair(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Guardar cotización' }).click()
  await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
  const id = new URL(page.url()).searchParams.get('quote')
  expect(id).toBeTruthy()
  return id as string
}

async function createPair(
  page: Page,
  q: {
    title: string
    price?: number
    policy?: number
    hybrid?: boolean
    destino?: string
  },
): Promise<string> {
  await openDealer(page)
  await fillPair(page, q)
  if (q.destino) {
    await pickDestino(page, q.destino)
  }
  return savePair(page)
}

async function openEditor(page: Page, id: string) {
  await page.goto(`/cotizaciones/${id}/editar`)
  await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
}

test.describe('El cotizador de la pareja', () => {
  test.skip(({ isMobile }) => isMobile, 'el caso móvil está al final')
  test.beforeEach(() => seedDealerTransport(DESTINOS))

  test('el alta no tiene selector de contenedor: el encabezado dice las dos versiones y hay un total por contenedor', async ({
    page,
  }) => {
    await openDealer(page)
    await expect(page.getByTestId('dealer-pair-heading')).toContainText(
      'Dos versiones: 20 pies (1 vehículo) y 40 pies (2 vehículos) · los montos son por vehículo',
    )
    await expect(
      page.getByRole('radiogroup', { name: 'Contenedor' }),
    ).toHaveCount(0)
    await expect(page.getByRole('radio', { name: /1 vehículo/ })).toHaveCount(0)
    await expect(totalOf(page, 20)).toBeVisible()
    await expect(totalOf(page, 40)).toBeVisible()
    await expect(totalOf(page, 20)).toContainText('20 pies · 1 vehículo')
    await expect(totalOf(page, 40)).toContainText('40 pies · 2 vehículos')
    // Celdas gemelas de transporte y de export, una por contenedor.
    for (const c of [20, 40]) {
      await expect(cell(page, `Transporte · ${c} pies`)).toBeVisible()
      await expect(cell(page, `Export híbrido · ${c} pies`)).toBeVisible()
    }
    // Y ya no existe la celda única de antes.
    await expect(cell(page, 'Transporte')).toHaveCount(0)
    await page.screenshot({
      path: `${SHOTS}/alta-escritorio.png`,
      fullPage: true,
    })
  })

  test('el alta desde un destino crea dos filas con los dos precios y el destino guardado', async ({
    page,
  }) => {
    const title = titleOf('alta')
    await openDealer(page)
    await fillPair(page, { title })
    // Con el transporte de la fórmula: el dorado de 20 pies, y el de 40 pies de esa misma pareja.
    await expect(totalOf(page, 20)).toContainText(usd(GOLDEN_20))
    await expect(totalOf(page, 40)).toContainText(usd(GOLDEN_A_40))
    await expect(destination(page)).toContainText('Sin destino elegido')

    await pickDestino(page, MIAMI)
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,600')
    await expect(cell(page, 'Transporte · 40 pies')).toContainText('5,800')
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)
    await expect(totalOf(page, 20)).toContainText(usd(MIAMI_20))
    await expect(totalOf(page, 40)).toContainText(usd(MIAMI_40))
    await page.screenshot({
      path: `${SHOTS}/alta-con-destino.png`,
      fullPage: true,
    })

    const id20 = await savePair(page)
    const rows = readDealerPairColumns(title)
    expect(rows).toHaveLength(2)
    expect(rows.map((r) => r.container)).toEqual([20, 40])
    // Una sola pareja: el mismo dealer_pair_id en las dos.
    expect(rows[0]?.pair_id).toBeTruthy()
    expect(rows[0]?.pair_id).toBe(rows[1]?.pair_id)
    expect(rows.map((r) => r.destination)).toEqual([MIAMI, MIAMI])
    expect(rows.map((r) => r.transport)).toEqual([9600, 5800])
    expect(rows.map((r) => r.hybrid_export_cost)).toEqual([1200, 600])
    expect(rows.map((r) => r.total_usd_blue)).toEqual([MIAMI_20, MIAMI_40])
    // Redirige a la de 20 pies, elegida por contenedor.
    expect(id20).toBe(rows[0]?.id)
    expect(page.url()).toContain(`quote=${rows[0]?.id}`)
  })

  test('el otro dorado: dealer 36.000 y póliza 14.000 es su propia pareja y su 40 pies da $63.460', async ({
    page,
  }) => {
    const title = titleOf('dorado b')
    await openDealer(page)
    await fillPair(page, { title, price: 36000, policy: 14000 })
    await expect(totalOf(page, 40)).toContainText(usd(63460))
    await savePair(page)
    const rows = readDealerPairColumns(title)
    expect(rows.map((r) => r.total_usd_blue)[1]).toBe(63460)
    expect(rows.map((r) => r.dealer_price)).toEqual([36000, 36000])
  })

  test('el export híbrido es uno solo: apagado, las dos filas quedan sin export; prendido, cada celda por separado', async ({
    page,
  }) => {
    await openDealer(page)
    // Arranca apagado: las dos celdas deshabilitadas y las dos versiones sin export.
    await expect(hybridSwitch(page)).not.toBeChecked()
    for (const c of [20, 40]) {
      await expect(cell(page, `Export híbrido · ${c} pies`)).toBeDisabled()
    }

    // Prendido: cada celda toma el valor de su contenedor y se edita por separado.
    await hybridSwitch(page).setChecked(true, { force: true })
    await expect(cell(page, 'Export híbrido · 20 pies')).toContainText('1,200')
    await expect(cell(page, 'Export híbrido · 40 pies')).toContainText('600')
    await setCell(page, 'Export híbrido · 40 pies', 650)
    await expect(cell(page, 'Export híbrido · 20 pies')).toContainText('1,200')

    const withExport = titleOf('export')
    await fillPair(page, { title: withExport, hybrid: false })
    await savePair(page)
    const rows = readDealerPairColumns(withExport)
    expect(rows.map((r) => r.hybrid_export_cost)).toEqual([1200, 650])

    // Apagado a mano: las dos filas sin export (el dorado de 20 pies baja exactamente 1.200).
    const withoutExport = titleOf('sin export')
    await openDealer(page)
    await fillPair(page, { title: withoutExport, hybrid: false })
    await expect(totalOf(page, 20)).toContainText(usd(GOLDEN_20 - 1200))
    await savePair(page)
    expect(
      readDealerPairColumns(withoutExport).map((r) => r.hybrid_export_cost),
    ).toEqual([0, 0])
  })

  test('editar una columna compartida cambia las dos filas, y cada total sigue el de su contenedor', async ({
    page,
  }) => {
    const title = titleOf('editar compartida')
    const id20 = await createPair(page, { title, destino: MIAMI })
    const before = readDealerPairColumns(title)

    await openEditor(page, id20)
    // La pareja abre con lo guardado: los dos transportes, el destino y los dos totales.
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,600')
    await expect(cell(page, 'Transporte · 40 pies')).toContainText('5,800')
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)
    await expect(totalOf(page, 20)).toContainText(usd(MIAMI_20))
    await expect(totalOf(page, 40)).toContainText(usd(MIAMI_40))

    await setCell(page, 'Precio del dealer', 70000)
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await page.waitForURL(/\/cotizaciones\?quote=/)

    const after = readDealerPairColumns(title)
    expect(after).toHaveLength(2)
    expect(after.map((r) => r.dealer_price)).toEqual([70000, 70000])
    // Lo por contenedor no se tocó: el destino y los transportes siguen.
    expect(after.map((r) => r.transport)).toEqual([9600, 5800])
    expect(after.map((r) => r.destination)).toEqual([MIAMI, MIAMI])
    // Los totales se recalcularon en el servidor, uno por contenedor.
    expect(after[0]?.total_usd_blue).toBeGreaterThan(MIAMI_20)
    expect(after[1]?.total_usd_blue).toBeGreaterThan(MIAMI_40)
    expect(after[0]?.total_usd_blue).not.toBe(after[1]?.total_usd_blue)
    // El token se movió, igual en las dos filas.
    expect(after[0]?.updated_at).not.toBe(before[0]?.updated_at)
    expect(after[0]?.updated_at).toBe(after[1]?.updated_at)
    expect(after.map((r) => r.pair_id)).toEqual(before.map((r) => r.pair_id))
  })

  test('/editar de la de 40 pies abre la pareja entera', async ({ page }) => {
    const title = titleOf('editar 40')
    await createPair(page, { title, destino: MIAMI })
    const id40 = readDealerPairColumns(title)[1]?.id as string

    await openEditor(page, id40)
    await expect(
      page.getByRole('radiogroup', { name: 'Contenedor' }),
    ).toHaveCount(0)
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,600')
    await expect(cell(page, 'Transporte · 40 pies')).toContainText('5,800')
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)
    await expect(totalOf(page, 20)).toContainText(usd(MIAMI_20))
    await expect(totalOf(page, 40)).toContainText(usd(MIAMI_40))
    await expect(
      page.getByRole('textbox', { name: 'Vehículo (título)' }),
    ).toHaveValue(title)

    // Y guarda la pareja junta aunque se haya abierto por la de 40.
    await setCell(page, 'Grúa', 1300)
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await page.waitForURL(/\/cotizaciones\?quote=/)
    expect(page.url()).toContain(`quote=${id40}`)
  })

  test('con dos pestañas abiertas, la segunda en guardar recibe el aviso y «Recargar»', async ({
    context,
  }) => {
    const title = titleOf('dos pestañas')
    const first = await context.newPage()
    const id20 = await createPair(first, { title, destino: MIAMI })

    await openEditor(first, id20)
    const second = await context.newPage()
    await openEditor(second, id20)

    // La primera guarda: cambia el precio de las dos.
    await setCell(first, 'Precio del dealer', 70000)
    await first.getByRole('button', { name: 'Guardar cambios' }).click()
    await first.waitForURL(/\/cotizaciones\?quote=/)
    expect(readDealerPairColumns(title).map((r) => r.dealer_price)).toEqual([
      70000, 70000,
    ])

    // La segunda todavía tiene la versión vieja: guarda encima y la base dice que no.
    await setCell(second, 'Grúa', 1300)
    await second.getByRole('button', { name: 'Guardar cambios' }).click()
    const alert = second.getByRole('alert').filter({
      hasText: 'Alguien guardó esta cotización mientras la editabas',
    })
    await expect(alert).toBeVisible()
    await expect(
      second.getByRole('button', { name: 'Guardar cambios' }),
    ).toBeDisabled()
    // No pisó lo de la primera: ni el precio ni la grúa que quería guardar.
    expect(readDealerPairColumns(title).map((r) => r.dealer_price)).toEqual([
      70000, 70000,
    ])
    await second.screenshot({ path: `${SHOTS}/conflicto.png`, fullPage: true })

    // Recargar: el cotizador se remonta con lo que guardó la primera.
    await alert.getByRole('button', { name: 'Recargar' }).click()
    await expect(alert).toBeHidden()
    await expect(cell(second, 'Precio del dealer')).toContainText('70,000')
    await expect(cell(second, 'Grúa')).not.toContainText('1,300')

    // Y desde ahí sí se puede guardar (con el updated_at nuevo).
    await setCell(second, 'Grúa', 1300)
    await second.getByRole('button', { name: 'Guardar cambios' }).click()
    await second.waitForURL(/\/cotizaciones\?quote=/)
    expect(readDealerPairColumns(title).map((r) => r.dealer_price)).toEqual([
      70000, 70000,
    ])
  })

  test('tocar un transporte a mano borra el destino, en el cotizador y en las dos filas', async ({
    page,
  }) => {
    const title = titleOf('destino a mano')
    await openDealer(page)
    await fillPair(page, { title })
    await pickDestino(page, MIAMI)
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)

    // Editar a mano CUALQUIERA de las dos celdas lo borra.
    await setCell(page, 'Transporte · 40 pies', 5900)
    await expect(destination(page)).toContainText('Sin destino elegido')
    // La otra celda conserva lo que había (9.600): sólo se borra el nombre.
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,600')

    // Volver a elegirlo lo restituye; tocar la de 20 pies lo borra otra vez.
    await pickDestino(page, MIAMI)
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)
    await setCell(page, 'Transporte · 20 pies', 9700)
    await expect(destination(page)).toContainText('Sin destino elegido')

    await savePair(page)
    const rows = readDealerPairColumns(title)
    expect(rows.map((r) => r.destination)).toEqual([null, null])
    expect(rows.map((r) => r.transport)).toEqual([9700, 5800])
  })

  test('tocar un transporte al editar una pareja con destino lo borra en las dos filas', async ({
    page,
  }) => {
    const title = titleOf('borra destino editando')
    const id20 = await createPair(page, { title, destino: MIAMI })
    await openEditor(page, id20)
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)

    await setCell(page, 'Transporte · 20 pies', 9700)
    await expect(destination(page)).toContainText('Sin destino elegido')
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await page.waitForURL(/\/cotizaciones\?quote=/)
    const rows = readDealerPairColumns(title)
    expect(rows.map((r) => r.destination)).toEqual([null, null])
    expect(rows.map((r) => r.transport)).toEqual([9700, 5800])
  })

  test('una suelta se sigue editando con su selector, sin pareja', async ({
    page,
  }) => {
    const title = titleOf('suelta')
    const id = seedDealerSingle({ title, container: 40, dealerPrice: 36000 })

    await page.goto(`/cotizaciones/${id}/editar`)
    // El modo de siempre: selector de contenedor (40 pies marcado), una celda de transporte, un total.
    const selector = page.getByRole('radiogroup', { name: 'Contenedor' })
    await expect(selector).toBeVisible()
    await expect(
      selector.getByRole('radio', { name: '40 pies · 2 vehículos' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('dealer-pair-heading')).toHaveCount(0)
    await expect(cell(page, 'Transporte')).toContainText('5,300')
    await expect(cell(page, 'Transporte · 20 pies')).toHaveCount(0)
    await expect(
      page.getByTestId('dealer-total-card').filter({ visible: true }),
    ).toHaveCount(1)

    await setCell(page, 'Precio del dealer', 37000)
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await page.waitForURL(/\/cotizaciones\?quote=/)
    const rows = readDealerPairColumns(title)
    // Sigue siendo UNA fila suelta: sin pareja, sin destino.
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      container: 40,
      pair_id: null,
      destination: null,
      dealer_price: 37000,
    })
  })

  test('«Cotizar de nuevo» de una pareja crea otra, con los dos transportes, el export y el destino', async ({
    page,
  }) => {
    const title = titleOf('de nuevo')
    await createPair(page, { title, destino: MIAMI })
    const original = readDealerPairColumns(title)

    await page.goto(`/cotizaciones?q=${encodeURIComponent(title)}`)
    await page.getByRole('button').filter({ hasText: title }).first().click()
    await page.getByRole('dialog').last().getByTitle('Cotizar de nuevo').click()

    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expect(
      page.getByRole('textbox', { name: 'Vehículo (título)' }),
    ).toHaveValue(title)
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,600')
    await expect(cell(page, 'Transporte · 40 pies')).toContainText('5,800')
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)
    await expect(hybridSwitch(page)).toBeChecked()
    await expect(totalOf(page, 20)).toContainText(usd(MIAMI_20))
    await expect(totalOf(page, 40)).toContainText(usd(MIAMI_40))

    const nueva = `${title} (otra)`
    await page.getByRole('textbox', { name: 'Vehículo (título)' }).fill(nueva)
    await savePair(page)

    const created = readDealerPairColumns(nueva)
    expect(created).toHaveLength(2)
    // Una pareja NUEVA: otro dealer_pair_id, y la original intacta.
    expect(created[0]?.pair_id).toBeTruthy()
    expect(created[0]?.pair_id).toBe(created[1]?.pair_id)
    expect(created[0]?.pair_id).not.toBe(original[0]?.pair_id)
    expect(created.map((r) => r.transport)).toEqual([9600, 5800])
    expect(created.map((r) => r.destination)).toEqual([MIAMI, MIAMI])
    expect(created.map((r) => r.total_usd_blue)).toEqual([MIAMI_20, MIAMI_40])
    expect(readDealerPairColumns(title)).toEqual(original)
  })

  test('«Cotizar de nuevo» de una suelta crea una pareja: trae sus valores y el otro contenedor toma los de la fórmula', async ({
    page,
  }) => {
    const title = titleOf('suelta de nuevo')
    seedDealerSingle({ title, container: 40, dealerPrice: 36000 })

    await page.goto(`/cotizaciones?q=${encodeURIComponent(title)}`)
    await page.getByRole('button').filter({ hasText: title }).first().click()
    await page.getByRole('dialog').last().getByTitle('Cotizar de nuevo').click()

    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    // Su valor en 40 pies (5.300 sembrado) y el de la fórmula en 20 pies (9.000).
    await expect(cell(page, 'Transporte · 40 pies')).toContainText('5,300')
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,000')
    await expect(
      page.getByRole('button', { name: 'Precio del dealer', exact: true }),
    ).toContainText('36,000')

    await page
      .getByRole('textbox', { name: 'Vehículo (título)' })
      .fill(`${title} (pareja)`)
    await savePair(page)
    const created = readDealerPairColumns(`${title} (pareja)`)
    expect(created.map((r) => r.container)).toEqual([20, 40])
    expect(created.map((r) => r.dealer_price)).toEqual([36000, 36000])
  })
})

test.describe('La tabla de destinos de la pareja', () => {
  test.skip(({ isMobile }) => isMobile, 'el caso móvil está al final')
  test.use({ storageState: { cookies: [], origins: [] } })
  test.beforeEach(() => seedDealerTransport(DESTINOS))

  test('el asesor elige: la fila entera llena las dos celdas; un destino sin un precio queda deshabilitado y dice cuál falta', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    await openDealer(page)
    await openDestinos(page)
    const table = ratesTable(page)

    // El asesor sólo elige: nada de agregar, editar ni borrar, y sin columna resaltada.
    await expect(
      table.getByRole('button', { name: /Añadir|Editar|Eliminar/ }),
    ).toHaveCount(0)
    await expect(table.locator('[data-active="true"]')).toHaveCount(0)

    // Falta uno de los dos precios: deshabilitado con el motivo.
    const houston = table.getByRole('button', {
      name: `${HOUSTON}: falta el precio de 40 pies`,
    })
    await expect(houston).toBeDisabled()
    await expect(houston).toContainText('Falta el precio de 40 pies')
    const orlando = table.getByRole('button', {
      name: `${ORLANDO}: falta el precio de 20 pies`,
    })
    await expect(orlando).toBeDisabled()
    await expect(orlando).toContainText('Falta el precio de 20 pies')
    await page.screenshot({
      path: `${SHOTS}/destinos-asesor.png`,
      fullPage: true,
    })

    // Un clic en la FILA (no sólo en el nombre) la aplica: acá, en el precio de 40 pies de Miami.
    await table
      .locator('[data-testid="dealer-rate-row"]', { hasText: MIAMI })
      .getByRole('cell')
      .last()
      .click()
    await expect(modalTitle(page)).toBeHidden()
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,600')
    await expect(cell(page, 'Transporte · 40 pies')).toContainText('5,800')
    await expect(destination(page)).toContainText(`Destino: ${MIAMI}`)
  })

  test('el admin completa el precio que falta en la misma tabla y el destino queda disponible', async ({
    page,
  }) => {
    await loginAs(page, ADMIN)
    await openDealer(page)
    await openDestinos(page)
    const table = ratesTable(page)

    await expect(
      table.getByRole('button', {
        name: `${HOUSTON}: falta el precio de 40 pies`,
      }),
    ).toBeDisabled()
    await table.getByRole('button', { name: `Editar ${HOUSTON}` }).click()
    // Editar un destino no lo aplica (el clic no sube a la fila).
    await expect(modalTitle(page)).toBeVisible()
    await table.getByRole('spinbutton', { name: 'Precio 40 pies' }).fill('6000')
    await table.getByRole('button', { name: 'Guardar destino' }).click()
    await expect
      .poll(() => readDealerRate(HOUSTON)?.price_40, { timeout: 15000 })
      .toBe(6000)

    const houston = table.getByRole('button', {
      name: new RegExp(`^Aplicar ${HOUSTON}:`),
    })
    await expect(houston).toBeEnabled()
    await page.screenshot({
      path: `${SHOTS}/destinos-admin.png`,
      fullPage: true,
    })
    await houston.click()
    await expect(cell(page, 'Transporte · 20 pies')).toContainText('9,900')
    await expect(cell(page, 'Transporte · 40 pies')).toContainText('6,000')
    await expect(destination(page)).toContainText(`Destino: ${HOUSTON}`)
  })
})

test.describe('El cotizador de la pareja en el teléfono', () => {
  test.skip(({ isMobile }) => !isMobile, 'sólo corre en el proyecto `movil`')
  test.beforeEach(() => seedDealerTransport(DESTINOS))

  test('a 390 px los dos totales quedan apilados y la página no se ensancha', async ({
    page,
  }) => {
    await openDealer(page)
    await fillPair(page, { title: titleOf('movil') })

    const [t20, t40] = await Promise.all([
      totalOf(page, 20).boundingBox(),
      totalOf(page, 40).boundingBox(),
    ])
    expect(t20).not.toBeNull()
    expect(t40).not.toBeNull()
    // Apilados: la misma columna, el de 40 pies debajo del de 20 pies.
    expect(Math.abs((t20?.x ?? 0) - (t40?.x ?? 99))).toBeLessThanOrEqual(1)
    expect((t40?.y ?? 0) >= (t20?.y ?? 0) + (t20?.height ?? 0) - 1).toBe(true)

    // Las dos celdas gemelas también se apilan, y ninguna sale de la pantalla.
    for (const c of [20, 40]) {
      const box = await cell(page, `Transporte · ${c} pies`).boundingBox()
      expect(
        (box?.x ?? 0) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 390,
      ).toBe(true)
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `${SHOTS}/alta-390.png`, fullPage: true })

    // La tabla de destinos también cabe: la fila entera es el botón y la página no se ensancha.
    await openDestinos(page)
    const overflowModal = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflowModal).toBeLessThanOrEqual(0)
    await expect(
      ratesTable(page).getByRole('button', {
        name: new RegExp(`^Aplicar ${MIAMI}:`),
      }),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/destinos-390.png`, fullPage: true })
  })
})

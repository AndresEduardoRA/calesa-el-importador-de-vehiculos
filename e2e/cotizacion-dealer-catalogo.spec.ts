import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerPairs,
  cleanupDealerVehicles,
  DEALER_PAIR_PREFIX,
  DEALER_VEHICLE_PREFIX,
  dealerVehicleByTitle,
  dealerVehicleLinks,
  editDealerVehicle,
  linkDealerVehicleToPair,
  quoteCountByTitle,
  quoteTitleAndAuction,
  readDealerPairColumns,
  seedDealerImage,
  seedDealerPair,
  seedDealerPairLead,
  seedDealerSingle,
  seedDealerVehicle,
  seedLinkedDealerPair,
  setDealerVehicleActive,
  type SeedDealerVehicle,
} from './fixtures/db'
import {
  closeDealerDrawer,
  dealerTitleButton,
  expectDealerTitle,
  openDealerDrawer,
} from './fixtures/dealer-catalog-drawer'
import { loginAs } from './fixtures/login'

/**
 * El cotizador de Compra dealer USA con el catálogo dealer (docs/catalogo-dealer.md §3, §4 y §7; D3).
 *
 * El botón ocupa el lugar de «Vehículo (título)» y abre el drawer «Catálogo dealer»: elegir una ficha pisa el título y
 * «Precio del dealer» (con el punto «sugerido»), propone el tipo y vincula la ficha; al guardar, las DOS filas de la pareja
 * llevan el mismo `dealer_vehicle_id`. Corre en `chromium` (1280 px) y en `movil` (390 px, táctil): lo mismo en los dos.
 *
 * Lo que se mide es lo que guarda la BASE (`readDealerPairColumns`, `dealerVehicleLinks`), no lo que pinta la pantalla.
 * Cada prueba parte sin fichas (`cleanupDealerVehicles`): la lista del drawer es global.
 */

const SHOTS = 'e2e/.screenshots/cotizacion-dealer-catalogo'
const P = DEALER_VEHICLE_PREFIX
const ASESOR = 'asesor1@importadora.bo'
const ADMIN = 'admin@importadora.bo'

let counter = 0
/** Un título único por caso: el prefijo limpia, el contador y la hora separan. */
function titleOf(name: string): string {
  counter += 1
  return `${P} ${name} ${Date.now()}-${counter}`
}

test.beforeEach(() => cleanupDealerVehicles())
test.afterAll(() => {
  cleanupDealerPairs()
  cleanupDealerVehicles()
})

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Una captura para el recorrido a ojo; el nombre lleva el proyecto (1280 o 390 px). */
async function shot(page: Page, name: string, fullPage = true) {
  // Un drawer recién abierto todavía se desliza: la captura sale a medio entrar.
  await page.waitForTimeout(500)
  await page.screenshot({
    path: `${SHOTS}/${test.info().project.name}-${name}.png`,
    fullPage,
  })
}

/** El `<input>` que sigue al `<label>` (el `Field` del repo no los asocia con `for`). */
function field(modal: Locator, label: string): Locator {
  return modal.locator(
    `xpath=.//label[normalize-space()="${label}"]/following-sibling::*[self::input or self::textarea][1]`,
  )
}

/** Una ficha sembrada con `photos` fotos (el hero del sitio, una por número: un objeto distinto cada una). */
function seedFicha(o: SeedDealerVehicle & { photos?: number }): string {
  const { photos = 0, ...ficha } = o
  const id = seedDealerVehicle(ficha)
  for (let i = 0; i < photos; i++) {
    seedDealerImage(id, `/img/hero.jpg?n=${i + 1}`, i)
  }
  return id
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

/** «Precio del dealer»: con el punto «sugerido» su nombre accesible suma el motivo, así que se busca por el comienzo. */
function priceCell(page: Page): Locator {
  return page.getByRole('button', { name: /^Precio del dealer/ })
}

async function setPrice(page: Page, value: number) {
  await priceCell(page).click()
  const input = page.getByRole('spinbutton', { name: 'Precio del dealer' })
  await input.fill(String(value))
  await input.press('Enter')
}

/** El punto «sugerido» de «Precio del dealer» y su fecha visible. */
function suggestedDot(page: Page): Locator {
  return page.getByTitle(/^Sugerido por la ficha vinculada/)
}

function suggestedCaption(page: Page): Locator {
  return page.getByTestId('dealer-price-suggested')
}

/** Bajo «Precio del dealer»: el control Nuevo / Usado (ficha con los dos precios) o el texto de la condición usada. */
function priceCondition(page: Page): Locator {
  return page.getByTestId('dealer-price-condition')
}

function conditionRadio(page: Page, name: 'Nuevo' | 'Usado'): Locator {
  return priceCondition(page).getByRole('radio', {
    name: new RegExp(`^${name}`),
  })
}

/** La condición guardada en el snapshot de cada fila de la pareja (la de 20 pies primero). */
function storedConditions(title: string): (string | null)[] {
  return readDealerPairColumns(title).map(
    (r) =>
      (r.snapshot?.['dealer_price_condition'] as string | undefined) ?? null,
  )
}

type TypeLabel =
  'Moto' | 'Auto Gasolina' | 'USA → Chile' | 'Híbrido / Eléctrico'

function typePill(page: Page, label: TypeLabel): Locator {
  return page.getByRole('button', { name: label, exact: true })
}

async function expectType(page: Page, label: TypeLabel) {
  await expect(typePill(page, label)).toHaveAttribute('aria-pressed', 'true')
}

function typeOffer(page: Page): Locator {
  return page.getByTestId('dealer-type-offer')
}

async function openNewDealer(page: Page) {
  await page.goto('/cotizaciones/nuevo?source=dealer')
  await expect(
    page.getByRole('radio', { name: /dealer USA$/i }),
  ).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
}

async function openEditor(page: Page, id: string) {
  await page.goto(`/cotizaciones/${id}/editar`)
  await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
}

/** Lo mínimo para poder guardar: los dos tipos de cambio (el resto sale de la fórmula). */
async function fillDollars(page: Page) {
  await setCell(page, 'Dólar oficial (Bs)', 11.84)
  await setCell(page, 'Dólar paralelo (Bs)', 12.3)
}

async function savePair(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Guardar cotización' }).click()
  await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
  const id = new URL(page.url()).searchParams.get('quote')
  expect(id).toBeTruthy()
  return id as string
}

async function saveEdit(page: Page) {
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
}

/** Las tarjetas del selector del drawer. */
function pickerCards(drawer: Locator): Locator {
  return drawer.getByTestId('dealer-picker-card')
}

/** La ficha vinculada, fijada arriba. */
function pinned(drawer: Locator): Locator {
  return drawer.locator('[data-testid="dealer-picker-card"][data-selected]')
}

/** Elegir una ficha de la lista: clic en la fila (el título), no en sus botones. */
async function pickCard(drawer: Locator, title: string) {
  await pickerCards(drawer)
    .filter({ hasText: title })
    .getByRole('heading', { name: title })
    .click()
}

/** Elige una ficha desde el drawer y lo cierra. */
async function chooseFicha(page: Page, title: string) {
  const drawer = await openDealerDrawer(page)
  await pickCard(drawer, title)
  await expect(pinned(drawer)).toContainText(title)
  await closeDealerDrawer(page)
}

/**
 * Ninguna página se ensancha por el drawer o el formulario (a 390 px es lo que se rompe primero). Si se ensancha, el
 * mensaje dice qué elementos se pasan del borde derecho (los primeros), no sólo «1 px de más».
 */
async function expectNoHorizontalOverflow(page: Page) {
  const { overflow, offenders } = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const offenders: string[] = []
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.right > vw + 1 && offenders.length < 6) {
        offenders.push(
          `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? el.className.toString().slice(0, 50)}] right=${Math.round(r.right)}`,
        )
      }
    }
    return {
      overflow: document.documentElement.scrollWidth - vw,
      offenders,
    }
  })
  expect(
    overflow,
    `la página se ensancha ${overflow}px: ${offenders.join(' | ')}`,
  ).toBeLessThanOrEqual(1)
}

/** Cada pedido que la pantalla le hace a PostgREST sobre el catálogo dealer. */
function watchDealerRequests(page: Page) {
  const urls: string[] = []
  page.on('request', (req) => {
    const u = req.url()
    if (u.includes('/rest/v1/') && /dealer_vehicle|search_dealer/.test(u)) {
      urls.push(u)
    }
  })
  return {
    rpc: () => urls.filter((u) => u.includes('search_dealer_vehicles')),
    reads: () =>
      urls.filter(
        (u) =>
          u.includes('/rest/v1/dealer_vehicles') &&
          !u.includes('search_dealer_vehicles'),
      ),
  }
}

/** Crea una pareja eligiendo una ficha en el drawer; devuelve el id de la de 20 pies. */
async function createPairFrom(page: Page, ficha: string): Promise<string> {
  await openNewDealer(page)
  await chooseFicha(page, ficha)
  await fillDollars(page)
  return savePair(page)
}

// ── Elegir ───────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('Elegir una ficha en el cotizador', () => {
  test('llena título, precio «sugerido» y tipo; guardar crea dos filas con el mismo vínculo, el tipo y el precio de la ficha', async ({
    page,
  }) => {
    const title = titleOf('moto')
    const fichaId = seedFicha({
      title,
      type: 'moto',
      priceNewUsd: 8500,
      priceAt: '2026-10-15',
      brand: 'Yamaha',
      model: 'MT-09',
      year: 2024,
      photos: 2,
    })
    seedFicha({ title: titleOf('auto'), type: 'auto', priceNewUsd: 21000 })

    await openNewDealer(page)
    // El botón ocupa el lugar del título y invita a elegir.
    await expect(dealerTitleButton(page)).toContainText(
      'Selecciona del catálogo dealer',
    )
    await shot(page, '01-boton-sin-elegir')

    const drawer = await openDealerDrawer(page)
    await expect(pickerCards(drawer)).toHaveCount(2)
    await expectNoHorizontalOverflow(page)
    await shot(page, '02-drawer-lista', false)

    await pickCard(drawer, title)
    // Fijada arriba con su rótulo; el drawer sigue abierto (el título libre está a mano).
    await expect(pinned(drawer)).toContainText(title)
    await expect(pinned(drawer)).toContainText('Vinculada')
    await expect(pickerCards(drawer)).toHaveCount(2)
    await shot(page, '03-drawer-vinculada', false)
    await closeDealerDrawer(page)

    await expectDealerTitle(page, title)
    await expect(page.getByTestId('quote-vehicle-name')).toHaveCount(0)
    await expect(priceCell(page)).toContainText('8,500')
    await expect(suggestedDot(page)).toBeVisible()
    await expect(suggestedDot(page)).toHaveAttribute('title', /al 15\/10\/2026/)
    await expect(suggestedCaption(page)).toContainText('al 15/10/2026')
    // El tipo de la ficha: la pill pasa a Moto y la tabla de factores DP es la de motos.
    await expectType(page, 'Moto')
    await expect(cell(page, 'Factor DP moto')).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await shot(page, '04-cotizador-con-ficha')

    await fillDollars(page)
    await savePair(page)

    const rows = readDealerPairColumns(title)
    expect(rows.map((r) => r.container)).toEqual([20, 40])
    expect(rows.map((r) => r.vehicle_type)).toEqual(['moto', 'moto'])
    expect(rows.map((r) => r.dealer_price)).toEqual([8500, 8500])
    // El mismo vínculo en las dos filas de la pareja.
    expect(dealerVehicleLinks(title)).toEqual([fichaId, fichaId])
  })

  test('pisa lo escrito a mano; una ficha sin precio no toca el precio', async ({
    page,
  }) => {
    const conPrecio = titleOf('con precio')
    const sinPrecio = titleOf('sin precio')
    seedFicha({ title: conPrecio, priceNewUsd: 9000 })
    seedFicha({ title: sinPrecio })

    await openNewDealer(page)
    await setPrice(page, 12345)
    const drawer = await openDealerDrawer(page)
    await drawer
      .getByRole('textbox', { name: 'Vehículo (título)' })
      .fill('escrito a mano')
    await closeDealerDrawer(page)
    await expectDealerTitle(page, 'escrito a mano')
    await expect(priceCell(page)).toContainText('12,345')
    await expect(suggestedDot(page)).toHaveCount(0)

    // Elegir una ficha con precio: pisa el título y el precio tipeados.
    await chooseFicha(page, conPrecio)
    await expectDealerTitle(page, conPrecio)
    await expect(priceCell(page)).toContainText('9,000')
    await expect(priceCell(page)).not.toContainText('12,345')
    await expect(suggestedDot(page)).toBeVisible()

    // El asesor lo corrige a mano; una ficha SIN precio ya no lo toca (y el título sí cambia).
    await setPrice(page, 7777)
    await expect(suggestedDot(page)).toHaveCount(0)
    await chooseFicha(page, sinPrecio)
    await expectDealerTitle(page, sinPrecio)
    await expect(priceCell(page)).toContainText('7,777')
    await expect(suggestedDot(page)).toHaveCount(0)
    await expect(suggestedCaption(page)).toHaveCount(0)
  })

  test('tocar la celda de precio apaga el punto «sugerido» y su fecha', async ({
    page,
  }) => {
    const title = titleOf('punto')
    seedFicha({ title, priceNewUsd: 9000, priceAt: '2026-10-15' })
    await openNewDealer(page)
    await chooseFicha(page, title)
    await expect(suggestedDot(page)).toBeVisible()
    await expect(suggestedCaption(page)).toBeVisible()

    await setPrice(page, 9100)
    await expect(priceCell(page)).toContainText('9,100')
    await expect(suggestedDot(page)).toHaveCount(0)
    await expect(suggestedCaption(page)).toHaveCount(0)
  })

  test('el detalle muestra todas las fotos, el tipo, el precio con su fecha y los datos; «Elegir» desde ahí vincula', async ({
    page,
  }) => {
    const title = titleOf('detalle')
    const fichaId = seedFicha({
      title,
      type: 'hybrid',
      priceNewUsd: 31500,
      priceAt: '2026-09-30',
      dealerName: 'Miami Motors',
      vin: '1HGCM82633A004352',
      mileage: 41200,
      note: 'Dos llaves, sin golpes.',
      photos: 3,
    })
    await openNewDealer(page)
    const drawer = await openDealerDrawer(page)
    await pickerCards(drawer)
      .filter({ hasText: title })
      .getByRole('button', { name: 'Ver detalle', exact: true })
      .click()

    const detail = drawer.getByTestId('dealer-picker-detail')
    await expect(detail).toBeVisible()
    await expect(detail.locator('img')).toHaveCount(3)
    await expect(detail).toContainText(title)
    await expect(detail).toContainText('$31,500')
    await expect(detail).toContainText('al 30/09/2026')
    await expect(detail).toContainText('Híbrido / Eléctrico')
    await expect(detail).toContainText('Miami Motors')
    await expect(detail).toContainText('1HGCM82633A004352')
    await expect(detail).toContainText('41.200')
    await expect(detail).toContainText('Dos llaves, sin golpes.')
    await expectNoHorizontalOverflow(page)
    await shot(page, '05-drawer-detalle', false)

    await drawer.getByRole('button', { name: 'Elegir', exact: true }).click()
    // Vuelve a la lista con la ficha fijada.
    await expect(pinned(drawer)).toContainText(title)
    await closeDealerDrawer(page)
    await expectDealerTitle(page, title)
    await expectType(page, 'Híbrido / Eléctrico')
    await fillDollars(page)
    await savePair(page)
    expect(dealerVehicleLinks(title)).toEqual([fichaId, fichaId])
  })
})

// ── Editar una guardada ──────────────────────────────────────────────────────────────────────────────────────

test.describe('Elegir una ficha al editar una cotización guardada', () => {
  /** Una pareja guardada sin ficha, con el tipo Híbrido / Eléctrico (documentación y export con valores). */
  async function createManualHybrid(page: Page, title: string) {
    await openNewDealer(page)
    const drawer = await openDealerDrawer(page)
    await drawer.getByRole('textbox', { name: 'Vehículo (título)' }).fill(title)
    await closeDealerDrawer(page)
    await fillDollars(page)
    await setPrice(page, 20000)
    await typePill(page, 'Híbrido / Eléctrico').click()
    await expectType(page, 'Híbrido / Eléctrico')
    return savePair(page)
  }

  test('cambia título y precio, NO toca documentación ni export; con otro tipo avisa y aplicarlo corre la regla de la pill', async ({
    page,
  }) => {
    const manual = titleOf('manual')
    const fichaTitle = titleOf('ficha moto')
    const fichaId = seedFicha({
      title: fichaTitle,
      type: 'moto',
      priceNewUsd: 9000,
    })
    const id20 = await createManualHybrid(page, manual)
    const before = readDealerPairColumns(manual)
    expect(before.map((r) => r.vehicle_type)).toEqual(['hybrid', 'hybrid'])

    await openEditor(page, id20)
    await expectDealerTitle(page, manual)
    const documentation = await cell(page, 'Documentación').innerText()
    const export20 = await cell(page, 'Export híbrido · 20 pies').innerText()
    const export40 = await cell(page, 'Export híbrido · 40 pies').innerText()
    await expect(typeOffer(page)).toHaveCount(0)

    await chooseFicha(page, fichaTitle)
    await expectDealerTitle(page, fichaTitle)
    await expect(priceCell(page)).toContainText('9,000')
    // El tipo NO cambió solo: la cotización sigue como estaba, con su documentación y su export.
    await expectType(page, 'Híbrido / Eléctrico')
    await expect(cell(page, 'Documentación')).toHaveText(documentation)
    await expect(cell(page, 'Export híbrido · 20 pies')).toHaveText(export20)
    await expect(cell(page, 'Export híbrido · 40 pies')).toHaveText(export40)
    // …y un aviso ofrece aplicarlo.
    await expect(typeOffer(page)).toContainText(
      'La ficha es Moto; esta cotización está como Híbrido / Eléctrico.',
    )
    await shot(page, '06-aviso-de-tipo')

    await typeOffer(page).getByRole('button', { name: 'Aplicar Moto' }).click()
    await expect(typeOffer(page)).toHaveCount(0)
    await expectType(page, 'Moto')
    await expect(cell(page, 'Documentación')).not.toHaveText(documentation)
    await expect(cell(page, 'Factor DP moto')).toBeVisible()

    await saveEdit(page)
    const rows = readDealerPairColumns(fichaTitle)
    expect(rows.map((r) => r.container)).toEqual([20, 40])
    // La MISMA pareja (no una nueva): mismos ids y mismo pair_id.
    expect(rows.map((r) => r.id)).toEqual(before.map((r) => r.id))
    expect(rows.map((r) => r.pair_id)).toEqual(before.map((r) => r.pair_id))
    expect(rows.map((r) => r.vehicle_type)).toEqual(['moto', 'moto'])
    expect(rows.map((r) => r.dealer_price)).toEqual([9000, 9000])
    expect(rows.map((r) => r.documentation)).toEqual([0, 0])
    expect(dealerVehicleLinks(fichaTitle)).toEqual([fichaId, fichaId])
  })

  test('«Dejarlo así» descarta el aviso y el tipo guardado queda; con el mismo tipo no hay aviso', async ({
    page,
  }) => {
    const manual = titleOf('manual dos')
    const moto = titleOf('moto')
    const hybrid = titleOf('hibrida')
    seedFicha({ title: moto, type: 'moto', priceNewUsd: 9000 })
    seedFicha({ title: hybrid, type: 'hybrid', priceNewUsd: 30000 })
    const id20 = await createManualHybrid(page, manual)

    await openEditor(page, id20)
    // Mismo tipo que la cotización (Híbrido / Eléctrico): nada que ofrecer.
    await chooseFicha(page, hybrid)
    await expect(typeOffer(page)).toHaveCount(0)

    await chooseFicha(page, moto)
    await expect(typeOffer(page)).toBeVisible()
    await typeOffer(page).getByRole('button', { name: 'Dejarlo así' }).click()
    await expect(typeOffer(page)).toHaveCount(0)
    await expectType(page, 'Híbrido / Eléctrico')

    await saveEdit(page)
    expect(readDealerPairColumns(moto).map((r) => r.vehicle_type)).toEqual([
      'hybrid',
      'hybrid',
    ])
  })

  test('lo guardado no se mueve: editar la ficha después no cambia la cotización, y /editar muestra lo guardado', async ({
    page,
  }) => {
    const title = titleOf('inmovil')
    const fichaId = seedFicha({ title, priceNewUsd: 9000 })
    const id20 = await createPairFrom(page, title)

    // Otro usuario edita la ficha: otro título y otro precio.
    const renamed = `${title} (renombrada)`
    editDealerVehicle(fichaId, { title: renamed, priceNewUsd: 15000 })

    expect(quoteTitleAndAuction(id20)).toEqual({ title, auction: 9000 })
    await openEditor(page, id20)
    // Lo guardado: el título y el precio de la cotización…
    await expectDealerTitle(page, title)
    await expect(priceCell(page)).toContainText('9,000')
    await expect(suggestedDot(page)).toHaveCount(0)
    // …y lo único que se lee en vivo es el nombre de la ficha, bajo el título.
    await expect(page.getByTestId('quote-vehicle-name')).toHaveText(renamed)
    expect(quoteTitleAndAuction(id20)).toEqual({ title, auction: 9000 })
  })
})

// ── Desvincular y estados del vínculo ────────────────────────────────────────────────────────────────────────

test.describe('Desvincular y los estados de una ficha vinculada', () => {
  test('desvincular deja el título, el precio y el tipo; guardar escribe dealer_vehicle_id = null', async ({
    page,
  }) => {
    const title = titleOf('desvincula')
    seedFicha({ title, type: 'moto', priceNewUsd: 8500 })
    await openNewDealer(page)
    await chooseFicha(page, title)

    const drawer = await openDealerDrawer(page)
    await pinned(drawer)
      .getByRole('button', { name: 'Desvincular de la ficha', exact: true })
      .click()
    await expect(pinned(drawer)).toHaveCount(0)
    await closeDealerDrawer(page)

    await expectDealerTitle(page, title)
    await expect(priceCell(page)).toContainText('8,500')
    await expectType(page, 'Moto')
    // Sin ficha ya no hay de dónde sugerir ni segunda línea.
    await expect(suggestedDot(page)).toHaveCount(0)
    await expect(page.getByTestId('quote-vehicle-name')).toHaveCount(0)

    await fillDollars(page)
    await savePair(page)
    expect(dealerVehicleLinks(title)).toEqual([null, null])
    const rows = readDealerPairColumns(title)
    expect(rows.map((r) => r.vehicle_type)).toEqual(['moto', 'moto'])
    expect(rows.map((r) => r.dealer_price)).toEqual([8500, 8500])
  })

  test('una ficha archivada vinculada: «Archivada», guardar conserva el vínculo, no se ofrece para elegir, se desvincula y «Cotizar de nuevo» lo conserva', async ({
    page,
  }) => {
    const title = titleOf('archivada')
    const otra = titleOf('activa')
    const fichaId = seedFicha({ title, priceNewUsd: 9000, photos: 1 })
    seedFicha({ title: otra, priceNewUsd: 12000 })
    const id20 = await createPairFrom(page, title)
    setDealerVehicleActive(fichaId, false)

    // /editar: el botón lleva «Archivada» y la ficha sigue fijada arriba, con su ✕.
    await openEditor(page, id20)
    await expect(page.getByTestId('quote-vehicle-tag')).toHaveText('Archivada')
    await expectDealerTitle(page, title)
    const drawer = await openDealerDrawer(page)
    await expect(pinned(drawer)).toContainText(title)
    await expect(pinned(drawer)).toContainText('Archivada')
    await expectNoHorizontalOverflow(page)
    await expect(
      pinned(drawer).getByRole('button', {
        name: 'Desvincular de la ficha',
        exact: true,
      }),
    ).toBeVisible()
    // La lista de elegir muestra sólo las activas: la otra, y la archivada una sola vez (la fijada).
    await expect(pickerCards(drawer)).toHaveCount(2)
    await expect(pickerCards(drawer).filter({ hasText: otra })).toHaveCount(1)
    await shot(page, '07-archivada-vinculada', false)
    await closeDealerDrawer(page)

    // Guardar conserva el vínculo.
    await setCell(page, 'Grúa', 1300)
    await saveEdit(page)
    expect(dealerVehicleLinks(title)).toEqual([fichaId, fichaId])

    // «Cotizar de nuevo» (desde el drawer de la cotización) lo conserva, con su etiqueta.
    await page.goto(`/cotizaciones?q=${encodeURIComponent(title)}`)
    await page.getByRole('button').filter({ hasText: title }).first().click()
    await page.getByRole('dialog').last().getByTitle('Cotizar de nuevo').click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    expect(new URL(page.url()).searchParams.get('dealer_vehicle_id')).toBe(
      fichaId,
    )
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expect(page.getByTestId('quote-vehicle-tag')).toHaveText('Archivada')
    const nueva = `${title} (otra)`
    const nuevaDrawer = await openDealerDrawer(page)
    await nuevaDrawer
      .getByRole('textbox', { name: 'Vehículo (título)' })
      .fill(nueva)
    await closeDealerDrawer(page)
    await savePair(page)
    expect(dealerVehicleLinks(nueva)).toEqual([fichaId, fichaId])

    // Y el asesor decide: desvincular la deja sin ficha.
    await openEditor(page, id20)
    const again = await openDealerDrawer(page)
    await pinned(again)
      .getByRole('button', { name: 'Desvincular de la ficha', exact: true })
      .click()
    await closeDealerDrawer(page)
    await expect(page.getByTestId('quote-vehicle-tag')).toHaveCount(0)
    await saveEdit(page)
    expect(dealerVehicleLinks(title)).toEqual([null, null])
  })

  test('un dealer_vehicle_id inventado en la URL: «Vehículo no disponible», la pantalla no se rompe y guardar con él da un mensaje humano', async ({
    page,
  }) => {
    const title = titleOf('inventada')
    const fake = '5b0f4a52-9a53-4f6c-8f64-2d1f5b3a9c11'
    await page.goto(
      `/cotizaciones/nuevo?source=dealer&dealer_vehicle_id=${fake}&title=${encodeURIComponent(title)}&dealer_price=5000`,
    )
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expectDealerTitle(page, title)
    await expect(page.getByTestId('quote-vehicle-name')).toHaveText(
      'Vehículo no disponible',
    )
    await expect(priceCell(page)).toContainText('5,000')
    await expectNoHorizontalOverflow(page)
    await shot(page, '08-vehiculo-no-disponible')

    const drawer = await openDealerDrawer(page)
    await expect(drawer.getByTestId('dealer-linked-unavailable')).toBeVisible()
    await closeDealerDrawer(page)

    // El vínculo se conserva; la FK lo rechaza y la action lo traduce (no un error crudo).
    await fillDollars(page)
    await page.getByRole('button', { name: 'Guardar cotización' }).click()
    const error = page.getByText(/La ficha del catálogo dealer ya no existe/)
    await expect(error).toBeVisible()
    await expect(page.getByText(/foreign key|violates/)).toHaveCount(0)
    expect(quoteCountByTitle(title)).toBe(0)

    // La salida: desvincular. Título y precio quedan y ahora sí guarda.
    const again = await openDealerDrawer(page)
    await again.getByRole('button', { name: 'Desvincular' }).click()
    await expect(again.getByTestId('dealer-linked-unavailable')).toHaveCount(0)
    await closeDealerDrawer(page)
    await expect(page.getByTestId('quote-vehicle-name')).toHaveCount(0)
    await savePair(page)
    expect(dealerVehicleLinks(title)).toEqual([null, null])
  })

  test('un id que no es un uuid no es una ficha: se ignora y la pantalla sigue normal', async ({
    page,
  }) => {
    await page.goto(
      '/cotizaciones/nuevo?source=dealer&dealer_vehicle_id=no-es-un-uuid&title=Algo',
    )
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expectDealerTitle(page, 'Algo')
    await expect(page.getByTestId('quote-vehicle-name')).toHaveCount(0)
    await expect(page.getByTestId('quote-vehicle-tag')).toHaveCount(0)
  })
})

// ── Crear y editar fichas desde el drawer, y los permisos ────────────────────────────────────────────────────

test.describe('Crear y editar fichas desde el drawer (dueño y admin)', () => {
  test('el «+» crea una ficha que queda arriba de la lista y SIN elegir; el ✎ edita la vinculada sin tocar la cotización', async ({
    page,
  }) => {
    const existing = titleOf('existente')
    const created = titleOf('creada')
    seedFicha({
      title: existing,
      priceNewUsd: 9000,
      createdAt: '2026-01-01T00:00:00Z',
    })

    await openNewDealer(page)
    const drawer = await openDealerDrawer(page)
    await expect(pickerCards(drawer)).toHaveCount(1)
    await drawer
      .getByRole('button', { name: 'Crear una ficha', exact: true })
      .click()

    const modal = page.getByTestId('dealer-vehicle-modal')
    await field(modal, 'Título *').fill(created)
    await modal.getByRole('button', { name: 'Crear ficha' }).click()
    await expect(modal).toHaveCount(0)

    // Arriba de la lista (la más nueva) y sin elegir: ni fijada, ni en el botón.
    await expect(pickerCards(drawer)).toHaveCount(2)
    await expect(pickerCards(drawer).first()).toContainText(created)
    await expect(pinned(drawer)).toHaveCount(0)
    await closeDealerDrawer(page)
    await expect(dealerTitleButton(page)).toContainText(
      'Selecciona del catálogo dealer',
    )
    expect(dealerVehicleByTitle(created)).not.toBeNull()

    // Se elige con un clic; y su ✎ la edita SIN tocar el título ni el precio de la cotización.
    await chooseFicha(page, created)
    await expectDealerTitle(page, created)
    const again = await openDealerDrawer(page)
    await pinned(again)
      .getByRole('button', { name: 'Editar la ficha', exact: true })
      .click()
    const editor = page.getByTestId('dealer-vehicle-modal')
    const renamed = `${created} (editada)`
    await field(editor, 'Título *').fill(renamed)
    await editor.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(editor).toHaveCount(0)
    await expect(pinned(again)).toContainText(renamed)
    await closeDealerDrawer(page)
    // El título de la cotización sigue siendo el que se eligió; el nombre nuevo sale como segunda línea.
    await expectDealerTitle(page, created)
    await expect(page.getByTestId('quote-vehicle-name')).toHaveText(renamed)
  })

  test('un asesor elige y vincula pero no ve el «+» ni el ✎, tampoco en /editar; un admin los ve en /editar', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const title = titleOf('asesor')
    const fichaId = seedFicha({ title, priceNewUsd: 9000, photos: 1 })
    await page.context().clearCookies()
    await loginAs(page, ASESOR)

    await openNewDealer(page)
    const drawer = await openDealerDrawer(page)
    await expect(
      drawer.getByRole('button', { name: 'Crear una ficha', exact: true }),
    ).toHaveCount(0)
    await pickCard(drawer, title)
    await expect(pinned(drawer)).toContainText(title)
    // Desvincular sí; editar la ficha, no.
    await expect(
      pinned(drawer).getByRole('button', {
        name: 'Desvincular de la ficha',
        exact: true,
      }),
    ).toBeVisible()
    await expect(
      pinned(drawer).getByRole('button', {
        name: 'Editar la ficha',
        exact: true,
      }),
    ).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
    await shot(page, '09-asesor-drawer', false)
    await closeDealerDrawer(page)
    await fillDollars(page)
    const id20 = await savePair(page)
    expect(dealerVehicleLinks(title)).toEqual([fichaId, fichaId])

    // También en /editar (China no pasa el permiso ahí: este caso lo fija).
    await openEditor(page, id20)
    const edit = await openDealerDrawer(page)
    await expect(pinned(edit)).toContainText(title)
    await expect(
      edit.getByRole('button', { name: 'Crear una ficha', exact: true }),
    ).toHaveCount(0)
    await expect(
      pinned(edit).getByRole('button', {
        name: 'Editar la ficha',
        exact: true,
      }),
    ).toHaveCount(0)
    await expect(
      pinned(edit).getByRole('button', {
        name: 'Desvincular de la ficha',
        exact: true,
      }),
    ).toBeVisible()
    await closeDealerDrawer(page)

    // Un admin, en el mismo /editar, sí ve los dos.
    await page.context().clearCookies()
    await loginAs(page, ADMIN)
    await openEditor(page, id20)
    const adminDrawer = await openDealerDrawer(page)
    await expect(
      adminDrawer.getByRole('button', { name: 'Crear una ficha', exact: true }),
    ).toBeVisible()
    await expect(
      pinned(adminDrawer).getByRole('button', {
        name: 'Editar la ficha',
        exact: true,
      }),
    ).toBeVisible()
    await shot(page, '10-admin-drawer-editar', false)
  })
})

// ── Dealer suelta, «Cotizar» y «Cotizar de nuevo» ────────────────────────────────────────────────────────────

test.describe('Una dealer suelta de hoy, «Cotizar» y «Cotizar de nuevo»', () => {
  test('una dealer suelta sin ficha se sigue editando con su título libre dentro del drawer, y se puede vincular', async ({
    page,
  }) => {
    const original = titleOf('suelta')
    const renamed = `${original} (editada)`
    const fichaTitle = titleOf('para la suelta')
    const fichaId = seedFicha({ title: fichaTitle, priceNewUsd: 36000 })
    const id = seedDealerSingle({
      title: original,
      container: 40,
      dealerPrice: 36000,
    })

    await page.goto(`/cotizaciones/${id}/editar`)
    await expect(
      page.getByRole('radiogroup', { name: 'Contenedor' }),
    ).toBeVisible()
    await expectDealerTitle(page, original)

    // Sin ficha: el título libre vive en el drawer, con el rótulo de siempre.
    const drawer = await openDealerDrawer(page)
    const titleBox = drawer.getByRole('textbox', { name: 'Vehículo (título)' })
    await expect(titleBox).toHaveValue(original)
    await titleBox.fill(renamed)
    await closeDealerDrawer(page)
    await expectDealerTitle(page, renamed)
    await saveEdit(page)
    const rows = readDealerPairColumns(renamed)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ container: 40, pair_id: null })
    expect(dealerVehicleLinks(renamed)).toEqual([null])

    // Y se puede vincular: elegir pisa el título, y la fila suelta lleva la ficha.
    await page.goto(`/cotizaciones/${id}/editar`)
    await chooseFicha(page, fichaTitle)
    await expectDealerTitle(page, fichaTitle)
    await saveEdit(page)
    expect(dealerVehicleLinks(fichaTitle)).toEqual([fichaId])
    expect(readDealerPairColumns(fichaTitle)).toHaveLength(1)
  })

  test('«Cotizar» desde /vehiculos abre el cotizador con la ficha vinculada y sus valores', async ({
    page,
  }) => {
    const title = titleOf('cotizar')
    const fichaId = seedFicha({
      title,
      type: 'moto',
      priceNewUsd: 8500,
      priceAt: '2026-10-15',
      photos: 1,
    })
    await page.goto(`/vehiculos?origen=dealer&dvid=${fichaId}`)
    await page
      .getByRole('dialog')
      .getByRole('link', { name: 'Cotizar', exact: true })
      .click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    const params = new URL(page.url()).searchParams
    expect(params.get('dealer_vehicle_id')).toBe(fichaId)
    expect(params.get('vehicle_type')).toBe('moto')

    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expectDealerTitle(page, title)
    await expect(priceCell(page)).toContainText('8,500')
    await expectType(page, 'Moto')
    // Un tipo que llega sin sus montos pasa por la regla de la pill: tabla DP de motos y sin documentación.
    await expect(cell(page, 'Factor DP moto')).toBeVisible()
    // El botón dibuja la ficha leída por id (su portada), sin etiqueta.
    await expect(dealerTitleButton(page).locator('img')).toHaveAttribute(
      'src',
      /hero\.jpg/,
    )
    await expect(page.getByTestId('quote-vehicle-tag')).toHaveCount(0)

    // Se abrió desde el catálogo (`returnTo`): al guardar vuelve a la ficha de donde salió.
    await fillDollars(page)
    await page.getByRole('button', { name: 'Guardar cotización' }).click()
    await page.waitForURL(/\/vehiculos\?origen=dealer&dvid=/)
    expect(dealerVehicleLinks(title)).toEqual([fichaId, fichaId])
  })

  test('montar nunca aplica la ficha: lo que trae la URL (título y precio propios) no se pisa', async ({
    page,
  }) => {
    const fichaTitle = titleOf('no pisa')
    const fichaId = seedFicha({
      title: fichaTitle,
      type: 'moto',
      priceNewUsd: 8500,
    })
    await page.goto(
      `/cotizaciones/nuevo?source=dealer&dealer_vehicle_id=${fichaId}&title=${encodeURIComponent('Título de la URL')}&dealer_price=7000&vehicle_type=auto`,
    )
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expectDealerTitle(page, 'Título de la URL')
    await expect(priceCell(page)).toContainText('7,000')
    await expect(priceCell(page)).not.toContainText('8,500')
    await expectType(page, 'Auto Gasolina')
    await expect(suggestedDot(page)).toHaveCount(0)
    // La ficha sólo se leyó para el botón: su título sale como segunda línea.
    await expect(page.getByTestId('quote-vehicle-name')).toHaveText(fichaTitle)
  })

  test('«Cotizar de nuevo» desde la tarjeta, el drawer de la cotización y el drawer del lead lleva el vínculo', async ({
    page,
  }) => {
    const title = titleOf('de nuevo')
    const fichaId = seedFicha({ title, priceNewUsd: 9000 })
    await createPairFrom(page, title)

    // La tarjeta del listado: menú «Más acciones» → «Cotizar de nuevo».
    await page.goto(`/cotizaciones?q=${encodeURIComponent(title)}`)
    await page.getByTitle('Más acciones').first().click()
    await page.getByRole('link', { name: 'Cotizar de nuevo' }).first().click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    expect(new URL(page.url()).searchParams.get('dealer_vehicle_id')).toBe(
      fichaId,
    )
    await expectDealerTitle(page, title)

    // El drawer de la cotización.
    await page.goto(`/cotizaciones?q=${encodeURIComponent(title)}`)
    await page.getByRole('button').filter({ hasText: title }).first().click()
    await page.getByRole('dialog').last().getByTitle('Cotizar de nuevo').click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    expect(new URL(page.url()).searchParams.get('dealer_vehicle_id')).toBe(
      fichaId,
    )

    // El drawer del lead: una pareja del lead con la ficha vinculada.
    const leadId = seedDealerPairLead('lead recotiza')
    const leadName = `${DEALER_PAIR_PREFIX} lead recotiza`
    const pair = seedDealerPair({
      title: `${DEALER_PAIR_PREFIX} recotiza ${Date.now()}`,
      createdAt: '2031-06-10T12:00:00Z',
      total20: 100000,
      total40: 95000,
      leadId,
    })
    linkDealerVehicleToPair(pair.pairId, fichaId)
    // El drawer del lead vive en la URL; con `q` el lead entra en el primer lote del listado.
    await page.goto(
      `/leads?q=${encodeURIComponent(leadName)}&lead=${leadId}&ltab=cotizaciones`,
    )
    // Un clic real: el enlace navega solo, sin que el drawer cierre escribiendo `?lead=` en la URL del listado
    // (ver DECISIONES.md, 2026-11-05).
    await page
      .getByRole('dialog')
      .getByRole('link', { name: /Cotizar de nuevo/ })
      .first()
      .click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/, {
      timeout: 10_000,
    })
    const lead = new URL(page.url()).searchParams
    expect(lead.get('dealer_vehicle_id')).toBe(fichaId)
    expect(lead.get('lead_id')).toBe(leadId)
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    // Lleva el vínculo (el título sale de la cotización de origen; la ficha, como segunda línea o igual).
    await expect(dealerTitleButton(page)).toContainText(pair.title)
  })
})

// ── Dos pestañas ─────────────────────────────────────────────────────────────────────────────────────────────

test('con dos pestañas, la segunda en guardar recibe el aviso de conflicto también con el vínculo cambiado', async ({
  context,
}) => {
  const a = titleOf('pestana a')
  const b = titleOf('pestana b')
  const aId = seedFicha({ title: a, priceNewUsd: 9000 })
  const bId = seedFicha({ title: b, priceNewUsd: 11000 })
  const first = await context.newPage()
  const id20 = await createPairFrom(first, a)
  expect(dealerVehicleLinks(a)).toEqual([aId, aId])

  await openEditor(first, id20)
  const second = await context.newPage()
  await openEditor(second, id20)

  // La primera cambia el vínculo a B y guarda.
  await chooseFicha(first, b)
  await saveEdit(first)
  expect(dealerVehicleLinks(b)).toEqual([bId, bId])

  // La segunda todavía tiene la versión vieja (vinculada a A): desvincula y guarda encima.
  const drawer = await openDealerDrawer(second)
  await pinned(drawer)
    .getByRole('button', { name: 'Desvincular de la ficha', exact: true })
    .click()
  await closeDealerDrawer(second)
  await second.getByRole('button', { name: 'Guardar cambios' }).click()
  const alert = second.getByRole('alert').filter({
    hasText: 'Alguien guardó esta cotización mientras la editabas',
  })
  await expect(alert).toBeVisible()
  await expect(
    second.getByRole('button', { name: 'Guardar cambios' }),
  ).toBeDisabled()
  // No pisó lo de la primera: el vínculo sigue siendo B.
  expect(dealerVehicleLinks(b)).toEqual([bId, bId])

  // Recargar: el cotizador se remonta con lo que guardó la primera (la ficha B).
  await alert.getByRole('button', { name: 'Recargar' }).click()
  await expect(alert).toBeHidden()
  await expectDealerTitle(second, b)
  const reloaded = await openDealerDrawer(second)
  await expect(pinned(reloaded)).toContainText(b)
})

// ── Precio nuevo o usado (D5) ────────────────────────────────────────────────────────────────────────────────

test.describe('Una ficha con precio nuevo y usado', () => {
  test('la tarjeta abre el detalle; «Elegir usado» precarga el usado; guardar lo recuerda en las dos filas; /editar muestra Usado y cambiar a Nuevo pisa el precio', async ({
    page,
  }) => {
    const title = titleOf('dos precios')
    const fichaId = seedFicha({
      title,
      priceNewUsd: 45000,
      priceUsedUsd: 38000,
      priceAt: '2026-10-15',
    })
    await openNewDealer(page)
    const drawer = await openDealerDrawer(page)
    await expect(
      pickerCards(drawer)
        .filter({ hasText: title })
        .getByTestId('dealer-price-used'),
    ).toContainText('38,000')

    // Un clic en la tarjeta NO elige: con dos precios el asesor elige la condición en el detalle.
    await pickCard(drawer, title)
    await expect(drawer.getByTestId('dealer-picker-detail')).toBeVisible()
    await expect(pinned(drawer)).toHaveCount(0)
    await expect(
      drawer.getByRole('button', { name: /^Elegir nuevo/ }),
    ).toContainText('45,000')
    await expectNoHorizontalOverflow(page)
    await shot(page, '20-detalle-dos-precios', false)
    await drawer.getByRole('button', { name: /^Elegir usado/ }).click()
    await expect(pinned(drawer)).toContainText(title)
    await closeDealerDrawer(page)

    await expect(priceCell(page)).toContainText('38,000')
    await expect(suggestedDot(page)).toHaveAttribute('title', /precio usado/)
    await expect(suggestedCaption(page)).toContainText('(usado)')
    await expect(conditionRadio(page, 'Usado')).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(conditionRadio(page, 'Nuevo')).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await expectNoHorizontalOverflow(page)
    await shot(page, '21-cotizador-usado')

    await fillDollars(page)
    const id = await savePair(page)
    expect(readDealerPairColumns(title).map((r) => r.dealer_price)).toEqual([
      38000, 38000,
    ])
    expect(storedConditions(title)).toEqual(['used', 'used'])
    expect(dealerVehicleLinks(title)).toEqual([fichaId, fichaId])

    // Reabrir: se ve Usado, con el precio guardado y sin el punto (montar no aplica la ficha).
    await openEditor(page, id)
    await expect(conditionRadio(page, 'Usado')).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(priceCell(page)).toContainText('38,000')
    await expect(suggestedDot(page)).toHaveCount(0)

    // Cambiar a Nuevo es una elección del asesor: pisa el precio también al editar.
    await conditionRadio(page, 'Nuevo').click()
    await expect(priceCell(page)).toContainText('45,000')
    await expect(suggestedDot(page)).toBeVisible()
    await saveEdit(page)
    expect(readDealerPairColumns(title).map((r) => r.dealer_price)).toEqual([
      45000, 45000,
    ])
    expect(storedConditions(title)).toEqual(['new', 'new'])
  })

  test('con un solo precio entra sin preguntar y guarda su condición; desvincular la borra y deja el precio', async ({
    page,
  }) => {
    const title = titleOf('un precio')
    seedFicha({ title, priceUsedUsd: 17000 })
    await openNewDealer(page)
    // Un clic en la tarjeta elige, como siempre.
    await chooseFicha(page, title)
    await expect(priceCell(page)).toContainText('17,000')
    await expect(priceCondition(page)).toHaveText('Precio usado de la ficha')
    await expect(priceCondition(page).getByRole('radio')).toHaveCount(0)
    await fillDollars(page)
    const id = await savePair(page)
    expect(storedConditions(title)).toEqual(['used', 'used'])

    await openEditor(page, id)
    await expect(priceCondition(page)).toHaveText('Precio usado de la ficha')
    const drawer = await openDealerDrawer(page)
    await pinned(drawer)
      .getByRole('button', { name: 'Desvincular de la ficha', exact: true })
      .click()
    await expect(pinned(drawer)).toHaveCount(0)
    await closeDealerDrawer(page)
    await expect(priceCondition(page)).toHaveCount(0)
    await expect(priceCell(page)).toContainText('17,000')
    await saveEdit(page)

    expect(dealerVehicleLinks(title)).toEqual([null, null])
    expect(storedConditions(title)).toEqual([null, null])
    expect(readDealerPairColumns(title).map((r) => r.dealer_price)).toEqual([
      17000, 17000,
    ])
  })

  test('una cotización anterior a los dos precios abre sin condición y sin romperse, y se puede elegir una', async ({
    page,
  }) => {
    const fichaId = seedFicha({
      title: titleOf('vieja'),
      priceNewUsd: 45000,
      priceUsedUsd: 38000,
    })
    const pairTitle = `${DEALER_PAIR_PREFIX} sin condición ${Date.now()}`
    const pair = seedLinkedDealerPair({
      title: pairTitle,
      createdAt: '2031-06-10T12:00:00Z',
      vehicleId: fichaId,
    })
    const before = quoteTitleAndAuction(pair.id20)
    expect(storedConditions(pairTitle)).toEqual([null, null])

    await openEditor(page, pair.id20)
    await expect(priceCondition(page)).toBeVisible()
    await expect(conditionRadio(page, 'Nuevo')).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await expect(conditionRadio(page, 'Usado')).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await expect(suggestedDot(page)).toHaveCount(0)
    // Nada se movió al abrirla.
    expect(quoteTitleAndAuction(pair.id20)).toEqual(before)

    await conditionRadio(page, 'Usado').click()
    await expect(priceCell(page)).toContainText('38,000')
    await saveEdit(page)
    expect(storedConditions(pairTitle)).toEqual(['used', 'used'])
  })

  test('«Cotizar a precio usado» desde /vehiculos abre con el precio usado y su condición, y guardar la recuerda', async ({
    page,
  }) => {
    const title = titleOf('cotizar usado')
    const fichaId = seedFicha({
      title,
      priceNewUsd: 45000,
      priceUsedUsd: 38000,
    })
    await page.goto(`/vehiculos?origen=dealer&dvid=${fichaId}`)
    await page
      .getByRole('dialog')
      .getByRole('link', { name: 'Cotizar a precio usado' })
      .click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    expect(new URL(page.url()).searchParams.get('dealer_price_condition')).toBe(
      'used',
    )

    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expect(priceCell(page)).toContainText('38,000')
    await expect(conditionRadio(page, 'Usado')).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await fillDollars(page)
    await page.getByRole('button', { name: 'Guardar cotización' }).click()
    await page.waitForURL(/\/vehiculos\?origen=dealer&dvid=/)
    expect(storedConditions(title)).toEqual(['used', 'used'])
  })
})

// ── Estados de la lista y escala ─────────────────────────────────────────────────────────────────────────────

test.describe('Estados del drawer y escala', () => {
  test('sin fichas y sin resultados dicen cosas distintas; con 2 letras no consulta', async ({
    page,
  }) => {
    await openNewDealer(page)
    const requests = watchDealerRequests(page)
    const drawer = await openDealerDrawer(page)
    await expect(drawer.getByTestId('dealer-picker-empty')).toHaveText(
      'Todavía no hay fichas en el catálogo dealer.',
    )
    await shot(page, '11-drawer-vacio', false)

    const search = drawer.getByPlaceholder(/Buscar por título/)
    const before = requests.rpc().length
    await search.fill('zz')
    await expect(
      drawer.getByText('Escribí al menos 3 letras').first(),
    ).toBeVisible()
    await page.waitForTimeout(700) // más que el debounce del buscador
    expect(requests.rpc().length).toBe(before)

    await search.fill('zzzz')
    await expect(drawer.getByTestId('dealer-picker-empty')).toHaveText(
      'Sin coincidencias en el catálogo dealer.',
    )
    expect(requests.rpc().length).toBe(before + 1)
  })

  test('un error de carga se dice con «Reintentar» y no se toma por «no hay fichas»', async ({
    page,
  }) => {
    seedFicha({ title: titleOf('visible tras reintentar'), priceNewUsd: 9000 })
    await openNewDealer(page)
    await page.route('**/rest/v1/rpc/search_dealer_vehicles*', (route) =>
      route.abort(),
    )
    const drawer = await openDealerDrawer(page)
    const error = drawer.getByTestId('dealer-picker-error')
    await expect(error).toContainText('No se pudo cargar el catálogo dealer.')
    await expect(drawer.getByTestId('dealer-picker-empty')).toHaveCount(0)
    await shot(page, '12-drawer-error', false)

    await page.unroute('**/rest/v1/rpc/search_dealer_vehicles*')
    await error.getByRole('button', { name: 'Reintentar' }).click()
    await expect(pickerCards(drawer)).toHaveCount(1)
    await expect(error).toHaveCount(0)
  })

  test('si la lectura de la ficha vinculada falla se dice (no es «no disponible») y el vínculo se conserva', async ({
    page,
  }) => {
    const title = titleOf('lectura falla')
    const fichaId = seedFicha({ title, priceNewUsd: 9000 })
    await page.route(/\/rest\/v1\/dealer_vehicles\?/, (route) => route.abort())
    await page.goto(
      `/cotizaciones/nuevo?source=dealer&dealer_vehicle_id=${fichaId}&title=${encodeURIComponent(title)}&dealer_price=9000`,
    )
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    // postgrest-js reintenta una lectura que falla por red (backoff de varios segundos) antes de rendirse.
    await expect(page.getByTestId('quote-vehicle-name')).toHaveText(
      'No se pudo leer la ficha vinculada',
      { timeout: 30_000 },
    )
    await expect(page.getByText('Vehículo no disponible')).toHaveCount(0)
    // El vínculo viaja igual: la ficha existe, sólo no se pudo dibujar.
    await page.unroute(/\/rest\/v1\/dealer_vehicles\?/)
    await fillDollars(page)
    await savePair(page)
    expect(dealerVehicleLinks(title)).toEqual([fichaId, fichaId])
  })

  test('abrir el cotizador con una ficha vinculada hace UN pedido extra y ninguno a la lista; abrir el drawer, uno', async ({
    page,
  }) => {
    const title = titleOf('un pedido')
    const fichaId = seedFicha({ title, priceNewUsd: 9000, photos: 3 })
    const requests = watchDealerRequests(page)
    await page.goto(
      `/cotizaciones/nuevo?source=dealer&dealer_vehicle_id=${fichaId}&title=${encodeURIComponent(title)}&dealer_price=9000`,
    )
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await expect(dealerTitleButton(page).locator('img')).toHaveAttribute(
      'src',
      /hero\.jpg/,
    )
    await page.waitForLoadState('networkidle')
    // Una lectura por id (con la portada embebida) y la lista ni se pidió.
    expect(requests.reads()).toHaveLength(1)
    expect(requests.rpc()).toHaveLength(0)

    await openDealerDrawer(page)
    await expect.poll(() => requests.rpc().length).toBe(1)
    await page.waitForLoadState('networkidle')
    expect(requests.rpc()).toHaveLength(1)
    expect(requests.reads()).toHaveLength(1)
  })
})

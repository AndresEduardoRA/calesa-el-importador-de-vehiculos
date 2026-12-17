import { deflateSync, crc32 } from 'node:zlib'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerPairs,
  cleanupDealerVehicles,
  DEALER_PAIR_PREFIX,
  DEALER_VEHICLE_PREFIX,
  dbToday,
  dealerImageUrls,
  dealerStorageObjectCount,
  dealerStorageReferencedCount,
  dealerVehicleByTitle,
  linkDealerVehicleToPair,
  quoteTitleAndAuction,
  seedDealerImage,
  seedDealerPair,
  seedDealerVehicle,
  seedDealerVehicles,
} from './fixtures/db'
import { loginAs } from './fixtures/login'
import { URL_API } from './fixtures/stack'

/**
 * El catálogo dealer en `/vehiculos?origen=dealer` (docs/catalogo-dealer.md §6, §7, §8 y §11 D2).
 *
 * Corre en `chromium` (1280 px) y en `movil` (390 px, táctil): lo mismo en los dos, más el ancho de la página.
 * Lo que se mide es lo que guarda la BASE (`dealerVehicleByTitle`, los objetos de Storage), no lo que pinta la
 * pantalla: un toast de «Ficha creada» sin fila es justo el fallo que esta prueba tiene que atrapar.
 *
 * Cada prueba parte sin fichas (`cleanupDealerVehicles`): la lista es global, así que «aparece primera» y «la 121
 * no se dibuja» sólo se pueden afirmar sobre una base que tiene únicamente lo sembrado acá.
 */

const SHOTS = 'e2e/.screenshots/catalogo-dealer'
const LIST = '/vehiculos?origen=dealer'

test.beforeEach(() => cleanupDealerVehicles())
test.afterAll(() => {
  cleanupDealerPairs()
  cleanupDealerVehicles()
})

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

function cards(page: Page): Locator {
  return page.getByTestId('dealer-vehicle-card')
}

function cardOf(page: Page, title: string): Locator {
  return cards(page).filter({ hasText: title })
}

function drawerOf(page: Page): Locator {
  return page.getByRole('dialog')
}

function searchBox(page: Page): Locator {
  return page.getByPlaceholder(/Buscar por título/)
}

function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** Los avisos tapan el pie del modal a 390 px (y el puntero encima los deja abiertos): se espera a que se vayan. */
async function toastsGone(page: Page) {
  await page.mouse.move(2, 2)
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, {
    timeout: 20_000,
  })
}

/** El `<input>` que sigue al `<label>` (el `Field` del repo no los asocia con `for`). */
function field(modal: Locator, label: string): Locator {
  return modal.locator(
    `xpath=.//label[normalize-space()="${label}"]/following-sibling::*[self::input or self::textarea][1]`,
  )
}

/** Un PNG liso de un color: cada color es un contenido (y un hash) distinto. */
function png(r: number, g: number, b: number): Buffer {
  const w = 64
  const h = 48
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * (w * 3 + 1) + 1 + x * 3
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
    }
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // 8 bits
  ihdr[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const photo = (name: string, r: number, g: number, b: number) => ({
  name,
  mimeType: 'image/png',
  buffer: png(r, g, b),
})

/** Cada pedido que la pantalla le hace a PostgREST (el navegador; el servidor no se ve desde acá). */
function watchRest(page: Page) {
  const calls: {
    url: string
    bytes: number
    status: number
    /** El cuerpo del pedido (la RPC va por POST con sus parámetros en JSON). */
    body: string
  }[] = []
  page.on('response', async (res) => {
    if (!res.url().includes('/rest/v1/')) {
      return
    }
    let bytes = 0
    try {
      bytes = (await res.body()).length
    } catch {
      // una respuesta abortada no tiene cuerpo
    }
    calls.push({
      url: res.url(),
      bytes,
      status: res.status(),
      body: res.request().postData() ?? '',
    })
  })
  return {
    /** Lo de este catálogo: la RPC de la lista y cualquier lectura de sus tablas (el resto es del chrome de la app). */
    dealer: () =>
      calls.filter((c) => /search_dealer_vehicles|dealer_vehicle/.test(c.url)),
    rpc: () =>
      calls.filter((c) => c.url.includes('/rpc/search_dealer_vehicles')),
    all: () => calls,
  }
}

/**
 * Elige un tipo en el panel de filtros: en escritorio, la pastilla de la barra lateral; en el móvil, la misma pastilla dentro
 * del cajón «Filtros» (que se abre con el botón de los controles y se cierra con «Ver resultados»).
 */
async function pickType(
  page: Page,
  label: string,
  isMobile: boolean,
): Promise<void> {
  if (isMobile) {
    await page.locator('button:has(svg.lucide-sliders-horizontal)').click()
    const sheet = drawerOf(page)
    await sheet.getByRole('button', { name: label, exact: true }).click()
    await sheet.getByRole('button', { name: 'Ver resultados' }).click()
    await expect(sheet).toHaveCount(0)
  } else {
    await page.getByRole('button', { name: label, exact: true }).click()
  }
}

/**
 * El panel de filtros: en escritorio, la barra lateral; en el móvil, el cajón «Filtros» (que se abre con el botón de los
 * controles). `closeFilters` lo cierra con «Ver resultados» en el móvil y no hace nada en escritorio.
 */
async function openFilters(page: Page, isMobile: boolean): Promise<Locator> {
  if (isMobile) {
    await page.locator('button:has(svg.lucide-sliders-horizontal)').click()
    return drawerOf(page)
  }
  return page
    .locator('aside')
    .filter({ has: page.getByRole('button', { name: 'Ocultar filtros' }) })
}

async function closeFilters(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) {
    const sheet = drawerOf(page)
    await sheet.getByRole('button', { name: 'Ver resultados' }).click()
    await expect(sheet).toHaveCount(0)
  }
}

/** Abre un grupo del panel (un `<details>`) si está cerrado. */
async function openGroup(panel: Locator, label: string): Promise<void> {
  const group = panel
    .locator('details')
    .filter({ has: panel.page().locator('summary', { hasText: label }) })
  if (!(await group.evaluate((d) => (d as HTMLDetailsElement).open))) {
    await group.locator('summary').click()
  }
}

/** Escribe un extremo de un rango del panel y lo confirma con Enter (un lado por vez: confirmar navega y remonta el campo). */
async function commitRange(
  page: Page,
  panel: Locator,
  label: string,
  value: string,
  url: RegExp,
): Promise<void> {
  const input = panel.getByLabel(label, { exact: true })
  await input.fill(value)
  await input.press('Enter')
  await expect(page).toHaveURL(url)
}

/** Los parámetros de los filtros de ficha (D6): sin filtros, el pedido no lleva ninguno. */
const FILTER_RPC_PARAMS = [
  'p_brands',
  'p_models',
  'p_year_min',
  'p_year_max',
  'p_mileage_min',
  'p_mileage_max',
  'p_price_min',
  'p_price_max',
  'p_price_condition',
  'p_dealers',
  'p_locations',
  'p_colors',
]

/** Los títulos de las tarjetas dibujadas, en orden. */
function titlesOf(page: Page): Promise<string[]> {
  return cards(page).locator('p.truncate.font-semibold').allTextContents()
}

async function openNewModal(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Nuevo vehículo' }).click()
  await expect(
    page.getByRole('heading', { name: 'Nueva ficha dealer' }),
  ).toBeVisible()
  return page.getByTestId('dealer-vehicle-modal')
}

async function editModal(page: Page): Promise<Locator> {
  await expect(
    page.getByRole('heading', { name: 'Editar ficha dealer' }),
  ).toBeVisible()
  return page.getByTestId('dealer-vehicle-modal')
}

async function openDrawer(page: Page, id: string): Promise<Locator> {
  await page.goto(`${LIST}&dvid=${id}`)
  const drawer = drawerOf(page)
  await expect(drawer).toBeVisible()
  return drawer
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

// ── pestaña, menú y «Papelera» ───────────────────────────────────────────────────────────────────────────────

test('la pestaña Dealer está en las tabs y en el menú, y el origen dealer no muestra «Papelera»', async ({
  page,
}) => {
  await page.goto(LIST)
  await expect(page.getByRole('tab', { name: 'Dealer' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  for (const name of ['USA', 'China', 'Oficina']) {
    await expect(page.getByRole('tab', { name })).toHaveAttribute(
      'aria-selected',
      'false',
    )
  }
  // El menú lateral: en el celular está plegado, pero el enlace está en la página.
  await expect(
    page
      .locator('a[href="/vehiculos?origen=dealer"]:not([role="tab"])')
      .first(),
  ).toBeAttached()
  await expect(page.getByRole('link', { name: 'Papelera' })).toHaveCount(0)
  await noHorizontalScroll(page)

  // Control: los otros orígenes sí la llevan.
  await page.goto('/vehiculos?origen=china')
  await expect(page.getByRole('link', { name: 'Papelera' })).toBeVisible()
})

// ── crear ────────────────────────────────────────────────────────────────────────────────────────────────────

test('crear una ficha con dos fotos y los dos precios: sale primera en la lista y ?dvid= la reabre al recargar', async ({
  page,
}, testInfo) => {
  const title = `${DEALER_VEHICLE_PREFIX} crear moto`
  await page.goto(LIST)
  await expect(page.getByText('Todavía no hay fichas dealer')).toBeVisible()

  const modal = await openNewModal(page)
  await field(modal, 'Título *').fill(title)
  await field(modal, 'Marca').fill('Honda')
  await field(modal, 'Modelo').fill('CRF450')
  await field(modal, 'Año').fill('2023')
  await field(modal, 'VIN').fill('JH2PE0551PK000123')
  await modal.getByRole('button', { name: 'Moto', exact: true }).click()
  await field(modal, 'Precio nuevo (USD)').fill('9800')
  await field(modal, 'Precio usado (USD)').fill('7400')
  await modal
    .getByTestId('dealer-photo-input')
    .setInputFiles([photo('a.png', 200, 30, 30), photo('b.png', 30, 30, 200)])
  await expect(modal.getByTestId('dealer-photo-thumb')).toHaveCount(2)
  await page.screenshot({
    path: `${SHOTS}/${testInfo.project.name}-modal-crear.png`,
  })
  await modal.getByRole('button', { name: 'Crear ficha' }).click()

  await expect(toast(page, 'Ficha creada')).toBeVisible()
  await expect(modal).toBeHidden()
  await expect(cards(page).first()).toContainText(title)

  // Lo que guardó la base: la ficha, su tipo, los dos precios con UNA fecha (hoy) y las dos fotos asentadas.
  const row = dealerVehicleByTitle(title)
  expect(row).not.toBeNull()
  expect(row!.vehicle_type).toBe('moto')
  expect(row!.dealer_price_new_usd).toBe(9800)
  expect(row!.dealer_price_used_usd).toBe(7400)
  expect(row!.dealer_price_at).toBe(dbToday())
  const urls = dealerImageUrls(row!.id)
  expect(urls).toHaveLength(2)
  expect(dealerStorageObjectCount()).toBe(2)
  expect(dealerStorageReferencedCount()).toBe(2)

  // La tarjeta lleva la portada, el tipo y los dos precios con su fecha.
  const card = cardOf(page, title)
  await expect(card.locator('img')).toHaveAttribute('src', urls[0]!)
  await expect(card).toContainText('Moto')
  await expect(card.getByTestId('dealer-price-new')).toContainText(/9[.,]800/)
  await expect(card.getByTestId('dealer-price-used')).toContainText(/7[.,]400/)
  await expect(card).toContainText(
    new RegExp(`al ${dbToday().split('-').reverse().join('/')}`),
  )

  // `?dvid=` la reabre al recargar, con sus dos fotos.
  await page.goto(`${LIST}&dvid=${row!.id}`)
  const drawer = drawerOf(page)
  await expect(drawer).toContainText(title)
  await expect(drawer.getByTestId('dealer-price-new')).toContainText(
    /Nuevo.*9[.,]800/,
  )
  await expect(drawer.getByTestId('dealer-price-used')).toContainText(
    /Usado.*7[.,]400/,
  )
  await drawer.getByTitle('Fotos', { exact: true }).click()
  await expect(drawer.locator('img[alt*="foto"]')).toHaveCount(2)
  await page.screenshot({
    path: `${SHOTS}/${testInfo.project.name}-drawer-fotos.png`,
  })
})

test('crear con sólo el precio usado; un precio en 0 o una fecha sin ningún precio no guardan nada', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} solo usado`
  await page.goto(LIST)
  const modal = await openNewModal(page)
  await field(modal, 'Título *').fill(title)

  // Un precio en 0: el formulario lo rechaza antes de tocar la base (el CHECK es la otra red).
  await field(modal, 'Precio usado (USD)').fill('0')
  await modal.getByRole('button', { name: 'Crear ficha' }).click()
  await expect(
    toast(page, 'El precio usado debe ser mayor a cero'),
  ).toBeVisible()
  await expect(modal).toBeVisible()
  expect(dealerVehicleByTitle(title)).toBeNull()
  await toastsGone(page)

  // Una fecha sin ningún precio: tampoco.
  await field(modal, 'Precio usado (USD)').fill('')
  await field(modal, 'Visto el').fill('2026-10-01')
  await modal.getByRole('button', { name: 'Crear ficha' }).click()
  await expect(
    toast(page, 'La fecha del precio necesita al menos un precio'),
  ).toBeVisible()
  expect(dealerVehicleByTitle(title)).toBeNull()
  await toastsGone(page)

  // Sólo el usado, con la fecha corregida a mano: se guarda así.
  await field(modal, 'Precio usado (USD)').fill('12500')
  await modal.getByRole('button', { name: 'Crear ficha' }).click()
  await expect(toast(page, 'Ficha creada')).toBeVisible()
  await expect(modal).toBeHidden()
  expect(dealerVehicleByTitle(title)).toMatchObject({
    dealer_price_new_usd: null,
    dealer_price_used_usd: 12500,
    dealer_price_at: '2026-10-01',
  })
  const card = cardOf(page, title)
  await expect(card.getByTestId('dealer-price-used')).toContainText(/12[.,]500/)
  await expect(card.getByTestId('dealer-price-new')).toHaveCount(0)
  await expect(card).toContainText('al 01/10/2026')
})

// ── ?dvid= ───────────────────────────────────────────────────────────────────────────────────────────────────

test('?dvid= de una ficha fuera de la primera página abre (el ?cvid= de China no)', async ({
  page,
}) => {
  seedDealerVehicles({
    prefix: `${DEALER_VEHICLE_PREFIX} nueva`,
    count: 14,
    firstAt: '2033-06-20T12:00:00Z',
  })
  const oldTitle = `${DEALER_VEHICLE_PREFIX} vieja`
  const oldId = seedDealerVehicle({
    title: oldTitle,
    brand: 'Ford',
    createdAt: '2020-01-01T12:00:00Z',
  })

  // La ficha no está en la primera página: la lista no la dibuja.
  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(12)
  await expect(cardOf(page, oldTitle)).toHaveCount(0)

  // Pero `?dvid=` la lee por id y abre.
  const drawer = await openDrawer(page, oldId)
  await expect(drawer).toContainText(oldTitle)
  await expect(drawer).toContainText('Ford')
})

test('?dvid= de una ficha que no existe avisa y no abre nada (ni se rompe con un id que no es uno)', async ({
  page,
}) => {
  seedDealerVehicle({ title: `${DEALER_VEHICLE_PREFIX} presente` })
  for (const dvid of ['5f0b0f2e-0000-4000-8000-000000000000', 'basura']) {
    await page.goto(`${LIST}&dvid=${dvid}`)
    await expect(page.getByTestId('dealer-missing-notice')).toContainText(
      'Esa ficha ya no existe',
    )
    await expect(drawerOf(page)).toHaveCount(0)
    await expect(page).not.toHaveURL(/dvid=/)
    // La lista sigue ahí.
    await expect(cards(page)).toHaveCount(1)
  }
})

// ── editar ───────────────────────────────────────────────────────────────────────────────────────────────────

test('editar un precio (el usado) deja la fecha de hoy; corregir la fecha a mano se respeta; las cotizaciones guardadas no se mueven', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} editar`
  const id = seedDealerVehicle({
    title,
    brand: 'Toyota',
    priceNewUsd: 20000,
    priceUsedUsd: 15000,
    priceAt: '2026-01-15',
  })
  const pair = seedDealerPair({
    title: `${DEALER_PAIR_PREFIX} de ${title}`,
    createdAt: '2031-06-10T12:00:00Z',
    total20: 10000,
    total40: 18000,
  })
  linkDealerVehicleToPair(pair.pairId, id)
  const before = quoteTitleAndAuction(pair.id20)

  let drawer = await openDrawer(page, id)
  await expect(drawer.getByTestId('dealer-price-at')).toHaveText(
    'al 15/01/2026',
  )

  // Cambiar sólo el precio usado: la fecha (una para los dos) pasa a hoy y el nuevo no se mueve.
  await drawer.getByRole('button', { name: 'Editar', exact: true }).click()
  const modal1 = await editModal(page)
  await expect(field(modal1, 'Precio nuevo (USD)')).toHaveValue('20000')
  await expect(field(modal1, 'Precio usado (USD)')).toHaveValue('15000')
  await field(modal1, 'Precio usado (USD)').fill('16000')
  await modal1.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(toast(page, 'Ficha actualizada')).toBeVisible()
  await expect(modal1).toBeHidden()
  expect(dealerVehicleByTitle(title)).toMatchObject({
    dealer_price_new_usd: 20000,
    dealer_price_used_usd: 16000,
    dealer_price_at: dbToday(),
  })
  expect(dealerVehicleByTitle(title)!.updated_by).not.toBeNull()

  // Cambiar el precio Y corregir la fecha: la fecha corregida manda.
  drawer = drawerOf(page)
  await drawer.getByRole('button', { name: 'Editar', exact: true }).click()
  const modal = await editModal(page)
  await field(modal, 'Precio nuevo (USD)').fill('26000')
  await field(modal, 'Visto el').fill('2026-03-01')
  await field(modal, 'Título *').fill(`${title} (nuevo título)`)
  await modal.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(modal).toBeHidden()
  expect(dealerVehicleByTitle(`${title} (nuevo título)`)).toMatchObject({
    dealer_price_new_usd: 26000,
    dealer_price_used_usd: 16000,
    dealer_price_at: '2026-03-01',
  })
  await expect(drawerOf(page).getByTestId('dealer-price-at')).toHaveText(
    'al 01/03/2026',
  )

  // La cotización que nombra la ficha no se movió: ni el título ni el precio.
  expect(quoteTitleAndAuction(pair.id20)).toEqual(before)
  expect(quoteTitleAndAuction(pair.id40).title).toBe(before.title)
})

// ── archivar ─────────────────────────────────────────────────────────────────────────────────────────────────

test('archivar la saca de «Activas» y la pone en «Archivadas»; desarchivar la devuelve', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} archivar`
  const id = seedDealerVehicle({ title, priceNewUsd: 15000 })

  await page.goto(LIST)
  await expect(cardOf(page, title)).toHaveCount(1)

  let drawer = await openDrawer(page, id)
  await drawer.getByRole('button', { name: 'Archivar', exact: true }).click()
  await expect(toast(page, 'Ficha archivada')).toBeVisible()
  expect(dealerVehicleByTitle(title)!.is_active).toBe(false)
  // Archivada, no se ofrece para cotizar.
  await expect(drawer).toContainText('está archivada')
  await expect(drawer.getByRole('link', { name: 'Cotizar' })).toHaveCount(0)

  // «Activas» ya no la trae…
  await page.goto(`${LIST}&estado=active`)
  await expect(page.getByText('Todavía no hay fichas dealer')).toBeVisible()
  // …«Archivadas» sí, con su marca.
  await page.goto(`${LIST}&estado=archived`)
  await expect(cardOf(page, title)).toContainText('Archivada')
  await page.goto(`${LIST}&estado=all`)
  await expect(cardOf(page, title)).toHaveCount(1)

  drawer = await openDrawer(page, id)
  await drawer.getByRole('button', { name: 'Desarchivar', exact: true }).click()
  await expect(toast(page, 'Ficha desarchivada')).toBeVisible()
  expect(dealerVehicleByTitle(title)!.is_active).toBe(true)
  await page.goto(`${LIST}&estado=active`)
  await expect(cardOf(page, title)).toHaveCount(1)
})

// ── borrar ───────────────────────────────────────────────────────────────────────────────────────────────────

test('borrar sin cotizaciones la borra y limpia el objeto de Storage sólo cuando nadie más lo referencia', async ({
  page,
}) => {
  const titleA = `${DEALER_VEHICLE_PREFIX} borrar A`
  const titleB = `${DEALER_VEHICLE_PREFIX} borrar B`

  // A se crea por la pantalla, con una foto de verdad.
  await page.goto(LIST)
  const modal = await openNewModal(page)
  await field(modal, 'Título *').fill(titleA)
  await modal
    .getByTestId('dealer-photo-input')
    .setInputFiles([photo('compartida.png', 20, 160, 60)])
  await modal.getByRole('button', { name: 'Crear ficha' }).click()
  await expect(toast(page, 'Ficha creada')).toBeVisible()
  const a = dealerVehicleByTitle(titleA)!
  const [shared] = dealerImageUrls(a.id)
  expect(dealerStorageObjectCount()).toBe(1)

  // B comparte el MISMO objeto (se nombran por hash de contenido).
  const bId = seedDealerVehicle({ title: titleB })
  seedDealerImage(bId, shared!)

  // Borrar A: el objeto se queda, B lo usa.
  let drawer = await openDrawer(page, a.id)
  await drawer.getByRole('button', { name: 'Borrar', exact: true }).click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).last().click()
  await expect(toast(page, 'Ficha borrada')).toBeVisible()
  expect(dealerVehicleByTitle(titleA)).toBeNull()
  expect(dealerStorageObjectCount()).toBe(1)
  await expect(cardOf(page, titleA)).toHaveCount(0)

  // Borrar B: ya nadie lo referencia, el objeto se va.
  drawer = await openDrawer(page, bId)
  await drawer.getByRole('button', { name: 'Borrar', exact: true }).click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).last().click()
  await expect(toast(page, 'Ficha borrada')).toBeVisible()
  expect(dealerVehicleByTitle(titleB)).toBeNull()
  await expect.poll(() => dealerStorageObjectCount()).toBe(0)

  // Borrada con el drawer abierto no es «una ficha que no existe»: sin aviso.
  await expect(page.getByTestId('dealer-missing-notice')).toHaveCount(0)
  await expect(drawerOf(page)).toHaveCount(0)
})

test('borrar con cotizaciones da el mensaje que cuenta cuántas y propone archivar, y la ficha sigue', async ({
  page,
}, testInfo) => {
  const title = `${DEALER_VEHICLE_PREFIX} bloqueada`
  const id = seedDealerVehicle({ title, priceNewUsd: 30000 })
  const pair = seedDealerPair({
    title: `${DEALER_PAIR_PREFIX} de ${title}`,
    createdAt: '2031-07-10T12:00:00Z',
    total20: 10000,
    total40: 18000,
  })
  linkDealerVehicleToPair(pair.pairId, id)

  const drawer = await openDrawer(page, id)
  await drawer.getByRole('button', { name: 'Borrar', exact: true }).click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).last().click()

  const blocked = page.getByTestId('dealer-delete-blocked')
  await expect(blocked).toContainText('2 cotizaciones usan')
  await expect(blocked).toContainText('Archivala')
  await page.screenshot({
    path: `${SHOTS}/${testInfo.project.name}-borrado-bloqueado.png`,
  })

  // La ficha sigue: en la base, en el drawer y en la lista.
  expect(dealerVehicleByTitle(title)).not.toBeNull()
  await expect(drawer).toContainText(title)
  await page.goto(LIST)
  await expect(cardOf(page, title)).toHaveCount(1)
})

// ── paginación ───────────────────────────────────────────────────────────────────────────────────────────────

test('«Cargar más» pagina por cursor hasta 120 sin repetir ni saltar, y después dice «afiná la búsqueda»', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000)
  const prefix = `${DEALER_VEHICLE_PREFIX} cursor`
  seedDealerVehicles({ prefix, count: 130, firstAt: '2033-01-01T00:00:00Z' })
  const rest = watchRest(page)

  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(12)
  await expect(page.getByTestId('dealer-refine-search')).toHaveCount(0)

  // Cada «Cargar más» suma 12, hasta 120.
  for (let n = 24; n <= 120; n += 12) {
    await page.getByRole('button', { name: 'Cargar más' }).click()
    await expect(cards(page)).toHaveCount(n)
  }
  await expect(page.getByRole('button', { name: 'Cargar más' })).toHaveCount(0)
  await expect(page.getByTestId('dealer-refine-search')).toContainText(
    'afiná la búsqueda',
  )
  await page.screenshot({
    path: `${SHOTS}/${testInfo.project.name}-tope-120.png`,
  })

  // Ni repetidas ni saltadas: son la 001 a la 120, en orden; la 121 no se dibuja.
  const titles = await cards(page)
    .locator('p.truncate.font-semibold')
    .allTextContents()
  expect(titles).toEqual(
    Array.from(
      { length: 120 },
      (_, i) => `${prefix} ${String(i + 1).padStart(3, '0')}`,
    ),
  )

  // Un pedido por página: 1 + 9 «Cargar más», todos de la RPC, ninguna lectura de las tablas.
  expect(rest.dealer().map((c) => c.status)).toEqual(Array(10).fill(200))
  expect(rest.rpc()).toHaveLength(10)

  // Y con otro término, la 121 aparece: está en la base, sólo no se dibuja bajo el tope.
  await searchBox(page).fill(`${prefix} 125`)
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText(`${prefix} 125`)
})

// ── filtro por tipo ──────────────────────────────────────────────────────────────────────────────────────────

test('el filtro de tipo se resuelve en el servidor: pagina sólo ese tipo, cambiar de tipo reinicia el cursor y se suma a estado y búsqueda', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000)
  const P = `${DEALER_VEHICLE_PREFIX} tipo`
  // 60 autos NUEVOS: ocupan las cinco primeras páginas de la lista sin filtro. Los 15 motos son más viejos: un filtro hecho en el
  // navegador sobre la primera página no vería ni uno (justo el fallo que escondería fichas sin avisar).
  seedDealerVehicles({
    prefix: `${P} auto`,
    count: 60,
    firstAt: '2033-01-01T00:00:00Z',
    types: ['auto'],
  })
  seedDealerVehicles({
    prefix: `${P} moto`,
    count: 15,
    firstAt: '2032-06-01T00:00:00Z',
    types: ['moto'],
  })
  seedDealerVehicle({
    title: `${P} hibrido`,
    type: 'hybrid',
    createdAt: '2032-05-01T00:00:00Z',
  })
  seedDealerVehicle({
    title: `${P} moto archivada`,
    type: 'moto',
    active: false,
    createdAt: '2032-04-01T00:00:00Z',
  })
  const rest = watchRest(page)
  const lastBody = (): string => rest.rpc().at(-1)?.body ?? ''

  // Sin filtro: la primera página son autos, y la RPC no manda p_type (el código nuevo tolera una base sin la migración).
  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(12)
  expect((await titlesOf(page)).every((t) => t.includes(`${P} auto`))).toBe(
    true,
  )
  expect(lastBody()).not.toContain('p_type')

  // Elegir «Moto» desde el panel: la URL lo lleva, la RPC lo recibe y la lista es SÓLO de motos (los 12 primeros de 15).
  await pickType(page, 'Moto', isMobile)
  await expect(page).toHaveURL(/tipo=moto/)
  await expect
    .poll(async () => (await titlesOf(page)).join('|'))
    .toBe(
      Array.from(
        { length: 12 },
        (_, i) => `${P} moto ${String(i + 1).padStart(3, '0')}`,
      ).join('|'),
    )
  expect(lastBody()).toContain('"p_type":"moto"')
  await expect(page.getByText('12 fichas a la vista · hay más')).toBeVisible()

  // «Cargar más» respeta el filtro y manda el cursor: las 3 que faltan, y se acabó (sin ningún auto).
  await page.getByRole('button', { name: 'Cargar más' }).click()
  await expect(cards(page)).toHaveCount(15)
  await expect(page.getByRole('button', { name: 'Cargar más' })).toHaveCount(0)
  expect(lastBody()).toContain('"p_type":"moto"')
  expect(lastBody()).toContain('p_after_created_at')
  expect((await titlesOf(page)).every((t) => t.includes(`${P} moto`))).toBe(
    true,
  )
  await expect(page.getByText('15 fichas a la vista')).toBeVisible()

  // Cambiar de tipo reinicia el cursor: Híbrido trae su única ficha (nada de las 15 de antes) y el pedido no lleva cursor.
  await pickType(page, 'Híbrido / Eléctrico', isMobile)
  await expect(page).toHaveURL(/tipo=hybrid/)
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText(`${P} hibrido`)
  expect(lastBody()).toContain('"p_type":"hybrid"')
  expect(lastBody()).not.toContain('p_after_created_at')

  // Y volver a «Moto» es la primera página otra vez (12, no los 15 que había cargados).
  await pickType(page, 'Moto', isMobile)
  await expect(cards(page)).toHaveCount(12)
  expect(lastBody()).not.toContain('p_after_created_at')

  // Con estado: «Todas» suma la archivada (16 = 15 + 1), «Archivadas» deja sólo esa.
  await page.goto(`${LIST}&tipo=moto&estado=all`)
  await expect(cards(page)).toHaveCount(12)
  await page.getByRole('button', { name: 'Cargar más' }).click()
  await expect(cards(page)).toHaveCount(16)
  await expect(cardOf(page, `${P} moto archivada`)).toHaveCount(1)
  await page.goto(`${LIST}&tipo=moto&estado=archived`)
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText(`${P} moto archivada`)

  // Con búsqueda: el término y el tipo se suman.
  await page.goto(`${LIST}&tipo=moto&q=${encodeURIComponent(`${P} moto 007`)}`)
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText(`${P} moto 007`)
  await page.goto(
    `${LIST}&tipo=hybrid&q=${encodeURIComponent(`${P} moto 007`)}`,
  )
  await expect(page.getByText('Sin resultados')).toBeVisible()
})

test('un tipo sin fichas dice que hay filtros puestos y ofrece quitarlos; un tipo o un filtro inventado en la URL se ignora', async ({
  page,
}) => {
  seedDealerVehicle({ title: `${DEALER_VEHICLE_PREFIX} sólo auto` })
  const rest = watchRest(page)

  await page.goto(`${LIST}&tipo=hybrid`)
  // No es «Todavía no hay fichas dealer» (las hay) ni «Sin resultados» (no hay búsqueda): son los filtros.
  await expect(page.getByText('Ninguna ficha con esos filtros')).toBeVisible()
  await expect(
    page.getByText('Ninguna ficha activa coincide con los filtros puestos.'),
  ).toBeVisible()
  await expect(page.getByText('Todavía no hay fichas dealer')).toHaveCount(0)
  await expect(page.getByText('Sin resultados')).toHaveCount(0)
  await expect(cards(page)).toHaveCount(0)

  await page
    .getByRole('button', { name: 'Quitar filtros', exact: true })
    .click()
  await expect(page).not.toHaveURL(/tipo=/)
  await expect(cardOf(page, 'sólo auto')).toHaveCount(1)

  // Un `?tipo=` que no es uno de los cuatro no llega a la RPC: la lista es la de siempre. Lo mismo un año que no es un
  // número, una marca que ninguna ficha tiene y una condición de precio inventada: se descartan antes de la RPC.
  await page.goto(
    `${LIST}&tipo=camion&anio_min=abc&millas_max=-5&marca=NoExiste&con_precio=nuevo`,
  )
  await expect(cardOf(page, 'sólo auto')).toHaveCount(1)
  const body = rest.rpc().at(-1)?.body ?? ''
  expect(body).not.toContain('p_type')
  for (const p of FILTER_RPC_PARAMS) {
    expect(body, p).not.toContain(p)
  }
})

test('el tipo se recuerda como los demás filtros: al volver a la pestaña sin query se restaura, y un enlace con filtros gana', async ({
  page,
}) => {
  seedDealerVehicle({
    title: `${DEALER_VEHICLE_PREFIX} recuerdo moto`,
    type: 'moto',
  })
  seedDealerVehicle({ title: `${DEALER_VEHICLE_PREFIX} recuerdo auto` })

  await page.goto(`${LIST}&tipo=moto`)
  await expect(cards(page)).toHaveCount(1)
  // Salir por otra pantalla y volver por el enlace del menú (sin query).
  await page.goto('/')
  await page.goto(LIST)
  await expect(page).toHaveURL(/tipo=moto/)
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText('recuerdo moto')

  // Un enlace con otro filtro propio gana sobre la memoria.
  await page.goto(`${LIST}&estado=all`)
  await expect(page).not.toHaveURL(/tipo=/)
  await expect(cards(page)).toHaveCount(2)
})

// ── filtros de ficha (D6) ────────────────────────────────────────────────────────────────────────────────────

test('filtrar por marca encuentra una ficha que no está en la primera página sin filtro: el filtro va en el servidor', async ({
  page,
  isMobile,
}) => {
  const P = `${DEALER_VEHICLE_PREFIX} marca`
  // 20 fichas NUEVAS ocupan la primera página sin filtro; la de la marca rara es más vieja que todas.
  seedDealerVehicles({
    prefix: `${P} común`,
    count: 20,
    firstAt: '2033-01-01T00:00:00Z',
  })
  seedDealerVehicle({
    title: `${P} rara`,
    brand: 'E2E Marca Rara',
    model: 'E2E Único',
    year: 2018,
    createdAt: '2020-01-01T00:00:00Z',
  })
  const rest = watchRest(page)

  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(12)
  await expect(cardOf(page, `${P} rara`)).toHaveCount(0)
  // Sin filtros el pedido es el de siempre: ningún parámetro de los filtros de ficha (el drawer del cotizador pide igual).
  const body = rest.rpc().at(-1)?.body ?? ''
  for (const p of FILTER_RPC_PARAMS) {
    expect(body, p).not.toContain(p)
  }

  const panel = await openFilters(page, isMobile)
  await openGroup(panel, 'Marca y modelo')
  await panel.getByRole('checkbox', { name: 'E2E Marca Rara' }).click()
  await expect(page).toHaveURL(/marca=E2E(\+|%20)Marca(\+|%20)Rara/)
  await closeFilters(page, isMobile)

  await expect(cards(page)).toHaveCount(1)
  await expect(cardOf(page, `${P} rara`)).toHaveCount(1)
  expect(rest.rpc().at(-1)?.body).toContain('"p_brands":["E2E Marca Rara"]')
  await expect(page.getByText('1 ficha a la vista')).toBeVisible()
})

test('marca y rango de año desde el panel se suman en el servidor', async ({
  page,
  isMobile,
}) => {
  const P = `${DEALER_VEHICLE_PREFIX} año`
  for (const year of [2015, 2018, 2021]) {
    seedDealerVehicle({
      title: `${P} ${year}`,
      brand: 'E2E Marca Año',
      year,
    })
  }
  seedDealerVehicle({ title: `${P} otra 2018`, brand: 'E2E Otra', year: 2018 })
  const rest = watchRest(page)

  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(4)
  const panel = await openFilters(page, isMobile)
  await openGroup(panel, 'Marca y modelo')
  await panel.getByRole('checkbox', { name: 'E2E Marca Año' }).click()
  await expect(page).toHaveURL(/marca=E2E/)
  await openGroup(panel, 'Año y millas')
  await commitRange(page, panel, 'Año — mínimo', '2016', /anio_min=2016/)
  await commitRange(page, panel, 'Año — máximo', '2020', /anio_max=2020/)
  await closeFilters(page, isMobile)

  await expect(cards(page)).toHaveCount(1)
  await expect(cardOf(page, `${P} 2018`)).toHaveCount(1)
  const last = rest.rpc().at(-1)?.body ?? ''
  expect(last).toContain('"p_brands":["E2E Marca Año"]')
  expect(last).toContain('"p_year_min":2016')
  expect(last).toContain('"p_year_max":2020')

  // Un rango escrito al revés en la URL se da vuelta: es el mismo filtro.
  await page.goto(
    `${LIST}&marca=E2E+Marca+A%C3%B1o&anio_min=2020&anio_max=2016`,
  )
  await expect(cards(page)).toHaveCount(1)
  await expect(cardOf(page, `${P} 2018`)).toHaveCount(1)
})

test('el vacío con filtros dice que hay filtros puestos, y «Quitar filtros» los limpia todos menos el estado y la búsqueda', async ({
  page,
}) => {
  const P = `${DEALER_VEHICLE_PREFIX} vacío`
  seedDealerVehicle({
    title: `${P} sola`,
    brand: 'E2E Sola',
    color: 'E2E Rojo',
  })
  seedDealerVehicle({
    title: `${P} otra`,
    brand: 'E2E Otra',
    color: 'E2E Azul',
  })

  await page.goto(
    `${LIST}&estado=all&tipo=auto&marca=E2E+Sola&color=E2E+Azul&precio_max=5000`,
  )
  await expect(page.getByText('Ninguna ficha con esos filtros')).toBeVisible()
  await expect(
    page.getByText(
      'Ninguna ficha, activa o archivada, coincide con los filtros puestos.',
    ),
  ).toBeVisible()
  await expect(page.getByText('Todavía no hay fichas dealer')).toHaveCount(0)
  await expect(cards(page)).toHaveCount(0)

  // Un solo botón para todos: no uno por filtro.
  await expect(
    page.getByRole('button', { name: 'Quitar filtros', exact: true }),
  ).toHaveCount(1)
  await page
    .getByRole('button', { name: 'Quitar filtros', exact: true })
    .click()
  await expect(page).toHaveURL(/estado=all/)
  await expect(page).not.toHaveURL(/tipo=|marca=|color=|precio_max=/)
  await expect(cards(page)).toHaveCount(2)

  // Con búsqueda: «Sin resultados» lo dice, y quitar los filtros deja el término.
  await page.goto(`${LIST}&q=${encodeURIComponent(`${P} sola`)}&color=E2E+Azul`)
  await expect(page.getByText('Sin resultados')).toBeVisible()
  await expect(page.getByText(/con los filtros puestos/)).toBeVisible()
  await page
    .getByRole('button', { name: 'Quitar filtros', exact: true })
    .click()
  await expect(page).not.toHaveURL(/color=/)
  await expect(page).toHaveURL(/q=/)
  await expect(cards(page)).toHaveCount(1)
  await expect(cardOf(page, `${P} sola`)).toHaveCount(1)
})

test('los filtros viven en la URL: recargar los conserva (panel, chips y pedido), una ubicación con coma anda, y abrir una ficha no vuelve a pedir la lista', async ({
  page,
  isMobile,
}) => {
  const P = `${DEALER_VEHICLE_PREFIX} recarga`
  seedDealerVehicle({
    title: `${P} houston poca`,
    dealerLocation: 'E2E Houston, TX',
    mileage: 10000,
  })
  seedDealerVehicle({
    title: `${P} houston mucha`,
    dealerLocation: 'E2E Houston, TX',
    mileage: 90000,
  })
  seedDealerVehicle({
    title: `${P} miami`,
    dealerLocation: 'E2E Miami, FL',
    mileage: 5000,
  })
  const rest = watchRest(page)

  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(3)
  const panel = await openFilters(page, isMobile)
  await openGroup(panel, 'Dealer')
  await panel.getByRole('checkbox', { name: 'E2E Houston, TX' }).click()
  await expect(page).toHaveURL(/ubicacion=/)
  await openGroup(panel, 'Año y millas')
  await commitRange(page, panel, 'Millas — máximo', '50000', /millas_max=50000/)
  await closeFilters(page, isMobile)
  await expect(cards(page)).toHaveCount(1)
  await expect(cardOf(page, `${P} houston poca`)).toHaveCount(1)

  await page.reload()
  await expect(cards(page)).toHaveCount(1)
  await expect(cardOf(page, `${P} houston poca`)).toHaveCount(1)
  // La coma viaja codificada y vuelve entera: el chip y el pedido dicen «E2E Houston, TX».
  await expect(
    page.getByRole('button', { name: 'Quitar filtro E2E Houston, TX' }),
  ).toBeVisible()
  const body = rest.rpc().at(-1)?.body ?? ''
  expect(body).toContain('"p_locations":["E2E Houston, TX"]')
  expect(body).toContain('"p_mileage_max":50000')
  const reopened = await openFilters(page, isMobile)
  await expect(
    reopened.getByRole('checkbox', { name: 'E2E Houston, TX' }),
  ).toBeChecked()
  await closeFilters(page, isMobile)

  // Abrir la ficha (`?dvid=`, la página se vuelve a dibujar en el servidor) no vuelve a pedir la lista con los mismos filtros.
  const before = rest.rpc().length
  await cardOf(page, `${P} houston poca`).click()
  await expect(page).toHaveURL(/dvid=/)
  await expect(drawerOf(page)).toBeVisible()
  await page.waitForTimeout(800)
  expect(rest.rpc().length).toBe(before)
})

test('la lista pide una sola vez a Supabase y la respuesta de 12 fichas pesa menos de 30 KB', async ({
  page,
}) => {
  const rest = watchRest(page)
  for (let i = 1; i <= 14; i++) {
    const id = seedDealerVehicle({
      title: `${DEALER_VEHICLE_PREFIX} peso ${String(i).padStart(2, '0')}`,
      brand: 'Toyota',
      model: 'RAV4 Hybrid XLE Premium',
      year: 2024,
      type: 'hybrid',
      priceNewUsd: 31500,
      dealerName: 'Miami Motors Group',
      createdAt: `2033-02-${String(i).padStart(2, '0')}T12:00:00Z`,
    })
    seedDealerImage(
      id,
      `${URL_API}/storage/v1/object/public/dealer/${'ab'.repeat(32)}${i}.webp`,
    )
  }

  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(12)
  await page.waitForLoadState('networkidle')

  expect(rest.dealer()).toHaveLength(1)
  expect(rest.rpc()).toHaveLength(1)
  expect(rest.rpc()[0]!.bytes).toBeLessThan(30 * 1024)
})

// ── búsqueda ─────────────────────────────────────────────────────────────────────────────────────────────────

test('la búsqueda encuentra por VIN parcial y por marca sin distinguir acentos; con 2 letras da la ayuda y no consulta', async ({
  page,
}) => {
  seedDealerVehicle({
    title: `${DEALER_VEHICLE_PREFIX} rav`,
    brand: 'Toyota',
    vin: 'JTMEB3FV6ND012345',
  })
  seedDealerVehicle({
    title: `${DEALER_VEHICLE_PREFIX} cit`,
    brand: 'Citroën',
    model: 'C4',
  })
  seedDealerVehicle({ title: `${DEALER_VEHICLE_PREFIX} otra`, brand: 'Ford' })
  const rest = watchRest(page)

  await page.goto(LIST)
  await expect(cards(page)).toHaveCount(3)

  // VIN parcial.
  await searchBox(page).fill('meb3fv')
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText('rav')

  // Marca, sin acento y con acento.
  await searchBox(page).fill('citroen')
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText('cit')
  await searchBox(page).fill('CITROËN')
  await expect(cards(page)).toHaveCount(1)

  // Sin coincidencias: un mensaje distinto al de «no hay fichas».
  await searchBox(page).fill('zzzzzz')
  await expect(page.getByText('Sin resultados')).toBeVisible()
  await expect(
    page.getByText(/Ninguna ficha dealer coincide con «zzzzzz»/),
  ).toBeVisible()
  await expect(page.getByText('Todavía no hay fichas dealer')).toHaveCount(0)

  // 2 letras: la ayuda, y ningún pedido nuevo a la base.
  await page.waitForLoadState('networkidle')
  const antes = rest.rpc().length
  await searchBox(page).fill('ci')
  await expect(page.getByText('Escribí al menos 3 letras')).toBeVisible()
  await expect(cards(page)).toHaveCount(0)
  await page.waitForTimeout(800)
  expect(rest.rpc().length).toBe(antes)
})

// ── estados: vacío, error, foto que falla ───────────────────────────────────────────────────────────────────

test('lista vacía: sin fichas y sin resultados de una búsqueda dicen cosas distintas', async ({
  page,
}) => {
  await page.goto(LIST)
  await expect(page.getByText('Todavía no hay fichas dealer')).toBeVisible()
  // El dueño puede crear la primera desde el propio mensaje.
  await expect(page.getByRole('button', { name: 'Nueva ficha' })).toBeVisible()

  await page.goto(`${LIST}&estado=archived`)
  await expect(page.getByText('No hay fichas archivadas')).toBeVisible()

  seedDealerVehicle({ title: `${DEALER_VEHICLE_PREFIX} sola` })
  await page.goto(`${LIST}&q=nadie`)
  await expect(page.getByText('Sin resultados')).toBeVisible()
  await expect(page.getByText('Todavía no hay fichas dealer')).toHaveCount(0)
})

test('error de carga: avisa y «Reintentar» lo vuelve a pedir', async ({
  page,
}) => {
  seedDealerVehicle({ title: `${DEALER_VEHICLE_PREFIX} reintento` })
  await page.route('**/rest/v1/rpc/search_dealer_vehicles', (route) =>
    route.fulfill({ status: 500, body: '{"message":"boom"}' }),
  )

  await page.goto(LIST)
  await expect(page.getByTestId('dealer-list-error')).toContainText(
    'No se pudieron cargar las fichas dealer',
  )
  await expect(cards(page)).toHaveCount(0)
  await expect(page.getByText('Todavía no hay fichas dealer')).toHaveCount(0)

  await page.unroute('**/rest/v1/rpc/search_dealer_vehicles')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByTestId('dealer-list-error')).toHaveCount(0)
})

test('una foto que falla a mitad de camino no deja la ficha ni objetos huérfanos', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} foto rota`
  await page.goto(LIST)
  const modal = await openNewModal(page)
  await field(modal, 'Título *').fill(title)
  await field(modal, 'Precio nuevo (USD)').fill('12000')
  await modal
    .getByTestId('dealer-photo-input')
    .setInputFiles([photo('uno.png', 90, 90, 10), photo('dos.png', 10, 90, 90)])

  // La primera foto sube; la segunda se corta.
  let uploads = 0
  await page.route('**/storage/v1/object/dealer/**', (route) => {
    uploads += 1
    return uploads === 1 ? route.continue() : route.abort('failed')
  })
  await modal.getByRole('button', { name: 'Crear ficha' }).click()

  await expect(toast(page, /No se pudo subir la foto 2/)).toBeVisible()
  await expect(toast(page, /No se guardó nada/)).toBeVisible()
  // El modal sigue abierto, con las dos fotos, para reintentar.
  await expect(modal).toBeVisible()
  await expect(modal.getByTestId('dealer-photo-thumb')).toHaveCount(2)
  // Ni ficha, ni foto asentada, ni el objeto de la primera.
  expect(dealerVehicleByTitle(title)).toBeNull()
  await expect.poll(() => dealerStorageObjectCount()).toBe(0)

  // Reintentar con la red de vuelta guarda la ficha completa (los avisos tapan el botón: se esperan).
  await page.unroute('**/storage/v1/object/dealer/**')
  await page.mouse.move(2, 2) // el puntero sobre un aviso lo mantiene abierto
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, {
    timeout: 20_000,
  })
  await modal.getByRole('button', { name: 'Crear ficha' }).click()
  await expect(toast(page, 'Ficha creada')).toBeVisible()
  const row = dealerVehicleByTitle(title)!
  expect(dealerImageUrls(row.id)).toHaveLength(2)
  expect(dealerStorageObjectCount()).toBe(2)
  expect(dealerStorageReferencedCount()).toBe(2)
})

test('editar con una foto que falla no toca la ficha ni sus fotos', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} edicion foto`
  const id = seedDealerVehicle({ title, priceNewUsd: 5000 })
  const drawer = await openDrawer(page, id)
  await drawer.getByRole('button', { name: 'Editar', exact: true }).click()
  const modal = await editModal(page)
  await field(modal, 'Título *').fill(`${title} cambiado`)
  await modal
    .getByTestId('dealer-photo-input')
    .setInputFiles([photo('tres.png', 160, 10, 10)])

  await page.route('**/storage/v1/object/dealer/**', (route) =>
    route.abort('failed'),
  )
  await modal.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(toast(page, /No se pudo subir la foto 1/)).toBeVisible()

  expect(dealerVehicleByTitle(title)).not.toBeNull()
  expect(dealerVehicleByTitle(`${title} cambiado`)).toBeNull()
  expect(dealerImageUrls(id)).toHaveLength(0)
  expect(dealerStorageObjectCount()).toBe(0)
})

// ── cotizar ──────────────────────────────────────────────────────────────────────────────────────────────────

test('«Cotizar» abre el cotizador dealer con la ficha, el título, el precio y el tipo en la URL', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} cotizar`
  const id = seedDealerVehicle({
    title,
    type: 'moto',
    priceNewUsd: 9800,
    priceAt: '2026-10-20',
  })
  const drawer = await openDrawer(page, id)
  await drawer.getByRole('link', { name: 'Cotizar' }).click()
  await page.waitForURL(/\/cotizaciones\/nuevo/)

  const url = new URL(page.url())
  expect(url.searchParams.get('source')).toBe('dealer')
  expect(url.searchParams.get('dealer_vehicle_id')).toBe(id)
  expect(url.searchParams.get('title')).toBe(title)
  expect(url.searchParams.get('dealer_price')).toBe('9800')
  // Un solo precio: entra sin preguntar, con su condición.
  expect(url.searchParams.get('dealer_price_condition')).toBe('new')
  expect(url.searchParams.get('vehicle_type')).toBe('moto')
  // Vuelve a donde salió.
  expect(url.searchParams.get('returnTo')).toContain(`dvid=${id}`)
})

test('«Cotizar» de una ficha con los dos precios ofrece uno por condición, y el usado lleva el precio usado', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} cotizar dos precios`
  const id = seedDealerVehicle({
    title,
    priceNewUsd: 45000,
    priceUsedUsd: 38000,
  })
  const drawer = await openDrawer(page, id)
  await expect(
    drawer.getByRole('link', { name: 'Cotizar a precio nuevo' }),
  ).toBeVisible()
  await expect(
    drawer.getByRole('link', { name: 'Cotizar', exact: true }),
  ).toHaveCount(0)
  await drawer.getByRole('link', { name: 'Cotizar a precio usado' }).click()
  await page.waitForURL(/\/cotizaciones\/nuevo/)

  const url = new URL(page.url())
  expect(url.searchParams.get('dealer_vehicle_id')).toBe(id)
  expect(url.searchParams.get('dealer_price')).toBe('38000')
  expect(url.searchParams.get('dealer_price_condition')).toBe('used')
})

test('una ficha sin precio «Cotiza» sin precio ni condición', async ({
  page,
}) => {
  const id = seedDealerVehicle({ title: `${DEALER_VEHICLE_PREFIX} sin precio` })
  const drawer = await openDrawer(page, id)
  await expect(drawer).toContainText('Sin precio sugerido')
  await drawer.getByRole('link', { name: 'Cotizar', exact: true }).click()
  await page.waitForURL(/\/cotizaciones\/nuevo/)
  const url = new URL(page.url())
  expect(url.searchParams.has('dealer_price')).toBe(false)
  expect(url.searchParams.has('dealer_price_condition')).toBe(false)
})

// ── roles ────────────────────────────────────────────────────────────────────────────────────────────────────

test('dueño: ve «+», Editar, Archivar y Borrar', async ({ page }, testInfo) => {
  const id = seedDealerVehicle({
    title: `${DEALER_VEHICLE_PREFIX} rol dueno`,
    brand: 'Mazda',
    model: 'CX-5',
    year: 2022,
    priceNewUsd: 21000,
    dealerName: 'Orlando Auto',
  })
  await page.goto(LIST)
  await expect(
    page.getByRole('button', { name: 'Nuevo vehículo' }),
  ).toBeVisible()
  await page.screenshot({
    path: `${SHOTS}/${testInfo.project.name}-lista-dueno.png`,
  })

  const drawer = await openDrawer(page, id)
  for (const name of ['Editar', 'Archivar', 'Borrar']) {
    await expect(
      drawer.getByRole('button', { name, exact: true }),
    ).toBeVisible()
  }
  await expect(drawer.getByRole('link', { name: 'Cotizar' })).toBeVisible()
  await page.screenshot({
    path: `${SHOTS}/${testInfo.project.name}-drawer-dueno.png`,
  })
  await noHorizontalScroll(page)
})

test.describe('un asesor', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('ve la lista y el drawer, pero ninguno de los cuatro controles', async ({
    page,
  }, testInfo) => {
    const title = `${DEALER_VEHICLE_PREFIX} rol asesor`
    const id = seedDealerVehicle({
      title,
      brand: 'Mazda',
      priceNewUsd: 21000,
      priceAt: '2026-10-20',
    })
    await loginAs(page, 'asesor1@importadora.bo')

    await page.goto(LIST)
    await expect(cardOf(page, title)).toHaveCount(1)
    await expect(
      page.getByRole('button', { name: 'Nuevo vehículo' }),
    ).toHaveCount(0)
    await page.screenshot({
      path: `${SHOTS}/${testInfo.project.name}-lista-asesor.png`,
    })

    // Ni siquiera con `?nuevo=1` en la URL se abre el alta.
    await page.goto(`${LIST}&nuevo=1`)
    await expect(cardOf(page, title)).toHaveCount(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const drawer = await openDrawer(page, id)
    await expect(drawer).toContainText(title)
    await expect(drawer).toContainText('al 20/10/2026')
    for (const name of ['Editar', 'Archivar', 'Desarchivar', 'Borrar']) {
      await expect(drawer.getByRole('button', { name })).toHaveCount(0)
    }
    await drawer.getByTitle('Fotos', { exact: true }).click()
    await expect(
      drawer.getByRole('button', { name: 'Gestionar fotos' }),
    ).toHaveCount(0)
    await page.screenshot({
      path: `${SHOTS}/${testInfo.project.name}-drawer-asesor.png`,
    })
    // «Cotizar» sí: elige y cotiza con lo que cargó el dueño.
    await drawer.getByTitle('Resumen', { exact: true }).click()
    await expect(drawer.getByRole('link', { name: 'Cotizar' })).toBeVisible()
    await noHorizontalScroll(page)
  })
})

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
  const calls: { url: string; bytes: number; status: number }[] = []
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
    calls.push({ url: res.url(), bytes, status: res.status() })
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

test('crear una ficha con dos fotos: sale primera en la lista y ?dvid= la reabre al recargar', async ({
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
  await field(modal, 'Precio del dealer (USD)').fill('9800')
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

  // Lo que guardó la base: la ficha, su tipo, la fecha de hoy y las dos fotos asentadas.
  const row = dealerVehicleByTitle(title)
  expect(row).not.toBeNull()
  expect(row!.vehicle_type).toBe('moto')
  expect(row!.dealer_price_usd).toBe(9800)
  expect(row!.dealer_price_at).toBe(dbToday())
  const urls = dealerImageUrls(row!.id)
  expect(urls).toHaveLength(2)
  expect(dealerStorageObjectCount()).toBe(2)
  expect(dealerStorageReferencedCount()).toBe(2)

  // La tarjeta lleva la portada, el tipo y el precio con su fecha.
  const card = cardOf(page, title)
  await expect(card.locator('img')).toHaveAttribute('src', urls[0]!)
  await expect(card).toContainText('Moto')
  await expect(card).toContainText(/9[.,]800/)
  await expect(card).toContainText(
    new RegExp(`al ${dbToday().split('-').reverse().join('/')}`),
  )

  // `?dvid=` la reabre al recargar, con sus dos fotos.
  await page.goto(`${LIST}&dvid=${row!.id}`)
  const drawer = drawerOf(page)
  await expect(drawer).toContainText(title)
  await drawer.getByTitle('Fotos', { exact: true }).click()
  await expect(drawer.locator('img[alt*="foto"]')).toHaveCount(2)
  await page.screenshot({
    path: `${SHOTS}/${testInfo.project.name}-drawer-fotos.png`,
  })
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

test('editar el precio deja la fecha de hoy; corregir la fecha a mano se respeta; las cotizaciones guardadas no se mueven', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} editar`
  const id = seedDealerVehicle({
    title,
    brand: 'Toyota',
    priceUsd: 20000,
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

  // Cambiar sólo el precio: la fecha pasa a hoy.
  await drawer.getByRole('button', { name: 'Editar', exact: true }).click()
  const modal1 = await editModal(page)
  await field(modal1, 'Precio del dealer (USD)').fill('25000')
  await modal1.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(toast(page, 'Ficha actualizada')).toBeVisible()
  await expect(modal1).toBeHidden()
  expect(dealerVehicleByTitle(title)).toMatchObject({
    dealer_price_usd: 25000,
    dealer_price_at: dbToday(),
  })
  expect(dealerVehicleByTitle(title)!.updated_by).not.toBeNull()

  // Cambiar el precio Y corregir la fecha: la fecha corregida manda.
  drawer = drawerOf(page)
  await drawer.getByRole('button', { name: 'Editar', exact: true }).click()
  const modal = await editModal(page)
  await field(modal, 'Precio del dealer (USD)').fill('26000')
  await field(modal, 'Visto el').fill('2026-03-01')
  await field(modal, 'Título *').fill(`${title} (nuevo título)`)
  await modal.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(modal).toBeHidden()
  expect(dealerVehicleByTitle(`${title} (nuevo título)`)).toMatchObject({
    dealer_price_usd: 26000,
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
  const id = seedDealerVehicle({ title, priceUsd: 15000 })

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
  const id = seedDealerVehicle({ title, priceUsd: 30000 })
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
      priceUsd: 31500,
      dealerName: 'Miami Motors Group',
      createdAt: `2033-02-${String(i).padStart(2, '0')}T12:00:00Z`,
    })
    seedDealerImage(
      id,
      `http://127.0.0.1:54341/storage/v1/object/public/dealer/${'ab'.repeat(32)}${i}.webp`,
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
  await field(modal, 'Precio del dealer (USD)').fill('12000')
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
  const id = seedDealerVehicle({ title, priceUsd: 5000 })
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
    priceUsd: 9800,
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
  expect(url.searchParams.get('vehicle_type')).toBe('moto')
  // Vuelve a donde salió.
  expect(url.searchParams.get('returnTo')).toContain(`dvid=${id}`)
})

// ── roles ────────────────────────────────────────────────────────────────────────────────────────────────────

test('dueño: ve «+», Editar, Archivar y Borrar', async ({ page }, testInfo) => {
  const id = seedDealerVehicle({
    title: `${DEALER_VEHICLE_PREFIX} rol dueno`,
    brand: 'Mazda',
    model: 'CX-5',
    year: 2022,
    priceUsd: 21000,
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
      priceUsd: 21000,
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

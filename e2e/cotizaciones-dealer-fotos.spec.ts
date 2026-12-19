import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerPairs,
  cleanupDealerVehicles,
  DEALER_PAIR_PREFIX,
  DEALER_VEHICLE_PREFIX,
  linkDealerVehicleToPair,
  seedDealerImage,
  seedDealerPair,
  seedDealerPairLead,
  seedDealerVehicle,
  seedLinkedDealerPair,
  seedLinkedDealerSingle,
  type DealerPairFixture,
} from './fixtures/db'
import { findLeaks } from './fixtures/leaks'

/**
 * Las fotos de la ficha del catálogo dealer en las cotizaciones (`docs/DECISIONES.md` › «Compra dealer USA» D4): la portada en la
 * tarjeta y en el drawer de las DOS versiones de una pareja, el placeholder cuando no hay fotos, una ficha archivada
 * que conserva su portada, Compartir (una versión, «Las dos» y `/compartir/[id]`) con TODAS las fotos y **nunca** el
 * dealer, la ubicación, el enlace, el VIN, la nota ni el precio sugerido, y la pestaña Cotizaciones de la ficha con las
 * dos de una pareja juntas.
 *
 * Los datos «que no salen» se siembran con valores reconocibles (`NO-SALE`, un precio que no se parece a ningún total)
 * y se buscan en tres lugares: lo que pinta el modal (texto, tarjetas, fotos), lo que viaja por la red hacia el
 * navegador (cada respuesta de `dealer_vehicles`) y lo que el servidor le pasa al editor (`/compartir/[id]`).
 *
 * Corre en `chromium` (1280 px) y en `movil` (390 px, táctil): lo mismo en los dos, más el ancho de la página.
 * Cada pareja vive en su propia ventana de fechas (marzo de 2033, lejos de lo real).
 */

const SHOTS = 'e2e/.screenshots/cotizaciones-dealer-fotos'
const FROM = '2033-03-01'
const TO = '2033-03-31'
const LIST = `/cotizaciones?fuente=dealer&creado_desde=${FROM}&creado_hasta=${TO}`

const COVER = '/img/hero.jpg?e2e=portada'
const PHOTO_2 = '/img/hero.jpg?e2e=dos'
const PHOTO_3 = '/img/hero.jpg?e2e=tres'
const ARCHIVED_COVER = '/img/hero.jpg?e2e=archivada'

/** Lo que de la ficha NO puede salir en una imagen o un texto que se manda a un cliente. */
const SECRETS = {
  literals: [
    'DEALER-NO-SALE',
    'UBICACION-NO-SALE',
    'no-sale.example.com',
    'VIN-NO-SALE-1HGBH41JXMN',
    'NOTA-NO-SALE',
  ],
  // Los precios nuevo y usado de la ficha (D5): tampoco salen. Se buscan como valor, no como subcadena.
  amounts: [47531, 39871],
}

const TITLE_A = `${DEALER_PAIR_PREFIX} fotos con portada`
const TITLE_B = `${DEALER_PAIR_PREFIX} fotos sin fotos`
const TITLE_C = `${DEALER_PAIR_PREFIX} fotos archivada`
const TITLE_D = `${DEALER_PAIR_PREFIX} fotos sin ficha`
const FICHA_A = `${DEALER_VEHICLE_PREFIX} Corolla con fotos`
const FICHA_B = `${DEALER_VEHICLE_PREFIX} Hilux sin fotos`
const FICHA_C = `${DEALER_VEHICLE_PREFIX} Civic archivada`

let pairA: DealerPairFixture
let pairB: DealerPairFixture
let pairC: DealerPairFixture
let pairD: DealerPairFixture
let fichaA = ''

test.beforeAll(() => {
  cleanupDealerVehicles()
  cleanupDealerPairs()

  // Con portada: tres fotos, la portada (sort_order 0) insertada en MEDIO, para que falle si la elección dependiera
  // del orden en que la base devuelve las filas. Y todos los datos que no salen.
  fichaA = seedDealerVehicle({
    title: FICHA_A,
    brand: 'Toyota',
    model: 'Corolla',
    year: 2019,
    vin: 'VIN-NO-SALE-1HGBH41JXMN',
    priceNewUsd: 47531,
    priceUsedUsd: 39871,
    dealerName: 'DEALER-NO-SALE Motors',
    dealerLocation: 'UBICACION-NO-SALE, FL',
    listingUrl: 'https://no-sale.example.com/anuncio',
    note: 'NOTA-NO-SALE interna',
    mileage: 41000,
  })
  seedDealerImage(fichaA, PHOTO_2, 1)
  seedDealerImage(fichaA, COVER, 0)
  seedDealerImage(fichaA, PHOTO_3, 2)

  const fichaB = seedDealerVehicle({
    title: FICHA_B,
    brand: 'Toyota',
    model: 'Hilux',
    year: 2021,
  })

  const fichaC = seedDealerVehicle({
    title: FICHA_C,
    brand: 'Honda',
    model: 'Civic',
    year: 2018,
    active: false,
    vin: 'VIN-NO-SALE-1HGBH41JXMN',
    priceNewUsd: 47531,
    priceUsedUsd: 39871,
  })
  seedDealerImage(fichaC, ARCHIVED_COVER, 0)
  seedDealerImage(fichaC, PHOTO_2, 1)

  pairA = seedLinkedDealerPair({
    title: TITLE_A,
    createdAt: '2033-03-10T12:00:00Z',
    vehicleId: fichaA,
  })
  pairB = seedLinkedDealerPair({
    title: TITLE_B,
    createdAt: '2033-03-11T12:00:00Z',
    vehicleId: fichaB,
  })
  pairC = seedLinkedDealerPair({
    title: TITLE_C,
    createdAt: '2033-03-12T12:00:00Z',
    vehicleId: fichaC,
  })
  // Una dealer de las de siempre: sin ficha.
  pairD = seedDealerPair({
    title: TITLE_D,
    createdAt: '2033-03-13T12:00:00Z',
    total20: 109600,
    total40: 63460,
  })
})
test.afterAll(() => {
  cleanupDealerVehicles()
  cleanupDealerPairs()
})

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

function cardOf(page: Page, title: string, container: 20 | 40): Locator {
  return page
    .getByRole('button')
    .filter({ hasText: title })
    .filter({
      has: page.locator('span.badge', {
        hasText: new RegExp(`^${container} pies$`),
      }),
    })
}

/** El `<img>` de identidad de la tarjeta (el de 64×48 junto al título). */
function cardImage(card: Locator): Locator {
  return card.locator('img.h-12.w-16')
}

async function openList(page: Page): Promise<void> {
  await page.goto(LIST)
  await expect(cardOf(page, TITLE_A, 20)).toBeVisible()
}

/** El drawer de una cotización, abierto por URL (`?quote=`), que es como lo abre la tarjeta. */
async function openDrawer(page: Page, quoteId: string): Promise<Locator> {
  await page.goto(`${LIST}&quote=${quoteId}`)
  const drawer = page.getByRole('dialog').last()
  await expect(drawer).toBeVisible()
  return drawer
}

/** El panel del modal Compartir (el contenedor más hondo con su título y el cuerpo). */
async function openShareFromCard(page: Page, card: Locator): Promise<Locator> {
  await card.getByRole('button', { name: 'Compartir cotización' }).click()
  const modal = page
    .locator('div')
    .filter({
      has: page.getByRole('heading', { name: 'Compartir', exact: true }),
      hasText: 'Creado por',
    })
    .last()
  await expect(modal).toBeVisible()
  return modal
}

function selector(page: Page): Locator {
  return page.getByRole('radiogroup', { name: 'Versión a compartir' })
}

/** Una cadena de cada secreto que aparezca en `text`. */
function leaks(text: string): string[] {
  return findLeaks(text, SECRETS)
}

/**
 * Recoge los cuerpos de las respuestas de Supabase sobre `dealer_vehicles`/`dealer_vehicle_images` que reciba el
 * navegador, para afirmar que ni siquiera VIAJA un dato interno (no basta con que no se dibuje).
 */
function watchDealerReads(page: Page): { bodies: string[]; urls: string[] } {
  const seen = { bodies: [] as string[], urls: [] as string[] }
  page.on('response', (res) => {
    const url = res.url()
    if (/\/rest\/v1\/dealer_vehicles?(_images)?\?/.test(url)) {
      seen.urls.push(url)
      void res
        .text()
        .then((body) => seen.bodies.push(body))
        .catch(() => undefined)
    }
  })
  return seen
}

// ── La portada ───────────────────────────────────────────────────────────────────────────────────────────────

test.describe('la portada de la ficha en el listado', () => {
  test('la tarjeta y el drawer de las DOS versiones muestran la portada (sort_order 0, no la primera que devolvió la base)', async ({
    page,
  }) => {
    await openList(page)
    for (const container of [20, 40] as const) {
      const card = cardOf(page, TITLE_A, container)
      await expect(cardImage(card)).toHaveAttribute('src', COVER)
      // El nombre de la ficha bajo el título (difiere del título de la cotización) con su año.
      await expect(card).toContainText(`${FICHA_A} (2019)`)
    }
    await cardOf(page, TITLE_A, 20).screenshot({
      path: `${SHOTS}/${testSuffix()}-tarjeta-20.png`,
    })
    await cardOf(page, TITLE_A, 40).screenshot({
      path: `${SHOTS}/${testSuffix()}-tarjeta-40.png`,
    })

    for (const [id, container] of [
      [pairA.id20, 20],
      [pairA.id40, 40],
    ] as const) {
      const drawer = await openDrawer(page, id)
      await expect(drawer.locator('img.h-28.w-40')).toHaveAttribute(
        'src',
        COVER,
      )
      await expect(drawer).toContainText(FICHA_A)
      await expect(drawer).toContainText(`${container} pies`)
      if (container === 20) {
        await drawer.screenshot({
          path: `${SHOTS}/${testSuffix()}-drawer-con-portada.png`,
        })
      }
    }
  })

  test('sin fotos: placeholder en la tarjeta y en el drawer, nunca un <img> roto', async ({
    page,
  }) => {
    await openList(page)
    for (const container of [20, 40] as const) {
      const card = cardOf(page, TITLE_B, container)
      await expect(card).toBeVisible()
      await expect(card.locator('img')).toHaveCount(0)
      // El ícono de respaldo ocupa el lugar de la foto.
      await expect(card.locator('div.h-12.w-16 svg')).toHaveCount(1)
      await expect(card).toContainText(`${FICHA_B} (2021)`)
    }
    await cardOf(page, TITLE_B, 20).screenshot({
      path: `${SHOTS}/${testSuffix()}-tarjeta-sin-fotos.png`,
    })

    const drawer = await openDrawer(page, pairB.id20)
    await expect(drawer.locator('img')).toHaveCount(0)
    await expect(drawer).toContainText(FICHA_B)
    await drawer.screenshot({
      path: `${SHOTS}/${testSuffix()}-drawer-sin-fotos.png`,
    })

    // Y Compartir lo dice en vez de mostrar una grilla vacía.
    await page.goto(LIST)
    const modal = await openShareFromCard(page, cardOf(page, TITLE_B, 20))
    await modal.getByRole('button', { name: 'Fotos' }).click()
    await expect(modal).toContainText('Este vehículo no tiene fotos cargadas')
    await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(0)
  })

  test('una dealer sin ficha (las de siempre): placeholder y ninguna línea de vehículo', async ({
    page,
  }) => {
    await openList(page)
    for (const container of [20, 40] as const) {
      const card = cardOf(page, TITLE_D, container)
      await expect(card).toBeVisible()
      await expect(card.locator('img')).toHaveCount(0)
      await expect(card.locator('div.h-12.w-16 svg')).toHaveCount(1)
    }
    const drawer = await openDrawer(page, pairD.id20)
    await expect(drawer.locator('img')).toHaveCount(0)
    await expect(drawer).toContainText('Compra dealer USA: sin vehículo')
  })

  test('una ficha ARCHIVADA sigue mostrando su portada (en la tarjeta y en el drawer)', async ({
    page,
  }) => {
    await openList(page)
    for (const container of [20, 40] as const) {
      const card = cardOf(page, TITLE_C, container)
      await expect(cardImage(card)).toHaveAttribute('src', ARCHIVED_COVER)
      await expect(card).toContainText(`${FICHA_C} (2018)`)
    }
    const drawer = await openDrawer(page, pairC.id40)
    await expect(drawer.locator('img.h-28.w-40')).toHaveAttribute(
      'src',
      ARCHIVED_COVER,
    )
    await drawer.screenshot({
      path: `${SHOTS}/${testSuffix()}-drawer-archivada.png`,
    })
  })

  test('la página del listado no arrastra las fotos de más: una por fila y ningún dato interno de la ficha', async ({
    page,
  }) => {
    await openList(page)
    // El HTML trae el payload de la página: la portada sí, las otras dos fotos y los datos internos, no.
    const html = await page.content()
    expect(html).toContain(COVER)
    expect(html).not.toContain(PHOTO_3)
    expect(leaks(html)).toEqual([])
  })
})

// ── Compartir ────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('Compartir: todas las fotos y nunca los datos internos de la ficha', () => {
  test.describe('escritorio', () => {
    test.skip(({ isMobile }) => isMobile, 'el celular tiene su propio caso')

    test('abierto desde la de 20: «Las dos» trae las tres fotos en orden; el texto y las tarjetas no filtran nada', async ({
      page,
    }) => {
      const reads = watchDealerReads(page)
      await openList(page)
      const modal = await openShareFromCard(page, cardOf(page, TITLE_A, 20))
      await expect(
        selector(page).getByRole('radio', { name: 'Las dos' }),
      ).toHaveAttribute('aria-checked', 'true')

      // La imagen: las dos tarjetas de la pareja, sin un solo dato de la ficha.
      const cards = page.locator('[data-share-export] [data-share-card]')
      await expect(cards).toHaveCount(2)
      expect(
        leaks(await page.locator('[data-share-export]').innerText()),
      ).toEqual([])
      await modal.screenshot({
        path: `${SHOTS}/escritorio-compartir-las-dos.png`,
      })

      // Las fotos: todas, la portada primero.
      await modal.getByRole('button', { name: 'Fotos' }).click()
      await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(3)
      await expect(modal.getByAltText('Foto 1')).toHaveAttribute('src', COVER)
      await expect(modal.getByAltText('Foto 2')).toHaveAttribute('src', PHOTO_2)
      await expect(modal.getByAltText('Foto 3')).toHaveAttribute('src', PHOTO_3)
      await modal.screenshot({
        path: `${SHOTS}/escritorio-compartir-fotos.png`,
      })

      // Las fotos siguen ahí en cada opción del selector («Las dos», «20 pies», «40 pies»).
      await modal.getByRole('button', { name: 'Cotización' }).first().click()
      for (const name of ['20 pies', '40 pies', 'Las dos']) {
        await selector(page).getByRole('radio', { name }).click()
        await modal.getByRole('button', { name: 'Fotos' }).click()
        await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(3)
        await modal.getByRole('button', { name: 'Cotización' }).first().click()
      }

      // El texto: el resumen dealer de siempre (no el de «vehículo de catálogo»), sin nada de la ficha.
      await modal.getByRole('button', { name: /^texto$/i }).click()
      const area = modal.locator('textarea').first()
      await expect(area).toHaveValue(/TOTAL DÓLARES: \$109,600/)
      const value = await area.inputValue()
      expect(value).toContain('1 VEHÍCULO CONTENEDOR DE 20 PIES')
      expect(value).not.toMatch(/Vehículo:|Marca:|Modelo:|Año:/)
      expect(leaks(value)).toEqual([])
      await modal.screenshot({
        path: `${SHOTS}/escritorio-compartir-texto.png`,
      })

      // Por la red: la lectura de Compartir pidió sólo las fotos, y nada de lo interno llegó al navegador.
      expect(reads.urls.length).toBeGreaterThan(0)
      expect(
        reads.urls.some((u) => /select=images%3Adealer_vehicle_images/.test(u)),
      ).toBe(true)
      await page.waitForTimeout(300)
      for (const body of reads.bodies) {
        expect(leaks(body)).toEqual([])
      }
    })

    test('abierto desde la de 40 (y desde el drawer): las mismas fotos', async ({
      page,
    }) => {
      await openList(page)
      const modal = await openShareFromCard(page, cardOf(page, TITLE_A, 40))
      await modal.getByRole('button', { name: 'Fotos' }).click()
      await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(3)
      await page.keyboard.press('Escape')

      const drawer = await openDrawer(page, pairA.id40)
      await drawer
        .getByRole('button', { name: 'Compartir', exact: true })
        .click()
      const modal2 = page
        .locator('div')
        .filter({
          has: page.getByRole('heading', { name: 'Compartir', exact: true }),
          hasText: 'Creado por',
        })
        .last()
      await modal2.getByRole('button', { name: 'Fotos' }).click()
      await expect(modal2.getByAltText(/^Foto \d+$/)).toHaveCount(3)
    })

    test('una ficha archivada comparte sus fotos igual', async ({ page }) => {
      await openList(page)
      const modal = await openShareFromCard(page, cardOf(page, TITLE_C, 20))
      await modal.getByRole('button', { name: 'Fotos' }).click()
      await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(2)
      await expect(modal.getByAltText('Foto 1')).toHaveAttribute(
        'src',
        ARCHIVED_COVER,
      )
      await modal.getByRole('button', { name: /^texto$/i }).click()
      expect(
        leaks(await modal.locator('textarea').first().inputValue()),
      ).toEqual([])
    })

    test('/compartir/[id]: el editor recibe las tres fotos y ni un dato interno de la ficha', async ({
      page,
    }) => {
      for (const id of [pairA.id20, pairA.id40]) {
        const res = await page.goto(`/compartir/${id}`)
        expect(res?.status()).toBe(200)
        await expect(page.getByText('Fotos del vehículo').first()).toBeVisible()
        await expect(page.getByText('(3)').first()).toBeVisible()
        await expect(page.getByAltText(/^Foto \d+$/)).toHaveCount(3)
        await expect(page.getByAltText('Foto 1')).toHaveAttribute('src', COVER)
        // Lo que el servidor le pasa al editor (el HTML lleva el payload de la página) y lo que se ve.
        expect(leaks(await page.content())).toEqual([])
        expect(leaks(await page.locator('body').innerText())).toEqual([])
      }
      await page.screenshot({ path: `${SHOTS}/escritorio-editor.png` })
    })

    test('/compartir/[id] de una ficha sin fotos dice que no tiene, sin un <img> roto', async ({
      page,
    }) => {
      await page.goto(`/compartir/${pairB.id20}`)
      await expect(page.getByText('(0)').first()).toBeVisible()
      await expect(
        page.getByText('Esta cotización no tiene fotos.'),
      ).toBeVisible()
      await expect(page.getByAltText(/^Foto \d+$/)).toHaveCount(0)
    })
  })

  test('en el celular (390 px) el modal con «Las dos» y la ficha con fotos no ensancha la página', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sólo tiene sentido en el proyecto móvil')
    await openList(page)
    const modal = await openShareFromCard(page, cardOf(page, TITLE_A, 20))
    const overflow = () =>
      page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }))
    const imagen = await overflow()
    expect(imagen.scroll).toBeLessThanOrEqual(imagen.client)
    await modal.screenshot({ path: `${SHOTS}/movil-compartir-las-dos.png` })

    await modal.getByRole('button', { name: 'Fotos' }).click()
    await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(3)
    const fotos = await overflow()
    expect(fotos.scroll).toBeLessThanOrEqual(fotos.client)
    await modal.screenshot({ path: `${SHOTS}/movil-compartir-fotos.png` })

    await modal.getByRole('button', { name: /^texto$/i }).click()
    expect(leaks(await modal.locator('textarea').first().inputValue())).toEqual(
      [],
    )
  })
})

// ── La pestaña Cotizaciones de la ficha ───────────────────────────────────────────────────────────────────────

test.describe('la pestaña Cotizaciones de la ficha', () => {
  const FICHA_TAB = `${DEALER_VEHICLE_PREFIX} pestaña`
  const NAMES = [1, 2, 3, 4, 5].map((n) => `${DEALER_PAIR_PREFIX} par ${n}`)
  let fichaId = ''

  test.beforeAll(() => {
    fichaId = seedDealerVehicle({
      title: FICHA_TAB,
      brand: 'Ford',
      model: 'Ranger',
      year: 2020,
    })
    // La más nueva es una SUELTA y le siguen cinco parejas: las filas 2-3, 4-5, 6-7, 8-9 y 10-11. Una página de 10
    // termina en el 20 de la quinta pareja y su 40 caería en la página siguiente (el corte parte la pareja).
    seedLinkedDealerSingle({
      title: `${DEALER_PAIR_PREFIX} pestaña suelta`,
      createdAt: '2033-04-30T12:00:00Z',
      vehicleId: fichaId,
    })
    NAMES.forEach((name, i) => {
      const leadId = seedDealerPairLead(`par ${i + 1}`)
      const pair = seedDealerPair({
        title: `${DEALER_PAIR_PREFIX} pestaña ${i + 1}`,
        createdAt: `2033-04-${String(20 - i).padStart(2, '0')}T12:00:00Z`,
        total20: 10000 + i,
        total40: 20000 + i,
        leadId,
      })
      // Una pareja se vincula entera, en una sentencia (el trigger diferido compara las dos filas al commit).
      linkDealerVehicleToPair(pair.pairId, fichaId)
    })
  })

  /** Las filas de la lista de la pestaña, por el nombre del lead (cada pareja tiene el suyo). */
  function rows(drawer: Locator): Locator {
    return drawer
      .getByRole('button')
      .filter({ hasText: `${DEALER_PAIR_PREFIX} par` })
  }

  test('las dos de una pareja van juntas aunque el corte de la página caiga en medio', async ({
    page,
  }) => {
    await page.goto(
      `/vehiculos?origen=dealer&dvid=${fichaId}&dtab=cotizaciones`,
    )
    const drawer = page.getByRole('dialog').last()
    await expect(drawer).toContainText('Cotizaciones de esta ficha')
    await expect(drawer.getByText('Página 1 de 2')).toBeVisible()

    // Página 1: la suelta + cuatro parejas (9 filas): la quinta, que abre en la fila 10, pasa entera a la 2.ª.
    await expect(rows(drawer)).toHaveCount(8)
    for (const n of [1, 2, 3, 4]) {
      await expect(rows(drawer).filter({ hasText: `par ${n}` })).toHaveCount(2)
    }
    await expect(rows(drawer).filter({ hasText: 'par 5' })).toHaveCount(0)
    // La de 20 pies de cada pareja va primero.
    await expect(rows(drawer).nth(0)).toContainText('20 pies')
    await expect(rows(drawer).nth(1)).toContainText('40 pies')
    await drawer.screenshot({ path: `${SHOTS}/${testSuffix()}-pestana-p1.png` })

    // Página 2: la quinta pareja entera, sus dos contenedores juntos.
    await drawer.getByRole('button', { name: /Siguiente/ }).click()
    await expect(drawer.getByText('Página 2 de 2')).toBeVisible()
    await expect(rows(drawer)).toHaveCount(2)
    await expect(rows(drawer).nth(0)).toContainText('par 5')
    await expect(rows(drawer).nth(0)).toContainText('20 pies')
    await expect(rows(drawer).nth(1)).toContainText('par 5')
    await expect(rows(drawer).nth(1)).toContainText('40 pies')
    await drawer.screenshot({ path: `${SHOTS}/${testSuffix()}-pestana-p2.png` })
  })

  test('el total cuenta cotizaciones (cada contenedor es una) y ninguna se pierde entre las dos páginas', async ({
    page,
  }) => {
    await page.goto(
      `/vehiculos?origen=dealer&dvid=${fichaId}&dtab=cotizaciones`,
    )
    const drawer = page.getByRole('dialog').last()
    await expect(drawer.getByText('Página 1 de 2')).toBeVisible()
    // 1 suelta + 5 parejas = 11 cotizaciones = 2 páginas de a 10.
    const first = await rows(drawer).allInnerTexts()
    await drawer.getByRole('button', { name: /Siguiente/ }).click()
    await expect(drawer.getByText('Página 2 de 2')).toBeVisible()
    // La lista cambia cuando llega la lectura de la página 2 (hasta entonces sigue la 1).
    await expect(rows(drawer)).toHaveCount(2)
    const second = await rows(drawer).allInnerTexts()
    // Las 10 de las parejas (la suelta no lleva lead): todas aparecen exactamente una vez.
    expect(first.length + second.length).toBe(10)
    const label = (t: string) =>
      `${/par \d/.exec(t)?.[0]}|${/(20|40) pies/.exec(t)?.[0]}`
    const all = [...first, ...second].map(label)
    expect(new Set(all).size).toBe(10)
  })
})

/** Un sufijo por proyecto (`chromium` / `movil`) para que las capturas de uno no pisen las del otro. */
function testSuffix(): string {
  return test.info().project.name === 'movil' ? 'movil' : 'escritorio'
}

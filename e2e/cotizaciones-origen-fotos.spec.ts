import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupOrigenFotos,
  createOrigenFotosFixture,
  OF_COVER_URL,
  type OrigenFotosFixture,
} from './fixtures/db'

/**
 * Las cotizaciones China y Oficina se ven tan completas como las de USA en `/cotizaciones`:
 * foto de portada en la card y en el drawer, todas sus fotos en la pestaña de imagen del modal
 * Compartir, y las características del vehículo de catálogo en la pestaña de texto.
 *
 * El fixture siembra la portada con `sort_order` 0 pero la INSERTA en medio, para que el test
 * falle si la elección de portada dependiera del orden en que la base devuelve las filas. Y
 * siembra, junto a las características que sí salen, precios/VIN/placa/notas que NO deben salir.
 */

let fx: OrigenFotosFixture

test.beforeAll(() => {
  fx = createOrigenFotosFixture()
})
test.afterAll(() => cleanupOrigenFotos())

const SHOTS = 'e2e/.screenshots/origen-fotos'

/**
 * La card del fixture en el listado. Por defecto el listado normal (colapsado por vehículo, la
 * rama de dos pasos); con `viaSearch`, la búsqueda libre, que es otra rama de la query.
 */
async function openList(
  page: Page,
  title: string,
  viaSearch = false,
): Promise<Locator> {
  await page.goto(
    viaSearch
      ? `/cotizaciones?q=${encodeURIComponent(title)}`
      : '/cotizaciones',
  )
  const card = page.getByRole('button').filter({ hasText: title }).first()
  await expect(card).toBeVisible()
  return card
}

/** El `<img>` de identidad de la card (el de 64×48 junto al título). */
function cardImage(card: Locator): Locator {
  return card.locator('img.h-12.w-16')
}

async function openShare(page: Page, card: Locator): Promise<Locator> {
  await card.getByTitle('Compartir cotización').click()
  // El `Modal` es un portal sin `role="dialog"`: el panel es el contenedor más hondo que tiene a la
  // vez el título «Compartir» y el cuerpo («Creado por …»).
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

test.describe('China con fotos', () => {
  test('foto de portada en la card y en el drawer, todas las fotos y las características en Compartir', async ({
    page,
  }) => {
    const card = await openList(page, fx.china.title)

    // Card: la portada (sort_order 0), no la primera que devolvió la base.
    const img = cardImage(card)
    await expect(img).toHaveAttribute('src', OF_COVER_URL)
    // El modelo bajo el título.
    await expect(card).toContainText(fx.names.china)
    await expect(card).toContainText('(2033)')
    await card.screenshot({ path: `${SHOTS}/china-card.png` })

    // Drawer.
    await card.click()
    const drawer = page.getByRole('dialog').last()
    await expect(drawer.locator('img.h-28.w-40')).toHaveAttribute(
      'src',
      OF_COVER_URL,
    )
    await expect(drawer).toContainText(fx.names.china)
    await drawer.screenshot({ path: `${SHOTS}/china-drawer.png` })
    await page.keyboard.press('Escape')

    // Compartir: la card pide las fotos completas recién ahora.
    const modal = await openShare(page, card)
    await modal.getByRole('button', { name: 'Fotos' }).click()
    await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(
      fx.photoCount.china,
    )
    await expect(modal.getByAltText('Foto 1')).toHaveAttribute(
      'src',
      OF_COVER_URL,
    )
    await modal.screenshot({ path: `${SHOTS}/china-compartir-fotos.png` })

    // Texto: las características sembradas, y nada interno.
    await modal.getByRole('button', { name: 'texto' }).click()
    const area = modal.locator('textarea').first()
    await expect(area).toHaveValue(/Marca: E2E Marca/)
    const value = await area.inputValue()
    expect(value).toContain('Año: 2033')
    expect(value).toContain('Combustible: Híbrido enchufable')
    expect(value).toContain('Cilindrada: 1498 cc')
    expect(value).toContain('Transmisión: Automática')
    expect(value).toContain('Condición: Usado')
    expect(value).not.toMatch(/99111|88222|nota interna|URL:|Lote:/)
    await modal.screenshot({ path: `${SHOTS}/china-compartir-texto.png` })
  })
})

test.describe('Oficina con fotos', () => {
  test('foto de portada en la card y en el drawer, todas las fotos y las características en Compartir', async ({
    page,
  }) => {
    const card = await openList(page, fx.office.title, true)
    await expect(cardImage(card)).toHaveAttribute('src', OF_COVER_URL)
    await expect(card).toContainText(fx.names.office)
    await card.screenshot({ path: `${SHOTS}/oficina-card.png` })

    await card.click()
    const drawer = page.getByRole('dialog').last()
    await expect(drawer.locator('img.h-28.w-40')).toHaveAttribute(
      'src',
      OF_COVER_URL,
    )
    await drawer.screenshot({ path: `${SHOTS}/oficina-drawer.png` })
    await page.keyboard.press('Escape')

    const modal = await openShare(page, card)
    await modal.getByRole('button', { name: 'Fotos' }).click()
    await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(
      fx.photoCount.office,
    )
    await modal.screenshot({ path: `${SHOTS}/oficina-compartir-fotos.png` })

    await modal.getByRole('button', { name: 'texto' }).click()
    const area = modal.locator('textarea').first()
    await expect(area).toHaveValue(/Color: Blanco OF/)
    const value = await area.inputValue()
    expect(value).toContain('Año: 2034')
    expect(value).toContain('Motor: 2.8 turbo OF')
    expect(value).toContain('Combustible: Diésel')
    expect(value).toContain('Puertas: 4')
    expect(value).not.toMatch(/VIN-OF-NO-SALE|PLACA-OF|31000|nota interna/)
    await modal.screenshot({ path: `${SHOTS}/oficina-compartir-texto.png` })
  })
})

test.describe('casos de borde', () => {
  test('vehículo sin fotos: placeholder en card y drawer, nunca un <img> roto, y Compartir lo dice', async ({
    page,
  }) => {
    const card = await openList(page, fx.chinaNoPhotos.title)
    await expect(cardImage(card)).toHaveCount(0)
    await expect(card.locator('img')).toHaveCount(0)
    await card.screenshot({ path: `${SHOTS}/china-sin-fotos-card.png` })

    await card.click()
    const drawer = page.getByRole('dialog').last()
    await expect(drawer.locator('img.h-28.w-40')).toHaveCount(0)
    await expect(drawer).toContainText(fx.names.noPhotos)
    await drawer.screenshot({ path: `${SHOTS}/china-sin-fotos-drawer.png` })
    await page.keyboard.press('Escape')

    const modal = await openShare(page, card)
    await modal.getByRole('button', { name: 'Fotos' }).click()
    await expect(modal).toContainText('Este vehículo no tiene fotos cargadas')
  })

  test('vehículo en la papelera: el mismo rótulo que el editor, sin foto ni características', async ({
    page,
  }) => {
    const card = await openList(page, fx.chinaTrashed.title)
    await expect(card).toContainText('Vehículo en la papelera')
    await expect(card.locator('img')).toHaveCount(0)
    await card.screenshot({ path: `${SHOTS}/china-papelera-card.png` })

    // El mismo rótulo en el drawer.
    await card.click()
    const drawer = page.getByRole('dialog').last()
    await expect(drawer).toContainText('Vehículo en la papelera')
    await expect(drawer.locator('img.h-28.w-40')).toHaveCount(0)
    await drawer.screenshot({ path: `${SHOTS}/china-papelera-drawer.png` })
    await page.keyboard.press('Escape')

    const modal = await openShare(page, card)
    await modal.getByRole('button', { name: 'Fotos' }).click()
    await expect(modal).toContainText('Este vehículo no tiene fotos cargadas')
    await modal.getByRole('button', { name: 'texto' }).click()
    const value = await modal.locator('textarea').first().inputValue()
    // Sin ficha y sin el rótulo de la papelera: a un cliente no se le manda eso. Sólo el título.
    expect(value.trim()).toBe(fx.chinaTrashed.title)
  })

  test('cotización China sin vehículo: placeholder y ninguna línea de vehículo', async ({
    page,
  }) => {
    const card = await openList(page, fx.chinaNoVehicle.title)
    await expect(card.locator('img')).toHaveCount(0)
    await expect(card).not.toContainText('Vehículo en la papelera')
    await expect(card).not.toContainText('Vehículo no disponible')
  })
})

import { expect, test, type Page } from '@playwright/test'
import {
  addChinaQuotesToFixture,
  cleanupOrigenFotos,
  cleanupDrawerCotizar,
  createOrigenFotosFixture,
  OF_COVER_URL,
  OF_OFFICE_AGREED,
  OF_OFFICE_DISCOUNT,
  seedDrawerCotizarVehicle,
  type OrigenFotosFixture,
} from './fixtures/db'

/**
 * La pestaña Cotizaciones de las fichas `/vehiculos/china/[id]` y `/vehiculos/oficina/[id]` es la
 * misma de `/vehiculos/usa/[id]` (`CotizacionesTab`), filtrada por la columna del catálogo: la
 * lista, el detalle de una cotización en la misma pestaña y las acciones de siempre (Compartir,
 * PDF, …) según rol.
 *
 * La URL de entrada trae un `returnTo` con una query anidada, con las `&` codificadas y el resto
 * crudo — la forma en que llega desde otras pantallas. Lo que se comprueba es que abrir y cerrar el
 * detalle, cambiar de página y recargar no la rompan, y que el BackLink siga volviendo a donde
 * estaba. Se compara por parámetros decodificados, no por texto: nuqs reescribe la query y
 * puede cambiar cómo se escapa sin cambiar lo que dice.
 */

let fx: OrigenFotosFixture

test.beforeAll(() => {
  fx = createOrigenFotosFixture()
  // Once más: la primera página de la pestaña (10) queda llena y la del fixture, en la segunda.
  addChinaQuotesToFixture(fx, 11)
})
test.afterAll(() => cleanupOrigenFotos())

const SHOTS = 'e2e/.screenshots/vehiculo-cotizaciones-tab'

/** Los parámetros de la URL actual, ya decodificados. */
function params(page: Page): Record<string, string> {
  return Object.fromEntries(new URL(page.url()).searchParams)
}

interface Entry {
  /** La ficha, con el `returnTo` anidado tal como llega. */
  url: string
  /** Lo que ese `returnTo` dice una vez decodificado. */
  returnTo: string
  /** La pantalla a la que vuelve el BackLink, para ir primero ahí y que haya historial. */
  list: string
  backLabel: RegExp
  fichaPath: string
}

function entries(): Record<'china' | 'oficina', Entry> {
  const chinaReturn = `/vehiculos?origen=china&categoria=${fx.ids.chinaCategory}&cvid=${fx.ids.chinaVehicle}`
  const officeReturn = `/vehiculos?origen=oficina&ovid=${fx.ids.officeVehicle}`
  const raw = (r: string) => r.replaceAll('&', '%26')
  return {
    china: {
      url: `/vehiculos/china/${fx.ids.chinaVehicle}?returnTo=${raw(chinaReturn)}&vtab=cotizaciones`,
      returnTo: chinaReturn,
      list: chinaReturn,
      backLabel: /Catálogo China/,
      fichaPath: `/vehiculos/china/${fx.ids.chinaVehicle}`,
    },
    oficina: {
      url: `/vehiculos/oficina/${fx.ids.officeVehicle}?returnTo=${raw(officeReturn)}&vtab=cotizaciones`,
      returnTo: officeReturn,
      list: officeReturn,
      backLabel: /Vehículos en oficina/,
      fichaPath: `/vehiculos/oficina/${fx.ids.officeVehicle}`,
    },
  }
}

async function openFicha(page: Page, entry: Entry) {
  // Primero la pantalla de la que «vino», para que el BackLink tenga historial al que volver.
  await page.goto(entry.list)
  await page.goto(entry.url)
  await expect(
    page.getByRole('link', { name: entry.backLabel }),
  ).toHaveAttribute('href', entry.returnTo)
}

/** El primer ítem de la lista (el botón con el estado y el total, no el menú de acciones). */
function firstItem(page: Page) {
  return page
    .locator('button.text-left')
    .filter({ hasText: /Vigente|Activ/i })
    .first()
}

for (const origin of ['china', 'oficina'] as const) {
  test.describe(`ficha ${origin}`, () => {
    test('abre el detalle desde la URL con returnTo anidado, comparte con sus fotos y la URL queda igual', async ({
      page,
    }) => {
      const entry = entries()[origin]
      const photos =
        origin === 'china' ? fx.photoCount.china : fx.photoCount.office
      await openFicha(page, entry)

      const before = params(page)
      expect(before['returnTo']).toBe(entry.returnTo)
      expect(before['vtab']).toBe('cotizaciones')

      // La lista con las cotizaciones del vehículo.
      const item = firstItem(page)
      await expect(item).toBeVisible()

      // El detalle: el mini-desglose y las acciones de siempre, en la misma pestaña.
      await item.click()
      await expect(page.getByRole('button', { name: 'Volver' })).toBeVisible()
      // Oficina tiene un solo total; China, paralelo y oficial.
      await expect(
        page.getByText(origin === 'oficina' ? 'Total' : 'Total (paralelo)', {
          exact: true,
        }),
      ).toBeVisible()
      const share = page.getByRole('button', { name: 'Compartir' })
      await expect(share).toBeVisible()
      await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible()
      const open = params(page)
      expect(open['vcot']).toBeTruthy()
      expect(open['returnTo']).toBe(entry.returnTo)
      expect(open['vtab']).toBe('cotizaciones')
      await page.screenshot({ path: `${SHOTS}/${origin}-detalle.png` })

      // Compartir: las fotos del vehículo de catálogo.
      await share.click()
      const modal = page
        .locator('div')
        .filter({
          has: page.getByRole('heading', { name: 'Compartir', exact: true }),
          hasText: 'Creado por',
        })
        .last()
      await expect(modal).toBeVisible()
      await modal.getByRole('button', { name: 'Fotos' }).click()
      await expect(modal.getByAltText(/^Foto \d+$/)).toHaveCount(photos)
      await expect(modal.getByAltText('Foto 1')).toHaveAttribute(
        'src',
        OF_COVER_URL,
      )
      await page.screenshot({ path: `${SHOTS}/${origin}-compartir.png` })
      await modal.getByRole('button', { name: 'Cerrar' }).click()
      await expect(modal).toHaveCount(0)

      // Cerrar el detalle: la URL queda como entró.
      await page.getByRole('button', { name: 'Volver' }).click()
      await expect(firstItem(page)).toBeVisible()
      // nuqs escribe la URL un instante después de cambiar el estado.
      await expect.poll(() => params(page)).toEqual(before)
    })

    test('sobrevive a recargar con el detalle abierto, y el BackLink vuelve a donde estaba', async ({
      page,
    }) => {
      const entry = entries()[origin]
      await openFicha(page, entry)

      await firstItem(page).click()
      await expect(page.getByRole('button', { name: 'Volver' })).toBeVisible()
      const open = params(page)

      await page.reload()
      expect(params(page)).toEqual(open)
      await expect(
        page.getByRole('link', { name: entry.backLabel }),
      ).toHaveAttribute('href', entry.returnTo)
      // El detalle sigue en la URL; la lista vuelve a pedirse.
      await expect(page.getByRole('button', { name: 'Volver' })).toBeVisible()

      await page.getByRole('link', { name: entry.backLabel }).click()
      await page.waitForURL((url) => url.pathname === '/vehiculos')
      expect(params(page)).toEqual(
        Object.fromEntries(new URL(entry.returnTo, 'http://x').searchParams),
      )
    })
  })
}

test.describe('paginación (China)', () => {
  test('cambiar de página no toca la URL y el detalle de la segunda página se abre', async ({
    page,
  }) => {
    const entry = entries().china
    await openFicha(page, entry)
    const before = params(page)

    await expect(page.getByText('Página 1 de 2')).toBeVisible()
    await page.getByRole('button', { name: /Siguiente/ }).click()
    await expect(page.getByText('Página 2 de 2')).toBeVisible()
    expect(params(page)).toEqual(before)

    // En la segunda página quedan dos: una de las extra y, última por ser la más vieja, la del
    // fixture.
    const item = page
      .locator('button.text-left')
      .filter({ hasText: /Vigente|Activ/i })
      .last()
    await expect(item).toBeVisible()
    await item.click()
    await expect(
      page.getByRole('heading', { name: new RegExp(fx.china.title) }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Volver' }).click()
    await expect.poll(() => params(page)).toEqual(before)
  })
})

test.describe('vacío', () => {
  test('el mensaje de cada origen cuando no hay cotizaciones', async ({
    page,
  }) => {
    // Las dos fichas del fixture tienen cotizaciones: el vacío se provoca con una búsqueda sin
    // resultados, que cae en el mismo mensaje.
    const entry = entries().oficina
    await openFicha(page, entry)
    await page
      .getByPlaceholder('Buscar por título…')
      .fill('no-existe-ninguna-cotizacion')
    await expect(
      page.getByText('Todavía no hay cotizaciones para este vehículo.'),
    ).toBeVisible()

    const china = entries().china
    await openFicha(page, china)
    await page
      .getByPlaceholder('Buscar por título…')
      .fill('no-existe-ninguna-cotizacion')
    await expect(
      page.getByText('Todavía no hay cotizaciones de este modelo.'),
    ).toBeVisible()
  })
})

test.describe('mini-desglose por origen', () => {
  /** La fila de un concepto del desglose, con su monto. */
  function row(page: Page, label: string) {
    return page
      .locator('div.flex.items-center.justify-between')
      .filter({ hasText: label })
      .last()
  }

  test('China: las filas y rótulos del Desglose del drawer, con sus montos', async ({
    page,
  }) => {
    await openFicha(page, entries().china)
    // La cotización del fixture (con el desglose sembrado) es la más vieja: página 2, la última.
    await page.getByRole('button', { name: /Siguiente/ }).click()
    await expect(page.getByText('Página 2 de 2')).toBeVisible()
    await page
      .locator('button.text-left')
      .filter({ hasText: /Vigente|Activ/i })
      .last()
      .click()
    await expect(page.getByRole('button', { name: 'Volver' })).toBeVisible()

    for (const [label, amount] of [
      ['Compra en China', '15,000'],
      ['Documentos de exportación', '300'],
      ['Transferencia a China', '150'],
      ['Grúa', '200'],
      ['Transporte', '1,800'],
      ['Comisión logística', '500'],
      ['Documentos de ingreso', '250'],
      ['GA + IVA + ICE + despacho', '2,400'],
    ] as const) {
      await expect(row(page, label)).toContainText(amount)
    }
    await expect(page.getByText('Compra y exportación en China')).toBeVisible()
    await expect(page.getByText('Nacionalización (póliza)')).toBeVisible()
    // Paralelo del snapshot (21 000) y oficial derivado de sus componentes (20 600).
    await expect(row(page, 'Total (paralelo)')).toContainText('21,000')
    await expect(row(page, 'Total (oficial)')).toContainText('20,600')
    // Nada de USA.
    for (const usa of ['Remate / precio', 'Valor tabla (FOB/MSRP)', 'Póliza']) {
      await expect(page.getByText(usa, { exact: true })).toHaveCount(0)
    }
    await page.screenshot({
      path: `${SHOTS}/china-mini-desglose.png`,
      fullPage: true,
    })
  })

  test('Oficina: precio acordado − descuento, sin póliza ni filas de USA', async ({
    page,
  }) => {
    await openFicha(page, entries().oficina)
    await firstItem(page).click()
    await expect(page.getByRole('button', { name: 'Volver' })).toBeVisible()

    await expect(page.getByText('Venta en oficina')).toBeVisible()
    await expect(row(page, 'Precio acordado')).toContainText(
      OF_OFFICE_AGREED.toLocaleString('en-US'),
    )
    await expect(row(page, 'Descuento')).toContainText(
      OF_OFFICE_DISCOUNT.toLocaleString('en-US'),
    )
    // Un solo total: no hay oficial/paralelo distintos.
    await expect(row(page, 'Total')).toBeVisible()
    for (const other of [
      'Remate / precio',
      'Valor tabla (FOB/MSRP)',
      'Póliza',
      'CIF',
      'Impuestos',
      'Total (paralelo)',
      'Total (oficial)',
    ]) {
      await expect(page.getByText(other, { exact: true })).toHaveCount(0)
    }
    await page.screenshot({
      path: `${SHOTS}/oficina-mini-desglose.png`,
      fullPage: true,
    })
  })
})

test.describe('drawer del vehículo en /vehiculos (inventario USA)', () => {
  let vehicle: { id: string; name: string; lot: string }

  test.beforeAll(() => {
    cleanupDrawerCotizar()
    vehicle = seedDrawerCotizarVehicle()
  })
  test.afterAll(() => cleanupDrawerCotizar())

  // El drawer vive en `?vehiculo=`: si el enlace lo cerrara en su `onClick`, nuqs escribiría esa URL un tick
  // después y Next descartaría la navegación pendiente del `Link` (docs/DECISIONES.md, 2026-11-05).
  test('«Nueva cotización» de un vehículo de subasta abre el cotizador con un clic real', async ({
    page,
  }) => {
    await page.goto(
      `/vehiculos?q=${encodeURIComponent(vehicle.name)}&vehiculo=${vehicle.id}&vtab=cotizaciones`,
    )
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('link', { name: 'Nueva cotización' }).click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*vehicle_id=/, {
      timeout: 10_000,
    })
    const url = new URL(page.url())
    expect(url.pathname).toBe('/cotizaciones/nuevo')
    expect(url.searchParams.get('vehicle_id')).toBe(vehicle.id)
    expect(url.searchParams.get('vehicle_lot')).toBe(vehicle.lot)
  })
})

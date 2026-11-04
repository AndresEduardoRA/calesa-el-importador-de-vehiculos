import { expect, test, type Page } from '@playwright/test'
import { cleanupFichas, seedFichas } from './fixtures/db'

/**
 * La tira de pestañas (`DetailTabs`, `components/ui/detail-tabs.tsx`) de las fichas: en un celular se desplaza dentro
 * de su propio contenedor y NO ensancha la página. Antes, la tira (4 pestañas con su conteo) fijaba el ancho mínimo de
 * la columna de la ficha del lead y la página medía 586 px en un viewport de 390.
 *
 * Una fila por ficha que usa la tira (las dos páginas: lead y vehículo USA) y, para la del lead, además la pestaña
 * activa a la vista al cargar. Corre en el proyecto `chromium` (escritorio) y en el `movil` (390 px, táctil): en
 * escritorio la comprobación es la misma y nunca debería fallar; el desborde sólo existe en el celular.
 */

const SHOTS = 'e2e/.screenshots/fichas-tira'

let leadId = ''
let vehicleId = ''

test.beforeAll(() => {
  ;({ leadId, vehicleId } = seedFichas())
})
test.afterAll(() => cleanupFichas())

/** Cuánto sobra de ancho de la página (0 = nada se sale del viewport). */
async function overflow(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
}

const FICHAS = [
  {
    nombre: 'lead',
    url: () => `/leads/${leadId}`,
    tablist: 'Detalle del lead',
  },
  {
    nombre: 'lead con la pestaña Cotizaciones activa',
    url: () => `/leads/${leadId}?tab=cotizaciones`,
    tablist: 'Detalle del lead',
  },
  {
    nombre: 'lead con la última pestaña activa',
    url: () => `/leads/${leadId}?tab=intereses`,
    tablist: 'Detalle del lead',
  },
  {
    nombre: 'vehículo USA',
    url: () => `/vehiculos/usa/${vehicleId}`,
    tablist: null,
  },
] as const

for (const ficha of FICHAS) {
  test(`${ficha.nombre}: la página no se ensancha por la tira`, async ({
    page,
  }, testInfo) => {
    await page.goto(ficha.url())
    await expect(page.getByRole('tablist').first()).toBeVisible()
    await expect(
      page.getByRole('tab', { selected: true }).first(),
    ).toBeVisible()
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    await page.screenshot({
      path: `${SHOTS}/${testInfo.project.name}-${ficha.nombre.replace(/\W+/g, '-')}.png`,
    })
  })
}

test('lead: la pestaña activa queda a la vista dentro de la tira al cargar', async ({
  page,
}) => {
  await page.goto(`/leads/${leadId}?tab=intereses`)
  const strip = page.getByRole('tablist', { name: 'Detalle del lead' })
  const active = strip.getByRole('tab', { selected: true })
  await expect(active).toHaveText(/Intereses/)
  // Entera dentro del rectángulo visible de la tira (con un píxel de tolerancia por el redondeo).
  await expect
    .poll(async () => {
      const s = await strip.boundingBox()
      const a = await active.boundingBox()
      if (!s || !a) {
        return false
      }
      return a.x >= s.x - 1 && a.x + a.width <= s.x + s.width + 1
    })
    .toBe(true)
  expect(await overflow(page)).toBeLessThanOrEqual(0)
})

test('la tira se desplaza dentro de su contenedor y cambiar de pestaña no mueve la página', async ({
  page,
}) => {
  await page.goto(`/leads/${leadId}`)
  const strip = page.getByRole('tablist', { name: 'Detalle del lead' })
  await strip.getByRole('tab', { name: /Intereses/ }).click()
  await expect(strip.getByRole('tab', { name: /Intereses/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(await page.evaluate(() => document.documentElement.scrollLeft)).toBe(0)
})

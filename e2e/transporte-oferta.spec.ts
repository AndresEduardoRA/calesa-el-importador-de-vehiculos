import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupTransporteFixture,
  createTransporteFixture,
  flowOfferAuditCount,
  flowOfferFacts,
  partItemTransportFacts,
  vehicleTransportFacts,
  type TransporteFixture,
} from './fixtures/db'
import { openItemDrawer } from './fixtures/drawer'

/**
 * Verificación en vivo de T1 (`docs/flujos-por-origen.md` §5, §12): la oferta de
 * transporte de un flujo.
 *
 *  · sin oferta, los selectores ofrecen lo de hoy menos los puertos no
 *    disponibles;
 *  · con oferta, sólo ella; «Repuestos usa la de USA» se cumple al cambiar la de USA;
 *  · un valor guardado que salió de la oferta se sigue viendo y se puede conservar;
 *  · la tarjeta de la ficha USA abre desplegada si tiene datos.
 *
 * Una fixture por test (un vehículo con transporte guardado fuera de toda oferta,
 * otro sin transporte, un repuesto con el mismo origen y la misma naviera): nada de
 * la semilla se toca y cada test empieza igual, con la oferta vacía.
 */

let fx: TransporteFixture

test.beforeEach(() => {
  fx = createTransporteFixture()
})
test.afterEach(() => cleanupTransporteFixture())
test.afterAll(() => cleanupTransporteFixture())

function transportBlock(page: Page): Locator {
  return page.locator('[aria-labelledby="flow-transport-title"]')
}

/** Abre «Editar la oferta» y espera al modal. */
async function openOffer(page: Page): Promise<void> {
  await transportBlock(page)
    .getByRole('button', { name: 'Editar la oferta' })
    .click()
  await expect(page.getByTestId('offer-origin')).toBeVisible()
}

async function saveOffer(page: Page) {
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByTestId('offer-origin')).toHaveCount(0)
}

function options(select: Locator): Promise<string[]> {
  return select.locator('option').allTextContents()
}

/** La tarjeta «Transporte» de la ficha USA: el `<details>` y su botón. */
function transportCard(page: Page): Locator {
  return page.locator('details', {
    has: page.locator('summary', { hasText: 'Transporte' }),
  })
}

test('USA: sin oferta dice «Sin restricción»; se elige, se guarda, se nombra y queda auditado', async ({
  page,
}) => {
  await page.goto('/configuracion/flujos?flujo=usa')
  const block = transportBlock(page)
  await expect(block).toBeVisible()
  await expect(block).toContainText('Sin restricción')

  await openOffer(page)
  await page.getByTestId('offer-origin').getByLabel(fx.ports.houston).check()
  await page
    .getByTestId('offer-destination')
    .getByLabel(fx.ports.savannah)
    .check()
  await page.getByTestId('offer-carriers').getByLabel(fx.carriers.a).check()
  await saveOffer(page)

  await expect(block).toContainText(fx.ports.houston)
  await expect(block).toContainText(fx.ports.savannah)
  await expect(block).toContainText(fx.carriers.a)
  expect(flowOfferFacts('usa')).toEqual({
    origin: [fx.ports.houston],
    destination: [fx.ports.savannah],
    carriers: [fx.carriers.a],
    shareFrom: null,
  })
  expect(flowOfferAuditCount()).toBe(1)
})

test('sin oferta, los selectores de la ficha USA ofrecen todo menos el puerto no disponible', async ({
  page,
}) => {
  await page.goto(`/vehiculos/usa/${fx.vehicles.empty}`)
  // Sin transporte guardado la tarjeta nace plegada.
  await expect(transportCard(page)).not.toHaveAttribute('open', /.*/)
  await transportCard(page).locator('summary').click()
  await page.getByRole('button', { name: 'Completar transporte' }).click()

  const origin = page.locator('select[name="origin_port_id"]')
  const destination = page.locator('select[name="destination_port_id"]')
  const originNames = await options(origin)
  expect(originNames).toContain(fx.ports.houston)
  expect(originNames).toContain(fx.ports.savannah)
  expect(originNames).not.toContain(fx.ports.sanAntonio)
  expect(await options(destination)).not.toContain(fx.ports.sanAntonio)
})

test('con oferta, la ficha ofrece sólo ella; lo guardado fuera de la oferta se ve y se conserva', async ({
  page,
}) => {
  // La oferta de USA: sólo Houston de origen, sólo Savannah de destino, sólo la naviera A.
  await page.goto('/configuracion/flujos?flujo=usa')
  await openOffer(page)
  await page.getByTestId('offer-origin').getByLabel(fx.ports.houston).check()
  await page
    .getByTestId('offer-destination')
    .getByLabel(fx.ports.savannah)
    .check()
  await page.getByTestId('offer-carriers').getByLabel(fx.carriers.a).check()
  await saveOffer(page)

  // La ficha del vehículo con transporte guardado fuera de la oferta: abre desplegada.
  await page.goto(`/vehiculos/usa/${fx.vehicles.withData}`)
  await expect(transportCard(page)).toHaveAttribute('open', /.*/)
  await transportCard(page).getByRole('button', { name: 'Editar' }).click()

  const origin = page.locator('select[name="origin_port_id"]')
  const destination = page.locator('select[name="destination_port_id"]')
  const carrier = page.locator('select[name="carrier_company_id"]')

  // Origen: la oferta (Houston) más el guardado que salió de ella (el no disponible).
  expect(
    (await options(origin)).filter((o) => o !== 'Sin especificar'),
  ).toEqual([fx.ports.houston, fx.ports.sanAntonio])
  await expect(origin.locator('option:checked')).toHaveText(fx.ports.sanAntonio)
  // Destino: sólo la oferta, que ya contiene lo guardado.
  expect(
    (await options(destination)).filter((o) => o !== 'Sin especificar'),
  ).toEqual([fx.ports.savannah])
  // Naviera: la de la oferta más la vieja guardada.
  const carrierNames = (await options(carrier)).filter(
    (o) => o !== 'Sin especificar',
  )
  expect(carrierNames).toContain(fx.carriers.a)
  expect(carrierNames).toContain(fx.carriers.old)
  expect(carrierNames).not.toContain(fx.ports.savannah)
  await expect(carrier.locator('option:checked')).toHaveText(fx.carriers.old)

  // Guardar sin tocar nada conserva los tres valores (no los pisa a «nulo»).
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect
    .poll(() => vehicleTransportFacts(fx.vehicles.withData))
    .toEqual({
      origin: fx.ports.sanAntonio,
      destination: fx.ports.savannah,
      carrier: fx.carriers.old,
    })
})

test('la tarjeta de la ficha USA abre desplegada sólo si tiene datos', async ({
  page,
}) => {
  await page.goto(`/vehiculos/usa/${fx.vehicles.withData}`)
  await expect(transportCard(page)).toHaveAttribute('open', /.*/)
  await expect(transportCard(page)).toContainText(fx.ports.savannah)

  await page.goto(`/vehiculos/usa/${fx.vehicles.empty}`)
  await expect(transportCard(page)).not.toHaveAttribute('open', /.*/)
})

test('«Repuestos usa la oferta de USA»: se cumple en el drawer del repuesto y sigue a USA cuando cambia', async ({
  page,
}) => {
  // 1. USA ofrece Houston de origen.
  await page.goto('/configuracion/flujos?flujo=usa')
  await openOffer(page)
  await page.getByTestId('offer-origin').getByLabel(fx.ports.houston).check()
  await saveOffer(page)

  // 2. Repuestos usa la oferta de USA.
  await page.goto('/configuracion/flujos?flujo=repuestos')
  await expect(transportBlock(page)).toContainText('Sin restricción')
  await openOffer(page)
  await page.getByLabel('Usar la oferta de USA').check()
  await saveOffer(page)
  await expect(transportBlock(page)).toContainText('Compartida con USA')
  await expect(transportBlock(page)).toContainText(fx.ports.houston)
  expect(flowOfferFacts('parts').shareFrom).toBe('usa')

  // 3. El drawer del repuesto ofrece sólo Houston, más su origen guardado (no disponible).
  const projectUrl = `/repuestos/proyectos/${fx.proyecto.projects.main}`
  async function originOptions(): Promise<string[]> {
    await page.goto(projectUrl)
    const drawer = await openItemDrawer(
      page,
      page
        .locator('tr[data-item-row]', { hasText: 'Faro delantero' })
        .getByRole('button', { name: /^Abrir / }),
    )
    await drawer
      .getByRole('group', { name: 'Puerto origen' })
      .getByRole('button')
      .click()
    const select = drawer.getByRole('combobox', { name: 'Puerto origen' })
    return (await options(select)).filter((o) => !o.includes('Sin valor'))
  }
  expect(await originOptions()).toEqual([fx.ports.houston, fx.ports.sanAntonio])

  // 4. Cambia la de USA: la de Repuestos la sigue sin tocarse.
  await page.goto('/configuracion/flujos?flujo=usa')
  await openOffer(page)
  await page.getByTestId('offer-origin').getByLabel(fx.ports.houston).uncheck()
  await page.getByTestId('offer-origin').getByLabel(fx.ports.savannah).check()
  await saveOffer(page)
  expect(await originOptions()).toEqual([
    fx.ports.savannah,
    fx.ports.sanAntonio,
  ])
  expect(flowOfferFacts('parts').origin).toEqual([])
})

test('un repuesto con la naviera guardada fuera de la oferta la sigue viendo, y guardar no la pisa', async ({
  page,
}) => {
  // La oferta de Repuestos: sólo la naviera A (la vieja del repuesto queda fuera).
  await page.goto('/configuracion/flujos?flujo=repuestos')
  await openOffer(page)
  await page.getByTestId('offer-carriers').getByLabel(fx.carriers.a).check()
  await saveOffer(page)

  await page.goto(`/repuestos/proyectos/${fx.proyecto.projects.main}`)
  const drawer = await openItemDrawer(
    page,
    page
      .locator('tr[data-item-row]', { hasText: 'Faro delantero' })
      .getByRole('button', { name: /^Abrir / }),
  )
  const group = drawer.getByRole('group', { name: 'Naviera' })
  // La celda nombra la naviera guardada aunque ya no esté en la oferta.
  await expect(group.getByRole('button')).toHaveText(fx.carriers.old)
  await group.getByRole('button').click()
  const select = drawer.getByRole('combobox', { name: 'Naviera' })
  const names = await options(select)
  expect(names).toContain(fx.carriers.a)
  expect(names).toContain(fx.carriers.old)
  await expect(select.locator('option:checked')).toHaveText(fx.carriers.old)
  // Salir sin cambiar nada no pisa el valor.
  await page.keyboard.press('Escape')
  expect(partItemTransportFacts(fx.proyecto.items.faro)).toEqual({
    origin: fx.ports.sanAntonio,
    carrier: fx.carriers.old,
  })
})

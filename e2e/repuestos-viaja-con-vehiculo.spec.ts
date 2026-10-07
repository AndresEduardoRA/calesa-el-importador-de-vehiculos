import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupViajaFixture,
  createViajaFixture,
  partItemOwnTransport,
  partItemsOfProject,
  setVehicleTransportEta,
  type ViajaFixture,
} from './fixtures/db'
import { openItemDrawer } from './fixtures/drawer'

/**
 * Verificación en vivo de T2 (`docs/flujos-por-origen.md` §5.4, §12): un repuesto viaja
 * con su vehículo.
 *
 *  · un repuesto que viaja con su vehículo aparece en el contenedor del vehículo y
 *    cambia de llegada estimada cuando cambia la del vehículo;
 *  · un requisito `item.container_number` se cumple con el contenedor heredado;
 *  · separarlo copia el transporte vigente;
 *  · un proyecto externo no puede marcarlo.
 *
 * Una fixture por test (un proyecto con un vehículo que tiene su transporte cargado, un
 * proyecto externo cuyo repuesto escribió el mismo contenedor con otra grafía, y una fase
 * que pide el contenedor): nada de la semilla se toca.
 */

let fx: ViajaFixture

test.beforeEach(() => {
  fx = createViajaFixture()
})
test.afterEach(() => cleanupViajaFixture())
test.afterAll(() => cleanupViajaFixture())

const linkedUrl = () => `/repuestos/proyectos/${fx.proyecto.projects.linked}`
const mainUrl = () => `/repuestos/proyectos/${fx.proyecto.projects.main}`

function row(page: Page, text: string): Locator {
  return page.locator('tr[data-item-row]', { hasText: text })
}

async function openDrawer(page: Page, url: string, text: string) {
  await page.goto(url)
  return openItemDrawer(
    page,
    row(page, text).getByRole('button', { name: /^Abrir / }),
  )
}

function travelsSwitch(drawer: Locator): Locator {
  return drawer.getByRole('switch', { name: /Viaja con el vehículo/ })
}

function field(drawer: Locator, label: string): Locator {
  return drawer.getByRole('group', { name: label })
}

test('el interruptor «Viaja con el vehículo» trae el transporte del vehículo, de sólo lectura, y vacía lo propio', async ({
  page,
}) => {
  const drawer = await openDrawer(page, linkedUrl(), 'Guardabarros')
  const toggle = travelsSwitch(drawer)
  await expect(toggle).toHaveAttribute('aria-checked', 'false')

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')

  // Las seis columnas heredadas muestran lo del vehículo…
  await expect(field(drawer, 'Naviera')).toContainText(fx.carrierName)
  await expect(field(drawer, 'Puerto origen')).toContainText(
    fx.portNames.origin,
  )
  await expect(field(drawer, 'Puerto destino')).toContainText(
    fx.portNames.destination,
  )
  await expect(field(drawer, 'N° contenedor')).toContainText(fx.container)
  await expect(field(drawer, 'Llegada estimada')).toContainText('20')
  await expect(field(drawer, 'Llegada estimada')).toContainText('2031')
  // …y son de sólo lectura (sin botón que las abra); la vía y el transportista siguen siendo del repuesto.
  for (const label of [
    'Naviera',
    'Puerto origen',
    'Puerto destino',
    'N° contenedor',
    'Fecha salida',
    'Llegada estimada',
  ]) {
    await expect(field(drawer, label).getByRole('button')).toHaveCount(0)
  }
  for (const label of ['Vía de transporte', 'Transportista']) {
    await expect(field(drawer, label).getByRole('button')).toHaveCount(1)
  }

  // En la base: viaja con el vehículo y no lleva transporte propio (una sola fuente).
  expect(partItemOwnTransport(fx.items.guardabarros)).toEqual({
    follows: 'vehicle',
    carrier: null,
    origin: null,
    destination: null,
    container: null,
    departed: null,
    eta: null,
  })
})

test('un proyecto externo no puede marcarlo: el interruptor está apagado y dice por qué', async ({
  page,
}) => {
  const drawer = await openDrawer(page, mainUrl(), 'Faro delantero')
  await expect(travelsSwitch(drawer)).toBeDisabled()
  await expect(drawer).toContainText('no tiene vehículo con el que viajar')
  expect(partItemOwnTransport(fx.items.faroExterno).follows).toBe('own')
})

test('aparece en el contenedor del vehículo, junto al repuesto propio que lo escribió con otra grafía, y sigue su llegada estimada', async ({
  page,
}) => {
  const drawer = await openDrawer(page, linkedUrl(), 'Guardabarros')
  await travelsSwitch(drawer).click()
  await expect(travelsSwitch(drawer)).toHaveAttribute('aria-checked', 'true')

  // Las dos grafías del número son UN contenedor; la tarjeta se rotula con una de ellas.
  const card = () =>
    page.getByRole('region', {
      name: new RegExp(`Contenedor ${fx.container}`, 'i'),
    })
  await page.goto(`/repuestos/contenedores?q=${fx.container}`)
  await expect(card()).toBeVisible()
  await expect(card()).toContainText('2 repuestos')
  await expect(card()).toContainText('E2E T2 Guardabarros')
  await expect(card()).toContainText('Faro delantero')
  await expect(card().locator('[data-eta]')).toContainText('20/01/2031')

  // Cambia la llegada estimada del VEHÍCULO (lo que haría su ficha): la hoja la sigue sola.
  setVehicleTransportEta(fx.proyecto.vehicles.live, '2031-06-30')
  await page.reload()
  await expect(card().locator('[data-eta]')).toContainText('30/06/2031')
  // Y el repuesto no se tocó: sigue sin transporte propio.
  expect(partItemOwnTransport(fx.items.guardabarros).eta).toBeNull()
})

test('un requisito de contenedor se cumple con el heredado: el repuesto que viaja entra a la fase; el que no tiene contenedor, no', async ({
  page,
}) => {
  const drawer = await openDrawer(page, linkedUrl(), 'Guardabarros')
  await travelsSwitch(drawer).click()
  await expect(travelsSwitch(drawer)).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')

  // El que viaja con el vehículo se mueve a la fase que pide el contenedor.
  await page.goto(linkedUrl())
  const guardabarros = row(page, 'Guardabarros')
  await guardabarros.locator('[data-field="state"]').getByRole('button').click()
  await page
    .getByRole('combobox', { name: 'Mover a la fase' })
    .selectOption({ label: fx.proyecto.names.other })
  await page.keyboard.press('Enter')
  await expect(guardabarros).toContainText(fx.proyecto.names.other)
  await expect
    .poll(
      () =>
        partItemsOfProject(fx.proyecto.projects.linked).find((i) =>
          i.description.includes('Guardabarros'),
        )?.stateName,
    )
    .toBe(fx.proyecto.names.other)

  // El parachoques del proyecto externo no tiene contenedor: se rechaza, con el motivo.
  await page.goto(mainUrl())
  const parachoques = row(page, 'Parachoques')
  await parachoques.locator('[data-field="state"]').getByRole('button').click()
  await page
    .getByRole('combobox', { name: 'Mover a la fase' })
    .selectOption({ label: fx.proyecto.names.other })
  await page.keyboard.press('Enter')
  const alert = page.getByRole('alert').filter({ hasText: 'No se pudo mover' })
  await expect(alert).toContainText('Faltan datos obligatorios')
  await expect(alert).toContainText('Contenedor')
})

test('separarlo copia el transporte vigente del vehículo, y desde ahí es propio: ya no sigue al vehículo', async ({
  page,
}) => {
  const drawer = await openDrawer(page, linkedUrl(), 'Guardabarros')
  await travelsSwitch(drawer).click()
  await expect(travelsSwitch(drawer)).toHaveAttribute('aria-checked', 'true')

  await travelsSwitch(drawer).click()
  await expect(travelsSwitch(drawer)).toHaveAttribute('aria-checked', 'false')

  // La base: propio, con las seis columnas del vehículo como punto de partida.
  await expect
    .poll(() => partItemOwnTransport(fx.items.guardabarros).follows)
    .toBe('own')
  expect(partItemOwnTransport(fx.items.guardabarros)).toEqual({
    follows: 'own',
    carrier: fx.carrierName,
    origin: fx.portNames.origin,
    destination: fx.portNames.destination,
    container: fx.container,
    departed: '2031-01-05',
    eta: '2031-01-20',
  })
  // Las celdas vuelven a ser editables.
  await expect(field(drawer, 'N° contenedor').getByRole('button')).toHaveCount(
    1,
  )
  await expect(field(drawer, 'N° contenedor')).toContainText(fx.container)

  // Si ahora cambia la llegada del vehículo, la del repuesto se queda.
  setVehicleTransportEta(fx.proyecto.vehicles.live, '2031-06-30')
  expect(partItemOwnTransport(fx.items.guardabarros).eta).toBe('2031-01-20')
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  addBlockingFieldRequirement,
  chinaContainerAuditCount,
  chinaUnitBooking,
  cleanupChinaContainers,
  cleanupDocumentosByPrefix,
  cleanupPermanenciaUsa,
  createChinaContainersFixture,
  createDocumentosFixture,
  createPermanenciaUsaFixture,
  moveItemAsOwner,
  partDocumentsOf,
  partItemStateName,
  partItemTracking,
  seedPartDocument,
  setItemTracking,
  vehicleTransportFacts,
  type ChinaContainersFixture,
  type DocumentosFixture,
  type PermanenciaUsaFixture,
} from './fixtures/db'
import { gotoItemDrawer } from './fixtures/drawer'

/**
 * Verificación en vivo de H2 (`docs/auditoria-coherencia.md`): lo que la fase ACTUAL pide de forma
 * bloqueante no se puede vaciar desde la propia entidad. El rechazo lo decide la base (los casos
 * a5, ea5, ra5 y x2 los mide `pnpm verify:leaks`, F35); lo que se prueba acá es lo que ve la
 * persona, en las cuatro pantallas donde se vacía:
 *
 *  - la tarjeta «Transporte» de la ficha USA: avisa junto al campo, y al guardar en blanco el
 *    mensaje nombra el vehículo, la fase y el dato, y no se guardó nada;
 *  - el drawer de un repuesto: avisa junto al campo y, al vaciarlo, el valor vuelve y se lee por
 *    qué;
 *  - el borrado de un documento que la fase exige: no se borra y el mensaje nombra el documento;
 *  - la hoja de contenedores de China: un campo en blanco que pide la fase de UNA unidad rechaza
 *    todo el contenedor nombrando esa unidad, y ninguna queda escrita.
 *
 * Fases y datos propios en cada fixture (`E2E H2`, `E2E B6`, `E2E C4`): nada del seed se toca.
 */

/** Un aviso de sonner con ese texto (el mismo patrón que `vitrina-asesor.spec.ts`). */
function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

test.describe('USA: la tarjeta «Transporte»', () => {
  let fx: PermanenciaUsaFixture
  test.beforeEach(() => {
    fx = createPermanenciaUsaFixture()
  })
  test.afterEach(() => cleanupPermanenciaUsa())

  test('avisa qué pide la fase junto al campo y, al guardar la naviera en blanco, dice qué, dónde y que no se guardó', async ({
    page,
  }) => {
    await page.goto(`/vehiculos/usa/${fx.vehicleId}`)
    const card = page.locator('details', {
      has: page.locator('summary', { hasText: 'Transporte' }),
    })
    await expect(card).toHaveAttribute('open', /.*/)
    await card.getByRole('button', { name: 'Editar' }).click()

    // El aviso sale de los requisitos de la fase: sólo el campo que pide y que hoy tiene valor.
    const hint = `Lo pide la fase «${fx.phaseName}»: no se puede dejar vacío.`
    await expect(page.getByText(hint)).toHaveCount(1)

    await page.locator('select[name="carrier_company_id"]').selectOption('')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()

    const message = toast(page, 'No se guardó el cambio')
    await expect(message).toBeVisible()
    await expect(message).toContainText(fx.phaseName)
    await expect(message).toContainText('el dato Naviera')
    await expect(message).toContainText('lote E2E-H2-')
    // Nada se escribió, y el modal sigue abierto con lo que había.
    expect(vehicleTransportFacts(fx.vehicleId)).toEqual({
      origin: fx.portNames.origin,
      destination: fx.portNames.destination,
      carrier: fx.carrierName,
    })
    await expect(
      page.getByRole('button', { name: 'Guardar', exact: true }),
    ).toBeVisible()

    // Cambiarla por otra pasa: cambiar no es vaciar. (Se elige otra opción de la misma lista.)
    const options = await page
      .locator('select[name="carrier_company_id"] option')
      .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
    const other = options.find((v) => v !== '')
    if (other) {
      await page
        .locator('select[name="carrier_company_id"]')
        .selectOption(other)
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText('Transporte actualizado')).toBeVisible()
    }
  })
})

test.describe('Repuestos: el drawer y los documentos', () => {
  let fx: DocumentosFixture
  test.beforeEach(() => {
    fx = createDocumentosFixture()
    // El destino pide, además del PDF, el tracking. El repuesto entra por la RPC real (con los dos).
    addBlockingFieldRequirement('parts', fx.states.dest, 'item.tracking_number')
    setItemTracking(fx.itemId, 'TRK-H2')
    seedPartDocument(fx, fx.itemId, 'approved', 'exigido.pdf')
    moveItemAsOwner(fx, fx.itemId, fx.states.dest)
  })
  test.afterEach(() => cleanupDocumentosByPrefix())

  test('el drawer avisa qué pide la fase junto al campo; vaciarlo vuelve al valor y se lee por qué', async ({
    page,
  }) => {
    expect(partItemStateName(fx.itemId)).toBe(fx.names.dest)
    const drawer = await gotoItemDrawer(
      page,
      `/repuestos/proyectos/${fx.projectId}?item=${fx.itemId}`,
    )
    const tracking = drawer.getByRole('group', { name: 'Tracking' })
    await expect(tracking).toContainText(
      `Lo pide la fase «${fx.names.dest}»: no se puede dejar vacío.`,
    )
    // Un campo que la fase NO pide no avisa.
    await expect(
      drawer.getByRole('group', { name: 'Naviera' }),
    ).not.toContainText('Lo pide la fase')

    await tracking.getByRole('button').click()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Delete')
    await page.keyboard.press('Enter')

    const message = toast(page, 'No se guardó el cambio')
    await expect(message).toBeVisible()
    await expect(message).toContainText(fx.names.dest)
    await expect(message).toContainText('el dato Tracking')
    await expect(message).toContainText(fx.names.item)
    // El valor vuelve (la pantalla no se queda con lo que la base rechazó) y la base no cambió.
    await expect(tracking.getByRole('button')).toHaveText('TRK-H2')
    expect(partItemTracking(fx.itemId)).toBe('TRK-H2')
  })

  test('borrar el documento que la fase exige no se deja: dice cuál y la fila sigue viva', async ({
    page,
  }) => {
    const drawer = await gotoItemDrawer(
      page,
      `/repuestos/proyectos/${fx.projectId}?item=${fx.itemId}`,
    )
    const docs = drawer.getByRole('region', { name: /Documentos/ })
    await docs.getByRole('button', { name: 'Borrar exigido.pdf' }).click()
    await page.getByRole('button', { name: 'Borrar', exact: true }).click()

    const message = toast(page, 'No se guardó el cambio')
    await expect(message).toBeVisible()
    await expect(message).toContainText(fx.names.dest)
    await expect(message).toContainText('el documento')
    await expect(message).toContainText(fx.names.docType)
    await expect(message).toContainText('quedaría en 0 de 1')
    expect(partDocumentsOf(fx.itemId)).toMatchObject([
      { filename: 'exigido.pdf', status: 'approved', deleted: false },
    ])
    await expect(docs.getByText('exigido.pdf')).toBeVisible()
  })
})

test.describe('China: la hoja de contenedores', () => {
  let fx: ChinaContainersFixture
  test.beforeEach(() => {
    fx = createChinaContainersFixture()
    // Las dos unidades en curso están en la fase inicial; ésta pide el booking.
    addBlockingFieldRequirement(
      'china',
      fx.states.init,
      'unit.booking_reference',
    )
  })
  test.afterEach(() => cleanupChinaContainers())

  test('dejar el booking en blanco rechaza el contenedor entero nombrando la unidad y no escribe ninguna', async ({
    page,
  }) => {
    await page.goto(
      `/china/contenedores?q=${encodeURIComponent(`E2EC4-${fx.containers.main.split('-')[1]}`)}`,
    )
    const main = page
      .locator('section[data-container]')
      .filter({ hasText: new RegExp(fx.containers.main, 'i') })
    await main.getByRole('button', { name: 'Editar transporte' }).click()
    const dialog = page.getByRole('form', {
      name: /Editar el transporte del contenedor/,
    })
    // El modal avisa, en general, que la fase de alguna unidad puede pedir el dato.
    await expect(dialog).toContainText('cuál unidad lo pide')

    await dialog.locator('input[name="booking_reference"]').fill('')
    await dialog.getByRole('button', { name: 'Guardar' }).click()

    const message = toast(page, 'No se guardó el cambio')
    await expect(message).toBeVisible()
    // Nombra la unidad (modelo y VIN), la fase y el dato.
    await expect(message).toContainText(/Unidad [AB]/)
    await expect(message).toContainText(fx.names.init)
    await expect(message).toContainText('el dato Booking / BL')
    // Ninguna unidad quedó escrita, ni auditada, y el modal sigue abierto.
    expect(chinaUnitBooking(fx.units.a)).toBe('BK-INICIAL')
    expect(chinaUnitBooking(fx.units.b)).toBe('BK-INICIAL')
    expect(chinaContainerAuditCount([fx.units.a, fx.units.b])).toBe(0)
    await expect(dialog).toBeVisible()
  })
})

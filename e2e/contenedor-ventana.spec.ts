import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupChinaContainers,
  cleanupContenedorVentanaUsa,
  cleanupDocumentosByPrefix,
  chinaUnitContainerOf,
  createChinaContainersFixture,
  createContenedorVentanaUsa,
  createDocumentosFixture,
  partItemContainerOf,
  phaseContainerWindowAuditCount,
  phaseContainerWindowOf,
  setPartItemContainer,
  setPhaseContainerWindowBehindTheApp,
  vehicleContainerFacts,
  type ChinaContainersFixture,
  type ContenedorVentanaUsaFixture,
  type DocumentosFixture,
} from './fixtures/db'
import { gotoItemDrawer } from './fixtures/drawer'

/**
 * Verificación en vivo de H9 (`docs/auditoria-coherencia.md`): un interruptor por fase dice en qué fases
 * se puede asignar un contenedor (y en USA la referencia de embarque), en los tres flujos. El rechazo lo
 * decide la base (poner, cambiar y vaciar fuera de la ventana, en los tres flujos, por la API, y que
 * dentro pase: `pnpm verify:leaks`, F38); lo que se prueba acá es lo que ve la persona:
 *
 *  - el interruptor se apaga y se enciende DESDE el inspector de la fase en `/configuracion/flujos`, y el
 *    efecto se ve en la ficha: con la marca apagada el contenedor queda de sólo lectura con un aviso que
 *    nombra la fase, y con la marca encendida vuelve a editarse;
 *  - con la pantalla vieja (alguien apagó la marca mientras tanto), es la base la que rechaza y el mensaje
 *    se lee entero, nombrando el vehículo y la fase, y no se guardó nada;
 *  - China: la hoja de contenedores no deja editar el contenedor entero si una unidad está fuera de su
 *    ventana, y «Marcar llegó» ofrece sólo las fases a las que el grafo deja ir;
 *  - Repuestos: el drawer de un repuesto fuera de su ventana deja el contenedor de sólo lectura, y «Marcar
 *    llegó» ofrece sólo las fases del grafo.
 *
 * Fases y datos propios en cada fixture (`E2E H9`, `E2E C4`, `E2E B6`): nada del seed se toca. Cada test
 * deja la marca como nace (encendida) o borra la fase al limpiar.
 */

/** Un aviso de sonner con ese texto (el mismo patrón que `fases-permanencia.spec.ts`). */
function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** El interruptor «Se puede asignar contenedor» del inspector de la fase abierta. */
function windowToggle(page: Page): Locator {
  return page.getByRole('checkbox', { name: /Se puede asignar contenedor/ })
}

/** Abre el inspector de una fase y espera a que el interruptor esté a la vista. */
async function openInspector(
  page: Page,
  flow: 'usa' | 'china' | 'repuestos',
  stateId: string,
): Promise<Locator> {
  await page.goto(`/configuracion/flujos?flujo=${flow}&fase=${stateId}`)
  const toggle = windowToggle(page)
  await expect(toggle).toBeVisible()
  return toggle
}

test.describe('USA: del interruptor de la fase a la ficha del vehículo', () => {
  let fx: ContenedorVentanaUsaFixture
  test.beforeEach(() => {
    fx = createContenedorVentanaUsa()
  })
  test.afterEach(() => cleanupContenedorVentanaUsa())

  /** Abre «Editar» de la tarjeta «Transporte» de la ficha USA (el vehículo ya tiene transporte). */
  async function openTransportForm(page: Page): Promise<void> {
    await page.goto(`/vehiculos/usa/${fx.vehicleId}`)
    const card = page.locator('details', {
      has: page.locator('summary', { hasText: 'Transporte' }),
    })
    await expect(card).toHaveAttribute('open', /.*/)
    await card.getByRole('button', { name: 'Editar' }).click()
    await expect(page.locator('input[name="container_number"]')).toBeVisible()
  }

  test('apagarlo desde el inspector deja el contenedor y la referencia de sólo lectura con el aviso de la fase; encenderlo los devuelve', async ({
    page,
  }) => {
    // Valor inicial: encendido. La fase nace con «se puede».
    const toggle = await openInspector(page, 'usa', fx.phaseId)
    await expect(toggle).toBeChecked()
    expect(phaseContainerWindowOf('usa', fx.phaseId)).toBe(true)

    // Apagarlo: la base lo guarda y la bitácora lo anota una vez.
    await toggle.click()
    await expect
      .poll(() => phaseContainerWindowOf('usa', fx.phaseId))
      .toBe(false)
    expect(phaseContainerWindowAuditCount(fx.phaseId)).toBe(1)

    // La ficha lo anticipa: sólo lectura, con el valor actual y el aviso que nombra la fase.
    await openTransportForm(page)
    const container = page.locator('input[name="container_number"]')
    const booking = page.locator('input[name="booking_reference"]')
    await expect(container).toHaveAttribute('readonly', '')
    await expect(booking).toHaveAttribute('readonly', '')
    await expect(container).toHaveValue(fx.container)
    await expect(booking).toHaveValue(fx.booking)
    const hintId = await container.getAttribute('aria-describedby')
    expect(hintId).toBeTruthy()
    await expect(page.locator(`[id="${hintId}"]`)).toContainText(
      `En «${fx.phaseName}» no se asigna contenedor ni referencia (booking / BL)`,
    )

    // Guardar otra cosa (las notas) conserva el contenedor y la referencia: el formulario los reenvía.
    await page.locator('textarea[name="notes"]').fill('nota E2E H9')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page.getByText('Transporte actualizado')).toBeVisible()
    expect(vehicleContainerFacts(fx.vehicleId)).toEqual({
      container: fx.container,
      booking: fx.booking,
    })

    // Encenderlo otra vez: la marca vuelve y el contenedor se edita.
    await openInspector(page, 'usa', fx.phaseId)
    await windowToggle(page).click()
    await expect
      .poll(() => phaseContainerWindowOf('usa', fx.phaseId))
      .toBe(true)
    expect(phaseContainerWindowAuditCount(fx.phaseId)).toBe(2)

    await openTransportForm(page)
    await expect(container).not.toHaveAttribute('readonly', /.*/)
    await container.fill('E2EH9-NUEVO')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page.getByText('Transporte actualizado')).toBeVisible()
    expect(vehicleContainerFacts(fx.vehicleId).container).toBe('E2EH9-NUEVO')
  })

  test('con la pantalla vieja la base rechaza, el mensaje se lee entero nombrando el vehículo y la fase, y no se guardó nada', async ({
    page,
  }) => {
    // La pantalla se abre con la marca encendida…
    await openTransportForm(page)
    const container = page.locator('input[name="container_number"]')
    await expect(container).not.toHaveAttribute('readonly', /.*/)

    // …y mientras tanto alguien la apaga.
    setPhaseContainerWindowBehindTheApp('usa', fx.phaseId, false)
    await container.fill('E2EH9-TARDE')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()

    const message = toast(page, 'No se guardó el cambio')
    await expect(message).toBeVisible()
    await expect(message).toContainText(fx.phaseName)
    await expect(message).toContainText(`lote ${fx.lot}`)
    await expect(message).toContainText('cambiar el contenedor')
    await expect(message).toContainText('Lo que ya tiene se conserva')
    expect(vehicleContainerFacts(fx.vehicleId)).toEqual({
      container: fx.container,
      booking: fx.booking,
    })
  })
})

test.describe('China: del interruptor de la fase a la hoja de contenedores y a la ficha de la unidad', () => {
  let fx: ChinaContainersFixture
  test.beforeEach(() => {
    fx = createChinaContainersFixture()
  })
  test.afterEach(() => cleanupChinaContainers())

  /** La hoja filtrada a los contenedores de este test (el prefijo lleva la marca de tiempo). */
  async function openSheet(page: Page): Promise<void> {
    await page.goto(
      `/china/contenedores?q=${encodeURIComponent(`E2EC4-${fx.containers.main.split('-')[1]}`)}`,
    )
    await expect(page.locator('section[data-container]').first()).toBeVisible()
  }

  function card(page: Page, container: string): Locator {
    return page
      .locator('section[data-container]')
      .filter({ hasText: new RegExp(container, 'i') })
  }

  test('apagarlo en la fase de las unidades traba editar el contenedor entero y deja el contenedor de la ficha de sólo lectura; encenderlo los devuelve', async ({
    page,
  }) => {
    const toggle = await openInspector(page, 'china', fx.states.init)
    await expect(toggle).toBeChecked()

    // Con la marca encendida (el valor inicial) el contenedor entero se edita.
    await openSheet(page)
    const main = card(page, fx.containers.main)
    await expect(
      main.getByRole('button', { name: 'Editar transporte' }),
    ).toBeEnabled()
    await expect(main.locator('[data-container-locked]')).toHaveCount(0)

    // Apagarlo desde el inspector.
    await openInspector(page, 'china', fx.states.init).then((t) => t.click())
    await expect
      .poll(() => phaseContainerWindowOf('china', fx.states.init))
      .toBe(false)

    // La hoja lo anticipa: el botón queda deshabilitado y el aviso nombra las dos unidades y la fase.
    await openSheet(page)
    const locked = card(page, fx.containers.main)
    await expect(
      locked.getByRole('button', { name: 'Editar transporte' }),
    ).toBeDisabled()
    const notice = locked.locator('[data-container-locked]')
    await expect(notice).toBeVisible()
    await expect(notice).toContainText(fx.names.init)
    await expect(notice).toContainText(fx.labels.a)
    await expect(notice).toContainText(fx.labels.b)

    // La ficha de la unidad: el contenedor es de sólo lectura con el aviso, y guardar otra cosa lo conserva.
    await page.goto(`/china/unidades/${fx.units.a}`)
    await page
      .getByLabel('Transporte de la unidad')
      .getByRole('button', { name: /^(Editar|Completar transporte)$/ })
      .click()
    const container = page.locator('input[name="container_number"]')
    await expect(container).toHaveAttribute('readonly', '')
    const hintId = await container.getAttribute('aria-describedby')
    expect(hintId).toBeTruthy()
    await expect(page.locator(`[id="${hintId}"]`)).toContainText(
      `En «${fx.names.init}» no se asigna contenedor`,
    )
    // Desde el paso de Embarques la referencia (booking / BL) también la gobierna la marca: de sólo
    // lectura con el mismo aviso. Guardar otra cosa (las notas) conserva las dos.
    const booking = page.locator('input[name="booking_reference"]')
    await expect(booking).toHaveAttribute('readonly', '')
    expect(await booking.getAttribute('aria-describedby')).toBe(hintId)
    const before = chinaUnitContainerOf(fx.units.a)
    expect(before).toBe(fx.containers.main)
    await page.locator('textarea[name="notes"]').fill('nota E2E H9 China')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page.getByText('Transporte actualizado')).toBeVisible()
    expect(chinaUnitContainerOf(fx.units.a)).toBe(before)

    // Encenderlo otra vez: la hoja vuelve a dejar editar el contenedor entero.
    await openInspector(page, 'china', fx.states.init).then((t) => t.click())
    await expect
      .poll(() => phaseContainerWindowOf('china', fx.states.init))
      .toBe(true)
    await openSheet(page)
    await expect(
      card(page, fx.containers.main).getByRole('button', {
        name: 'Editar transporte',
      }),
    ).toBeEnabled()
  })

  test('«Marcar llegó» ofrece sólo las fases a las que el grafo deja ir desde las de las unidades', async ({
    page,
  }) => {
    await openSheet(page)
    const main = card(page, fx.containers.main)
    await main.getByRole('button', { name: 'Marcar llegó' }).click()
    const options = await main
      .getByLabel('Pasan a la fase *')
      .locator('option')
      .allInnerTexts()
    // Desde «Pagado» el grafo deja ir a «Embarcado» y a «Entregado»; no a la misma fase.
    expect(options).toEqual(['Elegí la fase…', fx.names.boat, fx.names.end])
    expect(options).not.toContain(fx.names.init)
  })
})

test.describe('Repuestos: del interruptor de la fase al drawer y a la hoja de contenedores', () => {
  let fx: DocumentosFixture
  const container = () => `E2EH9P-${fx.projectId.slice(0, 8)}`
  test.beforeEach(() => {
    fx = createDocumentosFixture()
    setPartItemContainer(fx.itemId, container())
  })
  test.afterEach(() => cleanupDocumentosByPrefix())

  test('apagarlo en la fase del repuesto deja su contenedor de sólo lectura en el drawer; encenderlo lo devuelve', async ({
    page,
  }) => {
    const toggle = await openInspector(page, 'repuestos', fx.states.init)
    await expect(toggle).toBeChecked()
    await toggle.click()
    await expect
      .poll(() => phaseContainerWindowOf('parts', fx.states.init))
      .toBe(false)

    const drawer = await gotoItemDrawer(
      page,
      `/repuestos/proyectos/${fx.projectId}?item=${fx.itemId}`,
    )
    const field = drawer.getByRole('group', { name: 'N° contenedor' })
    await expect(field).toContainText(
      `En «${fx.names.init}» no se asigna contenedor`,
    )
    // Un campo que la fase sí deja editar no avisa.
    await expect(
      drawer.getByRole('group', { name: 'Naviera' }),
    ).not.toContainText('no se asigna contenedor')
    expect(partItemContainerOf(fx.itemId)).toBe(container())

    // Encenderlo: el aviso desaparece.
    await openInspector(page, 'repuestos', fx.states.init).then((t) =>
      t.click(),
    )
    await expect
      .poll(() => phaseContainerWindowOf('parts', fx.states.init))
      .toBe(true)
    const again = await gotoItemDrawer(
      page,
      `/repuestos/proyectos/${fx.projectId}?item=${fx.itemId}`,
    )
    await expect(
      again.getByRole('group', { name: 'N° contenedor' }),
    ).not.toContainText('no se asigna contenedor')
  })

  test('con la pantalla vieja la base rechaza el contenedor del repuesto, nombrándolo, y no se guardó nada', async ({
    page,
  }) => {
    const drawer = await gotoItemDrawer(
      page,
      `/repuestos/proyectos/${fx.projectId}?item=${fx.itemId}`,
    )
    const field = drawer.getByRole('group', { name: 'N° contenedor' })
    await expect(field).not.toContainText('no se asigna contenedor')

    // Mientras la pantalla está abierta alguien apaga la marca de la fase.
    setPhaseContainerWindowBehindTheApp('parts', fx.states.init, false)
    await field.getByRole('button').click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('E2EH9P-TARDE')
    await page.keyboard.press('Enter')

    const message = toast(page, 'No se guardó el cambio')
    await expect(message).toBeVisible()
    await expect(message).toContainText(fx.names.init)
    await expect(message).toContainText(fx.names.item)
    await expect(message).toContainText('cambiar el contenedor')
    expect(partItemContainerOf(fx.itemId)).toBe(container())
  })

  test('«Marcar llegó» ofrece sólo la fase a la que el grafo deja ir', async ({
    page,
  }) => {
    await page.goto(`/repuestos/contenedores?q=${container()}`)
    const card = page.locator(`[data-container="${container()}"]`)
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Marcar llegó' }).click()
    const options = await card
      .getByLabel('Pasan a la fase')
      .locator('option')
      .allInnerTexts()
    // El repuesto está en la fase inicial: el grafo sólo deja ir al destino (no a sí misma).
    expect(options).toEqual(['Elegí la fase…', fx.names.dest])
  })
})

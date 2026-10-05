import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupFueraDeRegla,
  createFueraDeReglaFixture,
  type FueraDeReglaFixture,
} from './fixtures/db'
import { waitForItemDrawer } from './fixtures/drawer'

/**
 * Verificación en vivo de H3 (`docs/auditoria-coherencia.md`): quiénes están «fuera de regla» —parados
 * en una fase sin cumplir lo que ésta pide de forma bloqueante—, en los dos lugares donde se ve: el
 * inspector de la fase en `/configuracion/flujos` (cuántos y quiénes, con enlace a cada ficha) y la
 * ficha de la entidad (qué le falta para cumplir su fase). Lo evalúa la base con el mismo evaluador que
 * la RPC de cambio de fase (la comparación con la RPC la mide `test/sql-parity`, la sonda
 * `phase-out-of-rule-probe.ts`, y la visibilidad por rol `pnpm verify:leaks`, F36); acá se prueba lo que
 * ve la persona, y que aparece y DESAPARECE por cada una de las tres causas que H2 dejó abiertas:
 *
 *  1. un requisito vuelto bloqueante con gente adentro (USA, desde la pantalla de configuración);
 *  2. un documento rechazado en la revisión (China, desde la ficha de la unidad);
 *  3. el transporte heredado que vacía otro flujo (Repuestos: el repuesto viaja con su vehículo y
 *     alguien vacía la naviera del VEHÍCULO desde la ficha USA).
 *
 * Fases, vehículos, unidad y repuesto propios (`E2E H3`): nada del seed se toca. El seed sí trae
 * vehículos fuera de regla en otras fases (se listan, no se corrigen): estos tests miran sólo lo suyo.
 */

const outOfRule = (page: Page): Locator => page.getByTestId('out-of-rule')
const fichaNotice = (page: Page): Locator =>
  page.getByTestId('phase-out-of-rule')

/**
 * Abre «Editar» de la tarjeta «Transporte» de la ficha USA. La tarjeta nace plegada cuando el vehículo
 * no tiene ningún dato de transporte (§5.3): hay que desplegarla antes.
 */
async function openTransportCard(page: Page): Promise<void> {
  const card = page.locator('details', {
    has: page.locator('summary', { hasText: 'Transporte' }),
  })
  if (!(await card.evaluate((el) => (el as HTMLDetailsElement).open))) {
    await card.locator('summary').click()
  }
  // Sin ninguna fila de transporte el botón dice «Completar transporte»; con una, «Editar».
  await card
    .getByRole('button', { name: /^(Editar|Completar transporte)$/ })
    .click()
}

/** Elige otra naviera de la oferta (cualquiera) en el modal «Transporte del vehículo» y guarda. */
async function loadAnyCarrier(page: Page): Promise<void> {
  await openTransportCard(page)
  const select = page.locator('select[name="carrier_company_id"]')
  const options = await select
    .locator('option')
    .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
  const some = options.find((v) => v !== '')
  expect(some, 'la oferta de navieras no tiene ninguna').toBeTruthy()
  await select.selectOption(some!)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Transporte actualizado')).toBeVisible()
}

/** Deja la naviera del vehículo en «Sin especificar» y guarda. */
async function emptyCarrier(page: Page): Promise<void> {
  await openTransportCard(page)
  await page.locator('select[name="carrier_company_id"]').selectOption('')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Transporte actualizado')).toBeVisible()
}

test.describe('fuera de regla (H3)', () => {
  let fx: FueraDeReglaFixture
  test.beforeEach(() => {
    fx = createFueraDeReglaFixture()
  })
  test.afterEach(() => cleanupFueraDeRegla())

  test('causa 1 · USA: volver bloqueante un requisito con gente adentro la deja fuera de regla; cargar el dato la saca', async ({
    page,
  }) => {
    await page.goto(`/configuracion/flujos?flujo=usa&fase=${fx.usa.phaseId}`)
    // Mientras la naviera sólo avisa, nadie está fuera de regla.
    await expect(page.getByText('Qué pide para entrar')).toBeVisible()
    await expect(outOfRule(page)).toHaveCount(0)

    // Volverla bloqueante: el aviso dice cuántos quedarían afuera, y los que están adentro no se tocan.
    await page.getByRole('button', { name: 'Hacer que bloquee' }).click()
    await expect(
      page.getByText(
        'El único vehículo que está acá no lo cumple hoy: quedaría fuera de regla.',
      ),
    ).toBeVisible()
    await expect(
      page.getByText('Los que ya están adentro no se tocan', { exact: false }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Sí, que bloquee' }).click()

    // El inspector lista a quién, con el enlace a su ficha y lo que le falta.
    await expect(outOfRule(page)).toBeVisible()
    await expect(outOfRule(page)).toContainText('1 vehículo fuera de regla')
    await expect(outOfRule(page)).toContainText('Falta: Naviera')
    const link = outOfRule(page).getByRole('link', {
      name: `${fx.usa.vehicleName} · lote ${fx.usa.lot}`,
    })
    await expect(link).toHaveAttribute(
      'href',
      `/vehiculos/usa/${fx.usa.vehicleId}`,
    )

    // Y la ficha dice qué le falta para cumplir su fase, en el lenguaje de «Para pasar a…».
    await link.click()
    await expect(page).toHaveURL(
      new RegExp(`/vehiculos/usa/${fx.usa.vehicleId}`),
    )
    await expect(fichaNotice(page)).toBeVisible()
    await expect(fichaNotice(page)).toContainText(
      `Fuera de regla en «${fx.usa.phaseName}»`,
    )
    await expect(fichaNotice(page)).toContainText(
      `Para cumplir «${fx.usa.phaseName}» falta Naviera.`,
    )
    // Sigue en la fase y se edita con normalidad: cargar el dato (cambiar lo vacío es lo que se pide).
    await loadAnyCarrier(page)
    await expect(fichaNotice(page)).toHaveCount(0)

    await page.goto(`/configuracion/flujos?flujo=usa&fase=${fx.usa.phaseId}`)
    await expect(page.getByText('Qué pide para entrar')).toBeVisible()
    await expect(outOfRule(page)).toHaveCount(0)
  })

  test('causa 2 · China: rechazar en la revisión el documento que la fase exige la deja fuera de regla; aprobarlo la saca', async ({
    page,
  }) => {
    const { china } = fx
    await page.goto(`/china/unidades/${china.unitId}`)
    // Con el BL aprobado cumple lo que su fase pide.
    await expect(
      page.getByRole('button', { name: `Rechazar ${china.filename}` }),
    ).toBeVisible()
    await expect(fichaNotice(page)).toHaveCount(0)

    await page
      .getByRole('button', { name: `Rechazar ${china.filename}` })
      .click()
    // La revisión es otro proceso: rechazar no se frena, y la unidad queda fuera de regla.
    await expect(fichaNotice(page)).toBeVisible()
    await expect(fichaNotice(page)).toContainText(
      `Fuera de regla en «${china.phaseName}»`,
    )
    await expect(fichaNotice(page)).toContainText(china.docTypeName)
    await expect(fichaNotice(page)).toContainText(
      'falta, subilo y aprobalo en Documentos',
    )

    await page.goto(`/configuracion/flujos?flujo=china&fase=${china.phaseId}`)
    await expect(outOfRule(page)).toBeVisible()
    await expect(outOfRule(page)).toContainText('1 unidad fuera de regla')
    await expect(
      outOfRule(page).getByRole('link', { name: china.unitLabel }),
    ).toHaveAttribute('href', `/china/unidades/${china.unitId}`)
    await expect(outOfRule(page)).toContainText(`Falta: ${china.docTypeName}`)

    // Aprobarlo de nuevo la saca.
    await page.goto(`/china/unidades/${china.unitId}`)
    await page
      .getByRole('button', { name: `Aprobar ${china.filename}` })
      .click()
    await expect(
      page.getByRole('button', { name: `Rechazar ${china.filename}` }),
    ).toBeVisible()
    await expect(fichaNotice(page)).toHaveCount(0)
    await page.goto(`/configuracion/flujos?flujo=china&fase=${china.phaseId}`)
    await expect(page.getByText('Qué pide para entrar')).toBeVisible()
    await expect(outOfRule(page)).toHaveCount(0)
  })

  test('causa 3 · Repuestos: vaciar el transporte del VEHÍCULO (otro flujo) deja fuera de regla al repuesto que viaja con él; volver a cargarlo lo saca', async ({
    page,
  }) => {
    const { parts } = fx
    const partsFlow = `/configuracion/flujos?flujo=repuestos&fase=${parts.phaseId}`
    const itemUrl = `/repuestos/proyectos/${parts.projectId}?item=${parts.itemId}`

    // El repuesto viaja con su vehículo y hereda la naviera: cumple.
    await page.goto(partsFlow)
    await expect(page.getByText('Qué pide para entrar')).toBeVisible()
    await expect(outOfRule(page)).toHaveCount(0)

    // Otra persona, en otro flujo, vacía la naviera del vehículo: su fase no la pide, y no se frena.
    await page.goto(`/vehiculos/usa/${parts.vehicleId}`)
    await emptyCarrier(page)

    // Ahora el repuesto está fuera de regla: el inspector lo lista y su drawer dice qué le falta.
    await page.goto(partsFlow)
    await expect(outOfRule(page)).toBeVisible()
    await expect(outOfRule(page)).toContainText('1 repuesto fuera de regla')
    await expect(outOfRule(page)).toContainText('Falta: Naviera')
    await expect(
      outOfRule(page).getByRole('link', { name: parts.itemName }),
    ).toHaveAttribute('href', itemUrl)

    await page.goto(itemUrl)
    const drawer = await waitForItemDrawer(page)
    await expect(drawer.getByTestId('phase-out-of-rule')).toBeVisible()
    await expect(drawer.getByTestId('phase-out-of-rule')).toContainText(
      `Fuera de regla en «${parts.phaseName}»`,
    )
    await expect(drawer.getByTestId('phase-out-of-rule')).toContainText(
      'Para cumplir',
    )

    // Se vuelve a cargar la naviera del vehículo: el repuesto vuelve a cumplir, en los dos lugares.
    await page.goto(`/vehiculos/usa/${parts.vehicleId}`)
    await loadAnyCarrier(page)
    await page.goto(itemUrl)
    const again = await waitForItemDrawer(page)
    await expect(again.getByTestId('phase-out-of-rule')).toHaveCount(0)
    await page.goto(partsFlow)
    await expect(page.getByText('Qué pide para entrar')).toBeVisible()
    await expect(outOfRule(page)).toHaveCount(0)
  })
})

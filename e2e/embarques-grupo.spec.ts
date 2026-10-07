import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupEmbarqueGrupo,
  cleanupLinksFixture,
  createEmbarqueGrupo,
  createLinksFixture,
  embarqueVehicleFacts,
  lastStateHistoryNote,
  setPhaseContainerWindowBehindTheApp,
  shipmentTransportAuditCount,
  vehicleShipmentReferenceOf,
  type EmbarqueGrupoFixture,
} from './fixtures/db'

/**
 * Verificación en vivo del paso de Embarques (`docs/auditoria-coherencia.md`, H4–H7): `/logistica/embarques`
 * dejó de ser la entidad `shipments` y es una vista sobre `vehicle_transport`, agrupada por la referencia de
 * embarque. Lo que la base rechaza por la API (escribir las tablas congeladas, editar el embarque saltándose
 * H2 o H9) lo mide `pnpm verify:leaks` (F39); acá, lo que hace la persona en la página del embarque:
 *
 *  - **meter un vehículo** desde el buscador carga su referencia (H4);
 *  - **editar el transporte** cambia a todos los vehículos en curso de una vez, y una fase sin «Se puede
 *    asignar contenedor» lo traba nombrando el vehículo (H5, H7, H9);
 *  - **marcar llegó** ofrece sólo las fases a las que el grafo deja ir y mueve por `change_vehicle_state`,
 *    con la nota del embarque en el historial (H6);
 *  - un enlace viejo a `/logistica/embarques/<id de shipments>` llega al grupo de su referencia.
 *
 * Fases y vehículos propios (`E2E EMB`): nada del seed se toca salvo leer un embarque congelado.
 */

function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

function groupHref(reference: string): string {
  return `/logistica/embarques/grupo?ref=${encodeURIComponent(reference)}`
}

test.describe('la página de un embarque', () => {
  let fx: EmbarqueGrupoFixture
  test.beforeEach(() => {
    fx = createEmbarqueGrupo()
  })
  test.afterEach(() => cleanupEmbarqueGrupo())

  test('meter un vehículo desde el buscador carga su referencia y lo suma al embarque', async ({
    page,
  }) => {
    await page.goto(groupHref(fx.reference))
    await expect(
      page.getByRole('heading', { name: fx.reference }),
    ).toBeVisible()
    await expect(page.getByText('Los 2 vehículos del embarque')).toBeVisible()

    await page
      .getByRole('button', {
        name: 'Buscar vehículo para agregar al embarque…',
      })
      .click()
    await page
      .getByPlaceholder('Buscar vehículo por nombre o lote…')
      .fill(fx.outsider.lot)
    await page
      .getByRole('button', { name: new RegExp(fx.outsider.name) })
      .first()
      .click()

    await expect(toast(page, 'Vehículo agregado al embarque')).toBeVisible()
    await expect(page.getByText('Los 3 vehículos del embarque')).toBeVisible()
    expect(vehicleShipmentReferenceOf(fx.outsider.id)).toBe(fx.reference)
  })

  test('editar el transporte cambia a todos los vehículos en curso; con uno fuera de la ventana se traba nombrándolo', async ({
    page,
  }) => {
    await page.goto(groupHref(fx.reference))
    await page.getByRole('button', { name: 'Editar transporte' }).click()
    const form = page.getByRole('form', {
      name: `Editar el transporte del embarque ${fx.reference}`,
    })
    await expect(form).toBeVisible()
    // La referencia y el contenedor no se editan por embarque.
    await expect(form.locator('input[name="booking_reference"]')).toHaveCount(0)
    await expect(form.locator('input[name="container_number"]')).toHaveCount(0)

    await form
      .locator('select[name="destination_port"]')
      .selectOption(fx.newDestination.id)
    await form.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(
      toast(page, 'Se actualizó el transporte de 2 vehículos.'),
    ).toBeVisible()

    for (const m of fx.members) {
      const facts = embarqueVehicleFacts(m.id)
      expect(facts.destinationPortId).toBe(fx.newDestination.id)
      // El contenedor es de cada vehículo: no se tocó.
      expect(facts.container).not.toBeNull()
    }
    expect(shipmentTransportAuditCount(fx.members.map((m) => m.id))).toBe(2)

    // H9: con la fase sin «Se puede asignar contenedor», la página traba la edición del embarque entero.
    setPhaseContainerWindowBehindTheApp('usa', fx.fromPhaseId, false)
    await page.reload()
    await expect(
      page.getByRole('button', { name: 'Editar transporte' }),
    ).toBeDisabled()
    const notice = page.locator('[data-group-locked]')
    await expect(notice).toContainText('hay 2 vehículos')
    await expect(notice).toContainText(
      `«${fx.members[0]?.name}» (lote ${fx.members[0]?.lot}) en «${fx.fromPhaseName}»`,
    )
    setPhaseContainerWindowBehindTheApp('usa', fx.fromPhaseId, true)
  })

  test('«Marcar llegó» ofrece sólo las fases del grafo y mueve por change_vehicle_state, con la nota del embarque', async ({
    page,
  }) => {
    await page.goto(groupHref(fx.reference))
    await page.getByRole('button', { name: 'Marcar llegó' }).click()
    // El modal no lleva role="dialog": se lo ubica por su encabezado.
    const dialog = page
      .locator('div.fixed.inset-0')
      .filter({ has: page.getByRole('heading', { name: 'Marcar llegó' }) })
    await expect(dialog).toBeVisible()

    const select = dialog.locator('select')
    await expect(
      select.locator('option', { hasText: fx.toPhaseName }),
    ).toHaveCount(1)
    await expect(
      select.locator('option', { hasText: fx.otherPhaseName }),
    ).toHaveCount(0)

    await select.selectOption(fx.toPhaseId)
    await dialog.getByRole('button', { name: 'Ver vista previa' }).click()
    await dialog
      .getByRole('button', { name: 'Avanzar con 2 vehículo(s)' })
      .click()
    // La nota es opcional: sin escribir nada, la acción deja la del embarque.
    await page.getByRole('button', { name: 'Confirmar' }).click()

    for (const m of fx.members) {
      await expect
        .poll(() => embarqueVehicleFacts(m.id).stateId)
        .toBe(fx.toPhaseId)
      expect(lastStateHistoryNote(m.id)).toMatch(
        new RegExp(
          `^Llegó en el embarque ${fx.reference}, \\d{2}/\\d{2}/\\d{4}$`,
        ),
      )
    }
  })
})

test.afterAll(() => cleanupLinksFixture())

test('un enlace viejo a /logistica/embarques/<id> llega al grupo de la referencia de ese embarque', async ({
  page,
}) => {
  const legacy = createLinksFixture().legacy
  expect(legacy.id).not.toBe('')
  await page.goto(`/logistica/embarques/${legacy.id}`)
  await expect(page).toHaveURL(
    new RegExp(
      `/logistica/embarques/grupo\\?ref=${encodeURIComponent(legacy.reference)}$`,
    ),
  )
  await expect(
    page.getByRole('heading', { name: legacy.reference }),
  ).toBeVisible()

  // Un id que no es de ningún embarque cae en la hoja.
  await page.goto('/logistica/embarques/00000000-0000-4000-8000-000000000000')
  await expect(page).toHaveURL(/\/logistica\/embarques$/)
  await expect(page.getByRole('heading', { name: 'Embarques' })).toBeVisible()
})

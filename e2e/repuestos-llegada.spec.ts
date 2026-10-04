import { expect, test, type Page } from '@playwright/test'
import {
  LLEGADA_ETA_TEXT,
  arrivalAuditCount,
  cleanupLlegadaByPrefix,
  createLlegadaFixture,
  markArrivalPhase,
  markedArrivalPhases,
  partItemStateName,
  projectArrivedOn,
  setVehicleStateSort,
  vehicleStateSort,
  type LlegadaFixture,
} from './fixtures/db'

/**
 * Verificación en vivo de B5 (`docs/repuestos-y-flujos.md` §8, §12): la llegada
 * del vehículo. Marcar la fase desde el inspector, ver la fecha en el proyecto y
 * en la hoja, la fecha manual de un externo, el requisito `project.vehicle_arrived`
 * y los proyectos cerrados, que `/repuestos` oculta por defecto.
 *
 * Una fixture por test (dos fases de vehículos, un vehículo con su llegada
 * estimada, tres proyectos y una fase de repuestos que pide la llegada): nada del
 * seed se toca y cada test empieza igual, **sin ninguna fase marcada**.
 */

let fx: LlegadaFixture

test.beforeEach(() => {
  fx = createLlegadaFixture()
})
test.afterEach(() => {
  cleanupLlegadaByPrefix()
})
test.afterAll(() => cleanupLlegadaByPrefix())

function card(page: Page) {
  return page.getByRole('region', { name: 'Llegada del vehículo' })
}

function group(page: Page, text: string) {
  return page.locator('th[scope="colgroup"]', { hasText: text })
}

/** Hoy en Bolivia como `dd/mm/aaaa`: la fecha que la base le pone a una llegada de hoy. */
function boliviaToday(): string {
  const iso = new Date().toLocaleDateString('en-CA', {
    timeZone: 'America/La_Paz',
  })
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

test('elegir una segunda fase de llegada desmarca la primera, y «Ninguna» las desmarca todas', async ({
  page,
}) => {
  // E3 (docs/flujos-por-origen.md §3.7): la fase de llegada ya no es una casilla del
  // inspector de cada fase sino un selector del bloque «Conexiones» de los ajustes del
  // flujo. La regla es la de B5: sólo una cuenta.
  await page.goto('/configuracion/flujos')
  const selector = page.getByLabel('Fase de llegada del vehículo')
  await expect(selector).toBeVisible()
  await expect(selector).toHaveValue('')

  // El selector se confirma contra el servidor: se espera a que la base lo registre.
  await selector.selectOption({ label: fx.phaseNames.a })
  await expect.poll(() => markedArrivalPhases()).toEqual([fx.phaseNames.a])

  // La segunda: la primera deja de contar, en la misma operación.
  await selector.selectOption({ label: fx.phaseNames.b })
  await expect.poll(() => markedArrivalPhases()).toEqual([fx.phaseNames.b])

  // …y las dos quedaron auditadas: A se marcó y se desmarcó.
  expect(arrivalAuditCount(fx.phases.a, true)).toBe(1)
  expect(arrivalAuditCount(fx.phases.a, false)).toBe(1)
  expect(arrivalAuditCount(fx.phases.b, true)).toBe(1)

  // Recargar muestra la que quedó.
  await page.reload()
  await expect(page.getByLabel('Fase de llegada del vehículo')).toHaveValue(
    fx.phases.b,
  )

  // «Ninguna» desmarca la que contaba.
  await page
    .getByLabel('Fase de llegada del vehículo')
    .selectOption({ label: 'Ninguna' })
  await expect.poll(() => markedArrivalPhases()).toEqual([])
  expect(arrivalAuditCount(fx.phases.b, false)).toBe(1)
})

test('mover el vehículo a la fase marcada muestra la fecha en su proyecto, y desbloquea el requisito', async ({
  page,
}) => {
  markArrivalPhase(fx.ownerId, fx.phases.a)
  expect(markedArrivalPhases()).toEqual([fx.phaseNames.a])
  const project = `/repuestos/proyectos/${fx.projects.linked}`

  // Antes: no llegó, y se ve la estimada. En la hoja y en el proyecto.
  await page.goto(project)
  await expect(card(page)).toContainText('Aún no llegó')
  await expect(card(page)).toContainText(`Estimada ${LLEGADA_ETA_TEXT}`)
  await page.goto(`/repuestos?cliente=${encodeURIComponent(fx.clients.linked)}`)
  await expect(group(page, 'E2E B5 Vehículo')).toContainText('Aún no llegó')
  await expect(group(page, 'E2E B5 Vehículo')).toContainText(
    `Estimada ${LLEGADA_ETA_TEXT}`,
  )

  // El requisito project.vehicle_arrived bloquea el repuesto hasta la llegada.
  await page.goto(project)
  await page
    .locator('tr[data-item-row]', { hasText: 'E2E B5 Repuesto' })
    .locator('[data-field="state"]')
    .getByRole('button')
    .click()
  await page
    .getByRole('combobox', { name: 'Mover a la fase' })
    .selectOption({ label: fx.partNames.dest })
  await page.keyboard.press('Enter')
  const alert = page.getByRole('alert').filter({ hasText: 'No se pudo mover' })
  await expect(alert).toContainText('Faltan datos obligatorios')
  await expect(alert).toContainText('Llegó el vehículo')
  expect(partItemStateName(fx.items.linked)).toBe(fx.partNames.init)

  // El vehículo entra a la fase marcada (la pantalla de logística de siempre).
  await page.goto(`/logistica/vehiculo/${fx.vehicle}`)
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  await page.getByRole('button', { name: new RegExp(fx.phaseNames.a) }).click()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await page.waitForLoadState('networkidle')

  // Después: la fecha de hoy en Bolivia, en el proyecto y en la hoja.
  await page.goto(project)
  await expect(card(page)).toContainText(`Llegó ${boliviaToday()}`)
  await expect(card(page)).not.toContainText('Estimada')
  await page.goto(`/repuestos?cliente=${encodeURIComponent(fx.clients.linked)}`)
  await expect(group(page, 'E2E B5 Vehículo')).toContainText(
    `Llegó ${boliviaToday()}`,
  )

  // Reordenar las fases no mueve la fecha.
  const sortA = vehicleStateSort(fx.phases.a)
  setVehicleStateSort(fx.phases.a, sortA + 5000)
  await page.goto(project)
  await expect(card(page)).toContainText(`Llegó ${boliviaToday()}`)
  setVehicleStateSort(fx.phases.a, sortA)

  // Y el repuesto, que estaba bloqueado, ahora se mueve.
  await page
    .locator('tr[data-item-row]', { hasText: 'E2E B5 Repuesto' })
    .locator('[data-field="state"]')
    .getByRole('button')
    .click()
  await page
    .getByRole('combobox', { name: 'Mover a la fase' })
    .selectOption({ label: fx.partNames.dest })
  await page.keyboard.press('Enter')
  await expect
    .poll(() => partItemStateName(fx.items.linked))
    .toBe(fx.partNames.dest)
})

test('un proyecto externo usa la fecha manual, que se carga y se quita desde su tarjeta', async ({
  page,
}) => {
  await page.goto(`/repuestos/proyectos/${fx.projects.external}`)
  await expect(card(page)).toContainText('Sin fecha de llegada')
  await expect(card(page)).toContainText('Fuera del inventario')

  await card(page)
    .getByLabel('Fecha de llegada del vehículo')
    .fill('05/10/2026')
  await card(page).getByRole('button', { name: 'Guardar fecha' }).click()
  await expect(card(page)).toContainText('Llegó 05/10/2026')
  expect(projectArrivedOn(fx.projects.external)).toBe('2026-10-05')

  // Una fecha que no existe no llega a la base.
  await card(page)
    .getByLabel('Fecha de llegada del vehículo')
    .fill('31/02/2026')
  await card(page).getByRole('button', { name: 'Guardar fecha' }).click()
  await expect(card(page)).toContainText('Llegó 05/10/2026')
  expect(projectArrivedOn(fx.projects.external)).toBe('2026-10-05')

  await card(page).getByRole('button', { name: 'Quitar' }).click()
  await expect(card(page)).toContainText('Sin fecha de llegada')
  expect(projectArrivedOn(fx.projects.external)).toBeNull()

  // La hoja la dice igual, desde la misma regla.
  await page.goto(
    `/repuestos?cliente=${encodeURIComponent(fx.clients.external)}`,
  )
  await expect(group(page, fx.labels.external)).toContainText(
    'Sin fecha de llegada',
  )
})

test('la hoja oculta los proyectos cerrados por defecto, y «Incluir cerrados» los trae (en la URL)', async ({
  page,
}) => {
  const cliente = encodeURIComponent(fx.clients.closed)
  await page.goto(`/repuestos?cliente=${cliente}`)
  await expect(group(page, fx.labels.closed)).toHaveCount(0)
  await expect(
    page.getByText('Ningún repuesto coincide con estos filtros'),
  ).toBeVisible()
  await expect(
    page.getByText('Los proyectos cerrados no se muestran'),
  ).toBeVisible()

  // El filtro: un clic, y queda en la URL (sobrevive a recargar).
  await page.getByText('Proyectos cerrados', { exact: true }).first().click()
  await page.getByRole('button', { name: 'Incluir cerrados' }).click()
  await expect(page).toHaveURL(/cerrados=1/)
  await expect(group(page, fx.labels.closed)).toContainText('Cerrado')
  await page.reload()
  await expect(page).toHaveURL(/cerrados=1/)
  await expect(group(page, fx.labels.closed)).toBeVisible()

  // Los abiertos no dependen del filtro.
  await page.goto(
    `/repuestos?cliente=${encodeURIComponent(fx.clients.external)}`,
  )
  await expect(group(page, fx.labels.external)).toBeVisible()
})

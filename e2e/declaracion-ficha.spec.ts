import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDeclaracionFicha,
  createDeclaracionFicha,
  customsDeclarationCount,
  setPhaseCustomsWindowBehindTheApp,
  vehicleCustomsFacts,
  vehicleCustomsRemovedCount,
  type DeclaracionFichaFixture,
} from './fixtures/db'

/**
 * La declaración de aduana se gestiona desde la ficha del vehículo (`/logistica/vehiculo/[id]`) como el
 * transporte: crear una DUI que ya lo incluya, sumarlo a una existente, editar sus datos y sacarlo.
 * Borrar la declaración entera sigue sólo en `/logistica/declaraciones/[id]`.
 *
 * El rechazo lo decide la base (la ventana de la fase de H8, el número y el vehículo únicos; la
 * conducta por la API: `pnpm verify:leaks`); lo que se prueba acá es lo que ve la persona: que la
 * ficha refleja el cambio al toque, que con la ventana de la fase apagada la acción no se ofrece y se
 * dice por qué, y que «crear con este vehículo» es todo o nada.
 *
 * Fases, vehículos y declaraciones propios (`E2E DF`, lote y número `E2E-DF-`): nada del seed se toca.
 */

let fx: DeclaracionFichaFixture
test.beforeEach(() => {
  fx = createDeclaracionFicha()
})
test.afterEach(() => cleanupDeclaracionFicha())

/** Un aviso de sonner con ese texto (el mismo patrón que `contenedor-ventana.spec.ts`). */
function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** La tarjeta «Declaración de aduana» de la ficha (no la fila de «Pertenece a», que no es un título). */
function customsCard(page: Page): Locator {
  return page.locator('div.card').filter({
    has: page.getByRole('heading', { name: 'Declaración de aduana' }),
  })
}

async function openFicha(page: Page, vehicleId: string): Promise<Locator> {
  await page.goto(`/logistica/vehiculo/${vehicleId}`)
  const card = customsCard(page)
  await expect(card).toBeVisible()
  return card
}

test('crear una DUI desde la ficha con este vehículo, editarla y sacarlo: la ficha lo refleja sin recargar', async ({
  page,
}) => {
  const dui = `${fx.duiPrefix}-NUEVA`
  const card = await openFicha(page, fx.open.id)
  await expect(card.getByText('Sin declaración asignada')).toBeVisible()

  // Crear: la DUI nace con el vehículo (todo o nada, en una RPC).
  await card.getByRole('button', { name: 'Crear con este vehículo' }).click()
  await expect(
    page.getByText('Nueva declaración con este vehículo'),
  ).toBeVisible()
  await page.locator('input[name="dui_number"]').fill(dui)
  await page.getByRole('button', { name: 'Guardar declaración' }).click()
  await expect(toast(page, 'Declaración creada')).toBeVisible()

  // La ficha cambia sin recargar: la tarjeta con la DUI y «Pertenece a» con su enlace.
  await expect(card.getByRole('link', { name: dui })).toBeVisible()
  await expect(card.getByText('Sin declaración asignada')).toHaveCount(0)
  await expect(page.getByRole('link', { name: new RegExp(dui) })).toHaveCount(2)
  expect(vehicleCustomsFacts(fx.open.id)).toEqual({
    dui,
    vehicles: 1,
    warehouse: null,
  })

  // Editar: avisa que la DUI es de todos sus vehículos (acá, sólo éste).
  await card.getByRole('button', { name: 'Editar datos' }).click()
  await expect(page.getByRole('note')).toContainText(
    'ampara sólo a este vehículo',
  )
  await page.locator('input[name="customs_warehouse"]').fill('Recinto E2E DF')
  await page.getByRole('button', { name: 'Guardar declaración' }).click()
  await expect(toast(page, 'Declaración actualizada')).toBeVisible()
  await expect(card.getByText('Recinto E2E DF')).toBeVisible()
  expect(vehicleCustomsFacts(fx.open.id)?.warehouse).toBe('Recinto E2E DF')

  // Sacarlo: pide confirmación; la DUI no se borra, el vínculo se da de baja.
  await card.getByRole('button', { name: 'Sacar de la declaración' }).click()
  await expect(page.getByText(`¿Sacar este vehículo de ${dui}?`)).toBeVisible()
  await page.getByRole('button', { name: 'Sacar', exact: true }).click()
  await expect(toast(page, 'Vehículo sacado de la declaración')).toBeVisible()
  await expect(card.getByText('Sin declaración asignada')).toBeVisible()
  expect(vehicleCustomsFacts(fx.open.id)).toBeNull()
  expect(vehicleCustomsRemovedCount(fx.open.id)).toBe(1)
  expect(customsDeclarationCount(dui)).toBe(1)
})

test('con la ventana de la fase apagada no se ofrece crear ni sumar, se dice por qué, y encenderla lo devuelve', async ({
  page,
}) => {
  const card = await openFicha(page, fx.closed.id)
  await expect(card.getByText('Sin declaración asignada')).toBeVisible()
  await expect(card).toContainText(
    `En «${fx.phases.closedName}» no se arma la declaración de aduana`,
  )
  await expect(
    card.getByRole('button', { name: 'Crear con este vehículo' }),
  ).toHaveCount(0)
  await expect(
    card.getByRole('button', { name: 'Sumar a una existente' }),
  ).toHaveCount(0)

  // Quien configura la fase la enciende: la ficha vuelve a ofrecerlo, sin copia de la regla en la pantalla.
  setPhaseCustomsWindowBehindTheApp(fx.phases.closedId, true)
  await page.reload()
  await expect(
    customsCard(page).getByRole('button', { name: 'Crear con este vehículo' }),
  ).toBeVisible()
  await expect(customsCard(page)).not.toContainText('no se arma la declaración')
})

test('sumarlo a una DUI existente: la ficha la muestra con sus vehículos, y una DUI repetida al crear no deja nada a medias', async ({
  page,
}) => {
  const card = await openFicha(page, fx.open.id)

  // Crear con un número que ya existe: la base lo rechaza con su mensaje y NO queda una DUI huérfana.
  await card.getByRole('button', { name: 'Crear con este vehículo' }).click()
  await page.locator('input[name="dui_number"]').fill(fx.existingDui)
  await page.getByRole('button', { name: 'Guardar declaración' }).click()
  await expect(
    toast(page, 'Ya existe una declaración con ese número de DUI.'),
  ).toBeVisible()
  expect(customsDeclarationCount(fx.existingDui)).toBe(1)
  expect(vehicleCustomsFacts(fx.open.id)).toBeNull()
  await page.getByRole('button', { name: 'Cancelar' }).click()

  // Sumarlo a la existente.
  await card.getByRole('button', { name: 'Sumar a una existente' }).click()
  await page
    .locator('select[name="declaration_id"]')
    .selectOption({ label: `${fx.existingDui} · 1 vehículo` })
  await page.getByRole('button', { name: 'Sumar', exact: true }).click()
  await expect(toast(page, 'Vehículo sumado a la declaración')).toBeVisible()
  await expect(card.getByRole('link', { name: fx.existingDui })).toBeVisible()
  await expect(card.getByText('Vehículos en la declaración')).toBeVisible()
  expect(vehicleCustomsFacts(fx.open.id)).toEqual({
    dui: fx.existingDui,
    vehicles: 2,
    warehouse: null,
  })

  // Editar avisa que el cambio alcanza a los 2 vehículos de esa DUI.
  await card.getByRole('button', { name: 'Editar datos' }).click()
  await expect(page.getByRole('note')).toContainText('ampara a 2 vehículos')
})

test('con la pantalla vieja (la fase se cerró mientras tanto) la base rechaza al crear, el mensaje se lee entero y no queda una DUI huérfana', async ({
  page,
}) => {
  const dui = `${fx.duiPrefix}-TARDE`
  const card = await openFicha(page, fx.open.id)
  await card.getByRole('button', { name: 'Crear con este vehículo' }).click()
  await page.locator('input[name="dui_number"]').fill(dui)

  // Mientras la pantalla está abierta alguien apaga la ventana de la fase.
  setPhaseCustomsWindowBehindTheApp(fx.phases.openId, false)
  await page.getByRole('button', { name: 'Guardar declaración' }).click()

  const message = toast(page, 'No se guardó el cambio')
  await expect(message).toBeVisible()
  await expect(message).toContainText(fx.phases.openName)
  await expect(message).toContainText(`lote ${fx.open.lot}`)
  await expect(message).toContainText('Lo que ya tiene se conserva')
  // Todo o nada: ni la declaración ni el vínculo.
  expect(customsDeclarationCount(dui)).toBe(0)
  expect(vehicleCustomsFacts(fx.open.id)).toBeNull()
})

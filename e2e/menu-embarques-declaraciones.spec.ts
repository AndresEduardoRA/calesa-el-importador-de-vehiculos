import { expect, test, type Page } from '@playwright/test'
import {
  cleanupLinksFixture,
  createLinksFixture,
  type LinksFixture,
} from './fixtures/db'

/**
 * La revocación de la política del 2026-09-23 (`docs/DECISIONES.md`, 2026-10-05): embarques y
 * declaraciones vuelven a verse. Lo que mide esto, como el dueño y sobre un embarque y una declaración que el spec crea (el seed no trae logística):
 *
 *  - el MENÚ de Logística tiene «Embarques» y «Declaraciones» (grupo «Se agrupan en»);
 *  - el recorrido de IDA Y VUELTA con cada uno: menú → la hoja → la declaración o el embarque →
 *    un vehículo (la ficha `/vehiculos/usa/[id]`) → y de vuelta a donde estaba por la fila
 *    «Declaración» o «Embarque» de esa ficha;
 *  - «Pertenece a» en la ficha de logística lleva a los mismos destinos;
 *  - los 308 de compatibilidad (H14) no caen en una ruta que no existe.
 *
 * Lo que la base rechaza o expone por la API lo miden `pnpm verify:leaks` (F42) y las sondas de
 * `test/sql-parity`; acá, lo que hace la persona.
 */

let links: LinksFixture

test.beforeAll(() => {
  links = createLinksFixture()
})
test.afterAll(() => cleanupLinksFixture())

/** El enlace visible a ese destino (la ficha lo dibuja en más de un armado según el ancho). */
function link(page: Page, href: string) {
  return page.locator(`a[href="${href}"]:visible`).first()
}

function menu(page: Page) {
  return page.locator('aside nav')
}

/** En la ficha USA, «Logística» es un grupo plegado: sus filas «Embarque» y «Declaración» se ven al abrirlo. */
async function openLogisticsGroup(page: Page) {
  await page
    .locator('summary')
    .filter({ hasText: /^\s*Logística\s*$/ })
    .first()
    .click()
}

test('el menú de Logística ofrece Embarques y Declaraciones', async ({
  page,
}) => {
  await page.goto('/logistica')
  await expect(menu(page).getByText('Se agrupan en')).toBeVisible()
  await expect(
    menu(page).getByRole('link', { name: 'Embarques' }),
  ).toHaveAttribute('href', '/logistica/embarques')
  await expect(
    menu(page).getByRole('link', { name: /^Declaraciones/ }),
  ).toHaveAttribute('href', '/logistica/declaraciones')
})

test('declaración: del menú a una declaración, a un vehículo y de vuelta', async ({
  page,
}) => {
  const fx = links.declaration
  expect(
    fx.id,
    'la seed trae una declaración con un vehículo en curso',
  ).not.toBe('')
  const declaration = `/logistica/declaraciones/${fx.id}`
  const vehicle = `/vehiculos/usa/${fx.vehicleId}`

  // Ida: menú → hoja → la declaración.
  await page.goto('/logistica')
  await menu(page)
    .getByRole('link', { name: /^Declaraciones/ })
    .click()
  await expect(page).toHaveURL(/\/logistica\/declaraciones$/)
  await link(page, declaration).click()
  await expect(page).toHaveURL(new RegExp(`${declaration}$`))
  await expect(page.getByText(fx.duiNumber).first()).toBeVisible()

  // La declaración → uno de sus vehículos (la ficha).
  await link(page, vehicle).click()
  await expect(page).toHaveURL(new RegExp(`${vehicle}$`))

  // Vuelta: la fila «Declaración» de la ficha lleva a la misma declaración.
  await openLogisticsGroup(page)
  await link(page, declaration).click()
  await expect(page).toHaveURL(new RegExp(`${declaration}$`))
  await expect(page.getByText(fx.duiNumber).first()).toBeVisible()
})

test('embarque: del menú a un embarque, a un vehículo y de vuelta', async ({
  page,
}) => {
  const fx = links.shipment
  expect(
    fx.reference,
    'la seed trae un embarque con un vehículo en curso',
  ).not.toBe('')
  const group = `/logistica/embarques/grupo?ref=${encodeURIComponent(fx.reference)}`
  const vehicle = `/vehiculos/usa/${fx.vehicleId}`

  // Ida: menú → hoja → el embarque.
  await page.goto('/logistica')
  await menu(page).getByRole('link', { name: 'Embarques' }).click()
  await expect(page).toHaveURL(/\/logistica\/embarques$/)
  await link(page, group).click()
  await expect(page).toHaveURL(/\/logistica\/embarques\/grupo\?ref=/)
  await expect(page.getByRole('heading', { name: fx.reference })).toBeVisible()

  // El embarque → uno de sus vehículos (la ficha).
  await link(page, vehicle).click()
  await expect(page).toHaveURL(new RegExp(`${vehicle}$`))

  // Vuelta: la fila «Embarque» de la ficha lleva al mismo embarque.
  await openLogisticsGroup(page)
  await link(page, group).click()
  await expect(page).toHaveURL(/\/logistica\/embarques\/grupo\?ref=/)
  await expect(page.getByRole('heading', { name: fx.reference })).toBeVisible()
})

test('«Pertenece a» en la ficha de logística lleva al embarque y a la declaración', async ({
  page,
}) => {
  const ship = links.shipment
  await page.goto(`/logistica/vehiculo/${ship.vehicleId}`)
  const card = page.locator('section, div').filter({
    has: page.getByRole('heading', { name: 'Pertenece a' }),
  })
  await expect(card.first()).toBeVisible()
  await link(
    page,
    `/logistica/embarques/grupo?ref=${encodeURIComponent(ship.reference)}`,
  ).click()
  await expect(page).toHaveURL(/\/logistica\/embarques\/grupo\?ref=/)

  const decl = links.declaration
  await page.goto(`/logistica/vehiculo/${decl.vehicleId}`)
  await link(page, `/logistica/declaraciones/${decl.id}`).click()
  await expect(page).toHaveURL(
    new RegExp(`/logistica/declaraciones/${decl.id}$`),
  )
})

test('la cadena trae la columna «Pertenece a» y filtra por la referencia del embarque', async ({
  page,
}) => {
  const fx = links.shipment
  await page.goto(
    `/logistica/cadena?embarque=${encodeURIComponent(fx.reference.toLowerCase())}`,
  )
  await expect(
    page.getByRole('columnheader', { name: 'Pertenece a' }),
  ).toBeVisible()
  // El vehículo con esa referencia está, aunque la URL la traiga en minúsculas; y la referencia
  // se ve en su fila con el enlace al embarque.
  await expect(page.getByText(fx.vehicleName).first()).toBeVisible()
  await expect(
    link(
      page,
      `/logistica/embarques/grupo?ref=${encodeURIComponent(fx.reference)}`,
    ),
  ).toBeVisible()
})

test('los 308 de compatibilidad (H14) llegan a una ruta que existe', async ({
  page,
}) => {
  const decl = links.declaration
  // /logistica/nacionalizacion?open=<id> encadena dos redirects y aterriza en el detalle.
  await page.goto(`/logistica/nacionalizacion?open=${decl.id}`)
  await expect(page).toHaveURL(
    new RegExp(`/logistica/declaraciones/${decl.id}$`),
  )
  await expect(page.getByText(decl.duiNumber).first()).toBeVisible()

  // /logistica/declaraciones?open=<id> también.
  await page.goto(`/logistica/declaraciones?open=${decl.id}`)
  await expect(page).toHaveURL(
    new RegExp(`/logistica/declaraciones/${decl.id}$`),
  )
})

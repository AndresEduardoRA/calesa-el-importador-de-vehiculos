import { expect, test, type Browser, type Page } from '@playwright/test'
import {
  cleanupLogisticsByKey,
  createLogisticsByKey,
  destinationPortOf,
  grantH11RoleToAdvisor,
  H11_ADVISOR_EMAIL,
  H11_ROLE_NAME,
  h11RoleKeys,
  type LogisticsByKeyFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * H11 de `docs/DECISIONES.md` › «Flujos por origen», en vivo: la sección Logística se abre por CLAVE, no por rol.
 * El dueño crea un rol desde `/configuracion/roles` con sólo «Entrar a la sección Logística», se lo da
 * a un asesor, y el asesor:
 *
 *  - ve el menú «Logística» y, adentro, Bandeja, La cadena, ¿Dónde está?, Embarques, Declaraciones y
 *    Archivos —no Medición, que pide «todos»—;
 *  - en las cinco pantallas de trabajo ve SU vehículo (lo registró él) y no el ajeno, sin ningún botón
 *    que escriba; la ficha del ajeno da 404;
 *  - con «Editar el transporte del vehículo» (que el dueño suma desde la misma pantalla) edita el
 *    transporte de su embarque.
 *
 * Y un asesor sin claves de logística sigue sin ver la sección. Lo que la base deja hacer con cada
 * combinación de claves lo mide F43 de `pnpm verify:leaks`; acá, lo que la persona ve y hace.
 */

const PLAIN_ADVISOR_EMAIL = 'asesor2@importadora.bo'

async function asUser(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  })
  const page = await context.newPage()
  await loginAs(page, email)
  return page
}

function groupHref(reference: string): string {
  return `/logistica/embarques/grupo?ref=${encodeURIComponent(reference)}`
}

/** Selecciona un rol en la lista de `/configuracion/roles`. */
async function openRole(page: Page): Promise<void> {
  await page.goto('/configuracion/roles')
  await page.getByRole('button', { name: new RegExp(H11_ROLE_NAME) }).click()
}

let fx: LogisticsByKeyFixture

test.beforeEach(() => {
  fx = createLogisticsByKey()
})

test.afterEach(() => {
  cleanupLogisticsByKey()
})

test('un rol creado en /configuracion/roles con sólo la clave de la sección ve sus vehículos en las cinco pantallas sin poder actuar, y con la de transporte edita su embarque', async ({
  page,
  browser,
}) => {
  // ── 1. El dueño crea el rol desde la pantalla ─────────────────────────────
  await page.goto('/configuracion/roles')
  await page.getByRole('button', { name: 'Nuevo rol' }).click()
  // El modal: el detalle del rol seleccionado detrás también tiene su matriz.
  const createForm = page
    .locator('form')
    .filter({ has: page.getByPlaceholder('Asesor de logística') })
  await createForm.getByPlaceholder('Asesor de logística').fill(H11_ROLE_NAME)
  await createForm
    .getByRole('switch', { name: 'Entrar a la sección Logística' })
    .click()
  await createForm.getByRole('button', { name: 'Crear rol' }).click()
  await expect.poll(() => h11RoleKeys()).toEqual(['logistics.section.read'])

  // El bloque «Flujos» lo cuenta (H11, parte S).
  await openRole(page)
  const section = page.locator('[data-logistics="section"]')
  await expect(
    section.getByText(
      'Entra: Bandeja del día, La cadena, ¿Dónde está?, Embarques, Declaraciones y Archivos',
    ),
  ).toBeVisible()
  await expect(section.getByText('Sólo sus vehículos')).toBeVisible()
  await expect(
    page
      .locator('[data-logistics="shipments"]')
      .getByText('No', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText('Este rol entra')).toBeVisible()

  grantH11RoleToAdvisor()

  // ── 2. El asesor entra a la sección y ve sólo lo suyo, sin actuar ────────
  const advisor = await asUser(browser, H11_ADVISOR_EMAIL)

  await expect(
    advisor.getByRole('link', { name: 'Logística', exact: true }).first(),
  ).toBeVisible()

  // La cadena
  await advisor.goto(`/logistica/cadena?q=${encodeURIComponent('E2E H11')}`)
  await expect(advisor.getByText(fx.own.name).first()).toBeVisible()
  await expect(advisor.getByText(fx.other.name)).toHaveCount(0)
  await expect(advisor.locator('button[title^="Avanzar a"]')).toHaveCount(0)
  // El menú: todo menos Medición.
  const nav = advisor.locator('aside')
  for (const item of [
    'Bandeja del día',
    'La cadena',
    '¿Dónde está?',
    'Embarques',
    'Archivos',
  ]) {
    await expect(nav.getByRole('link', { name: item })).toBeVisible()
  }
  await expect(nav.getByRole('link', { name: /^Declaraciones/ })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Medición' })).toHaveCount(0)

  // ¿Dónde está?
  await advisor.goto(`/logistica/donde-esta?q=${encodeURIComponent('E2E H11')}`)
  await expect(advisor.getByText(fx.own.name).first()).toBeVisible()
  await expect(advisor.getByText(fx.other.name)).toHaveCount(0)

  // Embarques: la hoja y la página del grupo propio, de sólo lectura.
  await advisor.goto('/logistica/embarques')
  await expect(advisor.getByText(fx.own.reference).first()).toBeVisible()
  await expect(advisor.getByText(fx.other.reference)).toHaveCount(0)
  await expect(
    advisor.getByRole('button', { name: 'Nuevo embarque' }),
  ).toHaveCount(0)
  await advisor.goto(groupHref(fx.own.reference))
  await expect(
    advisor.getByRole('heading', { name: fx.own.reference }),
  ).toBeVisible()
  await expect(
    advisor.getByRole('button', { name: 'Editar transporte' }),
  ).toHaveCount(0)

  // Declaraciones
  await advisor.goto('/logistica/declaraciones')
  await expect(advisor.getByText(fx.own.dui).first()).toBeVisible()
  await expect(advisor.getByText(fx.other.dui)).toHaveCount(0)
  await expect(
    advisor.getByRole('button', { name: /Nueva declaración/ }),
  ).toHaveCount(0)

  // Archivos: el documento por revisar del propio, sin la acción «Revisar».
  await advisor.goto('/logistica/archivos')
  await expect(advisor.getByText(fx.own.name).first()).toBeVisible()
  await expect(advisor.getByText(fx.other.name)).toHaveCount(0)
  await expect(advisor.getByRole('link', { name: 'Revisar' })).toHaveCount(0)

  // La ficha del ajeno y Medición no existen para él.
  const foreign = await advisor.goto(`/logistica/vehiculo/${fx.other.id}`)
  expect(foreign?.status()).toBe(404)
  const own = await advisor.goto(`/logistica/vehiculo/${fx.own.id}`)
  expect(own?.status()).toBe(200)
  const metrics = await advisor.goto('/logistica/medicion')
  expect(metrics?.status()).toBe(404)

  // ── 3. El dueño le suma la clave de transporte desde la misma pantalla ───
  await openRole(page)
  await page
    .getByRole('switch', { name: 'Editar el transporte del vehículo' })
    .click()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect
    .poll(() => h11RoleKeys())
    .toEqual(['logistics.section.read', 'logistics.transport.write'])
  await page.reload()
  await page.getByRole('button', { name: new RegExp(H11_ROLE_NAME) }).click()
  await expect(
    page
      .locator('[data-logistics="shipments"]')
      .getByText(/^Crea embarques, suma o saca vehículos/),
  ).toBeVisible()

  // ── 4. El asesor edita el transporte de su embarque ──────────────────────
  await advisor.goto(groupHref(fx.own.reference))
  await advisor.getByRole('button', { name: 'Editar transporte' }).click()
  const form = advisor.getByRole('form', {
    name: `Editar el transporte del embarque ${fx.own.reference}`,
  })
  await expect(form).toBeVisible()
  await form
    .locator('select[name="destination_port"]')
    .selectOption(fx.destination.id)
  await form.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => destinationPortOf(fx.own.id)).toBe(fx.destination.id)
  // El ajeno no se tocó (no está en su embarque, ni lo ve).
  expect(destinationPortOf(fx.other.id)).not.toBe(fx.destination.id)

  await advisor.context().close()
})

test('un asesor sin claves de logística sigue sin ver la sección', async ({
  browser,
}) => {
  const advisor = await asUser(browser, PLAIN_ADVISOR_EMAIL)
  await expect(
    advisor.getByRole('link', { name: 'Logística', exact: true }),
  ).toHaveCount(0)
  const res = await advisor.goto('/logistica/cadena')
  expect(res?.status()).toBe(404)
  await advisor.context().close()
})

import { expect, test } from '@playwright/test'
import {
  arrivePendingItem,
  cleanupEsperasFixture,
  createEsperasFixture,
  partItemStateName,
  removeAdminPartsRead,
  restoreAdminPartsRead,
  setEsperasCarrier,
  tryMoveEsperasVehicle,
  tryMovePartItem,
  vehicleStateOf,
  type EsperasFixture,
} from './fixtures/db'
import { waitForItemDrawer } from './fixtures/drawer'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de E2 (`docs/flujos-por-origen.md` §3.2–§3.6, §12): las esperas se
 * EVALÚAN, y los lectores las muestran ANTES de confirmar.
 *
 * Una sola historia, con una espera en cada sentido (ver `createEsperasFixture`): un vehículo
 * en «origen» con tres repuestos —dos ya en «Instalado», uno todavía no—; «destino» espera a que
 * los repuestos lleguen a «Instalado» y pide la naviera (un DATO); «Listo», en Repuestos, espera
 * a que el vehículo llegue a «destino».
 *
 *  1. Como dueño: el selector de fase de la ficha USA, la tarjeta de decisión y el paso guiado de
 *     la ficha logística, y la cadena nombran lo que falta —el dato Y la espera, con los números—
 *     sin dejar confirmar; al cumplirse, el vehículo se mueve.
 *  2. Un admin SIN `parts.project.read` ve «Repuestos en «Instalado» (llegaron 2 de 3)» y nada
 *     más de esos repuestos.
 *  3. El otro sentido: el drawer de un repuesto muestra la espera a su vehículo, la base lo
 *     rechaza mientras el vehículo no llegó y lo deja pasar cuando llegó.
 */
let fx: EsperasFixture

test.beforeEach(() => {
  fx = createEsperasFixture()
})

test.afterEach(() => {
  restoreAdminPartsRead()
  cleanupEsperasFixture()
})

test.afterAll(() => {
  restoreAdminPartsRead()
  cleanupEsperasFixture()
})

const WAIT = (n: string) => `Repuestos en «${n}» (llegaron 2 de 3)`

test('el selector, la tarjeta, el paso guiado y la cadena muestran el dato y la espera antes de confirmar; al cumplirse, el vehículo se mueve', async ({
  page,
}) => {
  const label = WAIT(fx.names.pInstalado)

  // ── 1. El selector de fase de la ficha USA ──────────────────────────────
  await page.goto(`/vehiculos/usa/${fx.vehicleId}`)
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  const target = page.getByRole('button', {
    name: new RegExp(fx.names.vDest),
  })
  await expect(target).toBeDisabled()
  // El motivo está a la vista (no sólo en el tooltip) y nombra el dato Y la espera, con los números.
  await expect(target).toContainText('Naviera')
  await expect(target).toContainText(label)
  await expect(target).toHaveAttribute('title', /Naviera/)
  await expect(target).toHaveAttribute(
    'title',
    new RegExp(label.replace(/[()]/g, '\\$&')),
  )
  await page.keyboard.press('Escape')

  // ── 2. La tarjeta de decisión y el paso guiado de la ficha logística ────
  await page.goto(`/logistica/vehiculo/${fx.vehicleId}`)
  await expect(
    page.getByRole('heading', {
      name: `Falta Naviera y ${label} para entrar a ${fx.names.vDest}`,
    }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Destrabar y avanzar' }).click()
  const confirm = page.getByRole('button', { name: /^Confirmar y mover a/ })
  await expect(confirm).toBeDisabled()
  await expect(
    page.getByText('2 requisitos sin cumplir todavía.'),
  ).toBeVisible()
  await page.keyboard.press('Escape')

  // ── 3. La cadena ────────────────────────────────────────────────────────
  await page.goto(`/logistica/cadena?q=${encodeURIComponent(fx.lot)}`)
  await expect(page.getByText(label).first()).toBeVisible()
  await expect(page.getByText(/Naviera/).first()).toBeVisible()

  // ── 3b. La bandeja: el dato y la espera juntos, en la misma frase ───────
  await page.goto('/logistica')
  await expect(
    page.getByText(`Faltan Naviera y ${label}`).first(),
  ).toBeVisible()

  // ── 3c. El explicador de flujo: el detalle de la fase dice que espera a otro flujo ──
  await page.goto('/logistica/cadena')
  await page.getByRole('button', { name: 'Cómo funciona la logística' }).click()
  const explainer = page.getByRole('dialog', {
    name: 'Cómo funciona la logística',
  })
  await expect(explainer.locator('svg.animate-spin')).toHaveCount(0)
  // El detalle sólo se abre desde las fases de FUERA de la cadena: la fixture tiene una
  // («entrega») con una espera que sólo avisa.
  await explainer.getByRole('tab', { name: 'Venta y entrega' }).click()
  await explainer
    .getByRole('button', { name: new RegExp(fx.names.vEntrega) })
    .click()
  // El detalle es un `Modal` en un portal (sin rol `dialog`): se busca por su contenido.
  await expect(page.getByText('Espera a otro flujo')).toBeVisible()
  await expect(
    page.getByText(`Repuestos en «${fx.names.pInstalado}»`).first(),
  ).toBeVisible()
  await expect(page.getByText('solo avisa').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  // ── 4. La naviera sola no alcanza: la espera sigue frenando ─────────────
  setEsperasCarrier(fx)
  await page.goto(`/vehiculos/usa/${fx.vehicleId}`)
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  const stillBlocked = page.getByRole('button', {
    name: new RegExp(fx.names.vDest),
  })
  await expect(stillBlocked).toBeDisabled()
  await expect(stillBlocked).toContainText(label)
  await expect(stillBlocked).not.toContainText('Naviera')
  await page.keyboard.press('Escape')
  // La bandeja ya no menciona el dato, y el botón no dice «Subir» algo que no se sube.
  await page.goto('/logistica')
  await expect(page.getByText(`Falta ${label}`).first()).toBeVisible()
  await expect(page.getByText('Ver qué falta').first()).toBeVisible()
  // Y la base lo rechazaría igual, con las mismas palabras.
  expect(tryMoveEsperasVehicle(fx, fx.states.vDest)).toBe(
    `Faltan esperas obligatorias para "${fx.names.vDest}": ${label}`,
  )
  expect(vehicleStateOf(fx.vehicleId)).toBe(fx.states.vOrigin)

  // ── 5. Llega el repuesto que faltaba: el destino se habilita y se mueve ──
  arrivePendingItem(fx)
  await page.goto(`/vehiculos/usa/${fx.vehicleId}`)
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  const ready = page.getByRole('button', { name: new RegExp(fx.names.vDest) })
  await expect(ready).toBeEnabled()
  await ready.click()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect.poll(() => vehicleStateOf(fx.vehicleId)).toBe(fx.states.vDest)
})

test('un admin sin parts.project.read ve «Repuestos en «Instalado» (llegaron 2 de 3)» y nada más de esos repuestos', async ({
  browser,
}) => {
  setEsperasCarrier(fx)
  removeAdminPartsRead()
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  })
  const page = await context.newPage()
  try {
    await loginAs(page, 'admin@importadora.bo')
    const label = WAIT(fx.names.pInstalado)

    // La tarjeta de la ficha logística: sólo la espera (la naviera está cargada), con los números.
    await page.goto(`/logistica/vehiculo/${fx.vehicleId}`)
    await expect(
      page.getByRole('heading', {
        name: `Falta ${label} para entrar a ${fx.names.vDest}`,
      }),
    ).toBeVisible()
    // Ningún dato de los repuestos: ni su descripción ni su proyecto.
    await expect(page.locator('body')).not.toContainText(fx.secretDescription)
    await expect(page.locator('body')).not.toContainText('E2E Esp Cliente')

    // La cadena la cuenta como bloqueo, con el mismo motivo.
    await page.goto(`/logistica/cadena?q=${encodeURIComponent(fx.lot)}`)
    await expect(page.getByText(label).first()).toBeVisible()
    await expect(page.locator('body')).not.toContainText(fx.secretDescription)

    // Y la sección de repuestos no se le abre: no lee ninguno.
    const res = await page.goto(`/repuestos/proyectos/${fx.projectId}`)
    expect(res?.status()).toBe(404)
  } finally {
    restoreAdminPartsRead()
    await context.close()
  }
})

test('el drawer de un repuesto muestra la espera a su vehículo; la base lo rechaza mientras no llegó y lo deja pasar cuando llegó', async ({
  page,
}) => {
  await page.goto(
    `/repuestos/proyectos/${fx.projectId}?item=${fx.items.arrived1}`,
  )
  const drawer = await waitForItemDrawer(page)
  await expect(
    drawer.getByText(`Espera para pasar a «${fx.names.pListo}»`),
  ).toBeVisible()
  await expect(
    drawer.getByText(`Vehículo en «${fx.names.vDest}»`),
  ).toBeVisible()
  await expect(drawer.getByText('Frena', { exact: true })).toBeVisible()

  // La base lo rechaza mientras el vehículo no llegó a «destino», con las mismas palabras.
  const rejected = tryMovePartItem(fx, fx.items.arrived1, fx.states.pListo)
  expect(rejected).toBe(
    `Faltan esperas obligatorias para "${fx.names.pListo}": Vehículo en «${fx.names.vDest}»`,
  )
  expect(partItemStateName(fx.items.arrived1)).toBe(fx.names.pInstalado)

  // El vehículo llega a «destino» (la naviera cargada y el repuesto que faltaba, llegado).
  setEsperasCarrier(fx)
  arrivePendingItem(fx)
  expect(tryMoveEsperasVehicle(fx, fx.states.vDest)).toBe('ok')

  await page.reload()
  const drawerAfter = await waitForItemDrawer(page)
  await expect(drawerAfter.getByText('Cumplida', { exact: true })).toBeVisible()
  expect(tryMovePartItem(fx, fx.items.arrived1, fx.states.pListo)).toBe('ok')
  expect(partItemStateName(fx.items.arrived1)).toBe(fx.names.pListo)
})

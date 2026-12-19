import { expect, test, type Page } from '@playwright/test'

/**
 * Atrás y adelante del header hacen lo del navegador: la URL vuelve con sus
 * filtros. En 390px sólo está atrás. Se apagan cuando no hay a dónde ir.
 */
const LEADS = '/leads?q=ana'
const COTIZACIONES = '/cotizaciones?q=toyota'

const atras = (page: Page) =>
  page.getByRole('button', { name: 'Atrás', exact: true })
const adelante = (page: Page) =>
  page.getByRole('button', { name: 'Adelante', exact: true })

const ruta = (page: Page) => {
  const url = new URL(page.url())
  return url.pathname + url.search
}

/** Dos pantallas navegadas dentro de la app: la segunda, por el menú lateral. */
async function dosPantallas(page: Page) {
  await page.goto(LEADS)
  await page.locator(`a[href="/dashboard"]:visible`).first().click()
  await page.waitForURL('**/dashboard')
}

test('atrás y adelante respetan los filtros de la URL', async ({ page }) => {
  await page.goto(LEADS)
  // Primera pantalla de la sesión: no hay a dónde ir.
  await expect(atras(page)).toBeDisabled()
  await expect(adelante(page)).toBeDisabled()

  await page.goto(COTIZACIONES)
  await expect(atras(page)).toBeEnabled()
  await expect(adelante(page)).toBeDisabled()

  await atras(page).click()
  await expect.poll(() => ruta(page)).toBe(LEADS)
  await expect(atras(page)).toBeDisabled()
  await expect(adelante(page)).toBeEnabled()

  await adelante(page).click()
  await expect.poll(() => ruta(page)).toBe(COTIZACIONES)
  await expect(adelante(page)).toBeDisabled()
})

test('navegando dentro de la app los botones siguen el historial', async ({
  page,
}) => {
  await dosPantallas(page)
  await expect(atras(page)).toBeEnabled()

  await atras(page).click()
  await expect.poll(() => ruta(page)).toBe(LEADS)
  await expect(adelante(page)).toBeEnabled()

  await adelante(page).click()
  await expect.poll(() => ruta(page)).toBe('/dashboard')
})

test('en 390px sólo está atrás', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(LEADS)
  await page.goto(COTIZACIONES)

  await expect(adelante(page)).toBeHidden()
  await atras(page).click()
  await expect.poll(() => ruta(page)).toBe(LEADS)
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupProyectoByPrefix,
  createProyectoFixture,
  partItemExists,
  type ProyectoFixture,
} from './fixtures/db'
import { waitForItemDrawer, waitForItemDrawerClosed } from './fixtures/drawer'

/**
 * Dos defectos del drawer de un repuesto que destapó su helper e2e en B9
 * (`e2e/fixtures/drawer.ts`) y que se esquivaban en los specs en vez de arreglarse:
 *
 *  1. Abrir el drawer entre la action de una celda y su `router.refresh()` lo dejaba
 *     en «Cargando la línea de tiempo…» para siempre: la respuesta de la action y el
 *     refresh traían la página con la URL de antes (sin `?item=`), llegaban después de
 *     la navegación y nada volvía a pedir la línea de tiempo.
 *  2. Borrar el repuesto abierto dejaba su `?item=` en la URL.
 *
 * El helper `openItemDrawer` esquivaba la primera esperando a `data-saving`; ya no lo hace
 * (el atributo se quitó): este spec reproduce la secuencia que esa espera escondía. La
 * navegación a `?item=` se retrasa a propósito para que la carrera sea siempre, no a veces.
 */

let fx: ProyectoFixture

test.beforeEach(() => {
  fx = createProyectoFixture()
})
test.afterEach(() => {
  cleanupProyectoByPrefix()
})
test.afterAll(() => cleanupProyectoByPrefix())

function row(page: Page, text: string): Locator {
  return page
    .getByRole('region', { name: 'Repuestos del proyecto' })
    .locator('tr[data-item-row]', { hasText: text })
}

test('editar una celda y abrir el drawer de inmediato: la línea de tiempo llega (10 de 10)', async ({
  page,
}) => {
  // La navegación a `?item=` tarda más que la action de la celda: así la respuesta de la
  // action (que revalida con la URL de antes) y su `router.refresh()` caen siempre mientras
  // la navegación sigue en vuelo, no sólo cuando el servidor está lento.
  await page.route(
    /\/repuestos\/proyectos\/[^?]+\?(.*&)?item=/,
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400))
      await route.continue()
    },
  )
  await page.goto(`/repuestos/proyectos/${fx.projects.main}`)
  const faro = row(page, 'Faro delantero')
  const tracking = faro.locator('[data-field="tracking"]').getByRole('button')

  for (let i = 1; i <= 10; i++) {
    await tracking.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type(`TRK-CARRERA-${i}`)
    await page.keyboard.press('Enter')
    // Sin esperar a que la edición termine: la action y su refresh siguen en vuelo.
    await faro.getByRole('button', { name: /^Abrir / }).click()

    const drawer = await waitForItemDrawer(page)
    await expect(drawer.getByText('Cargando la línea de tiempo…')).toHaveCount(
      0,
    )
    await expect(
      drawer.getByRole('region', { name: 'Línea de tiempo' }),
    ).toBeVisible()
    // El valor guardado es el último que se tecleó.
    await expect(
      drawer.getByRole('group', { name: 'Tracking' }).getByRole('button'),
    ).toHaveText(`TRK-CARRERA-${i}`)

    await page.keyboard.press('Escape')
    await waitForItemDrawerClosed(page)
    await expect(page).not.toHaveURL(/[?&]item=/)
  }
})

test('borrar el repuesto abierto quita su ?item= de la URL', async ({
  page,
}) => {
  await page.goto(`/repuestos/proyectos/${fx.projects.main}`)
  await row(page, 'Faro delantero')
    .getByRole('button', { name: /^Abrir / })
    .click()
  const drawer = await waitForItemDrawer(page)

  await drawer.getByRole('button', { name: 'Borrar repuesto' }).click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).click()
  await expect(page.getByText('Repuesto borrado.')).toBeVisible()

  await waitForItemDrawerClosed(page)
  await expect(page).not.toHaveURL(/[?&]item=/)
  await expect(row(page, 'Faro delantero')).toHaveCount(0)
  expect(partItemExists(fx.items.faro)).toBe(false)
})

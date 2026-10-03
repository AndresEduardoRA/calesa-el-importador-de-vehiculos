import { expect, type Locator, type Page } from '@playwright/test'

/**
 * Abrir y cerrar el drawer de un repuesto (`?item=`).
 *
 * Los dos son **navegaciones** (nuqs con `shallow: false`): el servidor vuelve a
 * renderizar la página y el router las encola una detrás de la otra. Un spec que
 * actúa sobre el drawer —o dispara un `router.refresh()`, o borra algo «por detrás»—
 * antes de que la navegación termine pisa esa cola: el refresh sale con la URL vieja,
 * o la fila desaparece entre dos lecturas. Fallaron así B4b, B7 y B8.
 *
 * La pantalla (`ProjectWorkspace`) expone `data-item-state` en su raíz:
 *
 * - `open`: el servidor ya mandó la línea de tiempo del repuesto abierto;
 * - `opening` / `closing`: la navegación va en camino;
 * - `closed`: no hay drawer y el servidor ya renderizó sin `?item=`.
 *
 * Estos helpers esperan a `open` / `closed`. Nada de `networkidle` ni de pausas.
 */

/** El drawer (el único `dialog` de la hoja del proyecto). */
export function itemDrawer(page: Page): Locator {
  return page.getByRole('dialog')
}

function workspace(page: Page): Locator {
  return page.locator('[data-item-state]')
}

/**
 * Espera a que el drawer esté **listo**: a la vista, en la URL y con la línea de
 * tiempo del servidor. Para cuando la entrada es un `goto(...?item=…)` o un enlace.
 */
export async function waitForItemDrawer(page: Page): Promise<Locator> {
  await expect(workspace(page)).toHaveAttribute('data-item-state', 'open')
  await expect(page).toHaveURL(/[?&]item=/)
  const drawer = itemDrawer(page)
  await expect(drawer).toBeVisible()
  return drawer
}

/**
 * Abre el drawer con `opener` (el botón «Abrir …» de una fila) y espera a que esté listo.
 *
 * Antes espera a que no haya una edición de celda en vuelo (`data-saving`): su action
 * termina y **después** viene un `router.refresh()`. Abrir el drawer en esa ventana deja
 * la URL con `?item=` y la respuesta del refresh viejo, sin la línea de tiempo. Que la
 * base ya tenga el valor no alcanza para saberlo.
 */
export async function openItemDrawer(
  page: Page,
  opener: Locator,
): Promise<Locator> {
  await expect(workspace(page)).not.toHaveAttribute('data-saving', /.*/)
  await opener.click()
  return waitForItemDrawer(page)
}

/** Va a `url` (con `?item=`) y espera a que el drawer esté listo. */
export async function gotoItemDrawer(
  page: Page,
  url: string,
): Promise<Locator> {
  await page.goto(url)
  return waitForItemDrawer(page)
}

/**
 * Cierra el drawer —con `Esc` (por defecto) o con la «×»— y espera a que la
 * navegación de vuelta a la hoja termine: sin drawer, sin `?item=` y con el servidor
 * ya renderizado sin él.
 */
export async function closeItemDrawer(
  page: Page,
  how: 'escape' | 'button' = 'escape',
): Promise<void> {
  if (how === 'escape') {
    await page.keyboard.press('Escape')
  } else {
    await itemDrawer(page)
      .getByRole('button', { name: 'Cerrar', exact: true })
      .click()
  }
  await waitForItemDrawerClosed(page)
  await expect(page).not.toHaveURL(/[?&]item=/)
}

/**
 * Espera a que no haya drawer **y** a que el servidor ya haya renderizado sin él. Para
 * cuando lo cierra la propia pantalla (borrar el repuesto abierto) y no el spec. No mira
 * la URL: al borrar, el `?item=` del repuesto muerto se queda en ella (no abre nada).
 */
export async function waitForItemDrawerClosed(page: Page): Promise<void> {
  await expect(itemDrawer(page)).toBeHidden()
  await expect(workspace(page)).toHaveAttribute('data-item-state', 'closed')
}

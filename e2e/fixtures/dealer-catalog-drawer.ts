import { expect, type Locator, type Page } from '@playwright/test'

/**
 * El título de una Compra dealer USA ya no es un `textbox` de la pantalla sino un botón que abre el drawer
 * «Catálogo dealer» (docs/catalogo-dealer.md §4.1); el rótulo «Vehículo (título)» se conserva adentro. Estos helpers
 * son lo único que los specs necesitan para seguir comprobando lo mismo:
 *
 * - `setDealerTitle` abre el drawer, escribe el título en su campo y lo cierra (lo que antes era un `fill`);
 * - `expectDealerTitle` lee el encabezado del botón (lo que antes era `toHaveValue`): el texto EXACTO, no un
 *   «contiene».
 */

/** El botón que ocupa el lugar del título. */
export function dealerTitleButton(page: Page): Locator {
  return page.getByTestId('quote-vehicle-post-button')
}

/** El drawer «Catálogo dealer», abierto desde el botón del cotizador. */
export async function openDealerDrawer(page: Page): Promise<Locator> {
  await dealerTitleButton(page).click()
  const drawer = page.getByRole('dialog', { name: 'Catálogo dealer' })
  await expect(drawer).toBeVisible()
  return drawer
}

/** Cierra el drawer con Escape y espera a que se vaya. */
export async function closeDealerDrawer(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('dialog', { name: 'Catálogo dealer' }),
  ).toHaveCount(0)
}

/** Escribe el título libre (dentro del drawer, con su rótulo de siempre) y cierra el drawer. */
export async function setDealerTitle(page: Page, title: string): Promise<void> {
  const drawer = await openDealerDrawer(page)
  await drawer.getByRole('textbox', { name: 'Vehículo (título)' }).fill(title)
  await closeDealerDrawer(page)
}

/** El título que muestra el botón: el encabezado, exacto. */
export async function expectDealerTitle(
  page: Page,
  title: string,
): Promise<void> {
  await expect(page.getByTestId('quote-vehicle-title')).toHaveText(title)
}

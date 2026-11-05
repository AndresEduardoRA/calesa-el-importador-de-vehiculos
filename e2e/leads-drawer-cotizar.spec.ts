import { expect, test, type Page } from '@playwright/test'
import {
  cleanupDrawerCotizar,
  seedDrawerCotizarLead,
  type DrawerCotizarFixture,
} from './fixtures/db'

/**
 * Los enlaces de la pestaña Cotizaciones del drawer del lead (`/leads?lead=&ltab=cotizaciones`) navegan con un
 * clic real. El drawer vive en la URL del listado: si el enlace lo cerrara en su `onClick`, nuqs escribiría esa URL
 * un tick después y Next descartaría la navegación todavía pendiente del `Link` (el mismo bug que `6274266c` arregló
 * en el drawer de la cotización; docs/DECISIONES.md, 2026-11-05).
 *
 * También: volver atrás desde el cotizador reabre el drawer donde estaba (el `?lead=` queda en la entrada anterior
 * del historial y el `returnTo` del enlace apunta a esa misma URL).
 */

let fx: DrawerCotizarFixture

test.beforeAll(() => {
  cleanupDrawerCotizar()
  fx = seedDrawerCotizarLead()
})
test.afterAll(() => cleanupDrawerCotizar())

/** El drawer del lead abierto en su pestaña Cotizaciones; con `q` el lead entra en el primer lote del listado. */
async function openLeadDrawer(page: Page): Promise<string> {
  const url = `/leads?q=${encodeURIComponent(fx.leadName)}&lead=${fx.leadId}&ltab=cotizaciones`
  await page.goto(url)
  await expect(page.getByRole('dialog')).toBeVisible()
  return url
}

/** La fila de una cotización del drawer, por su título. */
function quoteRow(page: Page, title: string) {
  return page
    .getByRole('dialog')
    .locator('div.rounded-lg')
    .filter({ hasText: title })
}

for (const [origin, label] of [
  ['china', 'China'],
  ['office', 'Oficina'],
] as const) {
  test(`«Cotizar de nuevo» de una ${label} abre su cotizador con un clic real`, async ({
    page,
  }) => {
    await openLeadDrawer(page)
    await quoteRow(page, fx[origin].title)
      .getByRole('link', { name: /Cotizar de nuevo/ })
      .click()
    await page.waitForURL(
      new RegExp(`/cotizaciones/nuevo\\?.*source=${origin}(&|$)`),
      { timeout: 10_000 },
    )
    const params = new URL(page.url()).searchParams
    expect(params.get('source')).toBe(origin)
    expect(params.get('lead_id')).toBe(fx.leadId)
    // El listado quedó atrás: ya no hay drawer ni ruta de leads.
    expect(new URL(page.url()).pathname).toBe('/cotizaciones/nuevo')
  })
}

test('«Nueva cotización» del drawer del lead abre el cotizador con un clic real', async ({
  page,
}) => {
  await openLeadDrawer(page)
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'Nueva cotización' })
    .click()
  await page.waitForURL(/\/cotizaciones\/nuevo\?.*lead_id=/, {
    timeout: 10_000,
  })
  expect(new URL(page.url()).pathname).toBe('/cotizaciones/nuevo')
})

test('volver atrás desde el cotizador reabre el drawer del lead donde estaba', async ({
  page,
}) => {
  const leadUrl = await openLeadDrawer(page)
  await quoteRow(page, fx.china.title)
    .getByRole('link', { name: /Cotizar de nuevo/ })
    .click()
  await page.waitForURL(/\/cotizaciones\/nuevo\?/, { timeout: 10_000 })
  // El `returnTo` del enlace es la URL del listado con el drawer abierto. Se compara por parámetros decodificados:
  // el texto cambia (`%20` / `+`) al recodificarse sin cambiar lo que dice.
  const decoded = (url: string) =>
    Object.fromEntries(new URL(url, 'http://x').searchParams)
  expect(
    decoded(new URL(page.url()).searchParams.get('returnTo') ?? ''),
  ).toEqual(decoded(leadUrl))

  await page.goBack()
  await page.waitForURL(/\/leads\?/, { timeout: 10_000 })
  const back = new URL(page.url()).searchParams
  expect(back.get('lead')).toBe(fx.leadId)
  expect(back.get('ltab')).toBe('cotizaciones')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(quoteRow(page, fx.china.title)).toBeVisible()
})

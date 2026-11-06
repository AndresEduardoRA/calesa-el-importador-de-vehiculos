import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDrawersCierre,
  seedDrawersCierre,
  type DrawersCierreFixture,
} from './fixtures/db'

/**
 * Las cinco vistas donde `LeadQuickDrawerBody` / `VehicleQuickDrawerBody` / el cuerpo de una cotización se montan sin
 * cascarón propio. Las tocó `abb592c9` (quitó la prop `onClose`, que ninguno leía) y ningún e2e las recorría:
 *
 *  1. `/logistica/vehiculo/[id]` › cajón «Relaciones» › Cliente (`?rel=lead`)  → `LogisticsLeadView`.
 *  2. La misma pestaña › una cotización del vehículo (`?rel=q:<id>`)          → `LogisticsQuoteView`.
 *  3. La misma pestaña › Ficha comercial (`?rel=vehiculo`)                    → `VehicleQuickDrawerBody`.
 *  4. Cotizador USA › selector «Cliente» › flecha «Ver detalle»               → `QuoteClientTab` + `LeadQuickDrawerBody`.
 *  5. Cotizador USA › selector «Vehículo» › flecha «Ver detalle»              → `VehicleTab` + `VehicleQuickDrawerBody`.
 *
 * Cada vista vive dentro de un `Drawer` (el cajón de logística, el selector del cotizador) y reemplaza su lista por el
 * detalle con un botón «Volver» (`QuoteMasterDetail`): no tiene X ni Escape propios. Por eso hay dos «cierres»:
 *
 *  - **«Volver»** cierra el detalle. En logística escribe/quita `?rel=` (nuqs, historial `push`); en el cotizador es
 *    estado local y la URL no se toca.
 *  - **X, Escape y el fondo** cierran el `Drawer` entero. En escritorio el cajón es lateral; en el teléfono, hoja
 *    inferior. El selector del cotizador es siempre un panel lateral que, a 390 px, ocupa todo el ancho: ahí no hay fondo.
 *
 * Es un spec de comportamiento, no de la prop quitada: tiene que dar lo mismo con el código de antes de `abb592c9`.
 * Un enlace de adentro se prueba con UN clic real que navega (el bug de `d176ea67`: un `onClick` que cierra escribe la
 * URL y le gana a la navegación del `Link`); no se mira sólo el `href`.
 */

let fx: DrawersCierreFixture

test.beforeAll(() => {
  cleanupDrawersCierre()
  fx = seedDrawersCierre()
})
test.afterAll(() => cleanupDrawersCierre())

type Closer = 'x' | 'escape' | 'fondo'

/** Cierra el `Drawer` abierto. El fondo se pincha en la esquina de arriba a la izquierda: en escritorio es el hueco
 *  a la izquierda del panel lateral, y en el teléfono lo que queda sobre la hoja inferior (que llega a 85 dvh). */
async function closeDrawer(page: Page, dialog: Locator, how: Closer) {
  if (how === 'x') {
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click()
  } else if (how === 'escape') {
    await page.keyboard.press('Escape')
  } else {
    await page.mouse.click(8, 8)
  }
  await expect(dialog).toBeHidden()
}

// ── Cajón «Relaciones» de /logistica/vehiculo/[id] (vistas 1, 2 y 3) ────────────────────────────────────────────

const RELACIONES = [
  {
    name: 'Cliente (LogisticsLeadView)',
    rel: 'lead',
    /** La fila del maestro que abre la sub-vista. */
    row: (dialog: Locator) =>
      dialog.getByRole('button', { name: new RegExp(fx.leadName) }),
    /** Lo propio de esa fila que la sub-vista tiene que mostrar. */
    proper: () => [fx.leadName, fx.leadPhone],
  },
  {
    name: 'Cotización del vehículo (LogisticsQuoteView)',
    rel: 'q:',
    row: (dialog: Locator) =>
      dialog.getByRole('button', { name: new RegExp(fx.quoteTitle) }),
    proper: () => [fx.vehicleName, `Cliente: ${fx.leadName}`, '$31,235'],
  },
  {
    name: 'Ficha comercial (VehicleQuickDrawerBody)',
    rel: 'vehiculo',
    row: (dialog: Locator) =>
      dialog.getByRole('button', { name: new RegExp(`Ficha comercial.*`) }),
    proper: () => [fx.vehicleLot],
  },
] as const

async function openRelaciones(page: Page): Promise<{
  dialog: Locator
  before: string
}> {
  await page.goto(`/logistica/vehiculo/${fx.vehicleId}`)
  const before = page.url()
  await page.getByRole('button', { name: /^Relaciones/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Relaciones' })
  await expect(dialog).toBeVisible()
  // El maestro termina de cargar cuando aparece el cliente (se lee por detrás del cajón).
  await expect(
    dialog.getByRole('button', { name: new RegExp(fx.leadName) }),
  ).toBeVisible()
  return { dialog, before }
}

/**
 * Lo que queda después de cerrar el cajón con una sub-vista abierta, además de la URL: al reabrirlo se ve la lista, no
 * la última sub-vista, y «Atrás» no suma una entrada que vuelva a ella con el cajón cerrado (`rel` se suelta con
 * `replace`, no con `push`).
 */
async function expectSinRastro(
  page: Page,
  dialog: Locator,
  before: string,
  row: (dialog: Locator) => Locator,
) {
  await expect(page).toHaveURL(before)

  await page.getByRole('button', { name: /^Relaciones/ }).click()
  await expect(dialog).toBeVisible()
  await expect(row(dialog)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Volver' })).toBeHidden()
  await closeDrawer(page, dialog, 'escape')

  await page.goBack()
  await expect(page).toHaveURL(before)
  await expect(dialog).toBeHidden()
}

test.describe('Cajón «Relaciones» de la página del vehículo', () => {
  for (const view of RELACIONES) {
    test.describe(view.name, () => {
      test('abre con lo del registro sembrado y «Volver» deja la URL como estaba', async ({
        page,
      }) => {
        const { dialog, before } = await openRelaciones(page)

        await view.row(dialog).click()
        await expect(page).toHaveURL(new RegExp(`[?&]rel=${view.rel}`))
        await expect(
          dialog.getByRole('button', { name: 'Volver' }),
        ).toBeVisible()
        for (const text of view.proper()) {
          await expect(dialog).toContainText(text)
        }

        await dialog.getByRole('button', { name: 'Volver' }).click()
        await expect(view.row(dialog)).toBeVisible()
        await expect(page).toHaveURL(before)
      })

      for (const how of ['x', 'escape'] as const) {
        test(`${how === 'x' ? 'la X' : 'Escape'} cierra el cajón con el detalle abierto: la URL queda como estaba, al reabrir está la lista y Atrás no vuelve a la sub-vista`, async ({
          page,
        }) => {
          const { dialog, before } = await openRelaciones(page)
          await view.row(dialog).click()
          await expect(page).toHaveURL(new RegExp(`[?&]rel=${view.rel}`))
          for (const text of view.proper()) {
            await expect(dialog).toContainText(text)
          }

          await closeDrawer(page, dialog, how)
          await expectSinRastro(page, dialog, before, view.row)
        })
      }
    })
  }

  test('un clic en el fondo cierra el cajón con el detalle abierto: la URL queda como estaba, al reabrir está la lista y Atrás no vuelve a la sub-vista', async ({
    page,
  }) => {
    const { dialog, before } = await openRelaciones(page)
    await RELACIONES[0].row(dialog).click()
    await expect(page).toHaveURL(/[?&]rel=lead/)

    await closeDrawer(page, dialog, 'fondo')
    await expectSinRastro(page, dialog, before, RELACIONES[0].row)
  })

  test('el cajón se cierra con X, Escape y fondo también desde el maestro, sin tocar la URL', async ({
    page,
  }) => {
    for (const how of ['x', 'escape', 'fondo'] as const) {
      const { dialog, before } = await openRelaciones(page)
      await closeDrawer(page, dialog, how)
      await expect(page).toHaveURL(before)
    }
  })

  // Los enlaces de adentro: un clic, una navegación. El cuerpo vive dentro del cajón y de la URL de la ficha.
  test('«Nueva cotización» del cliente abre el cotizador con un clic real', async ({
    page,
  }) => {
    const { dialog } = await openRelaciones(page)
    await RELACIONES[0].row(dialog).click()
    await dialog.getByRole('tab', { name: 'Cotizaciones' }).click()
    await dialog.getByRole('link', { name: 'Nueva cotización' }).click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*lead_id=/)
    expect(new URL(page.url()).pathname).toBe('/cotizaciones/nuevo')
    expect(new URL(page.url()).searchParams.get('lead_id')).toBe(fx.leadId)
  })

  test('«Cotizar de nuevo» de la cotización abre el cotizador con un clic real', async ({
    page,
  }) => {
    const { dialog } = await openRelaciones(page)
    await RELACIONES[1].row(dialog).click()
    await dialog.getByRole('link', { name: /Cotizar de nuevo/ }).click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?/)
    expect(new URL(page.url()).pathname).toBe('/cotizaciones/nuevo')
  })

  test('«Nueva cotización» de la ficha comercial abre el cotizador con un clic real', async ({
    page,
  }) => {
    const { dialog } = await openRelaciones(page)
    await RELACIONES[2].row(dialog).click()
    await dialog.getByRole('tab', { name: 'Cotizaciones' }).click()
    await dialog.getByRole('link', { name: 'Nueva cotización' }).click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?/)
    expect(new URL(page.url()).pathname).toBe('/cotizaciones/nuevo')
  })
})

// ── Selectores del cotizador USA (vistas 4 y 5) ──────────────────────────────────────────────────────────────────

/** El monto que se escribe antes de abrir nada y que ninguno de los dos cierres puede perder. */
const MONTO = 20000

async function setCell(page: Page, label: string, value: number) {
  await page.getByRole('button', { name: label, exact: true }).first().click()
  const input = page.getByRole('spinbutton', { name: label, exact: true })
  await input.fill(String(value))
  await input.press('Enter')
}

/** Lo ya cargado en el cotizador: cliente elegido, vehículo vinculado y el monto. */
async function expectCotizadorIntact(page: Page) {
  await expect(
    page.getByRole('button', { name: new RegExp(`Cliente.*${fx.leadName}`) }),
  ).toBeVisible()
  await expect(page.getByText(fx.vehicleName).first()).toBeVisible()
  await expect(
    page
      .getByRole('button', { name: 'Remate Aproximado', exact: true })
      .first(),
  ).toContainText('20,000')
}

/** El botón grande del vehículo, una vez vinculado: el que lleva el título de la cotización. */
function vehicleOpener(page: Page): Locator {
  return page
    .locator('button')
    .filter({ has: page.getByTestId('quote-vehicle-title') })
}

/** La flecha «Ver detalle» de la fila que dice `text`. La fila es un `role=button` y su nombre incluye el de la flecha:
 *  por eso se pide el nombre exacto y se parte de la fila. */
function detailArrow(dialog: Locator, text: string): Locator {
  return dialog
    .getByRole('button', { name: new RegExp(text) })
    .first()
    .getByRole('button', { name: 'Ver detalle', exact: true })
}

async function openPicker(page: Page, opener: Locator, title: string) {
  await opener.click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Abre el cotizador, elige cliente y vehículo por sus selectores y escribe un monto. Devuelve la URL de entonces. */
async function prepareCotizador(page: Page): Promise<string> {
  await page.goto('/cotizaciones/nuevo?source=usa')
  await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()
  await setCell(page, 'Remate Aproximado', MONTO)

  const client = await openPicker(
    page,
    page.getByRole('button', { name: /^Cliente/ }),
    'Cliente',
  )
  await client.getByPlaceholder('Buscar cliente').fill(fx.leadName)
  await client.getByRole('button', { name: new RegExp(fx.leadName) }).click()
  await expect(client.getByText('Elegido')).toBeVisible()
  await closeDrawer(page, client, 'x')

  const vehicle = await openPicker(
    page,
    page.getByRole('button', { name: 'Selecciona o crea un vehículo' }),
    'Vehículo',
  )
  await vehicle
    .getByPlaceholder('Link/lote de Copart o nombre del vehículo…')
    .fill(fx.vehicleName)
  await vehicle
    .getByRole('button', { name: new RegExp(fx.vehicleName) })
    .first()
    .click()
  await closeDrawer(page, vehicle, 'x')

  await expectCotizadorIntact(page)
  return page.url()
}

test.describe('Selectores del cotizador USA', () => {
  test('Cliente: «Ver detalle» abre el cuerpo del lead y «Volver» deja la lista y la URL como estaban', async ({
    page,
  }) => {
    const before = await prepareCotizador(page)
    const dialog = await openPicker(
      page,
      page.getByRole('button', { name: new RegExp(`Cliente.*${fx.leadName}`) }),
      'Cliente',
    )
    await dialog.getByPlaceholder('Buscar cliente').fill(fx.leadName)
    await detailArrow(dialog, fx.leadName).click()
    await expect(dialog.getByRole('button', { name: 'Volver' })).toBeVisible()
    await expect(dialog).toContainText(fx.leadName)
    await expect(dialog).toContainText(fx.leadPhone)
    await expect(page).toHaveURL(before)

    await dialog.getByRole('button', { name: 'Volver' }).click()
    await expect(dialog.getByText('Elegido')).toBeVisible()
    await expect(page).toHaveURL(before)
  })

  test('Vehículo: «Ver detalle» abre el cuerpo del vehículo y «Volver» deja la lista y la URL como estaban', async ({
    page,
  }) => {
    const before = await prepareCotizador(page)
    const dialog = await openPicker(page, vehicleOpener(page), 'Vehículo')
    await dialog
      .getByPlaceholder('Link/lote de Copart o nombre del vehículo…')
      .fill(fx.vehicleName)
    await detailArrow(dialog, fx.vehicleName).click()
    await expect(dialog.getByRole('button', { name: 'Volver' })).toBeVisible()
    await expect(dialog).toContainText(fx.vehicleLot)
    await expect(page).toHaveURL(before)

    await dialog.getByRole('button', { name: 'Volver' }).click()
    await expect(detailArrow(dialog, fx.vehicleName)).toBeVisible()
    await expect(page).toHaveURL(before)
  })

  for (const [name, picker, title] of [
    ['Cliente', 'client', 'Cliente'],
    ['Vehículo', 'vehicle', 'Vehículo'],
  ] as const) {
    for (const how of ['x', 'escape', 'fondo'] as const) {
      test(`${name}: ${how === 'x' ? 'la X' : how === 'escape' ? 'Escape' : 'un clic en el fondo'} cierra el selector con el detalle abierto sin perder lo cargado`, async ({
        page,
        isMobile,
      }) => {
        test.skip(
          how === 'fondo' && isMobile,
          'el selector es un panel lateral que a 390 px ocupa todo el ancho: no hay fondo donde hacer clic',
        )
        const before = await prepareCotizador(page)
        const dialog = await openPicker(
          page,
          picker === 'client'
            ? page.getByRole('button', {
                name: new RegExp(`Cliente.*${fx.leadName}`),
              })
            : vehicleOpener(page),
          title,
        )
        if (picker === 'client') {
          await dialog.getByPlaceholder('Buscar cliente').fill(fx.leadName)
        } else {
          await dialog
            .getByPlaceholder('Link/lote de Copart o nombre del vehículo…')
            .fill(fx.vehicleName)
        }
        await detailArrow(
          dialog,
          picker === 'client' ? fx.leadName : fx.vehicleName,
        ).click()
        await expect(
          dialog.getByRole('button', { name: 'Volver' }),
        ).toBeVisible()

        await closeDrawer(page, dialog, how)
        await expect(page).toHaveURL(before)
        await expectCotizadorIntact(page)
      })
    }
  }

  test('Cliente: «Ver página completa» navega con un clic real', async ({
    page,
  }) => {
    await prepareCotizador(page)
    const dialog = await openPicker(
      page,
      page.getByRole('button', { name: new RegExp(`Cliente.*${fx.leadName}`) }),
      'Cliente',
    )
    await dialog.getByPlaceholder('Buscar cliente').fill(fx.leadName)
    await detailArrow(dialog, fx.leadName).click()
    await dialog.getByRole('link', { name: /Ver página completa/ }).click()
    await page.waitForURL(new RegExp(`/leads/${fx.leadId}`))
  })

  test('Vehículo: «Ver página completa» navega con un clic real', async ({
    page,
  }) => {
    await prepareCotizador(page)
    const dialog = await openPicker(page, vehicleOpener(page), 'Vehículo')
    await dialog
      .getByPlaceholder('Link/lote de Copart o nombre del vehículo…')
      .fill(fx.vehicleName)
    await detailArrow(dialog, fx.vehicleName).click()
    await dialog.getByRole('link', { name: /Ver página completa/ }).click()
    await page.waitForURL(new RegExp(`/vehiculos/usa/${fx.vehicleId}`))
  })

  test('Cliente: «Nueva cotización» del cuerpo del lead navega con un clic real', async ({
    page,
  }) => {
    await prepareCotizador(page)
    const dialog = await openPicker(
      page,
      page.getByRole('button', { name: new RegExp(`Cliente.*${fx.leadName}`) }),
      'Cliente',
    )
    await dialog.getByPlaceholder('Buscar cliente').fill(fx.leadName)
    await detailArrow(dialog, fx.leadName).click()
    await dialog.getByRole('tab', { name: 'Cotizaciones' }).click()
    await dialog.getByRole('link', { name: 'Nueva cotización' }).click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*lead_id=/)
  })

  test('Vehículo: «Nueva cotización» del cuerpo del vehículo navega con un clic real', async ({
    page,
  }) => {
    await prepareCotizador(page)
    const dialog = await openPicker(page, vehicleOpener(page), 'Vehículo')
    await dialog
      .getByPlaceholder('Link/lote de Copart o nombre del vehículo…')
      .fill(fx.vehicleName)
    await detailArrow(dialog, fx.vehicleName).click()
    await dialog.getByRole('tab', { name: 'Cotizaciones' }).click()
    await dialog.getByRole('link', { name: 'Nueva cotización' }).click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*vehicle_id=/)
  })
})

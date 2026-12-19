import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  deleteQuotesById,
  readDealerPairColumns,
  readQuoteCells,
  stripTableValueInput,
} from './fixtures/db'
import { setDealerTitle } from './fixtures/dealer-catalog-drawer'

/**
 * Una «USA → Chile» reabierta y pasada a otro tipo (docs/PENDIENTES.md, «USA → Chile reabierta…»).
 *
 * USA → Chile es una exportación: guarda en 0 el valor tabla, el factor DP, GA/IVA/ICE y la póliza, y su total
 * (25.504 con los números de acá) no los lleva. Lo que no puede pasar es que, al reabrirla y pasarla a otro tipo,
 * la cotización salga sin impuestos: tiene que dar lo mismo que una Auto hecha desde cero con los mismos
 * números, que es lo que el asesor espera al cambiar el tipo (USA 44.129, dealer 104.036 / 100.336).
 *
 * Números (fórmulas del seed: GA 5 %, IVA 14,94 %, ICE 15 %, factor DP 1, póliza 780, documentación 700):
 * USA subasta 20.000 · transporte 1.500 · valor tabla 45.000; dealer precio 65.000 · valor tabla 45.000.
 *
 * El seed deja USA en tipo de cambio UNIFICADO (oficial 11,9 · paralelo 12,0): desde 2026-11-11 el total es la suma de
 * las líneas (la nacionalización se convierte al paralelo, no al oficial), por eso la Auto da 44.129 y ya no 43.980,
 * la Híbrida 44.629 (antes 44.480) y la Moto 110.328 (antes 109.621). USA → Chile no lleva nacionalización: sigue en
 * 25.504. El dealer arranca en Paralelo y no se mueve (104.036 / 100.336).
 */

const SHOTS = 'e2e/.screenshots/cotizacion-usa-chile-reabrir'
const PREFIX = 'E2E usa chile reabrir'

type Pill = 'Moto' | 'Auto Gasolina' | 'USA → Chile' | 'Híbrido / Eléctrico'

const USA_CHILE = 25504
const DEALER_CHILE = ['$85,560', '$81,860'] as const
const DEALER_AUTO = ['$104,036', '$100,336'] as const

const ids: string[] = []
let counter = 0
const titleOf = (name: string) => `${PREFIX} ${name} ${Date.now()}-${++counter}`

test.afterAll(() => deleteQuotesById(ids))

async function setCell(page: Page, label: string, value: number) {
  await page.getByRole('button', { name: label, exact: true }).first().click()
  const input = page.getByRole('spinbutton', { name: label, exact: true })
  await input.fill(String(value))
  await input.press('Enter')
}

async function pill(page: Page, label: Pill) {
  const button = page.getByRole('button', { name: label, exact: true })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

function cellText(page: Page, label: string): Promise<string> {
  return page
    .getByRole('button', { name: label, exact: true })
    .first()
    .locator(
      'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " group ")][1]',
    )
    .innerText()
    .then((t) => t.replace(/\s+/g, ' ').trim())
}

// ── USA ──────────────────────────────────────────────────────────────────────

/** El total de la tarjeta oscura del cotizador USA. */
function usaTotal(page: Page): Locator {
  return page
    .getByText(/^Total USD$/)
    .first()
    .locator('xpath=following-sibling::p[1]')
}

const USA_TAX_CELLS = ['IVA %', 'GA %', 'ICE %', 'Póliza (USD)'] as const

async function usaTaxes(page: Page): Promise<string[]> {
  return Promise.all(USA_TAX_CELLS.map((l) => cellText(page, l)))
}

async function newUsa(page: Page, type: Pill, fob = 45000) {
  await page.goto('/cotizaciones/nuevo?source=usa')
  await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()
  await setCell(page, 'Remate Aproximado', 20000)
  await setCell(page, 'Transporte', 1500)
  // Antes de elegir el tipo: con USA → Chile la celda del valor tabla queda deshabilitada.
  await setCell(page, 'VALOR TABLA (FOB o MSRP)', fob)
  await pill(page, type)
}

async function saveUsa(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Guardar cotización' }).click()
  await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
  const id = new URL(page.url()).searchParams.get('quote') as string
  ids.push(id)
  return id
}

async function openUsaEditor(page: Page, id: string) {
  await page.goto(`/cotizaciones/${id}/editar`)
  await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()
}

/** «Cotizar de nuevo» desde el drawer del listado. */
async function openUsaAgain(page: Page, id: string) {
  await page.goto(`/cotizaciones?quote=${id}`)
  await page
    .getByRole('button', { name: /Cotizar de nuevo/ })
    .or(page.getByRole('link', { name: /Cotizar de nuevo/ }))
    .first()
    .click()
  await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()
}

test.describe('USA', () => {
  test.skip(({ isMobile }) => isMobile, 'sólo escritorio')

  test('una USA → Chile guarda el total sin impuestos, reabrirla y guardarla no lo mueve, y el valor tabla de entrada queda en el snapshot', async ({
    page,
  }) => {
    await newUsa(page, 'USA → Chile')
    await expect(usaTotal(page)).toHaveText('$25,504')
    const id = await saveUsa(page)

    const saved = readQuoteCells(id)
    // Lo que no cambia: la columna del valor tabla y el total siguen siendo los de siempre.
    expect(saved.fob_or_msrp).toBe(0)
    expect(saved.computed_total_usd).toBe(USA_CHILE)
    expect(saved.computed_tax_total).toBe(0)
    expect(saved.computed_policy).toBe(0)
    // Lo que se agrega: el valor tabla que cargó el asesor, aparte, para que no se pierda.
    expect(saved.snapshot).toMatchObject({
      vehicle_type: 'usa_chile',
      table_value_input: 45000,
    })

    await openUsaEditor(page, id)
    await expect(usaTotal(page)).toHaveText('$25,504')
    await page.screenshot({
      path: `${SHOTS}/usa-chile-reabierta.png`,
      fullPage: true,
    })
    await page.getByRole('button', { name: 'Guardar cotización' }).click()
    await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
    const again = readQuoteCells(id)
    expect(again.computed_total_usd).toBe(USA_CHILE)
    expect(again.fob_or_msrp).toBe(0)
    expect(again.computed_tax_total).toBe(0)
    expect(again.snapshot).toMatchObject({ table_value_input: 45000 })
  })

  test('Editar: reabierta y pasada a Auto, da el total de una Auto hecha desde cero (44.129)', async ({
    page,
  }) => {
    await newUsa(page, 'Auto Gasolina')
    await expect(usaTotal(page)).toHaveText('$44,129')
    const fromScratch = await usaTaxes(page)

    await newUsa(page, 'USA → Chile')
    const id = await saveUsa(page)

    await openUsaEditor(page, id)
    await pill(page, 'Auto Gasolina')
    await page.mouse.move(0, 0)
    await page.screenshot({
      path: `${SHOTS}/usa-editar-pasada-a-auto.png`,
      fullPage: true,
    })
    // El mismo total, sin cargar nada a mano...
    await expect(usaTotal(page)).toHaveText('$44,129')
    // ...con los impuestos y la póliza de la fórmula...
    expect(await usaTaxes(page)).toEqual(fromScratch)
    // ...sobre el mismo valor tabla.
    await expect(
      page.getByRole('button', {
        name: 'VALOR TABLA (FOB o MSRP)',
        exact: true,
      }),
    ).toContainText('$45,000')
  })

  test('«Cotizar de nuevo»: la USA → Chile pasada a Auto también da 44.129', async ({
    page,
  }) => {
    await newUsa(page, 'USA → Chile')
    const id = await saveUsa(page)

    await openUsaAgain(page, id)
    await expect(usaTotal(page)).toHaveText('$25,504')
    await pill(page, 'Auto Gasolina')
    await expect(usaTotal(page)).toHaveText('$44,129')
  })

  test('una USA → Chile guardada SIN valor tabla avisa al pasarla a otro tipo, y el aviso se va al cargarlo', async ({
    page,
  }) => {
    await newUsa(page, 'USA → Chile')
    const id = await saveUsa(page)
    // Como la guardaba el código anterior: el valor tabla de entrada no existe.
    stripTableValueInput({ id })

    await openUsaEditor(page, id)
    const notice = page.getByTestId('table-value-missing-notice')
    await expect(notice).toHaveCount(0)
    await pill(page, 'Auto Gasolina')
    await expect(notice).toBeVisible()
    await expect(notice).toContainText('valor tabla')
    await expect(notice).toContainText('remate')
    await page.screenshot({ path: `${SHOTS}/usa-aviso.png`, fullPage: true })
    await setCell(page, 'VALOR TABLA (FOB o MSRP)', 45000)
    await expect(notice).toHaveCount(0)
    await expect(usaTotal(page)).toHaveText('$44,129')
    // Y de vuelta a USA → Chile no hay nada que avisar.
    await pill(page, 'USA → Chile')
    await expect(notice).toHaveCount(0)
  })

  test('una cotización nueva no avisa: sólo las que nacieron USA → Chile', async ({
    page,
  }) => {
    await newUsa(page, 'USA → Chile', 0)
    await pill(page, 'Auto Gasolina')
    await expect(page.getByTestId('table-value-missing-notice')).toHaveCount(0)
  })

  test('el caso al revés: Auto → USA → Chile → Auto conserva todo', async ({
    page,
  }) => {
    await newUsa(page, 'Auto Gasolina')
    const id = await saveUsa(page)
    // El total guardado es la suma de las líneas tal como las muestra la tarjeta
    // (docs/DECISIONES.md, 2026-11-11): la nacionalización (17.925,43) entra como
    // 17.925, así que ya no lleva los 0,43. Antes: 44.129,43. Lo que se ve
    // ($44,129) no cambia.
    expect(readQuoteCells(id).computed_total_usd).toBe(44129)
    expect(readQuoteCells(id).snapshot).not.toHaveProperty('table_value_input')

    await openUsaEditor(page, id)
    await expect(usaTotal(page)).toHaveText('$44,129')
    await pill(page, 'USA → Chile')
    await expect(usaTotal(page)).toHaveText('$25,504')
    await pill(page, 'Auto Gasolina')
    await expect(usaTotal(page)).toHaveText('$44,129')
  })

  for (const [type, total] of [
    ['Moto', '$110,328'],
    ['Híbrido / Eléctrico', '$44,629'],
  ] as const) {
    test(`${type} reabierta: el mismo total, y pasada a Auto da 44.129`, async ({
      page,
    }) => {
      await newUsa(page, type)
      await expect(usaTotal(page)).toHaveText(total)
      const id = await saveUsa(page)
      expect(readQuoteCells(id).snapshot).not.toHaveProperty(
        'table_value_input',
      )

      await openUsaEditor(page, id)
      await expect(usaTotal(page)).toHaveText(total)
      await pill(page, 'Auto Gasolina')
      await expect(usaTotal(page)).toHaveText('$44,129')
    })
  }
})

// ── Compra dealer USA ────────────────────────────────────────────────────────

function dealerTotal(page: Page, container: 20 | 40): Locator {
  return page.locator(
    `[data-testid="dealer-total-card"][data-container="${container}"]`,
  )
}

async function expectDealerTotals(
  page: Page,
  totals: readonly [string, string],
) {
  await expect(dealerTotal(page, 20)).toContainText(totals[0])
  await expect(dealerTotal(page, 40)).toContainText(totals[1])
}

async function newDealer(page: Page, title: string, type: Pill) {
  await page.goto('/cotizaciones/nuevo?source=dealer')
  await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
  await setDealerTitle(page, title)
  await setCell(page, 'Precio del dealer', 65000)
  await setCell(page, 'Valor tabla', 45000)
  await pill(page, type)
}

async function saveDealer(page: Page, title: string): Promise<string> {
  await page.getByRole('button', { name: 'Guardar cotización' }).click()
  await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
  const id = new URL(page.url()).searchParams.get('quote') as string
  ids.push(id, ...readDealerPairColumns(title).map((r) => r.id))
  return id
}

async function openDealerEditor(page: Page, id: string) {
  await page.goto(`/cotizaciones/${id}/editar`)
  await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
}

test.describe('Compra dealer USA', () => {
  test.skip(({ isMobile }) => isMobile, 'sólo escritorio')

  test('una USA → Chile dealer guarda el valor tabla en el snapshot (las dos filas) y la columna sigue en 0', async ({
    page,
  }) => {
    const title = titleOf('guarda')
    await newDealer(page, title, 'USA → Chile')
    await expectDealerTotals(page, DEALER_CHILE)
    await saveDealer(page, title)

    const rows = readDealerPairColumns(title)
    expect(rows).toHaveLength(2)
    for (const r of rows) {
      expect(r.table_value).toBe(0)
      expect(r.snapshot).toMatchObject({
        vehicle_type: 'usa_chile',
        table_value_input: 45000,
      })
    }
  })

  test('reabierta y pasada a Auto, da el total de una dealer Auto hecha desde cero (104.036 / 100.336)', async ({
    page,
  }) => {
    await newDealer(page, titleOf('desde cero'), 'Auto Gasolina')
    await expectDealerTotals(page, DEALER_AUTO)
    const fromScratch = await Promise.all(
      ['IVA %', 'GA %', 'ICE %', 'Nacionalización (USD)'].map((l) =>
        cellText(page, l),
      ),
    )

    const title = titleOf('chile')
    await newDealer(page, title, 'USA → Chile')
    const id = await saveDealer(page, title)

    await openDealerEditor(page, id)
    await expectDealerTotals(page, DEALER_CHILE)
    await pill(page, 'Auto Gasolina')
    await page.mouse.move(0, 0)
    await page.screenshot({
      path: `${SHOTS}/dealer-editar-pasada-a-auto.png`,
      fullPage: true,
    })
    await expectDealerTotals(page, DEALER_AUTO)
    await expect(
      page.getByRole('button', { name: 'Valor tabla', exact: true }),
    ).toContainText('$45,000')
    expect(
      await Promise.all(
        ['IVA %', 'GA %', 'ICE %', 'Nacionalización (USD)'].map((l) =>
          cellText(page, l),
        ),
      ),
    ).toEqual(fromScratch)
  })

  test('una dealer USA → Chile guardada SIN valor tabla: un solo aviso en lugar de la leyenda, y se va al cargarlo', async ({
    page,
  }) => {
    const title = titleOf('sin valor')
    await newDealer(page, title, 'USA → Chile')
    const id = await saveDealer(page, title)
    stripTableValueInput({ title })

    const notice = page.getByTestId('table-value-missing-notice')
    const legend = page.getByText(
      'Sin valor tabla, la póliza sale del precio del dealer.',
    )
    await openDealerEditor(page, id)
    await expect(notice).toHaveCount(0)
    await pill(page, 'Auto Gasolina')
    await expect(notice).toBeVisible()
    await expect(notice).toContainText('valor tabla')
    await expect(notice).toContainText('precio del dealer')
    // Reemplaza a la leyenda de siempre, no se suma a ella.
    await expect(legend).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/dealer-aviso.png`, fullPage: true })
    await setCell(page, 'Valor tabla', 45000)
    await expect(notice).toHaveCount(0)
    await expect(legend).toHaveCount(0)
    await expectDealerTotals(page, DEALER_AUTO)
  })

  test('una dealer nueva sin valor tabla sigue con su leyenda de siempre, sin aviso', async ({
    page,
  }) => {
    await page.goto('/cotizaciones/nuevo?source=dealer')
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await setCell(page, 'Precio del dealer', 65000)
    await expect(
      page.getByText('Sin valor tabla, la póliza sale del precio del dealer.'),
    ).toBeVisible()
    await expect(page.getByTestId('table-value-missing-notice')).toHaveCount(0)
  })

  test('reabrir y guardar una dealer Auto o Moto no mueve su total ni agrega la clave', async ({
    page,
  }) => {
    const title = titleOf('auto')
    await newDealer(page, title, 'Auto Gasolina')
    const id = await saveDealer(page, title)
    const before = readDealerPairColumns(title).map((r) => r.total_usd_blue)
    await openDealerEditor(page, id)
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
    const after = readDealerPairColumns(title)
    expect(after.map((r) => r.total_usd_blue)).toEqual(before)
    for (const r of after) {
      expect(r.snapshot).not.toHaveProperty('table_value_input')
    }
  })
})

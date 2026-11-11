import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  deleteQuotesById,
  readQuoteRatesAndTotals,
  type QuoteRatesAndTotals,
} from './fixtures/db'
import { setDealerTitle } from './fixtures/dealer-catalog-drawer'

/**
 * Tipo de cambio UNIFICADO: el total de la cotización es exactamente la suma de las líneas de la «Vista previa»,
 * sin distinguir oficial y paralelo (docs/DECISIONES.md, «Unificado = la suma de las líneas»).
 *
 *   total USD = suma de las líneas · total Bs = esa suma × dólar paralelo
 *
 * Antes la nacionalización (impuestos + póliza) se convertía al dólar oficial aunque el XCell dijera «No aplica en
 * modo unificado», así que el total paralelo quedaba por debajo de la suma. El oficial se coacciona al paralelo antes
 * del motor (`engineOfficialDollar`) y lo que se ve es lo que se guarda: la fila queda con
 * `official_dollar = blue_dollar`.
 *
 * Para cada origen (USA y Compra dealer): se arma la cotización en Unificado, se lee la «Vista previa» y se
 * comprueba que las líneas suman el total; se guarda, se comprueba la fila, y se reabre el editor para comprobar lo
 * mismo. Los montos dan líneas enteras (la tarjeta redondea cada línea; ver el plan sobre el redondeo del dealer).
 */

const OFICIAL = 11.84
const PARALELO = 12.3

const ids: string[] = []
let counter = 0
const titleOf = (name: string) =>
  `E2E unificado suma ${name} ${Date.now()}-${++counter}`

test.afterAll(() => deleteQuotesById(ids))

/** Edita un XCell: clic en la celda (botón con su rótulo) → input → Enter. */
async function setCell(page: Page, label: string, value: number) {
  await page.getByRole('button', { name: label, exact: true }).first().click()
  const input = page.getByRole('spinbutton', { name: label, exact: true })
  await input.fill(String(value))
  await input.press('Enter')
}

/** El segmentado «Tipo de cambio» del encabezado del cotizador. */
async function pickMode(
  page: Page,
  mode: 'Oficial' | 'Paralelo' | 'Unificado',
) {
  const radio = page
    .getByRole('radiogroup', { name: 'Tipo de cambio' })
    .getByRole('radio', { name: mode, exact: true })
  await radio.click()
  await expect(radio).toHaveAttribute('aria-checked', 'true')
}

interface CardReading {
  /** Las líneas en dólares (`usd-suffix`: «65,000 $»), sin el total ni la garantía. */
  lines: number[]
  total: number
  /** `null` si la tarjeta no muestra el total en bolivianos. */
  bob: number | null
}

const toNumber = (s: string) => Number(s.replace(/,/g, ''))

/** Lee una tarjeta de la «Vista previa»: cada línea, el total en dólares y el total en bolivianos. */
async function readCard(card: Locator): Promise<CardReading> {
  const rows = await card
    .locator('tr')
    .evaluateAll((trs) =>
      trs.map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) =>
          (td.textContent ?? '').replace(/\s+/g, ' ').trim(),
        ),
      ),
    )
  const lines: number[] = []
  let total: number | null = null
  let bob: number | null = null
  for (const cells of rows) {
    const isTotal = cells.some((c) => /^TOTAL D[ÓO]LARES:?$/i.test(c))
    const isBob = cells.some((c) => /^TOTAL BOLIVIANOS:?$/i.test(c))
    for (const cell of cells) {
      const line = /^([\d,]+) \$$/.exec(cell)
      if (line) {
        lines.push(toNumber(line[1] as string))
      }
      const usd = /^\$([\d,]+)$/.exec(cell)
      if (usd && isTotal) {
        total = toNumber(usd[1] as string)
      }
      const bs = /^Bs([\d,]+)$/.exec(cell)
      if (bs && isBob) {
        bob = toNumber(bs[1] as string)
      }
    }
  }
  expect(total, 'la tarjeta tiene un total en dólares').not.toBeNull()
  return { lines, total: total as number, bob }
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

function expectSumsToTotal(card: CardReading) {
  expect(card.lines.length, 'hay líneas que sumar').toBeGreaterThan(3)
  expect(sum(card.lines)).toBe(card.total)
}

function expectRowIsUnified(row: QuoteRatesAndTotals, total: number) {
  expect(row.exchange_mode).toBe('unified')
  expect(row.official_dollar).toBe(PARALELO)
  expect(row.blue_dollar).toBe(PARALELO)
  expect(Math.round(row.computed_total_usd_blue)).toBe(total)
  // El Bs guardado es la suma exacta × paralelo (los centavos del motor no cambian el redondeo del dólar entero).
  expect(
    Math.abs(row.computed_total_bob - row.computed_total_usd_blue * PARALELO),
  ).toBeLessThan(1)
}

async function expectBobIsSumTimesParallel(card: CardReading) {
  if (card.bob != null) {
    expect(Math.abs(card.bob - card.total * PARALELO)).toBeLessThanOrEqual(
      PARALELO / 2 + 1,
    )
  }
}

// ── USA ──────────────────────────────────────────────────────────────────────

const USA_PREVIEW = 'Vista previa de la cotización'

async function openUsaPreview(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Vista previa' }).click()
  await expect(page.getByRole('heading', { name: USA_PREVIEW })).toBeVisible()
  const card = page
    .locator('table')
    .filter({ hasText: 'TOTAL DÓLARES' })
    .first()
  await expect(card).toBeVisible()
  return card
}

async function closePreview(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: USA_PREVIEW })).toBeHidden()
}

test.describe('USA en Unificado', () => {
  test.skip(({ isMobile }) => isMobile, 'sólo escritorio')

  test('la Vista previa suma el total; guardada, la fila queda con oficial = paralelo; reabierta, lo mismo', async ({
    page,
  }) => {
    await page.goto('/cotizaciones/nuevo?source=usa')
    await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()

    // Los dos dólares se tipean en Paralelo: en Unificado la celda del oficial queda deshabilitada.
    await pickMode(page, 'Paralelo')
    await setCell(page, 'Dólar oficial (Bs)', OFICIAL)
    await setCell(page, 'Dólar paralelo (Bs)', PARALELO)
    await setCell(page, 'Remate Aproximado', 20000)
    await setCell(page, 'Transporte', 1500)
    await setCell(page, 'VALOR TABLA (FOB o MSRP)', 45000)

    // Con Paralelo la brecha existe: es lo que Unificado cierra.
    let card = await openUsaPreview(page)
    const paralelo = await readCard(card)
    await closePreview(page)

    await pickMode(page, 'Unificado')
    card = await openUsaPreview(page)
    const unificado = await readCard(card)
    expectSumsToTotal(unificado)
    expect(unificado.total).toBeGreaterThan(paralelo.total)
    expect(sum(paralelo.lines)).toBeGreaterThan(paralelo.total)
    await closePreview(page)

    await page.getByRole('button', { name: 'Guardar cotización' }).click()
    await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
    const id = new URL(page.url()).searchParams.get('quote') as string
    ids.push(id)

    const [row] = readQuoteRatesAndTotals(id)
    expectRowIsUnified(row as QuoteRatesAndTotals, unificado.total)

    // Reabrir el editor: lo guardado vuelve a dar la misma suma y el mismo total.
    await page.goto(`/cotizaciones/${id}/editar`)
    await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()
    card = await openUsaPreview(page)
    const reabierta = await readCard(card)
    expectSumsToTotal(reabierta)
    expect(reabierta).toEqual(unificado)
  })

  test('Paralelo no se mueve: con oficial ≠ paralelo la suma de las líneas queda por encima del total', async ({
    page,
  }) => {
    await page.goto('/cotizaciones/nuevo?source=usa')
    await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()
    await pickMode(page, 'Paralelo')
    await setCell(page, 'Dólar oficial (Bs)', OFICIAL)
    await setCell(page, 'Dólar paralelo (Bs)', PARALELO)
    await setCell(page, 'Remate Aproximado', 20000)
    await setCell(page, 'Transporte', 1500)
    await setCell(page, 'VALOR TABLA (FOB o MSRP)', 45000)
    const card = await readCard(await openUsaPreview(page))
    expect(sum(card.lines)).toBeGreaterThan(card.total)
  })
})

// ── Compra dealer USA ────────────────────────────────────────────────────────

const DEALER_CONTAINERS = [20, 40] as const

function dealerCard(page: Page, container: 20 | 40): Locator {
  return page
    .locator('table')
    .filter({ hasText: `CONTENEDOR DE ${container} PIES` })
    .first()
}

async function openDealerPreview(page: Page) {
  await page.getByRole('button', { name: 'Vista previa' }).click()
  await expect(
    page.getByRole('heading', { name: 'Vista previa' }),
  ).toBeVisible()
  await expect(dealerCard(page, 20)).toBeVisible()
}

async function closeDealerPreview(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Vista previa' })).toBeHidden()
}

async function readDealerCards(
  page: Page,
): Promise<Record<20 | 40, CardReading>> {
  await openDealerPreview(page)
  const out = {} as Record<20 | 40, CardReading>
  for (const c of DEALER_CONTAINERS) {
    out[c] = await readCard(dealerCard(page, c))
  }
  return out
}

test.describe('Compra dealer en Unificado', () => {
  test.skip(({ isMobile }) => isMobile, 'sólo escritorio')

  test('las dos tarjetas de la pareja suman su total; guardada, las dos filas quedan con oficial = paralelo; reabierta, lo mismo', async ({
    page,
  }) => {
    const title = titleOf('dealer')
    await page.goto('/cotizaciones/nuevo?source=dealer')
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    await setDealerTitle(page, title)

    // El dorado de la hoja: dealer 65.000, póliza manual 23.000, TCO 11,84 · TCP 12,30. Los dólares en Paralelo
    // (el default del dealer): en Unificado la celda del oficial queda deshabilitada.
    await setCell(page, 'Dólar oficial (Bs)', OFICIAL)
    await setCell(page, 'Dólar paralelo (Bs)', PARALELO)
    await setCell(page, 'Precio del dealer', 65000)
    await setCell(page, 'Nacionalización (USD)', 23000)
    await page.getByRole('button', { name: 'Sí', exact: true }).click()
    // Híbrido / Eléctrico: el export de 1.200 entra a la suma, como en los dorados de la hoja.
    await page
      .getByRole('button', { name: 'Híbrido / Eléctrico', exact: true })
      .click()

    // Antes de unificar: la brecha del bug (109.600 con la suma en 110.460).
    const paralelo = await readDealerCards(page)
    expect(paralelo[20].total).toBe(109600)
    expect(sum(paralelo[20].lines)).toBe(110460)
    await closeDealerPreview(page)

    await pickMode(page, 'Unificado')
    const unificado = await readDealerCards(page)
    for (const c of DEALER_CONTAINERS) {
      expectSumsToTotal(unificado[c])
      await expectBobIsSumTimesParallel(unificado[c])
    }
    expect(unificado[20].total).toBe(110460)
    expect(unificado[20].bob).toBe(1358658)
    await closeDealerPreview(page)

    await page.getByRole('button', { name: 'Guardar cotización' }).click()
    await page.waitForURL(/\/cotizaciones\?(.*&)?quote=/)
    const id = new URL(page.url()).searchParams.get('quote') as string
    ids.push(id)

    const rows = readQuoteRatesAndTotals(id)
    expect(rows.map((r) => r.container)).toEqual([20, 40])
    expectRowIsUnified(rows[0] as QuoteRatesAndTotals, unificado[20].total)
    expectRowIsUnified(rows[1] as QuoteRatesAndTotals, unificado[40].total)
    expect(rows[0]?.computed_total_bob).toBe(1358658)

    // Reabrir la pareja: las mismas dos tarjetas, con la misma suma.
    await page.goto(`/cotizaciones/${id}/editar`)
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    const reabierta = await readDealerCards(page)
    for (const c of DEALER_CONTAINERS) {
      expectSumsToTotal(reabierta[c])
    }
    expect(reabierta).toEqual(unificado)
  })
})

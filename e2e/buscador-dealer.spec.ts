import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerVehicles,
  DEALER_VEHICLE_PREFIX,
  seedDealerImage,
  seedDealerVehicle,
  seedDealerVehicles,
} from './fixtures/db'
import { findLeaks } from './fixtures/leaks'

/**
 * La sección «Catálogo dealer» del buscador global (`docs/DECISIONES.md` › «Compra dealer USA» D4): el primer e2e del buscador.
 *
 * - con 3 letras o más aparece, con **5 filas como máximo** (hay 6 fichas que coinciden);
 * - con 2 letras **no consulta** (ni un solo pedido al servidor);
 * - sólo fichas activas;
 * - la fila abre `/vehiculos?origen=dealer&dvid=<id>` **aunque la ficha no esté en la primera página** de la lista
 *   (el `?cvid=` de China no abre en ese caso);
 * - lo que viaja al navegador es lo que la fila muestra: ni el precio sugerido ni el dealer ni el VIN.
 *
 * Se siembran 14 fichas de relleno MÁS NUEVAS que las del término, para que la ficha buscada quede fuera de la primera
 * página (12) del listado sin término.
 */

const SHOTS = 'e2e/.screenshots/buscador-dealer'
const TERM = 'zafiro'
const NAMES = [1, 2, 3, 4, 5, 6].map(
  (n) => `${DEALER_VEHICLE_PREFIX} Zafiro ${n}`,
)
// La más nueva de las que coinciden: la primera del buscador.
const TARGET = NAMES[0]!
const ARCHIVED = `${DEALER_VEHICLE_PREFIX} Zafiro archivada`

let targetId = ''

test.beforeAll(() => {
  cleanupDealerVehicles()
  NAMES.forEach((title, i) => {
    const id = seedDealerVehicle({
      title,
      brand: 'Subaru',
      model: 'Zafiro',
      year: 2015 + i,
      // El de la fila 1 lleva todos los datos que NO tienen que viajar con el resultado.
      ...(i === 0
        ? {
            vin: 'VIN-NO-VIAJA-1HGBH41',
            priceNewUsd: 47531,
            priceUsedUsd: 39871,
            dealerName: 'DEALER-NO-VIAJA Motors',
          }
        : {}),
      createdAt: `2033-02-${String(20 - i).padStart(2, '0')}T12:00:00Z`,
    })
    if (i === 0) {
      targetId = id
      seedDealerImage(id, '/img/hero.jpg?e2e=buscador', 0)
    }
  })
  // Archivada y MÁS NUEVA que las demás: si el buscador las ofreciera, sería la primera.
  seedDealerVehicle({
    title: ARCHIVED,
    brand: 'Subaru',
    model: 'Zafiro',
    year: 2024,
    active: false,
    createdAt: '2033-02-25T12:00:00Z',
  })
  // 14 de relleno más nuevas todavía: la primera página del listado (12) son sólo ellas.
  seedDealerVehicles({
    prefix: `${DEALER_VEHICLE_PREFIX} relleno`,
    count: 14,
    firstAt: '2033-06-01T00:00:00Z',
  })
})
test.afterAll(() => cleanupDealerVehicles())

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

async function openSearch(page: Page): Promise<Locator> {
  await page.goto('/dashboard')
  await page.getByRole('button', { name: /^Buscar/ }).click()
  const input = page.getByRole('combobox')
  await expect(input).toBeVisible()
  return input
}

function dealerRows(page: Page): Locator {
  return page.locator('a[role="option"][id^="catalog-dealer-"]')
}

/** Los pedidos a una server action que se hacen mientras `fn` corre (el buscador consulta por `searchGlobal`). */
async function actionRequests(
  page: Page,
  fn: () => Promise<void>,
): Promise<number> {
  let count = 0
  const onRequest = (req: {
    method: () => string
    headers: () => Record<string, string>
  }) => {
    if (req.method() === 'POST' && 'next-action' in req.headers()) {
      count++
    }
  }
  page.on('request', onRequest)
  await fn()
  page.off('request', onRequest)
  return count
}

// ── la sección ───────────────────────────────────────────────────────────────────────────────────────────────

test.describe('Catálogo dealer en el buscador', () => {
  test('con 3 letras aparece la sección, con 5 filas como máximo y sólo activas', async ({
    page,
  }) => {
    const input = await openSearch(page)
    await input.fill(TERM)

    await expect(
      page.getByText('Catálogo dealer', { exact: true }),
    ).toBeVisible()
    // Hay 6 activas que coinciden (y una archivada más nueva): salen 5, y la archivada no.
    await expect(dealerRows(page)).toHaveCount(5)
    await expect(dealerRows(page).first()).toContainText(TARGET)
    await expect(dealerRows(page).first()).toContainText('Subaru Zafiro 2015')
    await expect(
      page.getByRole('option').filter({ hasText: ARCHIVED }),
    ).toHaveCount(0)
    // Orden: la más nueva primero, las otras cuatro detrás.
    await expect(dealerRows(page).nth(4)).toContainText(NAMES[4]!)
    await page.screenshot({ path: `${SHOTS}/${suffix()}-seccion.png` })
  })

  test('la foto de la ficha sale en la fila; sin foto, el ícono (nunca un <img> roto)', async ({
    page,
  }) => {
    const input = await openSearch(page)
    await input.fill(TERM)
    await expect(dealerRows(page)).toHaveCount(5)
    await expect(dealerRows(page).first().locator('img')).toHaveAttribute(
      'src',
      '/img/hero.jpg?e2e=buscador',
    )
    await expect(dealerRows(page).nth(1).locator('img')).toHaveCount(0)
    await expect(dealerRows(page).nth(1).locator('svg')).toHaveCount(1)
  })

  test('con 2 letras no consulta: ni un pedido al servidor, y el panel pide más letras', async ({
    page,
  }) => {
    const input = await openSearch(page)
    const requests = await actionRequests(page, async () => {
      await input.fill('za')
      // Más que el debounce (250 ms): si fuera a consultar, ya lo habría hecho.
      await page.waitForTimeout(800)
    })
    expect(requests).toBe(0)
    await expect(page.getByText('Escribí al menos 3 caracteres.')).toBeVisible()
    await expect(
      page.getByText('Catálogo dealer', { exact: true }),
    ).toHaveCount(0)

    // Con la tercera letra sí consulta.
    const withThird = await actionRequests(page, async () => {
      await input.fill('zaf')
      await expect(dealerRows(page).first()).toBeVisible()
    })
    expect(withThird).toBeGreaterThan(0)
  })

  test('la fila abre /vehiculos?origen=dealer&dvid=<id> y el drawer, aunque la ficha NO esté en la primera página', async ({
    page,
  }) => {
    // Previo: la ficha no está entre las 12 de la primera página del listado.
    await page.goto('/vehiculos?origen=dealer')
    await expect(page.getByTestId('dealer-vehicle-card').first()).toBeVisible()
    await expect(
      page.getByTestId('dealer-vehicle-card').filter({ hasText: TARGET }),
    ).toHaveCount(0)

    const input = await openSearch(page)
    await input.fill(TERM)
    const row = dealerRows(page).first()
    await expect(row).toHaveAttribute(
      'href',
      `/vehiculos?origen=dealer&dvid=${targetId}`,
    )
    await row.click()

    await expect(page).toHaveURL(
      new RegExp(`/vehiculos\\?origen=dealer&dvid=${targetId}`),
    )
    const drawer = page.getByRole('dialog').last()
    await expect(drawer).toContainText(TARGET)
    // La lista de fondo sigue sin la tarjeta: el drawer abrió por id, no por estar en la página.
    await expect(
      page.getByTestId('dealer-vehicle-card').filter({ hasText: TARGET }),
    ).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/${suffix()}-abre-la-ficha.png` })
  })

  test('con el teclado: Enter sobre la primera fila abre la ficha', async ({
    page,
  }) => {
    const input = await openSearch(page)
    await input.fill(TERM)
    await expect(dealerRows(page)).toHaveCount(5)
    await input.press('Enter')
    await expect(page).toHaveURL(
      new RegExp(`/vehiculos\\?origen=dealer&dvid=${targetId}`),
    )
    await expect(page.getByRole('dialog').last()).toContainText(TARGET)
  })

  test('lo que viaja al navegador es lo que la fila muestra: sin precio sugerido, dealer ni VIN', async ({
    page,
  }) => {
    // El cuerpo de cada server action se lee del lado de Node (route.fetch) y se le entrega igual al navegador. Leerlo con
    // response.text() pasa por el búfer de red de Chromium, que en el CI lo descarta («Network.getResponseBody: No data found»).
    const bodies: string[] = []
    await page.route('**/*', async (route) => {
      const req = route.request()
      if (req.method() !== 'POST' || !('next-action' in req.headers())) {
        await route.fallback()
        return
      }
      const res = await route.fetch()
      const body = await res.text()
      bodies.push(body)
      await route.fulfill({ response: res, body })
    })
    const input = await openSearch(page)
    await input.fill(TERM)
    await expect(dealerRows(page)).toHaveCount(5)
    expect(bodies.length).toBeGreaterThan(0)

    const all = bodies.join('\n')
    expect(all).toContain(TARGET)
    for (const secret of [
      'VIN-NO-VIAJA',
      'DEALER-NO-VIAJA',
      'dealer_price_usd',
      'dealer_price_new_usd',
      'dealer_price_used_usd',
      'dealer_name',
    ]) {
      expect(all, `«${secret}» no puede viajar`).not.toContain(secret)
    }
    // Los precios, como valor: los dígitos de un UUID no cuentan.
    expect(
      findLeaks(all, { literals: [], amounts: [47531, 39871] }),
      'los precios de la ficha no pueden viajar',
    ).toEqual([])
  })

  test('una ficha archivada se encuentra desde /vehiculos, no desde el buscador', async ({
    page,
  }) => {
    const input = await openSearch(page)
    await input.fill('archivada')
    await expect(
      page.locator('#global-search-listbox').getByText('Sin resultados.'),
    ).toBeVisible()
    await expect(dealerRows(page)).toHaveCount(0)
  })
})

/** Un sufijo por proyecto para que las capturas de uno no pisen las del otro. */
function suffix(): string {
  return test.info().project.name === 'movil' ? 'movil' : 'escritorio'
}

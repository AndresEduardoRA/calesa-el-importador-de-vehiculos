import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerPairs,
  DEALER_PAIR_PREFIX,
  readDealerPairRows,
  seedChatQuoteRef,
  seedChatQuoteRefs,
  seedDealerPair,
  seedDealerPairLead,
  seedDealerSingles,
} from './fixtures/db'

/**
 * La pareja 20/40 pies de Compra dealer USA en el listado, el drawer y la ficha del lead
 * (docs/dealer-pareja.md §6, §8 y §11 P2).
 *
 * La pantalla no crea parejas hasta P4: todo se prueba con parejas sembradas por SQL, cada una en
 * su propia ventana de fechas (2031-2032) y aislada con `fuente=dealer&creado_desde/hasta`, así
 * que ni lo sembrado por otros specs ni la base real entran al listado.
 */

const SHOTS = 'e2e/.screenshots/dealer-pareja-listado'

test.beforeAll(() => cleanupDealerPairs())
test.afterAll(() => cleanupDealerPairs())

/** `/cotizaciones` acotado a una ventana de fechas y a Compra dealer USA. */
function listUrl(from: string, to: string, extra = ''): string {
  return `/cotizaciones?fuente=dealer&creado_desde=${from}&creado_hasta=${to}${extra}`
}

/** Todas las tarjetas sembradas (cada una es un `role=button` con el título adentro). */
function cards(page: Page): Locator {
  return page.getByRole('button').filter({ hasText: DEALER_PAIR_PREFIX })
}

/** La tarjeta de un título y contenedor: el chip «20 pies»/«40 pies» es un `badge` que dice sólo eso. */
function cardOf(page: Page, title: string, container: 20 | 40): Locator {
  return page
    .getByRole('button')
    .filter({ hasText: title })
    .filter({
      has: page.locator('span.badge', {
        hasText: new RegExp(`^${container} pies$`),
      }),
    })
}

function drawerOf(page: Page): Locator {
  return page.getByRole('dialog')
}

function pairSwitch(page: Page): Locator {
  return drawerOf(page).getByRole('radiogroup', {
    name: 'Versión de la pareja dealer',
  })
}

test.describe('el corte de página no parte una pareja', () => {
  const title = `${DEALER_PAIR_PREFIX} borde`
  const from = '2031-06-01'
  const to = '2031-06-30'

  test.beforeAll(() => {
    // 19 sueltas más nuevas, la pareja justo después (filas 20 y 21 de la lista) y 5 más viejas.
    seedDealerSingles({
      prefix: `${DEALER_PAIR_PREFIX} nueva`,
      count: 19,
      firstAt: '2031-06-20T12:00:00Z',
    })
    seedDealerPair({
      title,
      createdAt: '2031-06-10T12:00:00Z',
      total20: 10000,
      total40: 18000,
    })
    seedDealerSingles({
      prefix: `${DEALER_PAIR_PREFIX} vieja`,
      count: 5,
      firstAt: '2031-06-05T12:00:00Z',
    })
  })

  // El listado normal agrupa por vehículo (dos pasos); `todas=si` pagina directo: son dos ramas de la query.
  for (const [modo, extra] of [
    ['agrupado (por defecto)', ''],
    ['sin agrupar (todas=si)', '&todas=si'],
  ] as const) {
    test(`${modo}: la 1 trae 19 tarjetas y la pareja entera abre la 2, la de 20 primero`, async ({
      page,
    }) => {
      await page.goto(listUrl(from, to, extra))
      await expect(cards(page)).toHaveCount(19)
      await expect(
        page.getByRole('button').filter({ hasText: title }),
      ).toHaveCount(0)

      await page.goto(listUrl(from, to, `${extra}&page=2`))
      // La pareja (2) y las 5 viejas: 7.
      await expect(cards(page)).toHaveCount(7)
      await expect(cards(page).nth(0)).toContainText(title)
      await expect(
        cards(page)
          .nth(0)
          .locator('span.badge', { hasText: /^20 pies$/ }),
      ).toBeVisible()
      await expect(cards(page).nth(1)).toContainText(title)
      await expect(
        cards(page)
          .nth(1)
          .locator('span.badge', { hasText: /^40 pies$/ }),
      ).toBeVisible()
      // La línea hacia la otra mitad, con su monto.
      await expect(cards(page).nth(0)).toContainText(/Pareja · 40 pies: \$/)
      await expect(cards(page).nth(1)).toContainText(/Pareja · 20 pies: \$/)
      if (extra === '') {
        await page.screenshot({
          path: `${SHOTS}/borde-pagina-2.png`,
          fullPage: false,
        })
      }
    })
  }
})

test.describe('el drawer pasa de una a otra', () => {
  const title = `${DEALER_PAIR_PREFIX} drawer`
  const from = '2031-07-01'
  const to = '2031-07-31'
  let id20 = ''
  let id40 = ''

  test.beforeAll(() => {
    const pair = seedDealerPair({
      title,
      createdAt: '2031-07-10T12:00:00Z',
      total20: 109600,
      total40: 63460,
    })
    id20 = pair.id20
    id40 = pair.id40
  })

  test('«20 pies | 40 pies» cambia ?quote= y el contenido; la pestaña se conserva', async ({
    page,
  }) => {
    await page.goto(listUrl(from, to))
    await cardOf(page, title, 20).click()
    await expect(page).toHaveURL(new RegExp(`quote=${id20}`))

    const group = pairSwitch(page)
    await expect(group.getByRole('radio', { name: '20 pies' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(group.getByRole('radio', { name: '40 pies' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await expect(drawerOf(page)).toContainText(/109[.,]600/)
    await page.screenshot({ path: `${SHOTS}/drawer-20.png` })

    await group.getByRole('radio', { name: '40 pies' }).click()
    await expect(page).toHaveURL(new RegExp(`quote=${id40}`))
    await expect(
      pairSwitch(page).getByRole('radio', { name: '40 pies' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(drawerOf(page)).toContainText(/63[.,]460/)
    await expect(drawerOf(page)).not.toContainText(/109[.,]600/)
    await page.screenshot({ path: `${SHOTS}/drawer-40.png` })

    // Y de vuelta, sin cerrar el drawer.
    await pairSwitch(page).getByRole('radio', { name: '20 pies' }).click()
    await expect(page).toHaveURL(new RegExp(`quote=${id20}`))
    await expect(drawerOf(page)).toContainText(/109[.,]600/)
  })

  test('la línea «Pareja · 40 pies» de la tarjeta abre la otra versión', async ({
    page,
  }) => {
    await page.goto(listUrl(from, to))
    await cardOf(page, title, 20)
      .getByRole('button', { name: /Pareja · 40 pies/ })
      .click()
    await expect(page).toHaveURL(new RegExp(`quote=${id40}`))
    await expect(
      pairSwitch(page).getByRole('radio', { name: '40 pies' }),
    ).toHaveAttribute('aria-checked', 'true')
  })
})

test.describe('un filtro que deja sólo una de las dos', () => {
  const title = `${DEALER_PAIR_PREFIX} filtro`
  const from = '2031-08-01'
  const to = '2031-08-31'
  let id20 = ''
  let id40 = ''

  test.beforeAll(() => {
    const pair = seedDealerPair({
      title,
      createdAt: '2031-08-10T12:00:00Z',
      total20: 10000,
      total40: 18000,
    })
    id20 = pair.id20
    id40 = pair.id40
  })

  test('muestra una tarjeta (la de 40) con su línea hacia la de 20, y el drawer abre la de 20', async ({
    page,
  }) => {
    // El total sólo alcanza a la de 40 pies.
    await page.goto(listUrl(from, to, '&total_min=15000&total_max=20000'))
    await expect(cards(page)).toHaveCount(1)
    const card = cardOf(page, title, 40)
    await expect(card).toBeVisible()
    await expect(card).toContainText(/Pareja · 20 pies: \$/)
    await page.screenshot({ path: `${SHOTS}/filtro-una-tarjeta.png` })

    // La de 20 NO está en la página: se hidrata aparte, y el drawer la abre igual.
    await card.getByRole('button', { name: /Pareja · 20 pies/ }).click()
    await expect(page).toHaveURL(new RegExp(`quote=${id20}`))
    await expect(
      pairSwitch(page).getByRole('radio', { name: '20 pies' }),
    ).toHaveAttribute('aria-checked', 'true')

    // Un enlace directo a la que el filtro dejó afuera no se limpia solo.
    await page.goto(
      listUrl(from, to, `&total_min=15000&total_max=20000&quote=${id20}`),
    )
    await expect(
      pairSwitch(page).getByRole('radio', { name: '20 pies' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(page).toHaveURL(new RegExp(`quote=${id20}`))
    await pairSwitch(page).getByRole('radio', { name: '40 pies' }).click()
    await expect(page).toHaveURL(new RegExp(`quote=${id40}`))
  })
})

test.describe('la pestaña Cotizaciones del lead', () => {
  const title = `${DEALER_PAIR_PREFIX} ficha`
  let leadId = ''

  test.beforeAll(() => {
    leadId = seedDealerPairLead('cliente')
    // 9 sueltas más nuevas y la pareja justo después: con páginas de 10 el corte cae en medio.
    seedDealerSingles({
      prefix: `${DEALER_PAIR_PREFIX} suelta`,
      count: 9,
      firstAt: '2031-09-20T12:00:00Z',
      leadId,
    })
    seedDealerPair({
      title,
      createdAt: '2031-09-10T12:00:00Z',
      total20: 10000,
      total40: 18000,
      leadId,
    })
  })

  test('las muestra juntas, con su chip, y la pareja entera abre la página 2', async ({
    page,
  }) => {
    await page.goto(`/leads/${leadId}?tab=cotizaciones`)
    const rows = page.locator('li').filter({ hasText: DEALER_PAIR_PREFIX })
    // Página 1: las 9 sueltas (la pareja pasó a la 2).
    await expect(rows).toHaveCount(9)
    await expect(rows.filter({ hasText: title })).toHaveCount(0)

    await page.goto(`/leads/${leadId}?tab=cotizaciones&page_cot=2`)
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('20 pies')
    await expect(rows.nth(1)).toContainText('40 pies')
    await page.screenshot({ path: `${SHOTS}/lead-pagina-2.png` })

    // El drawer de la ficha también cambia de una a otra.
    await rows.nth(0).getByRole('button').first().click()
    await expect(
      pairSwitch(page).getByRole('radio', { name: '20 pies' }),
    ).toHaveAttribute('aria-checked', 'true')
    await pairSwitch(page).getByRole('radio', { name: '40 pies' }).click()
    await expect(
      pairSwitch(page).getByRole('radio', { name: '40 pies' }),
    ).toHaveAttribute('aria-checked', 'true')
  })
})

test.describe('borrar e invalidar van siempre con la pareja', () => {
  test('borrar desde la tarjeta borra las dos (y el modal lo dice)', async ({
    page,
  }) => {
    const title = `${DEALER_PAIR_PREFIX} borrar`
    seedDealerPair({
      title,
      createdAt: '2031-10-10T12:00:00Z',
      total20: 10000,
      total40: 18000,
    })
    expect(readDealerPairRows(title)).toHaveLength(2)

    await page.goto(listUrl('2031-10-01', '2031-10-31'))
    await expect(cards(page)).toHaveCount(2)
    // Se borra desde la de 40: la RPC resuelve la pareja por cualquiera de las dos.
    await cardOf(page, title, 40).getByTitle('Eliminar cotización').click()
    await expect(
      page.getByText('Se borran las dos versiones (20 y 40 pies)'),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/confirmar-borrar.png` })
    await page.getByRole('button', { name: 'Confirmar' }).click()

    await expect.poll(() => readDealerPairRows(title)).toHaveLength(0)
    await expect(cards(page)).toHaveCount(0)
  })

  test('invalidar una invalida las dos', async ({ page }) => {
    const title = `${DEALER_PAIR_PREFIX} invalidar`
    seedDealerPair({
      title,
      createdAt: '2031-11-10T12:00:00Z',
      total20: 10000,
      total40: 18000,
    })
    await page.goto(listUrl('2031-11-01', '2031-11-30'))
    await cardOf(page, title, 20).click()
    await drawerOf(page).getByRole('tab', { name: 'Moderación' }).click()
    await drawerOf(page).getByRole('button', { name: 'Invalidar' }).click()
    await expect(
      page.getByText(/Se invalidan las dos versiones \(20 y 40 pies\)/),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Confirmar' }).click()

    await expect
      .poll(() => readDealerPairRows(title).map((r) => r.status))
      .toEqual(['invalid', 'invalid'])
    expect(readDealerPairRows(title).map((r) => r.container)).toEqual([20, 40])
  })

  test('una de 40 citada en el chat frena el borrado de la pareja y el mensaje la nombra', async ({
    page,
  }) => {
    const title = `${DEALER_PAIR_PREFIX} chat`
    const pair = seedDealerPair({
      title,
      createdAt: '2031-12-10T12:00:00Z',
      total20: 10000,
      total40: 18000,
    })
    seedChatQuoteRef(pair.id40)

    await page.goto(listUrl('2031-12-01', '2031-12-31'))
    // Se intenta desde la de 20: la que frena es la de 40.
    await cardOf(page, title, 20).getByTitle('Eliminar cotización').click()
    await page.getByRole('button', { name: 'Confirmar' }).click()

    await expect(
      page.getByText(/referenciada en un chat \(la de 40 pies\)/),
    ).toBeVisible()
    // Ninguna se borró, y las dos tarjetas siguen ahí.
    expect(readDealerPairRows(title)).toHaveLength(2)
    await expect(cards(page)).toHaveCount(2)
  })
})

test.describe('la burbuja del chat', () => {
  test('con una referencia a cada una en la misma conversación, las dos burbujas se distinguen', async ({
    page,
  }) => {
    const title = `${DEALER_PAIR_PREFIX} burbuja`
    const pair = seedDealerPair({
      title,
      createdAt: '2031-05-10T12:00:00Z',
      total20: 10000,
      total40: 18000,
    })
    // Una suelta con el mismo formato: no lleva contenedor (sólo la pareja lo necesita).
    const [single] = seedDealerSingles({
      prefix: `${DEALER_PAIR_PREFIX} burbuja suelta`,
      count: 1,
      firstAt: '2031-05-20T12:00:00Z',
    }) as [string]
    const singleId = readDealerPairRows(single)[0]?.id ?? ''
    const conversation = seedChatQuoteRefs([pair.id20, pair.id40, singleId])

    await page.goto(`/chat?c=${conversation}`)
    // Cada burbuja es un botón «COTIZACIÓN <título>…»: una por mensaje.
    const bubbles = page
      .getByRole('button')
      .filter({ hasText: 'Cotización' })
      .filter({ hasText: DEALER_PAIR_PREFIX })
    await expect(bubbles).toHaveCount(3)

    const b20 = bubbles.filter({ hasText: `${title} · 20 pies` })
    const b40 = bubbles.filter({ hasText: `${title} · 40 pies` })
    await expect(b20).toHaveCount(1)
    await expect(b40).toHaveCount(1)
    // Cada una con su monto: no son dos burbujas iguales.
    await expect(b20).toContainText(/10[.,]000/)
    await expect(b40).toContainText(/18[.,]000/)
    // La suelta sale sin contenedor.
    const bSingle = bubbles.filter({ hasText: single })
    await expect(bSingle).toHaveCount(1)
    await expect(bSingle).not.toContainText(/ · \d+ pies/)
    await page.screenshot({ path: `${SHOTS}/chat-burbujas.png` })

    // Y abrir cada una abre su versión (la ficha cambia con el selector).
    await b40.click()
    await expect(
      pairSwitch(page).getByRole('radio', { name: '40 pies' }),
    ).toHaveAttribute('aria-checked', 'true')
  })
})

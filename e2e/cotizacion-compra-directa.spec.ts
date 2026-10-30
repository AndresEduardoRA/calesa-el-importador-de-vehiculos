import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupCompraDirecta,
  COMPRA_DIRECTA_PREFIX,
  readCompraDirecta,
} from './fixtures/db'

/**
 * Compra directa USA (`import_source = 'dealer'`, Parte A): el cotizador de punta a punta —
 * el primer spec que llena un cotizador en vez de sembrar la cotización por SQL—, con los dos
 * dorados de la hoja COTIZACIÓN del Excel oficial (TCO 11,84 · TCP 12,30, póliza manual):
 *
 * - 20 Tn, dealer 65.000, póliza 23.000 → 109.600
 * - 40 Tn, dealer 36.000, póliza 14.000 → 63.460
 *
 * Y lo que tiene que ser cierto alrededor: el total en la card del listado y en el drawer,
 * quitar el export híbrido, la póliza manual y su «volver a calcular», «Convertir en venta»
 * deshabilitado con el motivo, nada de Invoice ni final en el cotizador, Compartir/Editar
 * deshabilitados hasta la Parte B, y la fórmula editable en `/configuracion/cotizacion`.
 */

const SHOTS = 'e2e/.screenshots/cotizacion-compra-directa'
const PRELIMINARY_ONLY =
  'Una compra directa USA es sólo preventa: cuando se compre, se crea el vehículo USA y se cotiza la final ahí.'
const NOT_YET = 'Todavía no disponible en una compra directa USA.'

test.beforeAll(() => cleanupCompraDirecta())
test.afterAll(() => cleanupCompraDirecta())

/** Edita un XCell: clic en la celda (botón con su rótulo) → input → Enter. */
async function setCell(page: Page, label: string, value: number) {
  await page.getByRole('button', { name: label, exact: true }).click()
  const input = page.getByRole('spinbutton', { name: label, exact: true })
  await input.fill(String(value))
  await input.press('Enter')
}

/** La tarjeta de total visible (hay una por columna según el ancho). */
function totalCard(page: Page): Locator {
  return page.getByTestId('dealer-total-card').filter({ visible: true })
}

async function openDealer(page: Page) {
  await page.goto('/cotizaciones/nuevo?source=dealer')
  // «Compra directa USA» desde `sm`; en celular el rótulo corto «Directa USA».
  await expect(
    page.getByRole('radio', { name: /directa USA$/i }),
  ).toHaveAttribute('aria-checked', 'true')
}

async function fillGolden(
  page: Page,
  q: { title: string; container: 20 | 40; price: number; policy: number },
) {
  await page.getByRole('textbox', { name: 'Vehículo (título)' }).fill(q.title)
  if (q.container === 40) {
    await page.getByRole('radio', { name: '40 Tn · 2 vehículos' }).click()
  }
  await setCell(page, 'Dólar oficial (Bs)', 11.84)
  await setCell(page, 'Dólar paralelo (Bs)', 12.3)
  await setCell(page, 'Precio del dealer', q.price)
  // Póliza manual: editar la celda pregunta si pasa a ser independiente.
  await setCell(page, 'Nacionalización (USD)', q.policy)
  await page.getByRole('button', { name: 'Sí', exact: true }).click()
  await expect(
    page.getByText(
      'La póliza es manual: no depende del valor tabla ni de la fórmula.',
    ),
  ).toBeVisible()
}

/** Guarda y vuelve al listado con el drawer de la cotización abierto. */
async function save(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Guardar cotización' }).click()
  await page.waitForURL(/\/cotizaciones\?quote=/)
  const drawer = page.getByRole('dialog').last()
  await expect(drawer).toBeVisible()
  return drawer
}

async function listCard(page: Page, title: string): Promise<Locator> {
  await page.goto(`/cotizaciones?q=${encodeURIComponent(title)}`)
  const card = page.getByRole('button').filter({ hasText: title }).first()
  await expect(card).toBeVisible()
  return card
}

test.describe('Compra directa USA — los dorados del Excel', () => {
  test('20 Tn: 109.600 en el cotizador, la card y el drawer; preventa sin vehículo', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} 20 Tn ${Date.now()}`
    await openDealer(page)

    // Sin Invoice ni final: sólo preventa, y dice por qué.
    await expect(page.getByRole('button', { name: /Invoice/ })).toHaveCount(0)
    await expect(page.getByTestId('dealer-preliminary-only')).toHaveAttribute(
      'title',
      PRELIMINARY_ONLY,
    )

    await fillGolden(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
    })
    await expect(totalCard(page)).toContainText('$109,600')
    await page.screenshot({
      path: `${SHOTS}/cotizador-20tn.png`,
      fullPage: true,
    })

    const drawer = await save(page)
    await expect(drawer).toContainText(title)
    await expect(drawer).toContainText('$109,600')
    await expect(drawer).toContainText(/Total \(paralelo\)/i)
    await expect(drawer).not.toContainText('Remate')
    // Compartir y Editar: Parte B, deshabilitados con motivo.
    await expect(
      drawer.getByRole('button', { name: /Compartir/ }),
    ).toBeDisabled()
    await expect(drawer.getByTitle(NOT_YET).first()).toBeVisible()
    await drawer.screenshot({ path: `${SHOTS}/drawer-20tn.png` })

    // Lo guardado: preventa, sin vehículo, contenedor 20, impuestos en NULL (póliza manual).
    const row = readCompraDirecta(title)
    expect(row).toMatchObject({
      import_source: 'dealer',
      kind: 'preliminary',
      dealer_container: 20,
      vehicle_id: null,
      card_template_version_id: null,
      total_usd_blue: 109600,
      total_usd: 110460,
      total_bob: 1348078,
      hybrid_export_cost: 1200,
      computed_tax_total: null,
      policy_manual: true,
      nationalization_usd: 23000,
    })
    expect(row?.formula_version_id).not.toBeNull()

    // La card del listado: el total, y «Convertir en venta» deshabilitado con el motivo.
    await page.keyboard.press('Escape')
    const card = await listCard(page, title)
    await expect(card).toContainText('$109,600')
    await expect(card).toContainText('Compra directa USA')
    const convert = card.getByRole('button', { name: 'Convertir en venta' })
    await expect(convert).toBeDisabled()
    await expect(convert).toHaveAttribute('title', PRELIMINARY_ONLY)
    await expect(card.getByTitle(NOT_YET).first()).toBeDisabled()
    await card.screenshot({ path: `${SHOTS}/card-20tn.png` })
  })

  test('40 Tn: 63.460 en el cotizador, la card y el drawer', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} 40 Tn ${Date.now()}`
    await openDealer(page)
    await fillGolden(page, {
      title,
      container: 40,
      price: 36000,
      policy: 14000,
    })
    // 40 Tn: transporte 5.300 y export 600, por vehículo.
    await expect(
      page.getByRole('button', { name: 'Transporte', exact: true }),
    ).toContainText('5,300')
    await expect(totalCard(page)).toContainText('$63,460')

    const drawer = await save(page)
    await expect(drawer).toContainText('$63,460')
    await expect(drawer).toContainText('40 Tn')

    const row = readCompraDirecta(title)
    expect(row).toMatchObject({
      dealer_container: 40,
      total_usd_blue: 63460,
      kind: 'preliminary',
    })

    await page.keyboard.press('Escape')
    const card = await listCard(page, title)
    await expect(card).toContainText('$63,460')
    await card.screenshot({ path: `${SHOTS}/card-40tn.png` })
  })
})

test.describe('Compra directa USA — el cotizador', () => {
  test('quitar el export híbrido baja 1.200 (108.400) y ↺ lo devuelve', async ({
    page,
  }) => {
    await openDealer(page)
    await fillGolden(page, {
      title: `${COMPRA_DIRECTA_PREFIX} export`,
      container: 20,
      price: 65000,
      policy: 23000,
    })
    await expect(totalCard(page)).toContainText('$109,600')

    await page
      .getByRole('button', { name: 'No es híbrido ni eléctrico: quitar' })
      .click()
    await expect(
      page.getByText('No aplica: no es híbrido ni eléctrico'),
    ).toBeVisible()
    await expect(totalCard(page)).toContainText('$108,400')

    await page
      .getByRole('button', { name: 'Volver a sumar el export híbrido' })
      .click()
    await expect(totalCard(page)).toContainText('$109,600')
  })

  test('póliza manual: «Volver a calcular póliza» vuelve a la fórmula', async ({
    page,
  }) => {
    await openDealer(page)
    await fillGolden(page, {
      title: `${COMPRA_DIRECTA_PREFIX} póliza`,
      container: 20,
      price: 65000,
      policy: 23000,
    })
    const policyCell = page.getByRole('button', {
      name: 'Nacionalización (USD)',
      exact: true,
    })
    await expect(policyCell).toContainText('23,000')
    // Con póliza manual, lo que sólo la alimenta queda deshabilitado.
    await expect(
      page.getByRole('button', { name: 'GA %', exact: true }),
    ).toBeDisabled()

    await page.getByRole('button', { name: 'Volver a calcular póliza' }).click()
    await expect(
      page.getByText(
        'La póliza es manual: no depende del valor tabla ni de la fórmula.',
      ),
    ).toHaveCount(0)
    await expect(policyCell).not.toContainText('23,000')
    await expect(
      page.getByRole('button', { name: 'GA %', exact: true }),
    ).toBeEnabled()
    await expect(totalCard(page)).not.toContainText('$109,600')
  })

  test('el selector de origen tiene los cuatro y cada uno monta su cotizador', async ({
    page,
  }) => {
    await page.goto('/cotizaciones/nuevo')
    for (const name of ['China', 'Oficina', 'Compra directa USA', 'USA']) {
      const radio = page.getByRole('radio', { name, exact: true })
      await radio.click()
      await expect(radio).toHaveAttribute('aria-checked', 'true')
      await expect(
        page.getByRole('button', { name: 'Guardar cotización' }),
      ).toBeVisible()
    }
  })

  test('cabecera a 390 px: el selector de origen entra sin desbordar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openDealer(page)
    const header = page.getByRole('radiogroup', { name: 'Modo de cotización' })
    await expect(header).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `${SHOTS}/cabecera-390.png` })
  })
})

test('configuración: la fórmula de Compra directa USA se edita en /configuracion/cotizacion', async ({
  page,
}) => {
  await page.goto('/configuracion/cotizacion')
  await page
    .getByRole('button', { name: 'Compra directa USA', exact: true })
    .click()
  await expect(
    page.getByRole('spinbutton', { name: 'Transporte · 20 Tn', exact: true }),
  ).toHaveValue('9000')
  await expect(
    page.getByRole('spinbutton', { name: 'Transporte · 40 Tn', exact: true }),
  ).toHaveValue('5300')
  await expect(
    page.getByRole('spinbutton', {
      name: 'Export híbrido / eléctrico · 40 Tn',
      exact: true,
    }),
  ).toHaveValue('600')
  await page.screenshot({ path: `${SHOTS}/configuracion.png`, fullPage: true })
})

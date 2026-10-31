import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupCompraDirecta,
  COMPRA_DIRECTA_PREFIX,
  readCompraDirecta,
  readDealerRate,
  readPublishedFormulaParam,
  removeDealerTransportRoute,
  resetFormulaTo,
  restoreDealerTransport,
  seedDealerTransport,
  type DealerRateSeed,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Compra dealer USA (`import_source = 'dealer'`): el cotizador de punta a punta —el primer spec
 * que llena un cotizador en vez de sembrar la cotización por SQL—, con los dos dorados de la
 * hoja COTIZACIÓN del Excel oficial (TCO 11,84 · TCP 12,30, póliza manual):
 *
 * - 20 Tn, dealer 65.000, póliza 23.000 → 109.600
 * - 40 Tn, dealer 36.000, póliza 14.000 → 63.460
 *
 * Y lo que tiene que ser cierto alrededor: el total en la card del listado y en el drawer,
 * quitar el export híbrido, la póliza manual y su «volver a calcular», «Convertir en venta»
 * deshabilitado con el motivo, nada de Invoice ni final en el cotizador, y la fórmula editable
 * en `/configuracion/cotizacion`.
 *
 * Y lo que habilitó la Parte B: la tarjeta (en Compartir y en el editor), el texto con los
 * rubros y el total, la tasación, Editar recalculando y «Cotizar de nuevo» precargado.
 */

const SHOTS = 'e2e/.screenshots/cotizacion-compra-directa'
const PRELIMINARY_ONLY =
  'Una compra dealer USA es sólo preventa: cuando se compre, se crea el vehículo USA y se cotiza la final ahí.'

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
  // «Compra dealer USA» desde `sm`; en celular el rótulo corto «Dealer USA».
  await expect(
    page.getByRole('radio', { name: /dealer USA$/i }),
  ).toHaveAttribute('aria-checked', 'true')
}

/** El switch del export híbrido (arranca apagado en una cotización nueva). */
function hybridSwitch(page: Page): Locator {
  return page.getByRole('checkbox', { name: 'Export híbrido / eléctrico' })
}

async function fillGolden(
  page: Page,
  q: {
    title: string
    container: 20 | 40
    price: number
    policy: number
    /** `false` deja el export híbrido apagado (por defecto se enciende: los
     * dorados del Excel lo suman). */
    hybrid?: boolean
  },
) {
  await page.getByRole('textbox', { name: 'Vehículo (título)' }).fill(q.title)
  if (q.container === 40) {
    await page.getByRole('radio', { name: '40 Tn · 2 vehículos' }).click()
  }
  await setCell(page, 'Dólar oficial (Bs)', 11.84)
  await setCell(page, 'Dólar paralelo (Bs)', 12.3)
  await setCell(page, 'Precio del dealer', q.price)
  if (q.hybrid !== false) {
    await hybridSwitch(page).setChecked(true, { force: true })
  }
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

test.describe('Compra dealer USA — los dorados del Excel', () => {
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
    // Compartir y Editar ya funcionan en una compra dealer.
    await expect(
      drawer.getByRole('button', { name: /Compartir/ }),
    ).toBeEnabled()
    await expect(drawer.getByTitle('Editar cotización')).toBeVisible()
    await drawer.screenshot({ path: `${SHOTS}/drawer-20tn.png` })

    // Lo guardado: preventa, sin vehículo, contenedor 20, impuestos en NULL (póliza manual).
    const row = readCompraDirecta(title)
    expect(row).toMatchObject({
      import_source: 'dealer',
      kind: 'preliminary',
      dealer_container: 20,
      vehicle_id: null,
      total_usd_blue: 109600,
      total_usd: 110460,
      total_bob: 1348078,
      hybrid_export_cost: 1200,
      computed_tax_total: null,
      policy_manual: true,
      nationalization_usd: 23000,
    })
    expect(row?.formula_version_id).not.toBeNull()
    // La tarjeta queda fijada a la plantilla de dealer publicada.
    expect(row?.card_template_version_id).not.toBeNull()

    // La card del listado: el total, y «Convertir en venta» deshabilitado con el motivo.
    await page.keyboard.press('Escape')
    const card = await listCard(page, title)
    await expect(card).toContainText('$109,600')
    await expect(card).toContainText('Compra dealer USA')
    const convert = card.getByRole('button', { name: 'Convertir en venta' })
    await expect(convert).toBeDisabled()
    await expect(convert).toHaveAttribute('title', PRELIMINARY_ONLY)
    await expect(card.getByTitle('Compartir cotización')).toBeEnabled()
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

/** Crea una compra dealer por el cotizador y devuelve su id (de `?quote=`). */
async function createQuote(
  page: Page,
  q: { title: string; container: 20 | 40; price: number; policy: number },
): Promise<string> {
  await openDealer(page)
  await fillGolden(page, q)
  await save(page)
  const id = new URL(page.url()).searchParams.get('quote')
  expect(id).not.toBeNull()
  await page.keyboard.press('Escape')
  return id as string
}

/** El modal «Compartir» de una card del listado. */
async function openShare(page: Page, card: Locator): Promise<Locator> {
  await card.getByTitle('Compartir cotización').click()
  const modal = page
    .locator('div')
    .filter({
      has: page.getByRole('heading', { name: 'Compartir', exact: true }),
      hasText: 'Creado por',
    })
    .last()
  await expect(modal).toBeVisible()
  return modal
}

/**
 * Como el Excel (hoja COTIZACIÓN, filas 80-94): el contenedor es la primera fila de toda la
 * tarjeta y el título que escribió el asesor ocupa el banner de debajo, donde antes estaba
 * el contenedor.
 */
async function expectContainerOnTop(
  tarjeta: Locator,
  container: string,
  title: string,
) {
  await expect(tarjeta.locator('tr').first()).toHaveText(container)
  const banner = tarjeta.locator('tr').filter({ hasText: 'Tipo $ Cambio' })
  await expect(banner).toContainText(new RegExp(title, 'i'))
  await expect(banner).not.toContainText(container)
  await expect(tarjeta.getByText(container)).toHaveCount(1)

  // La caja del contenedor es como la del Excel: fondo blanco, borde negro grueso, texto
  // negro en negrita, centrada; no es el banner teal.
  const box = tarjeta.getByText(container)
  await expect(box).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(box).toHaveCSS('border-top-width', '3px')
  await expect(box).toHaveCSS('border-top-color', 'rgb(26, 26, 26)')
  await expect(box).toHaveCSS('color', 'rgb(17, 17, 17)')
  await expect(box).toHaveCSS('font-weight', '700')
  await expect(box).toHaveCSS('text-align', 'center')
  // Sobre las columnas centrales (value–description), no a todo el ancho.
  const [boxWidth, tableWidth] = await Promise.all([
    box.evaluate((el) => el.getBoundingClientRect().width),
    tarjeta.evaluate((el) => el.getBoundingClientRect().width),
  ])
  expect(boxWidth).toBeGreaterThan(tableWidth * 0.35)
  expect(boxWidth).toBeLessThan(tableWidth * 0.5)
}

/** La tarjeta COMPLETA (hasta la nota final): el modal recorta, así que se clona fuera de él. */
async function shootFullCard(page: Page, tarjeta: Locator, file: string) {
  await tarjeta.evaluate((el) => {
    const host = document.createElement('div')
    host.id = 'shot-host'
    host.style.cssText =
      'position:fixed;top:0;left:0;z-index:2147483647;background:#fff;width:960px'
    host.appendChild(el.cloneNode(true))
    document.body.appendChild(host)
  })
  await page.locator('#shot-host').screenshot({ path: file })
  await page.locator('#shot-host').evaluate((el) => el.remove())
}

test.describe('Compra dealer USA — tarjeta, Compartir y tasación', () => {
  test('20 Tn: la tarjeta del Excel, el texto con los rubros y el total, y las fotos vacías', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} compartir 20 ${Date.now()}`
    await createQuote(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
    })
    const card = await listCard(page, title)
    const modal = await openShare(page, card)

    // La tarjeta: título del contenedor, categoría, cada rubro con su descripción, el
    // tipo de cambio y el plazo por bloque, el total y la nota.
    const tarjeta = modal.locator('table').first()
    await expect(tarjeta).toContainText(
      'COTIZACIÓN VEHÍCULOS DEALER EEUU - BOL',
    )
    await expect(tarjeta).toContainText('1 VEHÍCULO CONTENEDOR DE 20 TN')
    await expectContainerOnTop(tarjeta, '1 VEHÍCULO CONTENEDOR DE 20 TN', title)
    for (const [rubro, descripcion, monto] of [
      ['Precio Dealer', 'Costo de la compra en dealer USA', '65,000 $'],
      ['Fees y/o tax', 'Tarifas del dealer USA, aprox.', '6,500 $'],
      ['Transferencia a USA', 'Comisión giro 4%', '2,860 $'],
      ['Grúa', 'Traslado al puerto USA', '1,200 $'],
      ['Export. Hybrid o Electric', 'Trámite en USA', '1,200 $'],
      ['Transporte', 'USA - Chile / Chile - Bolivia Cbba.', '9,000 $'],
      ['Comisión', 'Servicio de logística', '1,000 $'],
      ['Documentación de ingreso', 'Facturas y documento de ingreso', '700 $'],
      ['Nacionalización', 'Póliza y gastos aduaneros', '23,000 $'],
    ] as const) {
      const fila = tarjeta
        .locator('tr')
        .filter({ has: page.getByRole('cell', { name: rubro, exact: true }) })
      await expect(fila).toContainText(descripcion)
      await expect(fila).toContainText(monto)
    }
    await expect(tarjeta).toContainText('2 días')
    await expect(tarjeta).toContainText('7 días')
    await expect(tarjeta).toContainText('4 meses (aprox.)')
    await expect(tarjeta).toContainText('TOTAL DÓLARES (APROX.)')
    await expect(tarjeta).toContainText('$109,600')
    await expect(tarjeta).toContainText(
      'Todo con papeles, fuera de Aduana Nacional Cochabamba',
    )
    await expect(tarjeta).toContainText('Esta es una cotización referencial')
    await shootFullCard(page, tarjeta, `${SHOTS}/tarjeta-20tn.png`)

    // Fotos: no hay vehículo, así que el estado vacío de siempre.
    await modal.getByRole('button', { name: 'Fotos' }).click()
    await expect(
      modal.getByText('Este vehículo no tiene fotos cargadas.'),
    ).toBeVisible()

    // Texto: título, contenedor, rubros y total; sin URL, lote ni subasta.
    await modal.getByRole('button', { name: 'texto' }).click()
    const area = modal.locator('textarea').first()
    await expect(area).toHaveValue(/1 VEHÍCULO CONTENEDOR DE 20 TN/)
    const text = await area.inputValue()
    for (const linea of [
      title,
      'Precio Dealer: $65,000',
      'Fees y/o tax: $6,500',
      'Transferencia a USA: $2,860',
      'Grúa: $1,200',
      'Export. Hybrid o Electric: $1,200',
      'Transporte: $9,000',
      'Comisión: $1,000',
      'Documentación de ingreso: $700',
      'Nacionalización: $23,000',
      'TOTAL DÓLARES (APROX.): $109,600',
    ]) {
      expect(text).toContain(linea)
    }
    expect(text).not.toMatch(/URL:|Lote:|subasta/i)
  })

  test('40 Tn: la tarjeta lleva «2 VEHÍCULOS CONTENEDOR DE 40 TN» y 63.460', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} compartir 40 ${Date.now()}`
    await createQuote(page, {
      title,
      container: 40,
      price: 36000,
      policy: 14000,
    })
    const card = await listCard(page, title)
    const modal = await openShare(page, card)
    const tarjeta = modal.locator('table').first()
    await expect(tarjeta).toContainText('2 VEHÍCULOS CONTENEDOR DE 40 TN')
    await expectContainerOnTop(
      tarjeta,
      '2 VEHÍCULOS CONTENEDOR DE 40 TN',
      title,
    )
    await expect(tarjeta).toContainText('$63,460')
    await expect(
      tarjeta.locator('tr').filter({
        has: page.getByRole('cell', { name: 'Transporte', exact: true }),
      }),
    ).toContainText('5,300 $')
    await expect(
      tarjeta.locator('tr').filter({
        has: page.getByRole('cell', {
          name: 'Export. Hybrid o Electric',
          exact: true,
        }),
      }),
    ).toContainText('600 $')
    await shootFullCard(page, tarjeta, `${SHOTS}/tarjeta-40tn.png`)
  })

  test('sin export híbrido la fila no está en la tarjeta ni en el texto', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} compartir sin export ${Date.now()}`
    await openDealer(page)
    await fillGolden(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
      hybrid: false,
    })
    await expect(totalCard(page)).toContainText('$108,400')
    await save(page)
    await page.keyboard.press('Escape')

    const card = await listCard(page, title)
    const modal = await openShare(page, card)
    const tarjeta = modal.locator('table').first()
    await expect(tarjeta).toContainText('$108,400')
    await expect(tarjeta).not.toContainText('Export. Hybrid')
    await modal.getByRole('button', { name: 'texto' }).click()
    await expect(modal.locator('textarea').first()).not.toHaveValue(/Export/)
  })

  test('el editor /compartir/[id] abre con la tarjeta de la compra dealer', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} editor ${Date.now()}`
    const id = await createQuote(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
    })
    const res = await page.goto(`/compartir/${id}`)
    expect(res?.status()).toBe(200)
    await expect(
      page.getByText('1 VEHÍCULO CONTENEDOR DE 20 TN').first(),
    ).toBeVisible()
    await expect(page.getByText('$109,600').first()).toBeVisible()
  })

  test('tasación: el informe abre con las secciones de la compra dealer', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} tasación ${Date.now()}`
    await createQuote(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
    })
    const card = await listCard(page, title)
    await card.click()
    const drawer = page.getByRole('dialog').last()
    await drawer.locator('button:has(svg.lucide-file-text)').click()

    await expect(
      page.getByRole('heading', { name: 'Informe de avalúo' }),
    ).toBeVisible()
    const p1 = page.getByTestId('appraisal-page-1')
    await expect(p1).toContainText('$109,600')
    await expect(p1).toContainText('Compra dealer USA')
    await p1.screenshot({ path: `${SHOTS}/tasacion-p1.png` })
    const p2 = page.getByTestId('appraisal-page-2')
    await expect(p2).toContainText('Precio del dealer')
    await expect(p2).toContainText('Lado Estados Unidos')
    await expect(p2).toContainText('Nacionalización (póliza manual)')
    await p2.screenshot({ path: `${SHOTS}/tasacion-p2.png` })
  })
})

test.describe('Compra dealer USA — editar y cotizar de nuevo', () => {
  test('editar recalcula con los montos guardados y mantiene el tipo de cambio', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} editar ${Date.now()}`
    const id = await createQuote(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
    })

    await page.goto(`/cotizaciones/${id}/editar`)
    // Precargado: el título, el contenedor, los montos y la póliza manual.
    await expect(
      page.getByRole('textbox', { name: 'Vehículo (título)' }),
    ).toHaveValue(title)
    await expect(totalCard(page)).toContainText('$109,600')
    await expect(
      page.getByRole('button', { name: 'Precio del dealer', exact: true }),
    ).toContainText('65,000')
    await expect(
      page.getByText(
        'La póliza es manual: no depende del valor tabla ni de la fórmula.',
      ),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Guardar cambios' }),
    ).toBeVisible()
    // El selector de origen no cambia una cotización ya guardada.
    await expect(
      page.getByRole('radio', { name: /dealer USA$/i }),
    ).toHaveAttribute('aria-checked', 'true')

    // dealer 70.000: 70.000 + fee 7.000 + giro 3.080 + 1.200 + 9.000 + 1.200 + 1.000 + 700
    // = 93.180 al paralelo; 93.180 × 12,30 + 23.000 × 11,84 = 1.418.434 Bs → 115.320.
    await setCell(page, 'Precio del dealer', 70000)
    await expect(totalCard(page)).toContainText('$115,320')
    await page.screenshot({ path: `${SHOTS}/editar.png`, fullPage: true })
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await page.waitForURL(/\/cotizaciones\?quote=/)

    const row = readCompraDirecta(title)
    expect(row).toMatchObject({
      import_source: 'dealer',
      kind: 'preliminary',
      dealer_container: 20,
      total_usd_blue: 115320,
      total_bob: 1418434,
      policy_manual: true,
      nationalization_usd: 23000,
    })
    expect(row?.card_template_version_id).not.toBeNull()
  })

  test('«Cotizar de nuevo» abre el cotizador de dealer con los mismos montos', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} de nuevo ${Date.now()}`
    await createQuote(page, {
      title,
      container: 40,
      price: 36000,
      policy: 14000,
    })
    const card = await listCard(page, title)
    await card.click()
    const drawer = page.getByRole('dialog').last()
    await drawer.getByTitle('Cotizar de nuevo').click()

    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    await expect(
      page.getByRole('radio', { name: /dealer USA$/i }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(
      page.getByRole('textbox', { name: 'Vehículo (título)' }),
    ).toHaveValue(title)
    await expect(
      page.getByRole('radio', { name: '40 Tn · 2 vehículos' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(
      page.getByRole('button', { name: 'Transporte', exact: true }),
    ).toContainText('5,300')
    await expect(totalCard(page)).toContainText('$63,460')
    await expect(
      page.getByRole('button', { name: 'Guardar cotización' }),
    ).toBeVisible()
    await page.screenshot({
      path: `${SHOTS}/cotizar-de-nuevo.png`,
      fullPage: true,
    })
  })

  test('«Cotizar de nuevo» conserva el export híbrido quitado', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} de nuevo sin export ${Date.now()}`
    await openDealer(page)
    await fillGolden(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
      hybrid: false,
    })
    await save(page)
    await page.keyboard.press('Escape')

    const card = await listCard(page, title)
    await card.click()
    await page.getByRole('dialog').last().getByTitle('Cotizar de nuevo').click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
    await expect(
      page.getByRole('radio', { name: /dealer USA$/i }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(hybridSwitch(page)).not.toBeChecked()
    await expect(totalCard(page)).toContainText('$108,400')
  })
})

test.describe('Compra dealer USA — el cotizador', () => {
  test('el switch del export híbrido arranca apagado: encenderlo suma 1.200 y guardar lo conserva', async ({
    page,
  }) => {
    const title = `${COMPRA_DIRECTA_PREFIX} switch export ${Date.now()}`
    await openDealer(page)
    await fillGolden(page, {
      title,
      container: 20,
      price: 65000,
      policy: 23000,
      hybrid: false,
    })
    const exportCell = page.getByRole('button', {
      name: 'Export híbrido / eléctrico',
      exact: true,
    })
    await expect(hybridSwitch(page)).not.toBeChecked()
    await expect(totalCard(page)).toContainText('$108,400')
    await expect(exportCell).toBeDisabled()

    await hybridSwitch(page).setChecked(true, { force: true })
    await expect(totalCard(page)).toContainText('$109,600')
    await expect(exportCell).toContainText('1,200')

    // Cambiar de contenedor repone el export del contenedor nuevo (40 Tn: 600).
    await page.getByRole('radio', { name: '40 Tn · 2 vehículos' }).click()
    await expect(hybridSwitch(page)).toBeChecked()
    await expect(exportCell).toContainText('600')
    await page.getByRole('radio', { name: '20 Tn · 1 vehículo' }).click()

    await hybridSwitch(page).setChecked(false, { force: true })
    await expect(totalCard(page)).toContainText('$108,400')
    await hybridSwitch(page).setChecked(true, { force: true })
    await expect(totalCard(page)).toContainText('$109,600')

    await save(page)
    await page.keyboard.press('Escape')
    const card = await listCard(page, title)
    await card.click()
    await page
      .getByRole('dialog')
      .last()
      .getByTitle('Editar cotización')
      .click()
    await expect(hybridSwitch(page)).toBeChecked()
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
    for (const name of ['China', 'Oficina', 'Compra dealer USA', 'USA']) {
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

test.describe('Compra dealer USA — estructura de USA y «avanzado» propio', () => {
  // Lo que publica un ⚙ en estos tests se deshace: dealer vuelve a su v1 y USA a la que tenía.
  let usaVersion = 0
  test.beforeAll(() => {
    usaVersion = readPublishedFormulaParam('usa', 'quote_flete')?.version ?? 0
  })
  test.afterAll(() => {
    resetFormulaTo('dealer', 1)
    // Sin versión leída no se toca USA: `resetFormulaTo(…, 0)` borraría todas.
    if (usaVersion > 0) {
      resetFormulaTo('usa', usaVersion)
    }
  })

  test('desktop: misma estructura que USA (columnas, impuestos a todo el ancho, «avanzado» debajo)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openDealer(page)
    const box = async (name: string) => {
      const b = await page
        .getByRole('button', { name, exact: true })
        .first()
        .boundingBox()
      expect(b, name).not.toBeNull()
      return b!
    }
    const official = await box('Dólar oficial (Bs)')
    const paralelo = await box('Dólar paralelo (Bs)')
    const tabla = await box('Valor tabla')
    const dealer = await box('Precio del dealer')
    const poliza = await box('Nacionalización (USD)')
    const iva = await box('IVA %')
    const ga = await box('GA %')
    const ice = await box('ICE %')
    const avanzado = await page
      .getByRole('button', { name: /avanzado/ })
      .boundingBox()

    // Los dos dólares y el valor tabla van en la columna izquierda; el lado EE. UU. y la póliza,
    // en la derecha.
    expect(dealer.x).toBeGreaterThan(tabla.x + tabla.width / 2)
    expect(paralelo.x).toBeLessThan(dealer.x)
    expect(official.x).toBeLessThan(dealer.x)
    expect(poliza.x).toBeGreaterThan(tabla.x + tabla.width / 2)
    // Los impuestos: una sola fila (IVA · GA · ICE) por debajo de las dos columnas.
    expect(Math.abs(iva.y - ga.y)).toBeLessThan(2)
    expect(Math.abs(ga.y - ice.y)).toBeLessThan(2)
    expect(iva.x).toBeLessThan(ga.x)
    expect(ga.x).toBeLessThan(ice.x)
    expect(iva.y).toBeGreaterThan(poliza.y + poliza.height)
    // «avanzado», a todo el ancho, debajo de los impuestos.
    expect(avanzado).not.toBeNull()
    expect(avanzado!.y).toBeGreaterThan(iva.y + iva.height)
  })

  test('celular (390 px): una sola columna, Grúa y Transporte apilados, sin desborde', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openDealer(page)
    const box = async (name: string) => {
      const b = await page
        .getByRole('button', { name, exact: true })
        .first()
        .boundingBox()
      expect(b, name).not.toBeNull()
      return b!
    }
    const grua = await box('Grúa')
    const transporte = await box('Transporte')
    const iva = await box('IVA %')
    // Apilados (no lado a lado: con el ⚙ y el monto se pisaban con el rótulo).
    expect(transporte.y).toBeGreaterThanOrEqual(grua.y + grua.height)
    expect(Math.abs(transporte.x - grua.x)).toBeLessThan(2)
    // Los impuestos también van uno por fila.
    const ga = await box('GA %')
    expect(ga.y).toBeGreaterThanOrEqual(iva.y + iva.height)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('«avanzado» abre su sección con las diez constantes de la póliza', async ({
    page,
  }) => {
    await openDealer(page)
    await page.getByRole('button', { name: /avanzado/ }).click()
    await expect(
      page.getByRole('heading', { name: 'Configuración avanzada' }),
    ).toBeVisible()
    await expect(page.getByText('Componentes CIF')).toBeVisible()
    await expect(page.getByText('Póliza', { exact: true })).toBeVisible()
    for (const label of [
      'Flete marítimo (USD)',
      '% Seguro',
      'Gastos PTO (USD)',
      'Gastos garaje (USD)',
      'Utilidad (USD)',
      'Factura garaje',
      'Agencia',
      'Gas y SAO',
      'Factura ventas',
      'Almacenaje',
    ]) {
      await expect(
        page.getByRole('button', { name: label, exact: true }),
      ).toBeVisible()
    }
    await page.screenshot({ path: `${SHOTS}/avanzado.png` })
  })

  test('el ⚙ de «avanzado» en dealer publica sólo la fórmula de dealer: USA y China no se mueven', async ({
    page,
  }) => {
    resetFormulaTo('dealer', 1)
    const before = {
      dealer: readPublishedFormulaParam('dealer', 'quote_flete'),
      usa: readPublishedFormulaParam('usa', 'quote_flete'),
      china: readPublishedFormulaParam('china', 'quote_flete'),
    }
    expect(before.dealer?.version).toBe(1)
    const newFlete = (before.dealer?.value ?? 0) + 50

    await openDealer(page)
    await page.getByRole('button', { name: /avanzado/ }).click()
    await page
      .getByRole('button', { name: /Editar el valor por defecto de Flete/ })
      .click()
    await expect(
      page.getByRole('heading', {
        name: /Valor por defecto — Flete marítimo · Compra dealer USA/,
      }),
    ).toBeVisible()
    await page.getByLabel('Nuevo valor por defecto').fill(String(newFlete))
    await page.getByRole('button', { name: 'Guardar por defecto' }).click()
    await expect(
      page.getByText(/Flete marítimo actualizado en Compra dealer USA/),
    ).toBeVisible()

    expect(readPublishedFormulaParam('dealer', 'quote_flete')).toEqual({
      version: 2,
      value: newFlete,
    })
    expect(readPublishedFormulaParam('usa', 'quote_flete')).toEqual(before.usa)
    expect(readPublishedFormulaParam('china', 'quote_flete')).toEqual(
      before.china,
    )

    // Y al revés: el ⚙ de «avanzado» en USA publica la de USA y deja dealer en su v2.
    await page.goto('/cotizaciones/nuevo?source=usa')
    await page.getByRole('button', { name: /avanzado/ }).click()
    await page
      .getByRole('button', { name: /Editar el valor por defecto de Flete/ })
      .click()
    await page.getByLabel('Nuevo valor por defecto').fill(String(newFlete + 7))
    await page.getByRole('button', { name: 'Guardar por defecto' }).click()
    await expect(
      page.getByText(/Flete marítimo actualizado en USA$/),
    ).toBeVisible()
    expect(readPublishedFormulaParam('dealer', 'quote_flete')).toEqual({
      version: 2,
      value: newFlete,
    })
    expect(readPublishedFormulaParam('usa', 'quote_flete')?.value).toBe(
      newFlete + 7,
    )
  })
})

test('configuración: la fórmula de Compra dealer USA se edita en /configuracion/cotizacion', async ({
  page,
}) => {
  await page.goto('/configuracion/cotizacion')
  await page
    .getByRole('button', { name: 'Compra dealer USA', exact: true })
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

// ── El modal de tarifas de la celda «Transporte» ─────────────────────────────

const MIAMI = 'Miami → Santa Cruz'
const HOUSTON = 'Houston → Santa Cruz'
const LOS_ANGELES = 'Los Ángeles → Santa Cruz'

/** Houston no tiene precio de 40 Tn: el destino deshabilitado con su motivo. */
const DESTINOS: readonly DealerRateSeed[] = [
  { category: MIAMI, price_20: 9600, price_40: 5800 },
  { category: HOUSTON, price_20: 9900, price_40: null },
  { category: LOS_ANGELES, price_20: 10400, price_40: 6300 },
]

const ASESOR = 'asesor1@importadora.bo'
const ADMIN = 'admin@importadora.bo'

/** El ícono de ayuda de la celda «Transporte» (hay uno por cada celda con tabla). */
function transportHelp(page: Page): Locator {
  return page
    .locator('div')
    .filter({
      has: page.getByRole('button', { name: 'Transporte', exact: true }),
    })
    .filter({ has: page.getByTitle('Ver tabla de referencia') })
    .last()
    .getByTitle('Ver tabla de referencia')
}

function transportCell(page: Page): Locator {
  return page.getByRole('button', { name: 'Transporte', exact: true })
}

function modalTitle(page: Page): Locator {
  return page.getByRole('heading', {
    name: 'Precio de transporte · dealer USA',
  })
}

function ratesTable(page: Page): Locator {
  return page.getByTestId('dealer-rates-table')
}

async function openTransportModal(page: Page) {
  await transportHelp(page).click()
  await expect(modalTitle(page)).toBeVisible()
}

/** `$109,600`: el formato del total en la card. */
function usd(n: number): string {
  return `$${n.toLocaleString('en-US')}`
}

test.describe('Compra dealer USA — tarifas de transporte', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  test.beforeEach(() => seedDealerTransport(DESTINOS))
  test.afterAll(() => restoreDealerTransport())

  test('el asesor elige un destino: el total sube lo de la tarifa de 20 Tn; al cambiar a 40 Tn vuelve a la fórmula', async ({
    page,
  }) => {
    const formula20 = readPublishedFormulaParam(
      'dealer',
      'quote_dealer_transport_20',
    )!.value
    const formula40 = readPublishedFormulaParam(
      'dealer',
      'quote_dealer_transport_40',
    )!.value
    // El dorado de 20 Tn (109.600) corre con el transporte sembrado en 9.000.
    const base = 109600 + (formula20 - 9000)

    await loginAs(page, ASESOR)
    await openDealer(page)
    await fillGolden(page, {
      title: `${COMPRA_DIRECTA_PREFIX} tarifas asesor`,
      container: 20,
      price: 65000,
      policy: 23000,
    })
    await expect(totalCard(page)).toContainText(usd(base))
    await expect(transportCell(page)).toContainText(
      formula20.toLocaleString('en-US'),
    )

    await openTransportModal(page)
    // La columna del contenedor actual va resaltada y es la única con botones.
    await expect(ratesTable(page).locator('th[data-active="true"]')).toHaveText(
      '20 Tn',
    )
    // El asesor sólo elige: nada de agregar, editar ni borrar, ni de crear la ruta.
    await expect(
      ratesTable(page).getByRole('button', { name: /Añadir|Editar|Eliminar/ }),
    ).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Crear ruta' })).toHaveCount(
      0,
    )
    await page.screenshot({
      path: `${SHOTS}/transporte-modal-asesor-20tn.png`,
      fullPage: true,
    })

    await ratesTable(page)
      .getByRole('button', { name: new RegExp(`Aplicar .* · ${MIAMI}`) })
      .click()
    await expect(modalTitle(page)).toBeHidden()
    await expect(transportCell(page)).toContainText('9,600')
    // El total sube EXACTAMENTE lo que la tarifa cambia respecto del transporte anterior.
    await expect(totalCard(page)).toContainText(usd(base + (9600 - formula20)))

    // Cambiar de contenedor NO repone el destino: el transporte vuelve a la fórmula, igual
    // que el export híbrido.
    await page.getByRole('radio', { name: '40 Tn · 2 vehículos' }).click()
    await expect(transportCell(page)).toContainText(
      formula40.toLocaleString('en-US'),
    )

    await openTransportModal(page)
    await expect(ratesTable(page).locator('th[data-active="true"]')).toHaveText(
      '40 Tn',
    )
    // Houston no tiene precio de 40 Tn: deshabilitado, con su motivo.
    const houston = ratesTable(page).getByRole('button', {
      name: `${HOUSTON}: sin precio para 40 Tn`,
    })
    await expect(houston).toBeDisabled()
    await expect(houston).toHaveText('Sin precio')
    await expect(houston).toHaveAttribute('title', 'Sin precio para 40 Tn')
    await page.screenshot({
      path: `${SHOTS}/transporte-modal-asesor-40tn.png`,
      fullPage: true,
    })

    await ratesTable(page)
      .getByRole('button', { name: new RegExp(`Aplicar .* · ${LOS_ANGELES}`) })
      .click()
    await expect(transportCell(page)).toContainText('6,300')
  })

  test('estados: la ruta no existe, está vacía o la carga falla', async ({
    page,
  }) => {
    // La ruta no existe: el asesor lo ve como «sin tarifas»; admin/owner pueden crearla.
    removeDealerTransportRoute()
    await loginAs(page, ASESOR)
    await openDealer(page)
    await openTransportModal(page)
    await expect(page.getByText('Sin tarifas cargadas.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Crear ruta' })).toHaveCount(
      0,
    )
    await expect(ratesTable(page)).toHaveCount(0)

    // La ruta existe pero está vacía.
    seedDealerTransport([])
    await page.reload()
    await openTransportModal(page)
    await expect(page.getByText('Sin tarifas cargadas.')).toBeVisible()
    await expect(ratesTable(page)).toHaveCount(0)

    // La carga falla: se dice, y «Reintentar» la repite sin cerrar el modal.
    seedDealerTransport(DESTINOS)
    await page.reload()
    // Un error de PostgREST (400), no un corte de red: supabase-js reintenta los cortes con
    // espera y el aviso tardaría más que el timeout de la aserción.
    await page.route('**/rest/v1/transport_routes*', (route) =>
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'falla simulada' }),
      }),
    )
    await transportHelp(page).click()
    await expect(
      page.getByRole('alert').filter({
        hasText: 'No se pudieron cargar las tarifas de transporte.',
      }),
    ).toBeVisible()
    await expect(ratesTable(page)).toHaveCount(0)
    await page.unroute('**/rest/v1/transport_routes*')
    await page.getByRole('button', { name: 'Reintentar' }).click()
    await expect(ratesTable(page)).toBeVisible()
    await expect(
      ratesTable(page).getByRole('button', { name: /Aplicar/ }),
    ).toHaveCount(3)
  })

  test('el admin crea la ruta que falta y su primer destino', async ({
    page,
  }) => {
    removeDealerTransportRoute()
    await loginAs(page, ADMIN)
    await openDealer(page)
    await openTransportModal(page)
    await page.getByRole('button', { name: 'Crear ruta' }).click()
    await expect(page.getByText('Aún no hay destinos.')).toBeVisible()

    await page.getByRole('button', { name: 'Añadir destino' }).click()
    await page
      .getByRole('textbox', { name: 'Destino' })
      .fill('Orlando → Santa Cruz')
    await page.getByRole('spinbutton', { name: 'Precio 20 Tn' }).fill('9800')
    await page.getByRole('button', { name: 'Guardar destino' }).click()
    await expect(
      ratesTable(page).getByRole('button', {
        name: /Aplicar .* · Orlando → Santa Cruz/,
      }),
    ).toBeVisible()
    expect(readDealerRate('Orlando → Santa Cruz')).toEqual({
      price_20: 9800,
      price_40: null,
    })
  })

  test('el admin edita un precio: se ve al instante, sin recargar, y al elegirlo se aplica', async ({
    page,
  }) => {
    await loginAs(page, ADMIN)
    await openDealer(page)
    await openTransportModal(page)

    // El admin sí ve los controles de edición.
    await expect(
      ratesTable(page).getByRole('button', { name: 'Añadir destino' }),
    ).toBeVisible()
    await expect(
      ratesTable(page).getByRole('button', { name: `Eliminar ${MIAMI}` }),
    ).toBeVisible()

    await ratesTable(page)
      .getByRole('button', { name: `Editar ${MIAMI}` })
      .click()
    await page.getByRole('spinbutton', { name: 'Precio 20 Tn' }).fill('9700')
    await page.getByRole('button', { name: 'Guardar destino' }).click()

    const miami = ratesTable(page).getByRole('button', {
      name: new RegExp(`Aplicar .*9,700 · ${MIAMI}`),
    })
    await expect(miami).toBeVisible()
    expect(readDealerRate(MIAMI)).toEqual({ price_20: 9700, price_40: 5800 })
    await page.screenshot({
      path: `${SHOTS}/transporte-modal-admin.png`,
      fullPage: true,
    })

    await miami.click()
    await expect(transportCell(page)).toContainText('9,700')
  })
})

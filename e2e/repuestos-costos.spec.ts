import { createClient } from '@supabase/supabase-js'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupCostosByPrefix,
  configuredBlueRate,
  createCostosFixture,
  partItemStateName,
  partPaymentsOf,
  partPurchasesOf,
  type CostosFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B7 (`docs/repuestos-y-flujos.md` §6.5, §12, §14 #2 y #9): las
 * compras y los pagos del cliente. Los tres casos del criterio de terminado:
 *
 *  1. **Como owner, registrar una compra en USD y otra en BOB y ver DOS márgenes**,
 *     uno por moneda, sin restar monedas distintas.
 *  2. **Como admin (que NO tiene `parts.cost.read`), no ver la sección ni la ruta**, y
 *     ni siquiera por la API: ninguna lectura devuelve un costo.
 *  3. **El requisito «el cliente pagó» bloquea hasta registrar un pago**, y su mensaje
 *     no trae montos; con el pago registrado el admin —que no lee pagos— mueve el
 *     repuesto igual (el evaluador corre como DEFINER).
 *
 * Una fixture por test (dos fases propias; el destino pide `project.client_paid`; un
 * proyecto con un repuesto de USD 100 y otro de BOB 700): nada del seed se toca.
 */

const SUPABASE_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
const KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''

let fx: CostosFixture

test.beforeEach(() => {
  fx = createCostosFixture()
})
test.afterEach(() => {
  cleanupCostosByPrefix()
})
test.afterAll(() => cleanupCostosByPrefix())

function projectUrl() {
  return `/repuestos/proyectos/${fx.projectId}`
}

function itemsSheet(page: Page) {
  return page.getByRole('region', { name: 'Repuestos del proyecto' })
}

function purchases(page: Page) {
  return page.getByRole('region', { name: 'Compras realizadas' })
}

function payments(page: Page) {
  return page.getByRole('region', { name: 'Pagos del cliente' })
}

function purchaseRow(page: Page, text: string) {
  return purchases(page).locator('tr[data-purchase-row]', { hasText: text })
}

function itemRow(page: Page, text: string) {
  return itemsSheet(page).locator('tr[data-item-row]', { hasText: text })
}

/** El botón de una celda (la celda está en vista, no editando). */
function cellButton(r: Locator, field: string) {
  return r.locator(`[data-field="${field}"]`).getByRole('button')
}

function margin(page: Page, currency: 'USD' | 'BOB') {
  return page.locator(`[data-margin-row="${currency}"]`)
}

/** El aviso de un movimiento rechazado (hay otro `alert`: el anunciador de rutas de Next). */
function moveAlert(page: Page) {
  return page.getByRole('alert').filter({ hasText: 'No se pudo mover' })
}

/** Abre el selector de fase de un repuesto y manda a la fase destino. */
async function moveToDest(page: Page, itemText: string) {
  await cellButton(itemRow(page, itemText), 'state').click()
  await page
    .getByRole('combobox', { name: 'Mover a la fase' })
    .selectOption({ label: fx.names.dest })
  await page.keyboard.press('Enter')
}

/** Registra una compra: escribir y Enter (la fila nueva queda en la hoja). */
async function addPurchase(page: Page, description: string) {
  const add = page.getByLabel('Registrar una compra')
  await add.fill(description)
  await add.press('Enter')
  await expect(purchaseRow(page, description)).toBeVisible()
}

/** Teclea un monto en una celda de la hoja de compras (la celda abre al teclear una cifra). */
async function typeAmount(
  page: Page,
  description: string,
  field: 'total' | 'unitCost',
  amount: string,
) {
  const button = cellButton(purchaseRow(page, description), field)
  await button.focus()
  await page.keyboard.type(amount)
  await page.keyboard.press('Enter')
}

test.describe('owner', () => {
  test('registra una compra en USD y otra en BOB y ve DOS márgenes, uno por moneda', async ({
    page,
  }) => {
    await page.goto(projectUrl())
    await expect(
      page.getByRole('heading', { name: 'Compras y pagos' }),
    ).toBeVisible()

    // Antes de comprar nada: un margen por moneda, igual al precio de los repuestos.
    await expect(margin(page, 'USD')).toContainText('USD 100,00')
    await expect(margin(page, 'BOB')).toContainText('BOB 700,00')
    await expect(page.locator('[data-margin-row]')).toHaveCount(2)

    // Una compra en USD (la moneda por defecto)…
    await addPurchase(page, 'E2E B7 compra USD')
    await typeAmount(page, 'E2E B7 compra USD', 'total', '60')
    await expect(
      cellButton(purchaseRow(page, 'E2E B7 compra USD'), 'currency'),
    ).toHaveText('USD')

    // …y otra en BOB: se elige la moneda en su celda.
    await addPurchase(page, 'E2E B7 compra BOB')
    await typeAmount(page, 'E2E B7 compra BOB', 'total', '300')
    const currencyCell = cellButton(
      purchaseRow(page, 'E2E B7 compra BOB'),
      'currency',
    )
    await currencyCell.click()
    await purchases(page)
      .getByRole('combobox', { name: 'Moneda' })
      .selectOption('BOB')
    await page.keyboard.press('Enter')
    await expect(currencyCell).toHaveText('BOB')

    // Dos márgenes, cada uno en SU moneda: USD 100 − 60 y BOB 700 − 300. Nada de
    // 800 − 360 mezclando monedas.
    await expect(margin(page, 'USD').locator('[data-margin-value]')).toHaveText(
      'USD 40,00',
    )
    await expect(margin(page, 'BOB').locator('[data-margin-value]')).toHaveText(
      'BOB 400,00',
    )
    await expect(page.locator('[data-margin-row]')).toHaveCount(2)
    await expect(page.getByText('USD 440,00')).toHaveCount(0)
    await expect(page.getByText('BOB 440,00')).toHaveCount(0)

    // El total de la hoja es por moneda, y con tipo de cambio configurado hay un
    // total convertido aparte, marcado como aproximado y con la tasa usada.
    const total = page.locator('[data-purchases-total]')
    await expect(total.locator('[data-total-currency="USD"]')).toHaveText(
      'USD 60,00',
    )
    await expect(total.locator('[data-total-currency="BOB"]')).toHaveText(
      'BOB 300,00',
    )
    if (configuredBlueRate() != null) {
      await expect(total.locator('[data-approx-total]')).toContainText(
        /aprox\., a Bs \d[\d.]*,\d{2} por USD/,
      )
    }

    // Lo que quedó en la base: cada compra con su moneda, y quién la registró.
    await expect
      .poll(() =>
        partPurchasesOf(fx.projectId).map((p) => [
          p.description,
          p.total,
          p.currency,
        ]),
      )
      .toEqual([
        ['E2E B7 compra USD', 60, 'USD'],
        ['E2E B7 compra BOB', 300, 'BOB'],
      ])
    for (const purchase of partPurchasesOf(fx.projectId)) {
      expect(purchase.createdBy).toBe('owner@importadora.bo')
    }

    // La hoja agrupada por vehículo: /repuestos/compras, con el total por moneda.
    await page.goto('/repuestos/compras')
    const group = page.locator(`[data-compras-group="${fx.projectId}"]`)
    await expect(group).toContainText(fx.names.project)
    await expect(
      group.locator('[data-compras-group-total] [data-total-currency="USD"]'),
    ).toHaveText('USD 60,00')
    await expect(
      group.locator('[data-compras-group-total] [data-total-currency="BOB"]'),
    ).toHaveText('BOB 300,00')
    await expect(
      page.getByRole('link', { name: 'Compras', exact: true }),
    ).toBeVisible()

    // A 390 px las hojas se desplazan DENTRO de su contenedor, nunca la página (el texto
    // `sr-only` de la última columna es `absolute`: sin un ancestro posicionado dentro del
    // scroll, su caja escapa del recorte y ensancha el documento).
    await page.setViewportSize({ width: 390, height: 844 })
    for (const url of [projectUrl(), '/repuestos/compras']) {
      await page.goto(url)
      await expect(page.locator('[data-purchases-total]').first()).toBeVisible()
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      )
      expect(overflow, url).toBeLessThanOrEqual(0)
    }
  })

  test('el total sigue a cantidad × costo unitario hasta que se escribe a mano', async ({
    page,
  }) => {
    await page.goto(projectUrl())
    await addPurchase(page, 'E2E B7 con unitario')
    await typeAmount(page, 'E2E B7 con unitario', 'unitCost', '30')
    await expect.poll(() => partPurchasesOf(fx.projectId)[0]?.total).toBe(30)

    // Cantidad 2: el total derivado la sigue.
    const quantity = cellButton(
      purchaseRow(page, 'E2E B7 con unitario'),
      'quantity',
    )
    await quantity.focus()
    await page.keyboard.type('2')
    await page.keyboard.press('Enter')
    await expect.poll(() => partPurchasesOf(fx.projectId)[0]?.total).toBe(60)

    // Un total escrito a mano (con envío) ya no se pisa.
    await typeAmount(page, 'E2E B7 con unitario', 'total', '75')
    await expect.poll(() => partPurchasesOf(fx.projectId)[0]?.total).toBe(75)
    await quantity.focus()
    await page.keyboard.type('3')
    await page.keyboard.press('Enter')
    await expect.poll(() => partPurchasesOf(fx.projectId)[0]?.quantity).toBe(3)
    expect(partPurchasesOf(fx.projectId)[0]?.total).toBe(75)
  })
})

test.describe('admin: sin parts.cost.read no hay sección, ni ruta, ni costos por la API', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('no ve la sección ni la ruta, y la API no le devuelve un costo', async ({
    page,
  }) => {
    // Hay costos sembrados: el dueño los registró (por la base, como en el seed).
    // (La fixture no los trae: se registran acá por la API como el dueño.)
    const owner = createClient(SUPABASE_URL, KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const ownerLogin = await owner.auth.signInWithPassword({
      email: 'owner@importadora.bo',
      password: 'password123',
    })
    expect(ownerLogin.error).toBeNull()
    const { error: purchaseError } = await owner.from('part_purchases').insert({
      project_id: fx.projectId,
      description: 'E2E B7 compra del dueño',
      total: 91234.56,
      currency: 'USD',
    })
    expect(purchaseError).toBeNull()
    const { error: paymentError } = await owner
      .from('part_project_payments')
      .insert({ project_id: fx.projectId, amount: 83456.78, currency: 'BOB' })
    expect(paymentError).toBeNull()

    await loginAs(page, 'admin@importadora.bo')

    // El proyecto se ve, y NO la sección de costos.
    await page.goto(projectUrl())
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      fx.names.project,
    )
    await expect(itemsSheet(page)).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Compras y pagos' }),
    ).toHaveCount(0)
    await expect(page.locator('[data-costs-section]')).toHaveCount(0)
    await expect(page.getByText('91.234,56')).toHaveCount(0)
    await expect(page.getByText('83.456,78')).toHaveCount(0)

    // La nav de la sección no ofrece «Compras», y la ruta es un 404.
    await page.goto('/repuestos')
    await expect(page.getByRole('heading', { name: 'Pedidos' })).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Compras', exact: true }),
    ).toHaveCount(0)
    const response = await page.goto('/repuestos/compras')
    expect(response?.status()).toBe(404)
    await expect(page.getByText('Error 404')).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Compras', exact: true }),
    ).toHaveCount(0)

    // Ni por la API: con la sesión del admin, las tablas vienen vacías y el margen se niega.
    const admin = createClient(SUPABASE_URL, KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const adminLogin = await admin.auth.signInWithPassword({
      email: 'admin@importadora.bo',
      password: 'password123',
    })
    expect(adminLogin.error).toBeNull()
    const purchasesApi = await admin.from('part_purchases').select('*')
    expect(purchasesApi.error).toBeNull()
    expect(purchasesApi.data).toEqual([])
    const paymentsApi = await admin.from('part_project_payments').select('*')
    expect(paymentsApi.error).toBeNull()
    expect(paymentsApi.data).toEqual([])
    const embedded = await admin
      .from('part_projects')
      .select('id, part_purchases(*), part_project_payments(*)')
      .eq('id', fx.projectId)
    expect(embedded.error).toBeNull()
    expect(embedded.data?.[0]?.part_purchases).toEqual([])
    expect(embedded.data?.[0]?.part_project_payments).toEqual([])
    const marginApi = await admin.rpc('part_projects_margin', {
      p_project_ids: [fx.projectId],
    })
    expect(marginApi.error?.code).toBe('42501')
    expect(marginApi.data).toBeNull()

    // Control positivo: el dueño, con la misma consulta, sí los ve.
    const ownerPurchases = await owner.from('part_purchases').select('*')
    expect(ownerPurchases.data?.length).toBeGreaterThan(0)
    const ownerMargin = await owner.rpc('part_projects_margin', {
      p_project_ids: [fx.projectId],
    })
    expect(ownerMargin.error).toBeNull()
    expect(ownerMargin.data?.length).toBeGreaterThan(0)
  })
})

test.describe('el requisito «el cliente pagó»', () => {
  test('bloquea hasta registrar un pago, sin filtrar montos; el admin, que no lee pagos, mueve igual', async ({
    page,
    browser,
  }) => {
    // El admin, en su propio contexto (sin la sesión del dueño).
    const adminContext = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const adminPage = await adminContext.newPage()
    try {
      await loginAs(adminPage, 'admin@importadora.bo')

      // 1. Sin ningún pago, el repuesto no avanza: el motivo es la etiqueta y nada más.
      await page.goto(projectUrl())
      await moveToDest(page, fx.names.itemUsd)
      const alert = moveAlert(page)
      await expect(alert).toContainText('Faltan datos obligatorios')
      await expect(alert).toContainText('El cliente pagó')
      // El motivo es la etiqueta y nada más: ni un monto ni una moneda. (El aviso
      // empieza con el nombre del repuesto, que acá lleva «USD»: se mira desde «Faltan».)
      const reason = (await alert.innerText()).replace(
        /^[\s\S]*?(Faltan)/,
        '$1',
      )
      expect(reason).toBe(
        `Faltan datos obligatorios para "${fx.names.dest}": El cliente pagó`,
      )
      expect(partItemStateName(fx.items.usd)).toBe(fx.names.init)

      // Lo mismo para el admin, que tampoco puede moverlo.
      await adminPage.goto(projectUrl())
      await moveToDest(adminPage, fx.names.itemBob)
      await expect(moveAlert(adminPage)).toContainText('El cliente pagó')
      expect(partItemStateName(fx.items.bob)).toBe(fx.names.init)

      // 2. El dueño registra un pago (el formulario de «Pagos del cliente»).
      await expect(
        payments(page).getByText('El cliente todavía no pagó nada'),
      ).toBeVisible()
      await page.getByLabel('Monto del pago').fill('25')
      await page.getByLabel('Moneda del pago').selectOption('USD')
      await page.getByRole('button', { name: 'Registrar pago' }).click()
      await expect(page.getByText('Pago registrado.')).toBeVisible()
      await expect(payments(page).locator('tr[data-payment-row]')).toHaveCount(
        1,
      )
      await expect(
        payments(page).locator('[data-total-currency="USD"]'),
      ).toHaveText('USD 25,00')
      await expect
        .poll(() => partPaymentsOf(fx.projectId))
        .toEqual([
          { amount: 25, currency: 'USD', createdBy: 'owner@importadora.bo' },
        ])

      // 3. Con el pago, el repuesto avanza.
      await moveToDest(page, fx.names.itemUsd)
      await expect(page.getByText(`Movido a ${fx.names.dest}.`)).toBeVisible()
      await expect
        .poll(() => partItemStateName(fx.items.usd))
        .toBe(fx.names.dest)

      // 4. El admin NO lee pagos y, aun así, el requisito se cumple para él: el
      // evaluador corre como DEFINER.
      await adminPage.goto(projectUrl())
      await expect(
        adminPage.getByRole('heading', { name: 'Compras y pagos' }),
      ).toHaveCount(0)
      await moveToDest(adminPage, fx.names.itemBob)
      await expect(
        adminPage.getByText(`Movido a ${fx.names.dest}.`),
      ).toBeVisible()
      await expect
        .poll(() => partItemStateName(fx.items.bob))
        .toBe(fx.names.dest)
    } finally {
      await adminContext.close()
    }
  })
})

import { expect, test, type Page } from '@playwright/test'
import {
  cleanupPartsKeysRoleFixture,
  cleanupStockByPrefix,
  companyExists,
  createPartsKeysRoleFixture,
  createStockFixture,
  createSupplierWithPurchases,
  looseSalesOf,
  markSurplusAsOwner,
  moveItemAsOwner,
  partItemHistoryNotes,
  partNotes,
  purchaseProjectsOfItem,
  purchaseSupplierIds,
  stockFacts,
  type StockFixture,
} from './fixtures/db'
import { gotoItemDrawer } from './fixtures/drawer'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B8 (`docs/repuestos-y-flujos.md` §6.2, §10.2, §12 y la decisión #6
 * de §14): `/repuestos/contenedores` y `/repuestos/stock`. Lo que pide el criterio de terminado:
 *
 *  1. **Marcar un contenedor con un ítem desmarcado**: los marcados se mueven por lote a la
 *     fase elegida, con la nota editada en cada historial; el desmarcado queda donde está y
 *     recibe su propia nota; el resultado se informa ítem por ítem (una transición que no
 *     existe y un conflicto PT409 incluidos).
 *  2. **Pasar un ítem a stock y verlo salir de `/repuestos`** (con una nota obligatoria), y
 *     aparecer en `/repuestos/stock`.
 *  3. **Venderlo suelto y ver los márgenes de los DOS proyectos**: el repuesto se lleva su
 *     compra, y el margen de cada proyecto se recalcula bien.
 *
 * Y lo que lo rodea: reasignar a un proyecto existente, hacerlo sin `parts.cost.read` (el admin
 * no ve ningún costo y la operación funciona igual), los permisos de sólo lectura, una empresa
 * que es proveedor de compras (no se borra, y el mensaje cuenta las compras) y 390 px.
 *
 * Una fixture por test (tres fases propias, dos proyectos, un contenedor con cuatro repuestos y
 * compras): nada del seed se toca.
 */

let fx: StockFixture

test.beforeEach(() => {
  fx = createStockFixture()
})
test.afterEach(() => {
  cleanupStockByPrefix()
})
test.afterAll(() => cleanupStockByPrefix())

function projectUrl(id: string, item?: string) {
  return `/repuestos/proyectos/${id}${item ? `?item=${item}` : ''}`
}

function card(page: Page) {
  return page.locator(`[data-container="${fx.container}"]`)
}

function result(page: Page) {
  return page.getByRole('region', { name: 'Resultado del movimiento' })
}

function stockRow(page: Page, itemId: string) {
  return page.locator(`tr[data-stock-row][data-item-id="${itemId}"]`)
}

function pedidoRow(page: Page, text: string) {
  return page.locator('tr[data-item-row]', { hasText: text })
}

/** Las celdas de una fila del margen: [precio, compras, margen, cobrado]. */
async function marginOf(page: Page, currency: 'USD' | 'BOB') {
  const row = page.locator(`[data-margin-row="${currency}"]`)
  await expect(row).toBeVisible()
  const cells = await row.locator('td').allInnerTexts()
  return cells.map((c) => c.trim())
}

async function pickProject(page: Page, trigger: string, search: string) {
  await page.getByRole('button', { name: trigger }).click()
  await page.getByPlaceholder(/Buscar por/).fill(search)
  await page.getByRole('button', { name: new RegExp(search) }).click()
}

test.describe('contenedores', () => {
  test('marcar «llegó» con un repuesto desmarcado: se mueven los demás con su nota, el desmarcado queda con la suya, y el resultado es ítem por ítem', async ({
    page,
  }) => {
    await page.goto(`/repuestos/contenedores?q=${fx.container}`)
    await expect(
      page.getByRole('heading', { name: 'Contenedores', level: 1 }),
    ).toBeVisible()

    // El contenedor con sus cuatro repuestos, su salida y su llegada estimada.
    await expect(card(page)).toBeVisible()
    for (const name of [
      fx.names.arrive1,
      fx.names.arrive2,
      fx.names.absent,
      fx.names.blocked,
    ]) {
      await expect(card(page)).toContainText(name)
    }
    await expect(card(page)).toContainText('4 repuestos')
    await expect(card(page)).toContainText('Salida: 01/11/2031')
    await expect(card(page).locator('[data-eta]')).toContainText('20/12/2031')
    // Cada repuesto dice a qué proyecto va, aunque sean de proyectos distintos.
    await expect(card(page)).toContainText(fx.names.projectA)
    await expect(card(page)).toContainText(fx.names.projectB)

    await card(page).getByRole('button', { name: 'Marcar llegó' }).click()

    // Todos vienen marcados; se desmarca el que «no venía» y se le deja su nota.
    for (const name of [fx.names.arrive1, fx.names.arrive2, fx.names.blocked]) {
      await expect(card(page).getByLabel(`Llegó: ${name}`)).toBeChecked()
    }
    await card(page).getByLabel(`Llegó: ${fx.names.absent}`).uncheck()
    await card(page)
      .getByLabel(`Nota de ${fx.names.absent}`)
      .fill('No venía en este contenedor')

    // La nota del historial se propone con el contenedor y la fecha, y se edita.
    const note = card(page).getByLabel(
      'Nota para el historial de cada repuesto que llegó',
    )
    await expect(note).toHaveValue(
      new RegExp(`^Llegó en contenedor ${fx.container}, \\d{2}/\\d{2}/\\d{4}$`),
    )
    await note.fill(`${await note.inputValue()} (sin daños)`)

    // Sin fase destino no se confirma.
    const confirm = card(page).getByRole('button', {
      name: 'Confirmar llegada',
    })
    await expect(confirm).toBeDisabled()
    await card(page)
      .getByLabel('Pasan a la fase')
      .selectOption({ label: fx.names.arrived })
    await expect(card(page).locator('[data-plan]')).toContainText(
      'Se van a mover 3 repuestos; 1 queda donde está.',
    )
    await confirm.click()

    // El resultado, ítem por ítem: dos se movieron; el de la fase inicial no tiene
    // transición al destino y la base dice por qué.
    await expect(result(page)).toContainText('Se movieron 2 de 3 repuestos.')
    await expect(result(page).locator('[data-outcome="moved"]')).toHaveCount(2)
    const failed = result(page).locator('[data-outcome="failed"]')
    await expect(failed).toHaveCount(1)
    await expect(failed).toContainText(fx.names.blocked)
    await expect(failed).toContainText('Transición no permitida')
    await expect(page.locator('[data-notes-written="1"]')).toContainText(
      'Se dejó 1 nota en un repuesto que no llegó.',
    )

    // Lo que quedó en la base.
    await expect
      .poll(() => stockFacts(fx.items.arrive1).stateName)
      .toBe(fx.names.arrived)
    expect(stockFacts(fx.items.arrive2).stateName).toBe(fx.names.arrived)
    for (const id of [fx.items.arrive1, fx.items.arrive2]) {
      const history = partItemHistoryNotes(id)
      expect(history).toHaveLength(1)
      expect(history[0]).toMatch(
        new RegExp(
          `^Llegó en contenedor ${fx.container}, \\d{2}/\\d{2}/\\d{4} \\(sin daños\\)$`,
        ),
      )
    }
    // El desmarcado y el rechazado quedan donde estaban, sin tocar su fase.
    expect(stockFacts(fx.items.absent).stateName).toBe(fx.names.transit)
    expect(stockFacts(fx.items.blocked).stateName).toBe(fx.names.init)
    expect(partItemHistoryNotes(fx.items.absent)).toEqual([])
    expect(partItemHistoryNotes(fx.items.blocked)).toEqual([])
    // …y el desmarcado recibió SU nota, en la bitácora del repuesto.
    expect(partNotes(fx.items.absent).map((n) => n[0])).toEqual([
      'No venía en este contenedor',
    ])
    expect(partNotes(fx.items.arrive1)).toEqual([])
  })

  test('si otra persona movió un repuesto mientras tanto, ese da PT409 y los demás se mueven igual', async ({
    page,
  }) => {
    await page.goto(`/repuestos/contenedores?q=${fx.container}`)
    await card(page).getByRole('button', { name: 'Marcar llegó' }).click()
    await card(page).getByLabel(`Llegó: ${fx.names.absent}`).uncheck()
    await card(page).getByLabel(`Llegó: ${fx.names.blocked}`).uncheck()
    await card(page)
      .getByLabel('Pasan a la fase')
      .selectOption({ label: fx.names.arrived })

    // «Otra persona» mueve el filtro mientras la hoja sigue abierta con la fase vieja.
    moveItemAsOwner(fx, fx.items.arrive1, fx.states.arrived)

    await card(page).getByRole('button', { name: 'Confirmar llegada' }).click()

    await expect(result(page)).toContainText('Se movió 1 de 2 repuestos.')
    const failed = result(page).locator('[data-outcome="failed"]')
    await expect(failed).toHaveCount(1)
    await expect(failed).toContainText(fx.names.arrive1)
    await expect(failed).toContainText('Alguien lo movió antes que vos')
    await expect(
      result(page).getByRole('button', { name: 'Recargar la hoja' }),
    ).toBeVisible()
    await expect
      .poll(() => stockFacts(fx.items.arrive2).stateName)
      .toBe(fx.names.arrived)
    // Un solo historial del filtro: el de la otra persona, no uno nuestro encima.
    expect(partItemHistoryNotes(fx.items.arrive1)).toEqual([
      'movido por otra persona',
    ])
  })

  test('un contenedor cuyos repuestos terminaron sale de la hoja; los filtros viven en la URL', async ({
    page,
  }) => {
    // Sin filtros de más: el contenedor está.
    await page.goto(`/repuestos/contenedores?q=${fx.container}`)
    await expect(card(page)).toBeVisible()

    // Un filtro que no deja nada ofrece quitarlo.
    await page.goto('/repuestos/contenedores?q=NoExisteE2E')
    await expect(
      page.getByText('Ningún contenedor coincide con estos filtros'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Quitar filtros' }).click()
    await expect(page).not.toHaveURL(/q=/)

    // Por fase: sólo los repuestos de esa fase.
    await page.goto(
      `/repuestos/contenedores?q=${fx.container}&fase=${fx.states.init}`,
    )
    await expect(card(page)).toContainText(fx.names.blocked)
    await expect(card(page)).not.toContainText(fx.names.arrive1)
    await expect(card(page)).toContainText('1 repuesto')
  })

  test('sin parts.item.advance se ve la hoja pero no hay «Marcar llegó»', async ({
    browser,
  }) => {
    const role = createPartsKeysRoleFixture(
      'asesor1@importadora.bo',
      ['parts.project.read'],
      'b8ro',
    )
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const page = await context.newPage()
    try {
      await loginAs(page, role.advisorEmail)
      await page.goto(`/repuestos/contenedores?q=${fx.container}`)
      await expect(card(page)).toBeVisible()
      await expect(card(page)).toContainText(fx.names.arrive1)
      await expect(
        page.getByRole('button', { name: 'Marcar llegó' }),
      ).toHaveCount(0)
      // Las dos entradas de B8 están en la nav de la sección.
      await expect(
        page.getByRole('link', { name: 'Contenedores', exact: true }).first(),
      ).toBeVisible()
      await expect(
        page.getByRole('link', { name: 'Stock', exact: true }).first(),
      ).toBeVisible()
    } finally {
      await context.close()
      cleanupPartsKeysRoleFixture(role)
    }
  })
})

test.describe('stock', () => {
  test('pasar a stock pide una nota; el repuesto sale de /repuestos y aparece en /repuestos/stock', async ({
    page,
  }) => {
    // Antes: el repuesto está en la hoja de pedidos.
    await page.goto(
      `/repuestos?cliente=${encodeURIComponent('Cliente E2E B8 A')}`,
    )
    await expect(pedidoRow(page, fx.names.stockA)).toBeVisible()

    await gotoItemDrawer(page, projectUrl(fx.projects.a, fx.items.stockA))
    await page.getByRole('button', { name: 'Pasar a stock' }).click()

    // La nota es obligatoria: sin ella no se confirma.
    const submit = page.getByRole('button', { name: 'Pasar a stock' })
    await expect(submit).toBeDisabled()
    await page
      .getByLabel('¿Por qué pasa a stock?')
      .fill('El cliente se arrepintió de la compra')
    await expect(submit).toBeEnabled()
    await submit.click()

    const section = page.locator('[data-stock-section="in-stock"]')
    await expect(section).toContainText('En stock desde')
    await expect(section).toContainText('El cliente se arrepintió de la compra')
    const facts = stockFacts(fx.items.stockA)
    expect(facts.surplusAt).not.toBeNull()
    expect(facts.surplusNote).toBe('El cliente se arrepintió de la compra')
    expect(facts.projectId).toBe(fx.projects.a)
    // La línea de tiempo cuenta que pasó a stock, sin cambio de fase.
    expect(partItemHistoryNotes(fx.items.stockA)).toEqual([
      'Pasó a stock: El cliente se arrepintió de la compra',
    ])
    await expect(page.locator('[data-timeline-kind="move"]')).toContainText(
      'sin cambio de fase',
    )

    // En su proyecto sigue visible, marcado, y no cuenta en el estado.
    await page.goto(projectUrl(fx.projects.a))
    await expect(
      page.locator(
        `tr[data-item-id="${fx.items.stockA}"][data-surplus="true"]`,
      ),
    ).toBeVisible()
    await expect(page.locator('[data-stock-count="1"]').first()).toBeVisible()

    // Sale del listado principal por defecto…
    await page.goto(
      `/repuestos?cliente=${encodeURIComponent('Cliente E2E B8 A')}`,
    )
    await expect(pedidoRow(page, fx.names.plainA)).toBeVisible()
    await expect(pedidoRow(page, fx.names.stockA)).toHaveCount(0)
    await expect(page.locator('[data-stock-count="1"]')).toBeVisible()
    // …y vuelve con «Incluir stock» en la URL, con su marca.
    await page.goto(
      `/repuestos?cliente=${encodeURIComponent('Cliente E2E B8 A')}&stock=1`,
    )
    await expect(pedidoRow(page, fx.names.stockA)).toBeVisible()
    await expect(
      pedidoRow(page, fx.names.stockA).locator('[data-surplus-badge]'),
    ).toBeVisible()

    // Y aparece en /repuestos/stock, con la nota, el proyecto del que sale y lo que costó.
    await page.goto('/repuestos/stock')
    const row = stockRow(page, fx.items.stockA)
    await expect(row).toBeVisible()
    await expect(row).toContainText('El cliente se arrepintió de la compra')
    await expect(row).toContainText(fx.names.projectA)
    await expect(row.locator('[data-linked-cost]')).toContainText('USD 30,00')
    await expect(stockRow(page, fx.items.plainA)).toHaveCount(0)
  })

  test('vender suelto: el repuesto se va con su compra y los márgenes de los DOS proyectos quedan bien', async ({
    page,
  }) => {
    markSurplusAsOwner(fx, fx.items.stockA, 'Sobró de la compra')

    // ANTES, en A: precios 100 + 50, compras 30 + 20, margen 100.
    await page.goto(projectUrl(fx.projects.a))
    expect(await marginOf(page, 'USD')).toEqual([
      'USD 150,00',
      'USD 50,00',
      'USD 100,00',
      'USD 0,00',
    ])

    await page.goto('/repuestos/stock')
    await stockRow(page, fx.items.stockA)
      .getByRole('button', { name: 'Vender suelto' })
      .click()

    // El modal dice lo que costó el repuesto (tenemos parts.cost.read).
    await expect(page.locator('[data-linked-cost]').last()).toContainText(
      'USD 30,00',
    )
    // Una venta suelta nueva exige cliente y precio.
    const sell = page.getByRole('button', { name: 'Vender', exact: true })
    await expect(sell).toBeDisabled()
    await page
      .getByLabel('Nombre del cliente de la venta')
      .fill('E2E B8 Comprador Suelto')
    await page.getByLabel('Teléfono del cliente de la venta').fill('70012345')
    await expect(sell).toBeDisabled()
    await page.getByLabel('Precio', { exact: true }).fill('70')
    await page
      .getByLabel('Nota de la salida del stock')
      .fill('Lo compró un taller')
    await expect(sell).toBeEnabled()
    await sell.click()

    // Sale del stock…
    await expect(stockRow(page, fx.items.stockA)).toHaveCount(0)
    const facts = stockFacts(fx.items.stockA)
    expect(facts.surplusAt).toBeNull()
    expect(facts.surplusNote).toBeNull()
    expect(facts.price).toBe(70)
    expect(facts.currency).toBe('USD')
    // …a una venta suelta nueva, sin vehículo, con su cliente.
    const sales = looseSalesOf('E2E B8 Comprador Suelto')
    expect(sales).toHaveLength(1)
    const sale = sales[0]!
    expect(sale).toMatchObject({
      kind: 'loose_sale',
      label: 'Venta suelta',
      phone: '70012345',
      vehicleIdNull: true,
    })
    expect(facts.projectId).toBe(sale.id)
    // La compra ligada viajó con él.
    expect(purchaseProjectsOfItem(fx.items.stockA)).toEqual([
      { description: 'E2E B8 compra del sobrante', projectId: sale.id },
    ])
    // El historial cuenta adónde fue.
    expect(partItemHistoryNotes(fx.items.stockA).at(-1)).toBe(
      'Salió del stock: vendido suelto a E2E B8 Comprador Suelto. Lo compró un taller',
    )

    // DESPUÉS, en A: precio 50, compra suelta 20, margen 30 (ya sin el sobrante).
    await page.goto(projectUrl(fx.projects.a))
    expect(await marginOf(page, 'USD')).toEqual([
      'USD 50,00',
      'USD 20,00',
      'USD 30,00',
      'USD 0,00',
    ])
    await expect(
      page.locator(`tr[data-item-id="${fx.items.stockA}"]`),
    ).toHaveCount(0)

    // …y en la venta suelta: precio 70, la compra de 30 que viajó, margen 40. Y la
    // pantalla dice «Venta suelta» en vez del vehículo.
    await page.goto(projectUrl(sale.id))
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Venta suelta',
    )
    await expect(page.getByText('Sin vehículo')).toBeVisible()
    await expect(page.getByTestId('client-name')).toHaveText(
      'E2E B8 Comprador Suelto',
    )
    // Sin vehículo no hay «Llegada del vehículo» ni «Actualizar datos del vehículo».
    await expect(page.getByText('Llegada del vehículo')).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Actualizar datos del vehículo' }),
    ).toHaveCount(0)
    expect(await marginOf(page, 'USD')).toEqual([
      'USD 70,00',
      'USD 30,00',
      'USD 40,00',
      'USD 0,00',
    ])

    // En la hoja de pedidos, un bloque «Venta suelta» con su cliente, sin llegada.
    await page.goto(
      `/repuestos?cliente=${encodeURIComponent('E2E B8 Comprador Suelto')}`,
    )
    const group = page.locator('th[scope="colgroup"]', {
      hasText: 'E2E B8 Comprador Suelto',
    })
    await expect(group).toContainText('Venta suelta')
    await expect(group).not.toContainText('Aún no llegó')
    await expect(pedidoRow(page, fx.names.stockA)).toBeVisible()
    // En Compras (hoja agrupada por vehículo) también se llama «Venta suelta».
    await page.goto('/repuestos/compras')
    await expect(
      page.locator(`[data-compras-group="${sale.id}"]`),
    ).toContainText('Venta suelta')
  })

  test('reasignar a un proyecto existente: la compra viaja y los dos márgenes se recalculan', async ({
    page,
  }) => {
    markSurplusAsOwner(fx, fx.items.stockA, 'Sobró de la compra')

    // B antes: precio 40, compra 10, margen 30.
    await page.goto(projectUrl(fx.projects.b))
    expect(await marginOf(page, 'USD')).toEqual([
      'USD 40,00',
      'USD 10,00',
      'USD 30,00',
      'USD 0,00',
    ])

    await page.goto('/repuestos/stock')
    await stockRow(page, fx.items.stockA)
      .getByRole('button', { name: 'Reasignar' })
      .click()
    const reassign = page.getByRole('button', {
      name: 'Reasignar',
      exact: true,
    })
    // Sin proyecto elegido no se puede.
    await expect(reassign.last()).toBeDisabled()
    await pickProject(page, 'Elegir proyecto…', fx.names.projectB)
    await expect(reassign.last()).toBeEnabled()
    await reassign.last().click()

    await expect(stockRow(page, fx.items.stockA)).toHaveCount(0)
    const facts = stockFacts(fx.items.stockA)
    expect(facts.projectId).toBe(fx.projects.b)
    expect(facts.surplusAt).toBeNull()
    // Conserva su precio (100) porque no se escribió otro.
    expect(facts.price).toBe(100)
    expect(purchaseProjectsOfItem(fx.items.stockA)).toEqual([
      { description: 'E2E B8 compra del sobrante', projectId: fx.projects.b },
    ])

    // B después: precios 40 + 100, compras 10 + 30, margen 100. A: 50 − 20 = 30.
    await page.goto(projectUrl(fx.projects.b))
    expect(await marginOf(page, 'USD')).toEqual([
      'USD 140,00',
      'USD 40,00',
      'USD 100,00',
      'USD 0,00',
    ])
    await page.goto(projectUrl(fx.projects.a))
    expect(await marginOf(page, 'USD')).toEqual([
      'USD 50,00',
      'USD 20,00',
      'USD 30,00',
      'USD 0,00',
    ])
  })

  test('devolver a su proyecto lo saca del stock sin moverlo', async ({
    page,
  }) => {
    markSurplusAsOwner(fx, fx.items.stockA, 'Se pasó por error')
    await page.goto('/repuestos/stock')
    await stockRow(page, fx.items.stockA)
      .getByRole('button', { name: 'Devolver' })
      .click()
    await expect(stockRow(page, fx.items.stockA)).toHaveCount(0)
    const facts = stockFacts(fx.items.stockA)
    expect(facts.surplusAt).toBeNull()
    expect(facts.projectId).toBe(fx.projects.a)
    expect(partItemHistoryNotes(fx.items.stockA).at(-1)).toMatch(
      /^Salió del stock: volvió a su proyecto/,
    )
  })

  test('el admin (sin parts.cost.read) reasigna igual y no ve un solo costo', async ({
    browser,
  }) => {
    markSurplusAsOwner(fx, fx.items.stockA, 'Sobró de la compra')
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const page = await context.newPage()
    try {
      await loginAs(page, 'admin@importadora.bo')
      await page.goto('/repuestos/stock')
      const row = stockRow(page, fx.items.stockA)
      await expect(row).toBeVisible()
      // La pantalla no muestra costos: ni la columna ni el dato.
      await expect(
        page.getByRole('columnheader', { name: 'Costo ligado' }),
      ).toHaveCount(0)
      await expect(page.locator('[data-linked-cost]')).toHaveCount(0)
      await expect(page.getByText('USD 30,00')).toHaveCount(0)

      await row.getByRole('button', { name: 'Reasignar' }).click()
      await expect(page.locator('[data-linked-cost]')).toHaveCount(0)
      await pickProject(page, 'Elegir proyecto…', fx.names.projectB)
      await page
        .getByRole('button', { name: 'Reasignar', exact: true })
        .last()
        .click()
      await expect(stockRow(page, fx.items.stockA)).toHaveCount(0)

      // Funcionó: el repuesto y su compra están en B.
      expect(stockFacts(fx.items.stockA).projectId).toBe(fx.projects.b)
      expect(purchaseProjectsOfItem(fx.items.stockA)[0]?.projectId).toBe(
        fx.projects.b,
      )

      // Y el proyecto no tiene sección de costos para el admin.
      await page.goto(projectUrl(fx.projects.b))
      await expect(
        page.getByRole('heading', { name: 'Compras y pagos' }),
      ).toHaveCount(0)
      await expect(page.getByText('USD 30,00')).toHaveCount(0)
    } finally {
      await context.close()
    }
  })

  test('sin parts.project.write la hoja del stock es de sólo lectura', async ({
    browser,
  }) => {
    markSurplusAsOwner(fx, fx.items.stockA, 'Sobró de la compra')
    const role = createPartsKeysRoleFixture(
      'asesor1@importadora.bo',
      ['parts.project.read'],
      'b8stock',
    )
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const page = await context.newPage()
    try {
      await loginAs(page, role.advisorEmail)
      await page.goto('/repuestos/stock')
      await expect(stockRow(page, fx.items.stockA)).toBeVisible()
      for (const name of ['Reasignar', 'Vender suelto', 'Devolver']) {
        await expect(page.getByRole('button', { name })).toHaveCount(0)
      }
      // Y en el drawer del proyecto no se ofrece «Pasar a stock».
      await gotoItemDrawer(page, projectUrl(fx.projects.a, fx.items.plainA))
      await expect(
        page.getByRole('button', { name: 'Pasar a stock' }),
      ).toHaveCount(0)
    } finally {
      await context.close()
      cleanupPartsKeysRoleFixture(role)
    }
  })
})

test.describe('borrar una empresa que es proveedor de compras', () => {
  test('no se borra: el mensaje cuenta las compras y el historial de compras no pierde a su proveedor', async ({
    page,
  }) => {
    const supplier = createSupplierWithPurchases(fx)
    await page.goto(`/configuracion/contactos?empresa=${supplier.companyId}`)
    await page.getByRole('button', { name: 'Más acciones' }).click()
    await page.getByRole('button', { name: 'Eliminar empresa' }).click()

    // Antes de confirmar nada: el mensaje de impacto dice cuántas compras son.
    await expect(
      page.getByText(`No se puede eliminar «${supplier.name}»`),
    ).toBeVisible()
    await expect(page.getByText('es el proveedor de 2 compra(s)')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Eliminar', exact: true }),
    ).toHaveCount(0)

    // La empresa sigue y las compras conservan a su proveedor.
    expect(companyExists(supplier.companyId)).toBe(true)
    expect(purchaseSupplierIds(fx.projects.a)).toEqual([
      supplier.companyId,
      supplier.companyId,
    ])
  })
})

test.describe('390 px', () => {
  test('contenedores y stock se desplazan dentro de su contenedor, nunca la página', async ({
    page,
  }) => {
    markSurplusAsOwner(fx, fx.items.stockA, 'Sobró de la compra')
    await page.setViewportSize({ width: 390, height: 844 })
    for (const url of [
      `/repuestos/contenedores?q=${fx.container}`,
      '/repuestos/stock',
    ]) {
      await page.goto(url)
      await expect(
        page.locator('[data-container], tr[data-stock-row]').first(),
      ).toBeVisible()
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      )
      expect(overflow, url).toBeLessThanOrEqual(0)
    }
  })
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupPartsKeysRoleFixture,
  cleanupQuoteConfigFixture,
  createPartsKeysRoleFixture,
  createQuoteConfigFixture,
  quoteBracketsInDb,
  quoteBoxesInDb,
  quoteBoxSizesInDb,
  quoteBracketAmountFor,
  quoteSettingsInDb,
  seedQuoteBrackets,
  type QuoteConfigFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B9 (`docs/repuestos-y-flujos.md` §5.3, §9.1, §12): la sección
 * «Repuestos» de `/configuracion/cotizacion`. Los tres casos del criterio de terminado
 * que se ven en una pantalla:
 *
 *  1. **Cargar desde la UI los tramos del Excel y tres cajas**, celda por celda, y que
 *     lo guardado sea lo que se escribió (con el límite superior dentro del tramo: 100
 *     cae en el primero, 100,01 en el siguiente).
 *  2. **Un tramo que se solapa se rechaza diciendo con cuál choca**, sin el texto crudo
 *     de Postgres, y no se guarda.
 *  3. **Quien tiene sólo `parts.quote_config.write` entra a la página y ve sólo la
 *     sección de repuestos**; quien no la tiene no entra.
 *
 * La migración no trae ningún valor, así que cada test empieza con las tres tablas
 * vacías (la fixture las vacía antes y después: es la base local de pruebas) y con tres
 * tipos de pieza propios.
 */

/**
 * La tabla de logística de la planilla (`docs/repuestos-y-flujos.md` §9.1): 0–100 → 30,
 * 101–300 → 40, 301–500 → 70, 501–700 → 80, 701–1000 → 100, 1001–2000 → 200, 2001–3000 →
 * 300, 3001–4000 → 400, 4001–5000 → 500, 5001–6000 → 600. El «más de» de cada tramo es el
 * «hasta» del anterior (el límite superior es del tramo): el 101 de la planilla se guarda
 * como 100, el 5001 como 5000.
 */
const TRAMOS: readonly (readonly [number, number, number])[] = [
  [0, 100, 30],
  [100, 300, 40],
  [300, 500, 70],
  [500, 700, 80],
  [700, 1000, 100],
  [1000, 2000, 200],
  [2000, 3000, 300],
  [3000, 4000, 400],
  [4000, 5000, 500],
  [5000, 6000, 600],
]

/** Los tamaños de caja estándar de la planilla. */
const TAMANOS = [20, 40, 50, 60, 100, 150, 200] as const

let fx: QuoteConfigFixture

test.beforeEach(() => {
  fx = createQuoteConfigFixture()
})
test.afterEach(() => {
  cleanupQuoteConfigFixture()
})
test.afterAll(() => cleanupQuoteConfigFixture())

function section(page: Page) {
  return page.getByRole('region', { name: 'Repuestos', exact: true })
}

function settings(page: Page) {
  return page.getByRole('region', {
    name: 'Factores del cotizador de repuestos',
  })
}

function bracketsRegion(page: Page) {
  return page.getByRole('region', { name: 'Logística por tramo de costo' })
}

function boxesRegion(page: Page) {
  return page.getByRole('region', { name: 'Caja por tipo de pieza' })
}

function sizesRegion(page: Page) {
  return page.getByRole('region', { name: 'Tamaños de caja estándar' })
}

/** El botón de una celda `XCell` (la celda está en vista, no editando) dentro de `scope`. */
function cell(scope: Locator, name: string) {
  return scope.getByRole('group', { name, exact: true }).getByRole('button')
}

/** Escribe un número en una celda: clic, texto, Enter. */
async function typeInto(page: Page, trigger: Locator, value: string) {
  await trigger.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type(value)
  await page.keyboard.press('Enter')
}

test.describe('cargar la configuración desde la UI', () => {
  test('los tramos del Excel, tres cajas y los factores quedan guardados como se escribieron', async ({
    page,
  }) => {
    await page.goto('/configuracion/cotizacion')
    await expect(section(page)).toBeVisible()
    // La migración no trae nada: lo dice la pantalla.
    await expect(
      settings(page).getByText(/Todavía no hay configuración/),
    ).toBeVisible()
    await expect(
      bracketsRegion(page).getByText(/Todavía no hay tramos/),
    ).toBeVisible()

    // ── Factores ───────────────────────────────────────────────────────────
    await typeInto(page, cell(settings(page), 'Factor de importados'), '1.15')
    await typeInto(page, cell(settings(page), 'Recargo de locales'), '4')
    // El redondeo de los locales (la planilla los redondea al entero) se elige y se versiona.
    await settings(page)
      .getByLabel('Redondeo de locales')
      .selectOption({ label: 'Al entero más cercano' })
    await settings(page)
      .getByRole('button', { name: 'Guardar configuración' })
      .click()
    await expect(
      settings(page).getByText(/Vigente: ×1,15 y 4 % · Al entero más cercano/),
    ).toBeVisible()
    expect(quoteSettingsInDb()).toEqual([
      { importFactor: 1.15, localSurcharge: 0.04, localRounding: 'integer' },
    ])

    // ── Tramos ─────────────────────────────────────────────────────────────
    const brackets = bracketsRegion(page)
    const addRow = brackets.locator('tr[data-add-bracket-row]')
    for (const [index, [, max, amount]] of TRAMOS.entries()) {
      await typeInto(page, cell(addRow, 'Nuevo: hasta'), String(max))
      await typeInto(page, cell(addRow, 'Nuevo: logística'), String(amount))
      await addRow.getByRole('button', { name: 'Agregar tramo' }).click()
      // Un tramo más en la tabla: el «más de» del siguiente se propone solo.
      await expect(brackets.locator('tr[data-bracket-row]')).toHaveCount(
        index + 1,
      )
    }

    // Lo que se ve: la última fila es 5.000 → 6.000 → 600, en USD.
    const last = brackets.locator('tr[data-bracket-row]').last()
    await expect(cell(last, 'Más de')).toHaveText('5.000,00')
    await expect(cell(last, 'Hasta')).toHaveText('6.000,00')
    await expect(cell(last, 'Logística')).toHaveText('600,00')
    await expect(last.getByLabel('Moneda')).toHaveValue('USD')

    // Lo que se guardó: exactamente la tabla, todo activo y en USD.
    expect(quoteBracketsInDb()).toEqual(
      TRAMOS.map(([min, max, amount]) => ({
        minCost: min,
        maxCost: max,
        amount,
        currency: 'USD',
        isActive: true,
      })),
    )
    // El límite superior pertenece al tramo: 100 → 30; 100,01 → el siguiente (40).
    expect(quoteBracketAmountFor(100)).toBe(30)
    expect(quoteBracketAmountFor(100.01)).toBe(40)
    expect(quoteBracketAmountFor(6000)).toBe(600)
    // Por encima del último tramo no hay valor por defecto.
    expect(quoteBracketAmountFor(6000.01)).toBeNull()

    // ── Cajas ──────────────────────────────────────────────────────────────
    const boxes = boxesRegion(page)
    const addBox = boxes.locator('tr[data-add-box-row]')
    for (const [index, amount] of [12, 20, 35].entries()) {
      await addBox
        .getByLabel('Nuevo: tipo de pieza')
        .selectOption({ label: fx.typeNames[index] ?? '' })
      await typeInto(page, cell(addBox, 'Nuevo: caja'), String(amount))
      await addBox.getByRole('button', { name: 'Agregar caja' }).click()
      await expect(boxes.locator('tr[data-box-row]')).toHaveCount(index + 1)
    }
    expect(quoteBoxesInDb()).toEqual([
      { typeName: fx.typeNames[0], amount: 12, currency: 'USD' },
      { typeName: fx.typeNames[1], amount: 20, currency: 'USD' },
      { typeName: fx.typeNames[2], amount: 35, currency: 'USD' },
    ])

    // ── Después de recargar, es lo mismo ───────────────────────────────────
    await page.reload()
    await expect(
      bracketsRegion(page).locator('tr[data-bracket-row]'),
    ).toHaveCount(TRAMOS.length)
    await expect(
      cell(
        bracketsRegion(page).locator('tr[data-bracket-row]').first(),
        'Logística',
      ),
    ).toHaveText('30,00')
    await expect(boxesRegion(page).locator('tr[data-box-row]')).toHaveCount(3)
    await expect(settings(page).getByText(/Vigente: ×1,15 y 4 %/)).toBeVisible()
  })

  test('cambiar los factores AGREGA una versión: la anterior queda en el historial', async ({
    page,
  }) => {
    await page.goto('/configuracion/cotizacion')
    await typeInto(page, cell(settings(page), 'Factor de importados'), '1.15')
    await typeInto(page, cell(settings(page), 'Recargo de locales'), '4')
    await settings(page)
      .getByRole('button', { name: 'Guardar configuración' })
      .click()
    await expect(settings(page).getByText(/Vigente: ×1,15 y 4 %/)).toBeVisible()

    await typeInto(page, cell(settings(page), 'Factor de importados'), '1.2')
    await settings(page)
      .getByLabel('Redondeo de locales')
      .selectOption({ label: 'Al entero más cercano' })
    await settings(page)
      .getByRole('button', { name: 'Guardar nueva versión' })
      .click()
    await expect(settings(page).getByText(/Vigente: ×1,2 y 4 %/)).toBeVisible()
    // El redondeo se versiona con el factor: la primera versión no lo tenía.
    expect(quoteSettingsInDb()).toEqual([
      { importFactor: 1.15, localSurcharge: 0.04, localRounding: 'none' },
      { importFactor: 1.2, localSurcharge: 0.04, localRounding: 'integer' },
    ])
    await settings(page)
      .getByText(/Versiones anteriores \(1\)/)
      .click()
    await expect(
      settings(page).getByRole('list', { name: 'Versiones anteriores' }),
    ).toContainText('×1,15')
  })
})

test.describe('los tamaños de caja estándar', () => {
  test('se cargan los de la planilla con su moneda; un repetido se rechaza y uno de BOB convive', async ({
    page,
  }) => {
    await page.goto('/configuracion/cotizacion')
    const sizes = sizesRegion(page)
    await expect(
      sizes.getByText(/Todavía no hay tamaños de caja/),
    ).toBeVisible()

    const addRow = sizes.locator('tr[data-add-size-row]')
    for (const [index, amount] of TAMANOS.entries()) {
      await typeInto(page, cell(addRow, 'Nuevo: tamaño'), String(amount))
      await addRow.getByRole('button', { name: 'Agregar tamaño' }).click()
      await expect(sizes.locator('tr[data-size-row]')).toHaveCount(index + 1)
    }
    expect(quoteBoxSizesInDb()).toEqual(
      TAMANOS.map((amount) => ({ amount, currency: 'USD', isActive: true })),
    )

    // El mismo monto en la misma moneda ya está.
    await typeInto(page, cell(addRow, 'Nuevo: tamaño'), '20')
    await addRow.getByRole('button', { name: 'Agregar tamaño' }).click()
    await expect(
      page.getByText('Ese tamaño de caja ya está en la lista, en esa moneda.'),
    ).toBeVisible()
    expect(quoteBoxSizesInDb()).toHaveLength(TAMANOS.length)

    // El mismo monto en BOB es otro tamaño.
    await addRow.getByLabel('Nuevo: moneda').selectOption('BOB')
    await typeInto(page, cell(addRow, 'Nuevo: tamaño'), '20')
    await addRow.getByRole('button', { name: 'Agregar tamaño' }).click()
    await expect(sizes.locator('tr[data-size-row]')).toHaveCount(
      TAMANOS.length + 1,
    )
    expect(quoteBoxSizesInDb().filter((z) => z.currency === 'BOB')).toEqual([
      { amount: 20, currency: 'BOB', isActive: true },
    ])

    // Desactivar uno no lo borra.
    await sizes
      .locator('tr[data-size-row]')
      .first()
      .getByLabel('Activo')
      .click()
    await expect
      .poll(() => quoteBoxSizesInDb().filter((z) => !z.isActive).length)
      .toBe(1)
  })
})

test.describe('un solape se rechaza diciendo con cuál choca', () => {
  test('editar un límite hasta pisar al siguiente, y dar de alta uno que pisa: el mensaje nombra el tramo, y no se guarda', async ({
    page,
  }) => {
    seedQuoteBrackets([
      [0, 100, 30],
      [100, 200, 45],
    ])
    await page.goto('/configuracion/cotizacion')
    const rows = bracketsRegion(page).locator('tr[data-bracket-row]')
    await expect(rows).toHaveCount(2)

    // Subir el «hasta» del primero a 150 pisa al segundo (100 a 200).
    await typeInto(page, cell(rows.first(), 'Hasta'), '150')
    await expect(
      page.getByText(
        'El tramo de 0 a 150 USD se solapa con el tramo activo de 100 a 200 USD (logística 45)',
      ),
    ).toBeVisible()
    await expect(page.getByText(/exclusion constraint/)).toHaveCount(0)
    // No se guardó: sigue siendo 100, y la celda lo dice.
    expect(quoteBracketsInDb().map((b) => b.maxCost)).toEqual([100, 200])
    await expect(cell(rows.first(), 'Hasta')).toHaveText('100,00')

    // Un alta que pisa al segundo.
    const addRow = bracketsRegion(page).locator('tr[data-add-bracket-row]')
    await typeInto(page, cell(addRow, 'Nuevo: más de'), '150')
    await typeInto(page, cell(addRow, 'Nuevo: hasta'), '250')
    await typeInto(page, cell(addRow, 'Nuevo: logística'), '50')
    await addRow.getByRole('button', { name: 'Agregar tramo' }).click()
    await expect(
      page.getByText(
        'El tramo de 150 a 250 USD se solapa con el tramo activo de 100 a 200 USD (logística 45)',
      ),
    ).toBeVisible()
    expect(quoteBracketsInDb()).toHaveLength(2)
  })

  test('la moneda es por fila: el mismo rango en BOB convive con el de USD', async ({
    page,
  }) => {
    seedQuoteBrackets([[0, 100, 30]])
    await page.goto('/configuracion/cotizacion')
    const addRow = bracketsRegion(page).locator('tr[data-add-bracket-row]')
    await addRow.getByLabel('Nuevo: moneda').selectOption('BOB')
    // En BOB todavía no hay tramos: el «más de» propuesto vuelve a 0.
    await expect(cell(addRow, 'Nuevo: más de')).toHaveText('0,00')
    await typeInto(page, cell(addRow, 'Nuevo: hasta'), '100')
    await typeInto(page, cell(addRow, 'Nuevo: logística'), '210')
    await addRow.getByRole('button', { name: 'Agregar tramo' }).click()
    await expect(
      bracketsRegion(page).locator('tr[data-bracket-row]'),
    ).toHaveCount(2)
    expect(quoteBracketsInDb()).toEqual([
      {
        minCost: 0,
        maxCost: 100,
        amount: 210,
        currency: 'BOB',
        isActive: true,
      },
      { minCost: 0, maxCost: 100, amount: 30, currency: 'USD', isActive: true },
    ])
  })
})

test.describe('quién entra a /configuracion/cotizacion', () => {
  test('con SÓLO parts.quote_config.write: entra, ve sólo Repuestos y puede ponerle caja a los tipos', async ({
    browser,
  }) => {
    const role = createPartsKeysRoleFixture(
      'asesor1@importadora.bo',
      ['parts.quote_config.write'],
      'b9',
    )
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const page = await context.newPage()
    try {
      await loginAs(page, role.advisorEmail)
      await page.goto('/configuracion/cotizacion')
      await expect(page).toHaveURL(/\/configuracion\/cotizacion/)
      await expect(section(page)).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Cotizador de repuestos' }),
      ).toBeVisible()

      // Ninguna de las secciones de vehículos.
      for (const text of [
        'Fórmula de cotización',
        'Plantillas de la tarjeta',
        'Nombres de tipos de dólar',
        'Ir al cotizador',
      ]) {
        await expect(page.getByText(text)).toHaveCount(0)
      }

      // Y la sección funciona: ve los tipos de pieza (sin parts.project.read) y escribe.
      const addBox = boxesRegion(page).locator('tr[data-add-box-row]')
      for (const name of fx.typeNames) {
        await expect(
          addBox
            .getByLabel('Nuevo: tipo de pieza')
            .locator('option', { hasText: name }),
        ).toHaveCount(1)
      }
      await addBox
        .getByLabel('Nuevo: tipo de pieza')
        .selectOption({ label: fx.typeNames[0] ?? '' })
      await typeInto(page, cell(addBox, 'Nuevo: caja'), '12')
      await addBox.getByRole('button', { name: 'Agregar caja' }).click()
      await expect(boxesRegion(page).locator('tr[data-box-row]')).toHaveCount(1)
      expect(quoteBoxesInDb()).toEqual([
        { typeName: fx.typeNames[0], amount: 12, currency: 'USD' },
      ])
    } finally {
      await context.close()
      cleanupPartsKeysRoleFixture(role)
    }
  })

  test('sin la clave y sin ser admin: no entra, como antes (lo saca de la página)', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const page = await context.newPage()
    try {
      await loginAs(page, 'asesor2@importadora.bo')
      await page.goto('/configuracion/cotizacion')
      // `redirect('/dashboard')`, que a un asesor lo manda a su pantalla de inicio.
      await expect(page).not.toHaveURL(/\/configuracion\/cotizacion/)
      await expect(section(page)).toHaveCount(0)
    } finally {
      await context.close()
    }
  })

  test('el admin ve las secciones de vehículos de siempre y, además, Repuestos; el dueño también', async ({
    browser,
    page,
  }) => {
    // El dueño (storageState del proyecto): la fórmula completa + Repuestos.
    await page.goto('/configuracion/cotizacion')
    await expect(
      page.getByRole('heading', { name: 'Fórmula de cotización' }),
    ).toBeVisible()
    await expect(section(page)).toBeVisible()

    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const adminPage = await context.newPage()
    try {
      await loginAs(adminPage, 'admin@importadora.bo')
      await adminPage.goto('/configuracion/cotizacion')
      await expect(
        adminPage.getByRole('heading', { name: 'Cotización', exact: true }),
      ).toBeVisible()
      await expect(
        adminPage.getByText('Nombres de tipos de dólar'),
      ).toBeVisible()
      await expect(section(adminPage)).toBeVisible()
    } finally {
      await context.close()
    }
  })
})

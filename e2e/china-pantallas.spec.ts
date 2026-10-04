import { expect, test, type Page } from '@playwright/test'
import {
  chinaDeclaredUnits,
  chinaRpcError,
  chinaStateIdByName,
  chinaUnitCountInStates,
  chinaUnitsOfQuote,
  cleanupChinaFlowRoleFixture,
  cleanupChinaScreens,
  cleanupPartsKeysRoleFixture,
  createChinaFlowRoleFixture,
  createChinaKeysRoleFixture,
  createChinaScreensFixture,
  quoteTotalsDigest,
  type ChinaScreensFixture,
  type PartsKeysRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de C3 (`docs/flujos-por-origen.md` §2.2, §2.4, §2.7, §12): las pantallas de
 * China. Cada bloque es un punto del «terminado» de C3:
 *
 *  - OWNER: fija «Esta venta cubre 3 unidades» en una cotización final, crea las unidades (de a 2 y
 *    de a 1), las mueve hasta una fase con un requisito de dato —muestra el motivo y lo levanta al
 *    cargar la tarjeta—; el total no cambia y dice «por unidad × 3».
 *  - UNA VENTA SIN LEAD: pide el nombre del cliente y la unidad nace con el nombre tecleado.
 *  - SÓLO LECTURA (`china.unit.read`): ve «2 de 3» y el «× 3», sin panel; sin esa clave, sólo lo que
 *    cubre la venta.
 *  - Los filtros sobreviven a recargar; volver desde la ficha respeta `returnTo`.
 *  - La perspectiva de asesor no ve el ítem de nav, y la sección es un 404.
 *  - La pestaña China de `/configuracion/flujos` cuenta las unidades por fase —también para quien
 *    sólo configura el flujo— y el diálogo de borrar una fase con unidades lo anticipa.
 */

let fx: ChinaScreensFixture

test.beforeAll(() => {
  fx = createChinaScreensFixture()
})
test.afterAll(() => cleanupChinaScreens())

/** Abre el detalle de una cotización (el drawer del listado) y espera al bloque de unidades. */
async function openQuote(page: Page, quoteId: string) {
  await page.goto(`/cotizaciones?quote=${quoteId}`)
  const block = page.getByTestId('quote-china-units')
  await expect(block).toBeVisible()
  return block
}

function unitLinks(page: Page) {
  return page.getByTestId('quote-china-units').getByRole('link')
}

test.describe('owner: una venta de tres unidades', () => {
  test('fija la cantidad, crea de a 2 y de a 1, las mueve hasta una fase con requisitos y lo levanta al cargar la tarjeta', async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const digest = quoteTotalsDigest(fx.quotes.main)

    // ── La cantidad ─────────────────────────────────────────────────────────
    const block = await openQuote(page, fx.quotes.main)
    await expect(block.getByTestId('china-units-progress')).toHaveText(
      'Unidades China: 0 de 1',
    )
    // Con lead, el nombre del cliente NO se pide.
    await expect(block.getByLabel('Nombre del cliente')).toHaveCount(0)

    const declare = block.getByLabel('Cantidad de unidades que cubre la venta')
    await declare.fill('3')
    await block.getByRole('button', { name: 'Guardar' }).click()
    await expect(block.getByTestId('china-units-progress')).toHaveText(
      'Unidades China: 0 de 3',
    )
    expect(chinaDeclaredUnits(fx.quotes.main)).toBe(3)

    // ── El monto es por unidad ──────────────────────────────────────────────
    await expect(
      page.getByText(/Total .*· por unidad × 3/).first(),
    ).toBeVisible()

    // ── Crear de a 2, y de a 1 ──────────────────────────────────────────────
    // La cantidad viene puesta en lo que falta (3) y es editable hacia abajo.
    const count = block.getByLabel(/Cantidad a crear/)
    await expect(count).toHaveValue('3')
    await count.fill('2')
    await block.getByRole('button', { name: 'Crear unidades China' }).click()
    await expect(block.getByTestId('china-units-progress')).toHaveText(
      'Unidades China: 2 de 3',
    )
    await expect(unitLinks(page)).toHaveText(['Unidad 1 de 3', 'Unidad 2 de 3'])
    expect(chinaUnitsOfQuote(fx.quotes.main)).toHaveLength(2)

    await expect(count).toHaveValue('1')
    await block.getByRole('button', { name: 'Crear unidades China' }).click()
    await expect(block.getByTestId('china-units-progress')).toHaveText(
      'Unidades China: 3 de 3',
    )
    await expect(unitLinks(page)).toHaveText([
      'Unidad 1 de 3',
      'Unidad 2 de 3',
      'Unidad 3 de 3',
    ])
    // Una venta completa no ofrece crear más.
    await expect(
      block.getByRole('button', { name: 'Crear unidades China' }),
    ).toHaveCount(0)

    const units = chinaUnitsOfQuote(fx.quotes.main)
    expect(units).toHaveLength(3)
    for (const u of units) {
      expect(u.stateName).toBe(fx.names.init)
      expect(u.clientName).toBe(fx.leadName)
      expect(u.leadLinked).toBe(true)
    }

    // ── El total de la cotización no cambió ─────────────────────────────────
    expect(quoteTotalsDigest(fx.quotes.main)).toBe(digest)

    // ── La hoja: las tres, rotuladas, y mover por lote muestra el motivo de cada una ─
    await page.goto('/china')
    await expect(page.getByRole('heading', { name: 'Unidades' })).toBeVisible()
    const rows = page.locator('tr[data-unit-row]', {
      hasText: 'C3 Modelo',
    })
    await expect(rows.filter({ hasText: 'Unidad 2 de 3' })).toHaveCount(1)

    // Dos de las tres a «Embarcado» (pide VIN y contenedor): la base las rechaza con su motivo.
    await page
      .getByLabel(/Seleccionar .* de E2E C3/)
      .nth(0)
      .check()
    await page
      .getByLabel(/Seleccionar .* de E2E C3/)
      .nth(1)
      .check()
    const bar = page.getByRole('region', {
      name: 'Mover las unidades seleccionadas',
    })
    await bar.getByLabel('Fase destino').selectOption({ label: fx.names.boat })
    await bar.getByRole('button', { name: 'Mover', exact: true }).click()
    const result = page.getByRole('region', {
      name: 'Resultado del movimiento',
    })
    await expect(result).toContainText('No se movió ninguna de las 2 unidades.')
    await expect(
      result.locator('[data-outcome="failed"]').first(),
    ).toContainText(
      /Faltan datos obligatorios para .*Embarcado.*: Contenedor, VIN/,
    )

    // ── La ficha: «Avanzar» dice lo que falta; cargar la tarjeta lo levanta ──
    await page.goto(`/china/unidades/${units[0]!.id}`)
    await expect(page.getByTestId('unit-ordinal')).toHaveText('Unidad 1 de 3')
    await expect(
      page.getByRole('heading', { name: 'Transporte', exact: true }),
    ).toBeVisible()

    const move = page.getByRole('region', { name: 'Fase de la unidad' })
    await move.getByLabel('Avanzar a').selectOption({ label: fx.names.boat })
    const reqs = move.getByTestId('requirements')
    await expect(reqs.locator('li[data-met="false"]')).toHaveCount(2)
    await expect(reqs).toContainText('VIN: falta')
    await expect(reqs).toContainText('Contenedor: falta')
    await expect(
      move.getByRole('button', { name: 'Mover', exact: true }),
    ).toBeDisabled()

    // Carga el VIN (tarjeta «Datos») …
    await page
      .getByRole('region', { name: 'Datos de la unidad' })
      .getByRole('button', { name: 'Editar' })
      .click()
    await page.locator('input[name="vin"]').fill('LSVE2E00000000001')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText('Datos actualizados')).toBeVisible()
    await expect
      .poll(() => chinaUnitsOfQuote(fx.quotes.main)[0]?.vin)
      .toBe('LSVE2E00000000001')

    // … y el contenedor (tarjeta «Transporte», desplegada desde el principio).
    const transport = page.getByRole('region', {
      name: 'Transporte de la unidad',
    })
    await expect(transport).toContainText('Sin datos de transporte cargados')
    await transport
      .getByRole('button', { name: 'Completar transporte' })
      .click()
    await page.locator('input[name="container_number"]').fill('MSKU2032000')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText('Transporte actualizado')).toBeVisible()
    await expect(transport).toContainText('MSKU2032000')

    // El requisito se levantó: la elección sigue en pie y «Mover» se habilita.
    await move.getByLabel('Avanzar a').selectOption({ label: fx.names.boat })
    await expect(reqs.locator('li[data-met="false"]')).toHaveCount(0)
    await expect(reqs.locator('li[data-met="true"]')).toHaveCount(2)
    await move
      .getByLabel('Nota del movimiento (opcional)')
      .fill('sale del puerto')
    await move.getByRole('button', { name: 'Mover', exact: true }).click()
    await expect(page.getByText('Unidad movida')).toBeVisible()
    await expect
      .poll(() => chinaUnitsOfQuote(fx.quotes.main)[0]?.stateName)
      .toBe(fx.names.boat)
    // El historial lo dice, con la nota.
    await expect(
      page.getByRole('region', { name: 'Historial de la unidad' }),
    ).toContainText('sale del puerto')

    // Una unidad que ya se movió no se borra (la tarjeta ni lo ofrece).
    await expect(
      page.getByRole('button', { name: 'Borrar la unidad' }),
    ).toHaveCount(0)
    expect(quoteTotalsDigest(fx.quotes.main)).toBe(digest)
  })

  test('una unidad que no se movió se borra y le devuelve su lugar a la venta', async ({
    page,
  }) => {
    const units = chinaUnitsOfQuote(fx.quotes.main)
    const untouched = units.find((u) => u.stateName === fx.names.init)
    expect(untouched).toBeDefined()
    await page.goto(`/china/unidades/${untouched!.id}`)
    await page.getByRole('button', { name: 'Borrar la unidad' }).click()
    await page.getByRole('button', { name: 'Borrar', exact: true }).click()
    await page.waitForURL('**/china')
    await expect
      .poll(() => chinaUnitsOfQuote(fx.quotes.main).length)
      .toBe(units.length - 1)

    // La venta puede crearla de nuevo.
    const block = await openQuote(page, fx.quotes.main)
    await expect(block.getByTestId('china-units-progress')).toHaveText(
      'Unidades China: 2 de 3',
    )
    await expect(block.getByLabel(/Cantidad a crear/)).toHaveValue('1')
  })
})

test.describe('owner: una venta sin lead', () => {
  test('pide el nombre del cliente y la unidad nace con el nombre tecleado, sin lead', async ({
    page,
  }) => {
    const block = await openQuote(page, fx.quotes.noLead)
    const create = block.getByRole('button', { name: 'Crear unidades China' })
    await expect(create).toBeDisabled()

    await block.getByLabel('Nombre del cliente').fill('   ')
    await expect(create).toBeDisabled()
    await block.getByLabel('Nombre del cliente').fill('E2E C3 Ana Tecleada')
    await expect(create).toBeEnabled()
    await create.click()

    await expect(block.getByTestId('china-units-progress')).toHaveText(
      'Unidades China: 1 de 1',
    )
    const [unit] = chinaUnitsOfQuote(fx.quotes.noLead)
    expect(unit).toMatchObject({
      clientName: 'E2E C3 Ana Tecleada',
      leadLinked: false,
      clientPhone: null,
      stateName: fx.names.init,
    })

    // La ficha muestra el cliente tecleado, y es corregible.
    await page.goto(`/china/unidades/${unit!.id}`)
    await expect(
      page.getByRole('heading', { level: 1 }).locator('..').locator('..'),
    ).toContainText('E2E C3 Ana Tecleada')
  })
})

test.describe('sólo lectura', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let reader: PartsKeysRoleFixture

  test.beforeAll(() => {
    reader = createChinaKeysRoleFixture(
      'asesor2@importadora.bo',
      ['china.unit.read'],
      'leer',
    )
  })
  test.afterAll(() => cleanupPartsKeysRoleFixture(reader))

  test('con china.unit.read ve «3 de 3» y el «× 3», sin panel; en la hoja no hay selección ni en la ficha edición', async ({
    page,
  }) => {
    await loginAs(page, reader.advisorEmail)
    const block = await openQuote(page, fx.quotes.readOnly)
    await expect(block.getByTestId('china-units-progress')).toHaveText(
      'Unidades China: 3 de 3',
    )
    await expect(unitLinks(page)).toHaveText([
      'Unidad 1 de 3',
      'Unidad 2 de 3',
      'Unidad 3 de 3',
    ])
    await expect(
      page.getByText(/Total .*· por unidad × 3/).first(),
    ).toBeVisible()
    // Sin panel: ni la cantidad ni crear.
    await expect(block.getByRole('form')).toHaveCount(0)
    await expect(
      block.getByLabel('Cantidad de unidades que cubre la venta'),
    ).toHaveCount(0)
    await expect(
      block.getByRole('button', { name: 'Crear unidades China' }),
    ).toHaveCount(0)

    // La hoja: entra por la clave, sin checkboxes (no mueve).
    await page.goto('/china')
    await expect(page.locator('tr[data-unit-row]').first()).toBeVisible()
    await expect(
      page.locator('tr[data-unit-row] input[type="checkbox"]'),
    ).toHaveCount(0)

    // La ficha: sin «Editar», sin «Avanzar a».
    await page.locator('tr[data-unit-row] a').first().click()
    await page.waitForURL('**/china/unidades/**')
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
    await expect(page.getByLabel('Avanzar a')).toHaveCount(0)
    await expect(page.getByText('No tenés permiso para mover')).toBeVisible()
  })
})

test.describe('un asesor sin ninguna clave de China', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('no ve el ítem de nav, la sección es un 404, y en la cotización ve sólo lo que cubre la venta', async ({
    page,
  }) => {
    await loginAs(page, 'asesor3@importadora.bo')
    // Ni en el panel ni en el cajón de móvil.
    await expect(
      page.getByRole('link', { name: 'China', exact: true }),
    ).toHaveCount(0)
    for (const url of [
      '/china',
      `/china/unidades/${chinaUnitsOfQuote(fx.quotes.readOnly)[0]!.id}`,
    ]) {
      const res = await page.goto(url)
      expect(res?.status(), url).toBe(404)
    }

    // La cantidad es de la cotización, y la lee su asesor; el «3 de 3» no.
    const block = await openQuote(page, fx.quotes.readOnly)
    await expect(block.getByTestId('china-units-coverage')).toHaveText(
      'Esta venta cubre 3 unidades.',
    )
    await expect(block).not.toContainText('3 de 3')
    await expect(block.getByRole('link')).toHaveCount(0)
    await expect(block.getByRole('form')).toHaveCount(0)
    await expect(
      page.getByText(/Total .*· por unidad × 3/).first(),
    ).toBeVisible()
  })
})

test.describe('owner: la hoja', () => {
  test('el ítem de nav lleva a la sección; los filtros sobreviven a recargar; volver desde la ficha respeta returnTo', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.goto('/dashboard')
    await page.getByRole('link', { name: 'China', exact: true }).first().click()
    await page.waitForURL('**/china')

    // Filtro por cliente (texto) y por fase (checkbox), en la URL.
    await page.goto(
      `/china?cliente=${encodeURIComponent(fx.leadName)}&fase=${chinaStateIdByName(fx.names.init)}`,
    )
    const rows = page.locator('tr[data-unit-row]')
    const filtered = await rows.count()
    expect(filtered).toBeGreaterThan(0)
    for (const text of await rows.allInnerTexts()) {
      expect(text).toContain(fx.leadName)
    }

    await page.reload()
    await expect(rows).toHaveCount(filtered)
    expect(page.url()).toContain('cliente=')
    expect(page.url()).toContain('fase=')

    // Un filtro que no deja nada dice que el problema es el filtro, y se quita.
    await page.goto('/china?cliente=zzz-no-existe-zzz')
    await expect(
      page.getByText('Ninguna unidad coincide con estos filtros'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Quitar filtros' }).click()
    await expect(rows.first()).toBeVisible()
    expect(page.url()).not.toContain('zzz')

    // Volver desde la ficha restaura la hoja con sus filtros.
    const listUrl = `/china?cliente=${encodeURIComponent(fx.leadName)}`
    await page.goto(listUrl)
    await rows.first().getByRole('link').click()
    await page.waitForURL('**/china/unidades/**')
    expect(page.url()).toContain('returnTo=')
    await page.getByRole('link', { name: /Volver/ }).click()
    await page.waitForURL(`**/china?cliente=*`)
    expect(
      decodeURIComponent(new URL(page.url()).searchParams.get('cliente') ?? ''),
    ).toBe(fx.leadName)
    await expect(rows.first()).toBeVisible()
  })

  test('a 390 px la hoja y la ficha no desbordan de lado', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    for (const url of [
      '/china',
      `/china/unidades/${chinaUnitsOfQuote(fx.quotes.readOnly)[0]!.id}`,
    ]) {
      await page.goto(url)
      await expect(page.locator('main')).toBeVisible()
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      )
      expect(overflow, url).toBeLessThanOrEqual(0)
    }
  })
})

test.describe('la pestaña China de /configuracion/flujos cuenta las unidades por fase', () => {
  test('owner: el encabezado cuenta las unidades que están en el camino y el diálogo de borrar una fase con unidades lo anticipa', async ({
    page,
  }) => {
    await page.goto('/configuracion/flujos?flujo=china')
    await expect(
      page.getByRole('heading', { name: 'El camino de la unidad China' }),
    ).toBeVisible()
    // Las que hay (las de «sólo lectura» y las de la venta de tres, que sobrevivieron al test
    // anterior): el número es el de la base, no un cero.
    const inChain = chinaUnitCountInStates([fx.states.init, fx.states.boat])
    await expect(
      page.getByText(
        new RegExp(`afecta a las ${inChain} unidades que están en el camino`),
      ),
    ).toBeVisible()

    // «Pagado» (la inicial) tiene unidades paradas: el panel dice que no se puede borrar y por qué,
    // con el número, ANTES de intentarlo; en su lugar se ofrece jubilarla.
    await page
      .getByRole('button', { name: new RegExp(`\\b${fx.names.init}\\b`) })
      .first()
      .click()
    const parked = chinaUnitCountInStates([fx.states.init])
    expect(parked).toBeGreaterThan(0)
    await expect(
      page.getByText('No se puede borrar', { exact: true }),
    ).toBeVisible()
    await expect(
      page.locator('li', {
        hasText: new RegExp(`${parked} unidad(es)? (está|están) acá ahora`),
      }),
    ).toBeVisible()
    await expect(
      page.locator('li', {
        hasText: /unidad(es)? la (tiene|tienen) en su historial/,
      }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Borrar fase' })).toHaveCount(
      0,
    )
    await expect(
      page.getByRole('button', { name: 'Jubilar en su lugar' }),
    ).toBeVisible()
    // La base dice lo mismo si se la llama a mano (los conteos son los mismos que los de la RPC).
    expect(
      chinaRpcError(
        'owner@importadora.bo',
        `select public.delete_china_unit_state('${fx.states.init}'::uuid)`,
      ),
    ).toMatch(
      new RegExp(`${parked} unidad\\(es\\) están en esta fase ahora mismo`),
    )
  })

  test('el bloque «Transporte» está en la pestaña China', async ({ page }) => {
    await page.goto('/configuracion/flujos?flujo=china')
    await expect(
      page.getByRole('heading', { name: 'Transporte' }),
    ).toBeVisible()
    // Dice «unidad» (no «vehículo o repuesto») y se puede editar la oferta.
    await expect(
      page.getByText(/Lo ya guardado en cada unidad se respeta/),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Editar la oferta' }),
    ).toBeVisible()
  })
})

test.describe('un rol con sólo flows.china.write', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let configurer: Awaited<ReturnType<typeof createChinaFlowRoleFixture>>

  test.beforeAll(() => {
    configurer = createChinaFlowRoleFixture()
  })
  test.afterAll(() => cleanupChinaFlowRoleFixture(configurer))

  test('configura el flujo sin leer unidades, pero ve los conteos de verdad (no ceros falsos)', async ({
    page,
  }) => {
    await loginAs(page, configurer.advisorEmail)
    await page.goto('/configuracion/flujos?flujo=china')
    const inChain = chinaUnitCountInStates([fx.states.init, fx.states.boat])
    expect(inChain).toBeGreaterThan(0)
    await expect(
      page.getByText(
        new RegExp(`afecta a las ${inChain} unidades que están en el camino`),
      ),
    ).toBeVisible()
    // Y la sección de unidades sigue cerrada para ella.
    const res = await page.goto('/china')
    expect(res?.status()).toBe(404)
  })
})

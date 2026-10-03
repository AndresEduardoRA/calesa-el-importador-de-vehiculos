import { expect, test, type Page } from '@playwright/test'
import {
  cleanupPartsKeysRoleFixture,
  cleanupPedidosByPrefix,
  cleanupPedidosFixture,
  createLeadFor,
  createPartsKeysRoleFixture,
  createPedidosFixture,
  moveItemAsOwner,
  partItemStateName,
  partProjectByClient,
  partProjectCount,
  tryLinkLead,
  type PedidosFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B4a (`docs/repuestos-y-flujos.md` §10.2, §12):
 * `/repuestos` («Pedidos», la hoja) y el alta de proyecto.
 *
 * Una fixture por test (tres fases propias con un requisito de dato, tres
 * proyectos —externo, vinculado y con el vehículo en la papelera— y cinco
 * repuestos): nada del seed se toca y cada test empieza igual.
 */

let fx: PedidosFixture

function row(page: Page, text: string) {
  return page.locator('tr[data-item-row]', { hasText: text })
}

/** Abre el alta, elige «del inventario» y busca un vehículo por nombre. */
async function pickInventoryVehicle(page: Page, name: string) {
  await page.getByRole('button', { name: 'Elegir vehículo…' }).click()
  await page.getByPlaceholder(/Buscar vehículo/).fill(name)
  await page
    .getByRole('button', { name: new RegExp(name) })
    .first()
    .click()
}

/** Los checkboxes de la hoja (el panel de filtros también tiene los suyos). */
function sheetCheckboxes(page: Page) {
  return page
    .getByRole('region', { name: 'Hoja de repuestos' })
    .getByRole('checkbox')
}

function group(page: Page, text: string) {
  return page.locator('th[scope="colgroup"]', { hasText: text })
}

test.describe('la hoja (owner)', () => {
  test.beforeEach(() => {
    fx = createPedidosFixture()
  })
  test.afterEach(() => {
    if (fx) {
      cleanupPedidosFixture(fx)
    }
  })

  test('las columnas del Excel en su orden, un bloque por vehículo, y el vehículo en la papelera con su foto', async ({
    page,
  }) => {
    await page.goto('/repuestos')
    await expect(page.getByRole('heading', { name: 'Pedidos' })).toBeVisible()

    // Las columnas del Excel, en el orden real de la hoja (escrito acá a
    // propósito, no importado: si alguien reordena `PEDIDOS_COLUMNS` el test
    // tiene que enterarse). La primera celda es la del checkbox. El vehículo, el
    // cliente y el VIN no son columnas: van en la fila separadora.
    const headers = await page.locator('thead th[scope="col"]').allInnerTexts()
    expect(headers.slice(1).map((h) => h.trim())).toEqual(
      [
        'Repuesto',
        'Precio',
        'Moneda',
        'Tracking',
        'Estado',
        'Fecha pedido',
        'Taller destino',
        'Bodega EEUU',
        'Proveedor',
        'Vía de transporte',
        'N° contenedor',
        'Fecha salida',
        'Llegada estimada',
        'Llegada a taller',
        'Vencimiento AP',
        'Orden de origen',
        'Observaciones',
      ].map((h) => h.toUpperCase()),
    )

    // Un bloque por vehículo, con su cliente.
    await expect(group(page, fx.labels.external)).toContainText(fx.clients.alfa)
    await expect(group(page, fx.labels.external)).toContainText('3 repuestos')
    // El vinculado a un vehículo vivo muestra los datos VIVOS, no la foto.
    await expect(group(page, fx.vehicleNames.live)).toContainText(
      fx.clients.beta,
    )
    await expect(page.getByText(fx.labels.linked)).toHaveCount(0)

    // El vehículo en la papelera: el proyecto NO se esconde, se ve con la foto.
    const trashed = group(page, fx.labels.trashed)
    await expect(trashed).toBeVisible()
    await expect(trashed).toContainText('Vehículo no disponible')
    await expect(trashed).toContainText(fx.vins.gamma)
    await expect(row(page, 'Puerta')).toBeVisible()

    // Ninguna mención a embarques ni declaraciones.
    await expect(page.getByText(/embarque|declaraci/i)).toHaveCount(0)
  })

  test('filtrar por cliente y por VIN sobrevive a recargar y a compartir el enlace; un filtro vacío ofrece quitarlo', async ({
    page,
    context,
  }) => {
    await page.goto('/repuestos')

    // Cliente: el filtro de texto escribe en la URL.
    const cliente = page.getByLabel('Cliente', { exact: true })
    await cliente.fill('Alfa')
    await cliente.press('Enter')
    await expect(page).toHaveURL(/cliente=Alfa/)
    await expect(group(page, fx.labels.external)).toBeVisible()
    await expect(group(page, fx.labels.trashed)).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Quitar filtro Cliente: Alfa' }),
    ).toBeVisible()

    // Recargar: sigue filtrado y el campo conserva el valor.
    await page.reload()
    await expect(page.getByLabel('Cliente', { exact: true })).toHaveValue(
      'Alfa',
    )
    await expect(group(page, fx.labels.external)).toBeVisible()
    await expect(group(page, fx.labels.trashed)).toHaveCount(0)

    // Compartir el enlace: otra pestaña (otro sessionStorage) con la misma URL.
    const shared = page.url()
    const other = await context.newPage()
    await other.goto(shared)
    await expect(group(other, fx.labels.external)).toBeVisible()
    await expect(group(other, fx.labels.trashed)).toHaveCount(0)
    await other.close()

    // VIN: lo mismo, con la URL como única fuente. Entrar sin query restaura la
    // última selección de la pestaña (`useFilterMemory`): se limpia primero.
    await page.goto('/repuestos')
    await page.getByRole('button', { name: 'Limpiar todo' }).click()
    await expect(page).not.toHaveURL(/cliente=/)
    const vin = page.getByLabel('VIN', { exact: true })
    await vin.fill('00000002')
    await vin.press('Enter')
    await expect(page).toHaveURL(/vin=00000002/)
    await expect(group(page, fx.vehicleNames.live)).toBeVisible()
    await expect(group(page, fx.labels.external)).toHaveCount(0)
    await page.reload()
    await expect(group(page, fx.vehicleNames.live)).toBeVisible()
    await expect(group(page, fx.labels.external)).toHaveCount(0)

    // Un filtro que no devuelve nada: estado vacío con «quitar filtros».
    await page.goto('/repuestos?cliente=NadieSeLlamaAsiE2E')
    await expect(
      page.getByText('Ningún repuesto coincide con estos filtros'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Quitar filtros' }).click()
    await expect(page).not.toHaveURL(/cliente=/)
    await expect(group(page, fx.labels.external)).toBeVisible()
    await expect(group(page, fx.labels.trashed)).toBeVisible()
  })

  test('fase, contenedor y búsqueda se aplican a los repuestos de cada bloque', async ({
    page,
  }) => {
    // Contenedor: sólo el repuesto con ese contenedor (a1); su bloque sigue ahí
    // pero sin los demás repuestos.
    await page.goto('/repuestos?contenedor=CONT-E2E-1')
    await expect(row(page, 'Faro delantero')).toBeVisible()
    await expect(row(page, 'Parachoques')).toHaveCount(0)
    await expect(group(page, fx.labels.trashed)).toHaveCount(0)

    // Fase: el espejo es el único repuesto en la fase «otro».
    await page.goto(`/repuestos?fase=${fx.states.other}`)
    await expect(row(page, 'Espejo')).toBeVisible()
    await expect(row(page, 'Faro delantero')).toHaveCount(0)

    // Buscador: por descripción.
    await page.goto('/repuestos?q=Cap%C3%B3')
    await expect(row(page, 'Capó')).toBeVisible()
    await expect(row(page, 'Faro delantero')).toHaveCount(0)

    // Fechas inválidas en la URL no rompen nada: se ignoran.
    await page.goto('/repuestos?pedido_desde=no-es-fecha&fase=no-es-uuid')
    await expect(row(page, 'Faro delantero')).toBeVisible()
  })

  test('el teclado recorre las filas de repuestos (no los separadores) y Espacio selecciona', async ({
    page,
  }) => {
    await page.goto('/repuestos?cliente=Alfa')
    await row(page, 'Faro delantero').focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('tr[data-item-row]:focus')).toContainText(
      'Parachoques',
    )
    await page.keyboard.press('Space')
    await expect(row(page, 'Parachoques')).toHaveAttribute(
      'data-selected',
      'true',
    )
    await expect(page.getByText('1 seleccionado')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('tr[data-item-row]:focus')).toContainText(
      'Espejo',
    )
    // En la última fila, ↓ se queda donde está.
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('tr[data-item-row]:focus')).toContainText(
      'Espejo',
    )
    await page.keyboard.press('Home')
    await expect(page.locator('tr[data-item-row]:focus')).toContainText(
      'Faro delantero',
    )
    await page.keyboard.press('Escape')
    await expect(page.getByText('1 seleccionado')).toHaveCount(0)
  })

  test('mover por lote: se ve ítem por ítem cuál se movió y por qué no los demás, incluido el conflicto', async ({
    page,
  }) => {
    await page.goto('/repuestos')

    // a1 (cumple), a2 (le falta el tracking), a3 (sin transición al destino) y
    // b1 (cumple, pero alguien lo mueve antes).
    for (const text of ['Faro delantero', 'Parachoques', 'Espejo', 'Capó']) {
      await row(page, text).getByRole('checkbox').check()
    }
    await expect(page.getByText('4 seleccionados')).toBeVisible()

    // «Otra persona» mueve b1 entre que se cargó la hoja y se aprieta Mover.
    moveItemAsOwner(fx, fx.items.b1, fx.states.other)

    await page.getByLabel('Fase destino').selectOption({ label: fx.names.dest })
    await page.getByLabel('Nota del movimiento').fill('llegó el lote')
    await page.getByRole('button', { name: 'Mover', exact: true }).click()

    const result = page.getByRole('region', {
      name: 'Resultado del movimiento',
    })
    await expect(result).toContainText('Se movió 1 de 4 repuestos.')

    // Se movió: a1.
    await expect(result.locator('[data-outcome="moved"]')).toHaveCount(1)
    await expect(result.locator('[data-outcome="moved"]')).toContainText(
      'Faro delantero',
    )
    // No se movieron: tres, cada uno con SU motivo.
    const failed = result.locator('[data-outcome="failed"]')
    await expect(failed).toHaveCount(3)
    await expect(failed.filter({ hasText: 'Parachoques' })).toContainText(
      'Faltan datos obligatorios',
    )
    await expect(failed.filter({ hasText: 'Espejo' })).toContainText(
      'Transición no permitida',
    )
    // El conflicto: «alguien lo movió, recarga» — no un error de la persona.
    await expect(failed.filter({ hasText: 'Capó' })).toContainText(
      'Alguien lo movió antes',
    )
    await expect(
      result.getByRole('button', { name: 'Recargar la hoja' }),
    ).toBeVisible()

    // La base: a1 en el destino con su nota; el resto donde estaba (b1, donde lo
    // dejó la otra persona).
    expect(partItemStateName(fx.items.a1)).toBe(fx.names.dest)
    expect(partItemStateName(fx.items.a2)).toBe(fx.names.init)
    expect(partItemStateName(fx.items.a3)).toBe(fx.names.other)
    expect(partItemStateName(fx.items.b1)).toBe(fx.names.other)

    // Tras refrescar, a1 ya se ve en su fase nueva y salió de la selección; los
    // que fallaron siguen seleccionados para reintentar.
    await expect(row(page, 'Faro delantero')).toContainText(fx.names.dest)
    await expect(page.getByText('3 seleccionados')).toBeVisible()
  })

  test('a 390 px la hoja se desplaza dentro de su contenedor, nunca la página', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/repuestos')
    await expect(group(page, fx.labels.external)).toBeVisible()

    const widths = await page.evaluate(() => {
      const scroller = document.querySelector(
        '[aria-label="Hoja de repuestos"] > div',
      ) as HTMLElement | null
      return {
        pageScroll: document.documentElement.scrollWidth,
        pageClient: document.documentElement.clientWidth,
        sheetScroll: scroller?.scrollWidth ?? 0,
        sheetClient: scroller?.clientWidth ?? 0,
      }
    })
    expect(widths.pageScroll).toBeLessThanOrEqual(widths.pageClient)
    // La hoja sí es más ancha que su contenedor: ahí es donde se desplaza.
    expect(widths.sheetScroll).toBeGreaterThan(widths.sheetClient)
  })

  test('alta de proyecto: externo con cliente propio y del inventario', async ({
    page,
  }) => {
    await page.goto('/repuestos')
    await page.getByRole('button', { name: 'Nuevo proyecto' }).click()
    // El formulario del modal: el panel de filtros también tiene un «VIN».
    const modal = page.locator('form')
    // Sin nombre de cliente ni etiqueta, no se puede crear.
    await page.getByRole('radio', { name: 'Vehículo externo' }).click()
    const submit = page.getByRole('button', { name: 'Crear proyecto' })
    await expect(submit).toBeDisabled()

    await modal
      .getByLabel('Etiqueta del vehículo')
      .fill('E2E B4a Toyota Hilux 2019')
    await modal.getByLabel('VIN', { exact: true }).fill('E2EB4AEXTERNO0001')
    await modal.getByLabel('Nombre del cliente').fill('E2E B4a Cliente Externo')
    await modal.getByLabel('Teléfono del cliente').fill('+591 711 22233')
    await expect(submit).toBeEnabled()
    await submit.click()
    await expect(modal.first()).toBeHidden()
    await expect(group(page, 'E2E B4a Toyota Hilux 2019')).toContainText(
      'E2E B4a Cliente Externo',
    )
    // Sin repuestos todavía: el bloque se dibuja igual.
    await expect(group(page, 'E2E B4a Toyota Hilux 2019')).toContainText(
      'Sin repuestos todavía',
    )
    expect(partProjectByClient('E2E B4a Cliente Externo')).toMatchObject({
      vehicleId: null,
      label: 'E2E B4a Toyota Hilux 2019',
      vin: 'E2EB4AEXTERNO0001',
      phone: '+591 711 22233',
    })

    // Del inventario con un vehículo que YA tiene proyecto (el vinculado de la
    // fixture): mensaje legible, nada se crea.
    await page.getByRole('button', { name: 'Nuevo proyecto' }).click()
    await pickInventoryVehicle(page, fx.vehicleNames.live)
    await modal
      .getByLabel('Nombre del cliente')
      .fill('E2E B4a Cliente Duplicado')
    await modal.getByRole('button', { name: 'Crear proyecto' }).click()
    await expect(modal.getByRole('alert')).toContainText(
      'Ese vehículo ya tiene un proyecto de repuestos',
    )
    expect(partProjectCount('E2E B4a Cliente Duplicado')).toBe(0)

    // Con un vehículo libre: se vincula y se copia su foto (nombre · lote, VIN).
    await modal.getByRole('button', { name: /E2E B4a Vehículo vivo/ }).click()
    await page.getByPlaceholder(/Buscar vehículo/).fill(fx.vehicleNames.free)
    await page
      .getByRole('button', { name: new RegExp(fx.vehicleNames.free) })
      .first()
      .click()
    await modal.getByRole('button', { name: 'Crear proyecto' }).click()
    await expect(modal.first()).toBeHidden()
    await expect(group(page, fx.vehicleNames.free)).toContainText(
      'E2E B4a Cliente Duplicado',
    )
    expect(partProjectByClient('E2E B4a Cliente Duplicado')).toMatchObject({
      vehicleId: fx.vehicles.free,
      label: `${fx.vehicleNames.free} · ${fx.lots.free}`,
      vin: fx.vins.free,
    })
  })
})

test.describe('permisos y perspectiva', () => {
  test.beforeEach(() => {
    fx = createPedidosFixture()
  })
  test.afterEach(() => {
    if (fx) {
      cleanupPedidosFixture(fx)
    }
  })

  test('sin parts.project.write no hay botón de alta; sin parts.item.advance no hay selección', async ({
    browser,
  }) => {
    const readOnly = createPartsKeysRoleFixture(
      'asesor1@importadora.bo',
      ['parts.project.read'],
      'lector',
    )
    try {
      const context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      })
      const page = await context.newPage()
      await loginAs(page, readOnly.advisorEmail)
      await page.goto('/repuestos')
      await expect(group(page, fx.labels.external)).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Nuevo proyecto' }),
      ).toHaveCount(0)
      await expect(sheetCheckboxes(page)).toHaveCount(0)
      await expect(page.getByLabel('Fase destino')).toHaveCount(0)
      await context.close()
    } finally {
      cleanupPartsKeysRoleFixture(readOnly)
    }

    // Con write pero sin advance: botón sí, selección no.
    const writer = createPartsKeysRoleFixture(
      'asesor2@importadora.bo',
      ['parts.project.read', 'parts.project.write'],
      'escritor',
    )
    try {
      const context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      })
      const page = await context.newPage()
      await loginAs(page, writer.advisorEmail)
      await page.goto('/repuestos')
      await expect(
        page.getByRole('button', { name: 'Nuevo proyecto' }),
      ).toBeVisible()
      await expect(sheetCheckboxes(page)).toHaveCount(0)
      await context.close()
    } finally {
      cleanupPartsKeysRoleFixture(writer)
    }
  })

  test('el selector de leads sólo ofrece los que la persona ve, y la base rechaza vincular uno que no ve sin confirmar si existe', async ({
    browser,
  }) => {
    const role = createPartsKeysRoleFixture(
      'asesor3@importadora.bo',
      ['parts.project.read', 'parts.project.write', 'parts.item.advance'],
      'completo',
    )
    const own = createLeadFor(
      role.advisorId,
      'E2E B4a lead propio',
      '+59170099001',
    )
    const foreign = createLeadFor(
      fx.ownerId,
      'E2E B4a lead ajeno',
      '+59170099002',
    )
    try {
      const context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      })
      const page = await context.newPage()
      await loginAs(page, role.advisorEmail)
      await page.goto('/repuestos')

      // Con las tres claves: botón y selección.
      await expect(
        page.getByRole('button', { name: 'Nuevo proyecto' }),
      ).toBeVisible()
      await expect(sheetCheckboxes(page).first()).toBeVisible()

      await page.getByRole('button', { name: 'Nuevo proyecto' }).click()
      await page.getByRole('button', { name: 'Elegir lead…' }).click()
      await page.getByPlaceholder('Buscar lead…').fill('E2E B4a lead')
      await expect(
        page.getByRole('button', { name: 'E2E B4a lead propio' }),
      ).toBeVisible()
      // El del owner no se ofrece: la persona no lo ve.
      await expect(
        page.getByRole('button', { name: 'E2E B4a lead ajeno' }),
      ).toHaveCount(0)
      await context.close()

      // La base: vincular el ajeno (existe, no lo ve) y uno que no existe dan lo
      // mismo —mismo SQLSTATE y mismo mensaje—, y el propio entra.
      const invisible = tryLinkLead(role.advisorId, foreign)
      const missing = tryLinkLead(
        role.advisorId,
        '00000000-0000-0000-0000-00000000dead',
      )
      expect(invisible).not.toBeNull()
      expect(invisible).toEqual(missing)
      expect(invisible?.code).toBe('42501')
      expect(invisible?.message).toBe(
        'No podés vincular ese lead: no existe o no tenés acceso a él.',
      )
      expect(tryLinkLead(role.advisorId, own)).toBeNull()
    } finally {
      cleanupPartsKeysRoleFixture(role)
    }
  })

  test('la perspectiva simulada de asesor no ve el ítem de nav ni la sección', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.goto('/dashboard')
    await expect(
      page.getByRole('link', { name: 'Repuestos', exact: true }),
    ).toBeVisible()

    await context.addCookies([
      { name: 'perspective', value: 'advisor', url: baseURL as string },
    ])
    await page.goto('/dashboard')
    await expect(
      page.getByRole('link', { name: 'Repuestos', exact: true }),
    ).toHaveCount(0)
    const res = await page.goto('/repuestos')
    expect(res?.status()).toBe(404)
  })
})

test.describe('/configuracion/flujos: cuántos repuestos hay en cada fase', () => {
  test.beforeEach(() => {
    fx = createPedidosFixture()
  })
  test.afterEach(() => {
    if (fx) {
      cleanupPedidosFixture(fx)
    }
  })

  /** Abre una fase de la lista y devuelve lo que dice el inspector. */
  async function openPhase(page: Page, name: string) {
    await page.goto('/configuracion/flujos?flujo=repuestos')
    await page
      .getByRole('button', { name: new RegExp(name) })
      .first()
      .click()
  }

  test('el dueño ve cuántos repuestos hay en cada fase', async ({ page }) => {
    // La fixture: 4 en la inicial (a1, a2, b1, c1), 1 en «otro» (a3), 0 en el destino.
    await openPhase(page, fx.names.init)
    await expect(
      page.locator('strong', { hasText: '4 repuestos están acá ahora.' }),
    ).toBeVisible()
    await openPhase(page, fx.names.other)
    await expect(
      page.locator('strong', { hasText: '1 repuesto está acá ahora.' }),
    ).toBeVisible()
    await openPhase(page, fx.names.dest)
    await expect(
      page.getByText('No hay ningún repuesto acá ahora.'),
    ).toBeVisible()
  })

  test('quien sólo tiene flows.parts.write (no lee repuestos) ve la cuenta real, no ceros', async ({
    browser,
  }) => {
    const role = createPartsKeysRoleFixture(
      'asesor2@importadora.bo',
      ['flows.parts.write'],
      'flujos',
    )
    try {
      const context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      })
      const page = await context.newPage()
      await loginAs(page, role.advisorEmail)
      // No lee la hoja: la sección de repuestos le da 404…
      const res = await page.goto('/repuestos')
      expect(res?.status()).toBe(404)
      // …pero la pestaña de flujos le dice cuántos repuestos hay.
      await openPhase(page, fx.names.init)
      await expect(
        page.locator('strong', { hasText: '4 repuestos están acá ahora.' }),
      ).toBeVisible()
      await context.close()
    } finally {
      cleanupPartsKeysRoleFixture(role)
    }
  })
})

test.afterAll(() => cleanupPedidosByPrefix())

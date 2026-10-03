import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  addNoteAs,
  addSecondInitialState,
  adminUserId,
  createLeadFor,
  deletePartItemBehindTheApp,
  deleteLeadsByPrefix,
  moveItemAsOwner,
  setProjectLead,
  cleanupPartsKeysRoleFixture,
  cleanupProyectoByPrefix,
  createPartsKeysRoleFixture,
  createProyectoFixture,
  partItemExists,
  partItemHistoryCount,
  partItemsOfProject,
  partNotes,
  partProjectClosedAt,
  partProjectPhoto,
  renameVehicle,
  tryDeleteNoteAs,
  type ProyectoFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B4b (`docs/repuestos-y-flujos.md` §10.2, §12):
 * `/repuestos/proyectos/[id]`, el detalle del vehículo-proyecto, con la hoja
 * editable, el drawer de un repuesto (`?item=`) y su línea de tiempo.
 *
 * Una fixture por test (cuatro fases propias —una con un requisito de dato—, un
 * proyecto con tres repuestos, uno vacío, uno vinculado a un vehículo vivo y uno
 * con el vehículo en la papelera): nada del seed se toca y cada test empieza igual.
 */

let fx: ProyectoFixture

test.beforeEach(() => {
  fx = createProyectoFixture()
})
test.afterEach(() => {
  cleanupProyectoByPrefix()
})
test.afterAll(() => cleanupProyectoByPrefix())

function sheet(page: Page) {
  return page.getByRole('region', { name: 'Repuestos del proyecto' })
}

function row(page: Page, text: string) {
  return sheet(page).locator('tr[data-item-row]', { hasText: text })
}

/** El botón de una celda (la celda está en vista, no editando). */
function cellButton(r: Locator, field: string) {
  return r.locator(`[data-field="${field}"]`).getByRole('button')
}

/** El aviso de un movimiento rechazado (hay otro `alert`: el anunciador de rutas de Next). */
function moveAlert(page: Page) {
  return page.getByRole('alert').filter({ hasText: 'No se pudo mover' })
}

function status(page: Page) {
  return page.getByRole('region', { name: 'Estado del proyecto' })
}

/** El `psql` de la fixture no sabe de URLs: el id del proyecto va en la ruta. */
function projectUrl(id: string, query = '') {
  return `/repuestos/proyectos/${id}${query}`
}

/** Espera a que lo que se guardó llegue a la base (la action es asíncrona). */
async function expectItems(
  projectId: string,
  check: (items: ReturnType<typeof partItemsOfProject>) => void,
) {
  await expect
    .poll(
      () => {
        try {
          check(partItemsOfProject(projectId))
          return true
        } catch {
          return false
        }
      },
      { timeout: 10_000 },
    )
    .toBe(true)
}

test.describe('la cabecera y el estado derivado', () => {
  test('el proyecto externo: etiqueta, VIN, cliente y estado por fase', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      fx.labels.main,
    )
    await expect(page.getByText('E2EB4BVIN00000001')).toBeVisible()
    await expect(page.getByText('Vehículo externo')).toBeVisible()
    await expect(page.getByTestId('client-name')).toHaveText(fx.clients.main)
    await expect(page.getByText('+591 700 11111')).toBeVisible()

    // Dos en la inicial, uno en la final: la más atrasada es la inicial.
    await expect(
      status(page).locator(`[data-phase-count="${fx.names.init}"]`),
    ).toContainText('2')
    await expect(
      status(page).locator(`[data-phase-count="${fx.names.final}"]`),
    ).toContainText('1')
    await expect(status(page)).toContainText(
      `Fase más atrasada: ${fx.names.init}`,
    )
    await expect(status(page).getByText('Completo')).toHaveCount(0)
    await expect(status(page).getByText('Cerrado')).toHaveCount(0)

    // Ninguna mención a embarques ni declaraciones.
    await expect(page.getByText(/embarque|declaraci/i)).toHaveCount(0)
  })

  test('el vinculado muestra el vehículo vivo; «Completo» cuando todos están en una fase final', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.linked))
    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toContainText(fx.vehicleNames.live)
    await expect(h1).not.toContainText('Vehículo no disponible')
    await expect(page.getByText(`Lote ${fx.lots.live}`)).toBeVisible()
    await expect(page.getByText('E2EB4BVIN00000002')).toBeVisible()
    await expect(
      page.getByRole('link', { name: /Ver el vehículo/ }),
    ).toHaveAttribute('href', `/vehiculos/usa/${fx.vehicles.live}`)
    // La foto copiada dice otra cosa (se avisa) y el único repuesto está en una
    // fase final: el proyecto está completo.
    await expect(
      page.getByText(/ya no coinciden con los del vehículo/),
    ).toBeVisible()
    await expect(status(page).getByText('Completo')).toBeVisible()
    await expect(status(page)).not.toContainText('Fase más atrasada')
  })

  test('«Actualizar datos del vehículo» refresca la foto copiada', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.linked))
    expect(partProjectPhoto(fx.projects.linked).label).toBe(fx.labels.linked)

    await page
      .getByRole('button', { name: 'Actualizar datos del vehículo' })
      .click()
    await expect(
      page.getByText('Datos del vehículo actualizados.'),
    ).toBeVisible()
    await expect
      .poll(() => partProjectPhoto(fx.projects.linked))
      .toEqual({
        label: `${fx.vehicleNames.live} · ${fx.lots.live}`,
        vin: 'E2EB4BVIN00000002',
      })
    // Ya coincide: el aviso desaparece.
    await expect(
      page.getByText(/ya no coinciden con los del vehículo/),
    ).toHaveCount(0)

    // Si el vehículo cambia otra vez, la foto vuelve a quedar vieja.
    renameVehicle(fx.vehicles.live, `${fx.vehicleNames.live} renombrado`)
    await page.reload()
    await expect(
      page.getByText(/ya no coinciden con los del vehículo/),
    ).toBeVisible()
  })

  test('el vehículo en la papelera: la foto, «no disponible» y sin nada que actualizar', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.trashed))
    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toContainText(fx.labels.trashed)
    await expect(h1).toContainText('Vehículo no disponible')
    await expect(page.getByText('E2EB4BVIN00000003')).toBeVisible()
    await expect(
      page.getByRole('link', { name: /Ver el vehículo/ }),
    ).toHaveCount(0)
    // No hay de dónde copiar: la acción está, deshabilitada y dice por qué.
    const refresh = page.getByRole('button', {
      name: 'Actualizar datos del vehículo',
    })
    await expect(refresh).toBeDisabled()
    await expect(refresh).toHaveAttribute('title', /papelera/)
    // El proyecto sigue trabajándose: sus repuestos se ven.
    await expect(row(page, 'Puerta')).toBeVisible()
  })

  test('cerrar y reabrir el proyecto', async ({ page }) => {
    await page.goto(projectUrl(fx.projects.main))
    await page.getByRole('button', { name: 'Cerrar proyecto' }).click()
    // Cerrar archiva: pide confirmación.
    await page.getByRole('button', { name: 'Sí, cerrar' }).click()
    await expect(status(page).getByText('Cerrado')).toBeVisible()
    expect(partProjectClosedAt(fx.projects.main)).not.toBeNull()

    // En la hoja de pedidos se oculta por defecto (B5) y vuelve, con su marca,
    // con «Incluir cerrados» (`?cerrados=1`).
    const cliente = encodeURIComponent(fx.clients.main)
    await page.goto(`/repuestos?cliente=${cliente}`)
    await expect(
      page.locator('th[scope="colgroup"]', { hasText: fx.labels.main }),
    ).toHaveCount(0)
    await page.goto(`/repuestos?cliente=${cliente}&cerrados=1`)
    await expect(
      page.locator('th[scope="colgroup"]', { hasText: fx.labels.main }),
    ).toContainText('Cerrado')

    await page.goto(projectUrl(fx.projects.main))
    await page.getByRole('button', { name: 'Reabrir proyecto' }).click()
    await expect(status(page).getByText('Cerrado')).toHaveCount(0)
    await expect.poll(() => partProjectClosedAt(fx.projects.main)).toBeNull()
  })
})

test.describe('la hoja editable', () => {
  test('las columnas del Excel, en su orden', async ({ page }) => {
    await page.goto(projectUrl(fx.projects.main))
    const headers = await sheet(page)
      .locator('thead th[scope="col"]')
      .allInnerTexts()
    // La primera es la del botón de abrir (sólo para lectores de pantalla).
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
  })

  test('cargar un proyecto con tres repuestos solo con el teclado', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.empty))
    const add = page.getByLabel('Agregar un repuesto')
    await add.focus()

    // Tres repuestos: escribir y Enter. El foco se queda para el siguiente.
    for (const description of [
      'E2E B4b Teclado uno',
      'E2E B4b Teclado dos',
      'E2E B4b Teclado tres',
    ]) {
      await page.keyboard.type(description)
      await page.keyboard.press('Enter')
      await expect(row(page, description)).toBeVisible()
      await expect(add).toBeFocused()
      await expect(add).toHaveValue('')
    }
    await expectItems(fx.projects.empty, (items) =>
      expect(items.map((i) => i.description)).toEqual([
        'E2E B4b Teclado uno',
        'E2E B4b Teclado dos',
        'E2E B4b Teclado tres',
      ]),
    )
    // Entraron en la fase inicial.
    for (const item of partItemsOfProject(fx.projects.empty)) {
      expect(item.stateName).toBe(fx.names.init)
    }

    // ↑ desde la fila de agregar sube al último repuesto; otra vez ↑↑ al primero.
    await page.keyboard.press('ArrowUp')
    await expect(
      cellButton(row(page, 'Teclado tres'), 'description'),
    ).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await expect(
      cellButton(row(page, 'Teclado uno'), 'description'),
    ).toBeFocused()

    // Tab → Precio. Teclear una cifra abre la celda; Enter la guarda y baja.
    await page.keyboard.press('Tab')
    await expect(cellButton(row(page, 'Teclado uno'), 'price')).toBeFocused()
    await page.keyboard.type('25.5')
    await page.keyboard.press('Enter')
    await expect(cellButton(row(page, 'Teclado dos'), 'price')).toBeFocused()
    await page.keyboard.type('30')
    await page.keyboard.press('Enter')
    await page.keyboard.type('41.256')
    await page.keyboard.press('Enter')
    // Pasada la última fila, el foco llega a la fila de agregar.
    await expect(add).toBeFocused()

    // Tracking del primero: Tab, Tab, Tab (Repuesto → Precio → Moneda → Tracking; la
    // moneda de cada monto es su propia celda desde B7), texto y Tab.
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(cellButton(row(page, 'Teclado uno'), 'tracking')).toBeFocused()
    await page.keyboard.type('TRK-TECLADO')
    await page.keyboard.press('Tab')
    // Tab pasó a la celda de al lado: la Fase (que no se edita como texto).
    await expect(
      row(page, 'Teclado uno')
        .locator('[data-field="state"]')
        .getByRole('button'),
    ).toBeFocused()

    await expectItems(fx.projects.empty, (items) => {
      expect(items.map((i) => i.price)).toEqual(['25.50', '30.00', '41.26'])
      expect(items[0]?.tracking).toBe('TRK-TECLADO')
    })
  })

  test('Esc cancela la celda; una fecha mal escrita avisa y no guarda; dd/mm/aaaa guarda', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    const faro = row(page, 'Faro delantero')

    // Esc: lo tecleado se descarta.
    await cellButton(faro, 'tracking').click()
    await page.keyboard.type('ZZZ-NO')
    await page.keyboard.press('Escape')
    await expect(cellButton(faro, 'tracking')).toHaveText('TRK-B4B-1')
    await expect(cellButton(faro, 'tracking')).toBeFocused()
    expect(partItemsOfProject(fx.projects.main)[0]?.tracking).toBe('TRK-B4B-1')

    // Una fecha que no existe: aviso y nada guardado.
    await cellButton(faro, 'eta').click()
    await page.keyboard.type('31/02/2026')
    await page.keyboard.press('Enter')
    await expect(page.getByText(/Llegada estimada.*dd\/mm\/aaaa/)).toBeVisible()
    await expect(cellButton(faro, 'eta')).toHaveText('—')
    expect(partItemsOfProject(fx.projects.main)[0]?.eta).toBeNull()

    // Bien escrita: se guarda y se ve en el formato de la hoja.
    await cellButton(faro, 'eta').click()
    await page.keyboard.type('05/10/2026')
    await page.keyboard.press('Enter')
    await expectItems(fx.projects.main, (items) =>
      expect(items[0]?.eta).toBe('2026-10-05'),
    )
    await expect(cellButton(faro, 'eta')).toContainText('05')
    await expect(cellButton(faro, 'eta')).toContainText('2026')
  })

  test('salir de la celda guarda; los selectores salen de los catálogos y de los contactos', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    const faro = row(page, 'Faro delantero')

    // Vía de transporte (catálogo propio) con el teclado: Enter abre, se elige, Tab guarda.
    await cellButton(faro, 'mode').focus()
    await page.keyboard.press('Enter')
    await page
      .getByRole('combobox', { name: 'Vía de transporte' })
      .selectOption({ label: fx.catalog.modeName })
    await page.keyboard.press('Tab')
    // Proveedor (empresa por propósito): un clic, se elige, y se sale con un clic afuera.
    await cellButton(faro, 'supplier').click()
    await page
      .getByRole('combobox', { name: 'Proveedor' })
      .selectOption({ label: fx.catalog.companyName })
    await page.getByRole('heading', { level: 1 }).click()

    await expectItems(fx.projects.main, (items) => {
      expect(items[0]?.mode).toBe(fx.catalog.modeName)
      expect(items[0]?.supplier).toBe(fx.catalog.companyName)
    })
    await expect(cellButton(faro, 'mode')).toHaveText(fx.catalog.modeName)
    await expect(cellButton(faro, 'supplier')).toHaveText(
      fx.catalog.companyName,
    )
  })

  test('un repuesto en una fase final sigue editable en sus datos', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    const espejo = row(page, 'Espejo')
    await expect(espejo).toContainText(fx.names.final)
    await cellButton(espejo, 'tracking').click()
    await page.keyboard.type('TRK-CORREGIDO')
    await page.keyboard.press('Enter')
    await expectItems(fx.projects.main, (items) =>
      expect(
        items.find((i) => i.description.includes('Espejo'))?.tracking,
      ).toBe('TRK-CORREGIDO'),
    )
    // Y la fase final no ofrece movimientos (no hay transiciones desde ahí).
    await expect(
      espejo.locator('[data-field="state"]').getByRole('button'),
    ).toHaveCount(0)
  })

  test('dos personas editan la misma celda: gana la última, y quien perdió lo ve al recargar', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext({
      storageState: 'e2e/.auth/owner.json',
    })
    const ctxB = await browser.newContext({
      storageState: 'e2e/.auth/owner.json',
    })
    try {
      const a = await ctxA.newPage()
      const b = await ctxB.newPage()
      await a.goto(projectUrl(fx.projects.main))
      await b.goto(projectUrl(fx.projects.main))

      // A guarda primero.
      await cellButton(row(a, 'Faro delantero'), 'tracking').click()
      await a.keyboard.press('Control+a')
      await a.keyboard.type('TRK-DE-A')
      await a.keyboard.press('Enter')
      await expectItems(fx.projects.main, (items) =>
        expect(items[0]?.tracking).toBe('TRK-DE-A'),
      )

      // B, con la hoja vieja (todavía dice TRK-B4B-1), guarda después: gana B.
      await expect(cellButton(row(b, 'Faro delantero'), 'tracking')).toHaveText(
        'TRK-B4B-1',
      )
      await cellButton(row(b, 'Faro delantero'), 'tracking').click()
      await b.keyboard.press('Control+a')
      await b.keyboard.type('TRK-DE-B')
      await b.keyboard.press('Enter')
      await expectItems(fx.projects.main, (items) =>
        expect(items[0]?.tracking).toBe('TRK-DE-B'),
      )

      // A todavía ve lo suyo; al recargar se entera de lo que quedó.
      await expect(cellButton(row(a, 'Faro delantero'), 'tracking')).toHaveText(
        'TRK-DE-A',
      )
      await a.reload()
      await expect(cellButton(row(a, 'Faro delantero'), 'tracking')).toHaveText(
        'TRK-DE-B',
      )
    } finally {
      await ctxA.close()
      await ctxB.close()
    }
  })

  test('si guardar falla, avisa y la celda vuelve a lo que había; un valor inválido tampoco se guarda', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    const espejo = row(page, 'Espejo')
    const faro = row(page, 'Faro delantero')

    // Una cantidad que no es un entero ≥ 1 se rechaza antes de guardar.
    await row(page, 'Faro delantero')
      .getByRole('button', { name: /^Abrir / })
      .click()
    const drawer = page.getByRole('dialog')
    await drawer
      .getByRole('group', { name: 'Cantidad' })
      .getByRole('button')
      .click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('0')
    await page.keyboard.press('Enter')
    await expect(
      page.getByText(/Cantidad: tiene que ser un entero/),
    ).toBeVisible()
    expect(partItemsOfProject(fx.projects.main)[0]?.quantity).toBe(1)
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    // Abrir y cerrar el drawer son navegaciones (`?item=`, nuqs con `shallow: false`): el
    // servidor vuelve a renderizar la página y el router las encola una detrás de la otra.
    // Si la última sigue en vuelo cuando «otra persona» borra el repuesto, su lectura ya
    // no lo trae y la fila se va sola (con razón) antes de que se vea qué hizo la celda.
    // Se espera a que terminen. Era una carrera que la página ganaba por poco: la sección
    // «Compras y pagos» de B7 (sólo con parts.cost.read, o sea el dueño que corre este
    // test) alarga ese renderizado unos 50 ms y la dejó a la vista (medido: 10 de 10 verde
    // sin B7; 6-9 de 20 rojo con B7; 20 de 20 verde con B7 y esta espera).
    await page.waitForLoadState('networkidle')

    // Otra persona borra el repuesto mientras se edita su fila: la action falla,
    // avisa, y la celda vuelve a lo que decía (el valor optimista se retira).
    deletePartItemBehindTheApp(fx.items.espejo)
    await cellButton(espejo, 'tracking').click()
    await page.keyboard.type('TRK-FANTASMA')
    await page.keyboard.press('Enter')
    await expect(
      page.getByText(/ya no existe o no tenés permiso para editarlo/),
    ).toBeVisible()
    await expect(cellButton(espejo, 'tracking')).toHaveText('—')
    // La hoja de al lado no se rompió.
    await expect(cellButton(faro, 'tracking')).toHaveText('TRK-B4B-1')
  })

  test('con más de una fase inicial, el alta pide elegir cuál', async ({
    page,
  }) => {
    const second = addSecondInitialState(fx)
    await page.goto(projectUrl(fx.projects.empty))
    await page.getByLabel('Agregar un repuesto').fill('E2E B4b Con elección')
    await page.getByRole('button', { name: 'Agregar', exact: true }).click()
    await expect(page.getByText('Elegí la fase en la que entra')).toBeVisible()
    expect(partItemsOfProject(fx.projects.empty)).toHaveLength(0)

    await page
      .getByLabel('Fase en la que entra')
      .selectOption({ label: second })
    await page.getByRole('button', { name: 'Agregar', exact: true }).click()
    await expect(row(page, 'Con elección')).toBeVisible()
    await expectItems(fx.projects.empty, (items) =>
      expect(items[0]?.stateName).toBe(second),
    )
  })
})

test.describe('mover de fase', () => {
  test('desde la hoja: la fase pide algo que falta, se ve el motivo, se completa y se mueve', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    const parachoques = row(page, 'Parachoques')

    // La fase no se cambia editando una celda: ofrece los destinos con transición.
    await cellButton(parachoques, 'state').click()
    const select = page.getByRole('combobox', { name: 'Mover a la fase' })
    await expect(select.locator('option')).toHaveText([
      `${fx.names.init} (actual)`,
      fx.names.dest,
      fx.names.other,
      fx.names.final,
    ])
    await select.selectOption({ label: fx.names.dest })
    await page.keyboard.press('Enter')

    // El destino pide el tracking y el repuesto no lo tiene: el motivo queda a la vista.
    const alert = moveAlert(page)
    await expect(alert).toContainText('No se pudo mover')
    await expect(alert).toContainText('Parachoques')
    await expect(alert).toContainText('Faltan datos obligatorios')
    expect(partItemsOfProject(fx.projects.main)[1]?.stateName).toBe(
      fx.names.init,
    )
    expect(partItemHistoryCount(fx.items.parachoques)).toBe(0)

    // Se carga el tracking y se vuelve a intentar: ahora entra.
    await cellButton(parachoques, 'tracking').click()
    await page.keyboard.type('TRK-NUEVO')
    await page.keyboard.press('Enter')
    await cellButton(parachoques, 'state').click()
    await page
      .getByRole('combobox', { name: 'Mover a la fase' })
      .selectOption({ label: fx.names.dest })
    await page.keyboard.press('Enter')
    await expect(parachoques).toContainText(fx.names.dest)
    await expectItems(fx.projects.main, (items) =>
      expect(items[1]?.stateName).toBe(fx.names.dest),
    )
    expect(partItemHistoryCount(fx.items.parachoques)).toBe(1)
    // El estado derivado lo refleja.
    await expect(
      status(page).locator(`[data-phase-count="${fx.names.dest}"]`),
    ).toContainText('1')
  })

  test('desde el drawer: con nota, y el motivo si falta un requisito; la nota queda en la línea de tiempo', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    await row(page, 'Parachoques')
      .getByRole('button', { name: /^Abrir / })
      .click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await expect(page).toHaveURL(/[?&]item=/)
    // Esperar a que la línea de tiempo llegue del servidor: es la señal de que la
    // navegación a `?item=` terminó. Un `router.refresh()` que sale antes (la
    // celda y el movimiento de abajo lo hacen) refresca la URL vieja, sin el
    // `?item=`, y el drawer se queda en «Cargando la línea de tiempo…».
    await expect(
      drawer
        .getByRole('list', { name: 'Línea de tiempo' })
        .locator('[data-timeline-kind="created"]'),
    ).toContainText('Repuesto cargado')

    await drawer.getByLabel('Mover a').selectOption({ label: fx.names.dest })
    await drawer.getByLabel('Nota del movimiento').fill('salió el vuelo')
    await drawer.getByRole('button', { name: 'Mover', exact: true }).click()
    await expect(drawer.getByRole('alert')).toContainText(
      'Faltan datos obligatorios',
    )
    expect(partItemHistoryCount(fx.items.parachoques)).toBe(0)

    // Se carga el tracking en el drawer (misma celda que en la hoja) y se mueve.
    await drawer
      .getByRole('group', { name: 'Tracking' })
      .getByRole('button')
      .click()
    await page.keyboard.type('TRK-DRAWER')
    await page.keyboard.press('Enter')
    await expectItems(fx.projects.main, (items) =>
      expect(items[1]?.tracking).toBe('TRK-DRAWER'),
    )
    await drawer.getByLabel('Mover a').selectOption({ label: fx.names.dest })
    await drawer.getByLabel('Nota del movimiento').fill('salió el vuelo')
    await drawer.getByRole('button', { name: 'Mover', exact: true }).click()

    const timeline = drawer.getByRole('list', { name: 'Línea de tiempo' })
    const move = timeline.locator('[data-timeline-kind="move"]')
    await expect(move).toHaveCount(1)
    await expect(move).toContainText(`${fx.names.init} → ${fx.names.dest}`)
    await expect(move).toContainText('salió el vuelo')
    // Y el alta del repuesto abre la línea de tiempo.
    await expect(
      timeline.locator('[data-timeline-kind="created"]'),
    ).toContainText('Repuesto cargado')
  })

  test('alguien lo movió antes: el conflicto se dice con su propio texto', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    const faro = row(page, 'Faro delantero')
    await cellButton(faro, 'state').click()
    const select = page.getByRole('combobox', { name: 'Mover a la fase' })
    await select.selectOption({ label: fx.names.dest })

    // «Otra persona» lo mueve entre que se cargó la hoja y se confirma.
    moveItemAsOwner(fx, fx.items.faro, fx.states.other)
    await page.keyboard.press('Enter')
    await expect(moveAlert(page)).toContainText('cambió')
    expect(partItemsOfProject(fx.projects.main)[0]?.stateName).toBe(
      fx.names.other,
    )
    expect(partItemHistoryCount(fx.items.faro)).toBe(1)
  })
})

test.describe('el drawer y la línea de tiempo', () => {
  test('una nota con fecha propia entra por fecha; sólo su autor la borra', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    await row(page, 'Faro delantero')
      .getByRole('button', { name: /^Abrir / })
      .click()
    const drawer = page.getByRole('dialog')
    await expect(drawer.getByLabel('Repuesto', { exact: true })).toBeVisible()

    // Todos los campos del repuesto están, también los que la hoja no muestra.
    for (const label of [
      'Repuesto',
      'Tipo de pieza',
      'Condición',
      'Cantidad',
      'Precio',
      'Transportista',
      'Naviera',
      'Puerto origen',
      'Puerto destino',
      'País origen',
      'Observaciones',
    ]) {
      await expect(drawer.getByRole('group', { name: label })).toBeVisible()
    }

    // Una nota con una fecha pasada (así se cargan los comentarios del Excel).
    await drawer.getByLabel('Nota', { exact: true }).fill('Llamé al proveedor')
    await drawer.getByLabel('Fecha de la nota').fill('2026-09-15')
    await drawer.getByRole('button', { name: 'Agregar nota' }).click()

    const timeline = drawer.getByRole('list', { name: 'Línea de tiempo' })
    const note = timeline.locator('[data-timeline-kind="note"]')
    await expect(note).toContainText('Llamé al proveedor')
    await expect(note).toContainText('15 sep 2026')
    expect(partNotes(fx.items.faro)).toEqual([
      ['Llamé al proveedor', '2026-09-15', false],
    ])

    // Sin fecha vale hoy.
    await drawer.getByLabel('Nota', { exact: true }).fill('Nota de hoy')
    await drawer.getByRole('button', { name: 'Agregar nota' }).click()
    await expect(timeline.locator('[data-timeline-kind="note"]')).toHaveCount(2)
    // Hoy va arriba de la del 15 de setiembre.
    await expect(
      timeline.locator('[data-timeline-kind="note"]').first(),
    ).toContainText('Nota de hoy')

    // Una fecha futura la rechaza el servidor.
    await drawer.getByLabel('Nota', { exact: true }).fill('Del futuro')
    await drawer.getByLabel('Fecha de la nota').fill('2999-01-01')
    await drawer.getByRole('button', { name: 'Agregar nota' }).click()
    await expect(page.getByText('no puede ser futura')).toBeVisible()
    expect(partNotes(fx.items.faro)).toHaveLength(2)

    // La nota de otra persona no tiene botón de borrar, y la base la protege.
    const noteOfSomeoneElse = addNoteAs(
      adminUserId(),
      fx.items.faro,
      'Nota ajena',
    )
    await page.reload()
    const ajena = timeline.locator('[data-timeline-kind="note"]', {
      hasText: 'Nota ajena',
    })
    await expect(ajena).toBeVisible()
    await expect(
      ajena.getByRole('button', { name: 'Borrar la nota' }),
    ).toHaveCount(0)
    expect(tryDeleteNoteAs(fx.ownerId, noteOfSomeoneElse)).toMatchObject({
      code: '42501',
      message: 'Una nota sólo la modifica o la borra quien la escribió.',
    })

    // La propia sí: borrado suave.
    const mine = timeline.locator('[data-timeline-kind="note"]', {
      hasText: 'Nota de hoy',
    })
    await mine.getByRole('button', { name: 'Borrar la nota' }).click()
    await page.getByRole('button', { name: 'Borrar', exact: true }).click()
    await expect(
      timeline.locator('[data-timeline-kind="note"]', {
        hasText: 'Nota de hoy',
      }),
    ).toHaveCount(0)
    const afterDelete = partNotes(fx.items.faro)
    expect(afterDelete.find(([b]) => b === 'Nota de hoy')?.[2]).toBe(true)
    expect(afterDelete.find(([b]) => b === 'Llamé al proveedor')?.[2]).toBe(
      false,
    )
  })

  test('borrar un repuesto: sólo si no dejó historial', async ({ page }) => {
    await page.goto(projectUrl(fx.projects.main))

    // El faro no tiene historial: se borra.
    await row(page, 'Faro delantero')
      .getByRole('button', { name: /^Abrir / })
      .click()
    const drawer = page.getByRole('dialog')
    await drawer.getByRole('button', { name: 'Borrar repuesto' }).click()
    await page.getByRole('button', { name: 'Borrar', exact: true }).click()
    await expect(page.getByText('Repuesto borrado.')).toBeVisible()
    await expect(row(page, 'Faro delantero')).toHaveCount(0)
    expect(partItemExists(fx.items.faro)).toBe(false)

    // Una nota ya es historial: el espejo no se borra.
    await row(page, 'Espejo')
      .getByRole('button', { name: /^Abrir / })
      .click()
    await drawer.getByLabel('Nota', { exact: true }).fill('Una nota')
    await drawer.getByRole('button', { name: 'Agregar nota' }).click()
    await expect(drawer.locator('[data-timeline-kind="note"]')).toContainText(
      'Una nota',
    )
    await drawer.getByRole('button', { name: 'Borrar repuesto' }).click()
    await page.getByRole('button', { name: 'Borrar', exact: true }).click()
    await expect(
      page.getByText(
        /ya tiene historial \(0 movimiento\(s\) de fase, 1 nota\(s\)\)/,
      ),
    ).toBeVisible()
    expect(partItemExists(fx.items.espejo)).toBe(true)
  })

  test('el drawer: Esc cierra la celda abierta, no el drawer', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main))
    await row(page, 'Faro delantero')
      .getByRole('button', { name: /^Abrir / })
      .click()
    const drawer = page.getByRole('dialog')
    await drawer
      .getByRole('group', { name: 'Tracking' })
      .getByRole('button')
      .click()
    await page.keyboard.type('NO-SE-GUARDA')
    await page.keyboard.press('Escape')
    await expect(drawer).toBeVisible()
    await expect(
      drawer.getByRole('group', { name: 'Tracking' }).getByRole('button'),
    ).toHaveText('TRK-B4B-1')
    // Lo mismo con una celda numérica (el núcleo de XCell): Esc la cancela y el
    // drawer sigue abierto, con la cantidad como estaba.
    const quantity = drawer
      .getByRole('group', { name: 'Cantidad' })
      .getByRole('button')
    await quantity.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('9')
    await page.keyboard.press('Escape')
    await expect(drawer).toBeVisible()
    await expect(quantity).toHaveText('1')
    expect(partItemsOfProject(fx.projects.main)[0]?.quantity).toBe(1)
    // Un segundo Esc, ya sin celda abierta, sí cierra el drawer.
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(page).not.toHaveURL(/[?&]item=/)
  })
})

test.describe('volver (returnTo)', () => {
  test('desde la ficha: vuelve a /repuestos con los filtros intactos', async ({
    page,
  }) => {
    const cliente = 'Alfa'
    await page.goto(`/repuestos?cliente=${cliente}`)
    const header = page.locator('th[scope="colgroup"]', {
      hasText: fx.labels.main,
    })
    await header.getByRole('link', { name: fx.labels.main }).click()
    await page.waitForURL(`**${projectUrl(fx.projects.main)}?**`)
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(
      `/repuestos?cliente=${cliente}`,
    )

    await page.getByRole('link', { name: /Volver/ }).click()
    await page.waitForURL('**/repuestos?cliente=Alfa')
    await expect(page.getByLabel('Cliente', { exact: true })).toHaveValue(
      cliente,
    )
    await expect(header).toBeVisible()
    // El filtro sigue aplicado: el proyecto de otro cliente no está.
    await expect(
      page.locator('th[scope="colgroup"]', { hasText: fx.labels.empty }),
    ).toHaveCount(0)

    // Sin returnTo, la ficha vuelve a /repuestos.
    await page.goto(projectUrl(fx.projects.main))
    await page
      .getByRole('link', { name: /Pedidos/ })
      .first()
      .click()
    await page.waitForURL('**/repuestos')
  })

  test('desde el drawer: si era la entrada, vuelve a la hoja con los filtros; si no, cierra y conserva el returnTo', async ({
    page,
  }) => {
    await page.goto('/repuestos?cliente=Alfa')
    // El repuesto de la hoja de pedidos abre su drawer en el detalle del proyecto.
    await page
      .locator('tr[data-item-row]', { hasText: 'Parachoques' })
      .getByRole('link', { name: /Parachoques/ })
      .click()
    await page.waitForURL(`**${projectUrl(fx.projects.main)}?**`)
    const url = new URL(page.url())
    expect(url.searchParams.get('item')).toBe(fx.items.parachoques)
    expect(url.searchParams.get('returnTo')).toBe('/repuestos?cliente=Alfa')

    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await drawer.getByRole('link', { name: /Volver/ }).click()
    await page.waitForURL('**/repuestos?cliente=Alfa')
    await expect(page.getByLabel('Cliente', { exact: true })).toHaveValue(
      'Alfa',
    )

    // Abierto desde dentro de la ficha (no era la entrada): no hay «Volver» en
    // el drawer, cerrarlo deja la ficha, y su returnTo sigue en la URL.
    await page.goto(
      projectUrl(fx.projects.main, '?returnTo=%2Frepuestos%3Fcliente%3DAlfa'),
    )
    await row(page, 'Faro delantero')
      .getByRole('button', { name: /^Abrir / })
      .click()
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('link', { name: /Volver/ })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(
      '/repuestos?cliente=Alfa',
    )
    expect(new URL(page.url()).searchParams.get('item')).toBeNull()
    await page.getByRole('link', { name: /Volver/ }).click()
    await page.waitForURL('**/repuestos?cliente=Alfa')
  })

  test('un returnTo que sale del sitio se ignora', async ({ page }) => {
    await page.goto(
      projectUrl(fx.projects.main, '?returnTo=https%3A%2F%2Fevil.example%2F'),
    )
    await expect(
      page.getByRole('link', { name: /Pedidos/ }).first(),
    ).toHaveAttribute('href', '/repuestos')
  })
})

test.describe('un teléfono (390 px)', () => {
  test('la tabla se desplaza dentro de su contenedor y el drawer ocupa la pantalla', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(projectUrl(fx.projects.main))
    await expect(row(page, 'Faro delantero')).toBeVisible()

    const widths = await page.evaluate(() => {
      const scroller = document.querySelector(
        '[aria-label="Repuestos del proyecto"] > div',
      ) as HTMLElement | null
      return {
        pageScroll: document.documentElement.scrollWidth,
        pageClient: document.documentElement.clientWidth,
        sheetScroll: scroller?.scrollWidth ?? 0,
        sheetClient: scroller?.clientWidth ?? 0,
      }
    })
    expect(widths.pageScroll).toBeLessThanOrEqual(widths.pageClient)
    expect(widths.sheetScroll).toBeGreaterThan(widths.sheetClient)

    await row(page, 'Faro delantero')
      .getByRole('button', { name: /^Abrir / })
      .click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    // Espera el fin de la animación de entrada.
    await expect
      .poll(async () => (await drawer.boundingBox())?.x ?? 999)
      .toBe(0)
    const box = await drawer.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(389)
    expect(box?.height).toBeGreaterThanOrEqual(843)
    // Sin scroll de lado dentro del drawer.
    const overflow = await drawer.evaluate((el) => {
      const body = el.querySelector('.overflow-y-auto') as HTMLElement
      return body.scrollWidth - body.clientWidth
    })
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test.describe('permisos', () => {
  async function asRole(
    browser: import('@playwright/test').Browser,
    email: string,
    keys: readonly string[],
    tag: string,
    body: (page: Page) => Promise<void>,
  ) {
    const role = createPartsKeysRoleFixture(email, keys, tag)
    try {
      const context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      })
      const page = await context.newPage()
      await loginAs(page, role.advisorEmail)
      await body(page)
      await context.close()
    } finally {
      cleanupPartsKeysRoleFixture(role)
    }
  }

  test('sin parts.project.write todo es de sólo lectura', async ({
    browser,
  }) => {
    await asRole(
      browser,
      'asesor1@importadora.bo',
      ['parts.project.read'],
      'lectorb',
      async (page) => {
        await page.goto(projectUrl(fx.projects.main))
        await expect(page.getByRole('heading', { level: 1 })).toContainText(
          fx.labels.main,
        )
        // Ni acciones del proyecto, ni fila de agregar, ni celdas que se abran.
        await expect(
          page.getByRole('button', { name: 'Cerrar proyecto' }),
        ).toHaveCount(0)
        await expect(
          page.getByRole('button', { name: 'Actualizar datos del vehículo' }),
        ).toHaveCount(0)
        await expect(page.getByLabel('Agregar un repuesto')).toHaveCount(0)
        await expect(page.locator('[data-cell] button')).toHaveCount(0)
        await expect(page.getByText('Sólo lectura')).toBeVisible()
        // Los valores se ven (como texto).
        await expect(row(page, 'Faro delantero')).toContainText('TRK-B4B-1')

        // El drawer abre, sin edición: ni nota, ni borrar, ni mover.
        await row(page, 'Faro delantero')
          .getByRole('button', { name: /^Abrir / })
          .click()
        const drawer = page.getByRole('dialog')
        await expect(drawer).toBeVisible()
        await expect(drawer.getByText('TRK-B4B-1')).toBeVisible()
        await expect(
          drawer.getByRole('button', { name: 'Tracking' }),
        ).toHaveCount(0)
        await expect(drawer.getByLabel('Nota', { exact: true })).toHaveCount(0)
        await expect(
          drawer.getByRole('button', { name: 'Borrar repuesto' }),
        ).toHaveCount(0)
        await expect(
          drawer.getByText('No tenés permiso para mover repuestos de fase.'),
        ).toBeVisible()
        await expect(drawer.getByRole('button', { name: 'Mover' })).toHaveCount(
          0,
        )
      },
    )
  })

  test('sin parts.item.advance se edita pero no se mueve; con ella se mueve sin poder editar', async ({
    browser,
  }) => {
    await asRole(
      browser,
      'asesor2@importadora.bo',
      ['parts.project.read', 'parts.project.write'],
      'escritorb',
      async (page) => {
        await page.goto(projectUrl(fx.projects.main))
        const faro = row(page, 'Faro delantero')
        // Edita…
        await cellButton(faro, 'tracking').click()
        await page.keyboard.press('Control+a')
        await page.keyboard.type('TRK-ASESOR')
        await page.keyboard.press('Enter')
        await expectItems(fx.projects.main, (items) =>
          expect(items[0]?.tracking).toBe('TRK-ASESOR'),
        )
        // …pero la fase es sólo texto y el drawer no ofrece mover.
        await expect(
          faro.locator('[data-field="state"]').getByRole('button'),
        ).toHaveCount(0)
        await faro.getByRole('button', { name: /^Abrir / }).click()
        const drawer = page.getByRole('dialog')
        await expect(
          drawer.getByText('No tenés permiso para mover repuestos de fase.'),
        ).toBeVisible()
      },
    )

    await asRole(
      browser,
      'asesor3@importadora.bo',
      ['parts.project.read', 'parts.item.advance'],
      'avanzab',
      async (page) => {
        await page.goto(projectUrl(fx.projects.main))
        const faro = row(page, 'Faro delantero')
        // No edita…
        await expect(page.locator('[data-field="tracking"]')).toHaveCount(0)
        await expect(page.getByLabel('Agregar un repuesto')).toHaveCount(0)
        // …pero la fase sí se mueve.
        await cellButton(faro, 'state').click()
        await page
          .getByRole('combobox', { name: 'Mover a la fase' })
          .selectOption({ label: fx.names.other })
        await page.keyboard.press('Enter')
        await expect(faro).toContainText(fx.names.other)
        await expectItems(fx.projects.main, (items) =>
          expect(items[0]?.stateName).toBe(fx.names.other),
        )
      },
    )
  })

  test('el lead vinculado sólo se enlaza si quien mira lo ve', async ({
    browser,
  }) => {
    // El proyecto lleva un lead del dueño: el dueño lo ve y lo enlaza; un asesor
    // con un rol aditivo que lee repuestos no lo ve y no se entera de quién es.
    const leadId = createLeadFor(
      fx.ownerId,
      'E2E B4b lead del dueño',
      '+59170088001',
    )
    setProjectLead(fx.projects.main, leadId)
    try {
      // Dueño: ve el lead.
      const ctx = await browser.newContext({
        storageState: 'e2e/.auth/owner.json',
      })
      const owner = await ctx.newPage()
      await owner.goto(projectUrl(fx.projects.main))
      await expect(
        owner.getByRole('link', { name: /Lead: E2E B4b lead del dueño/ }),
      ).toHaveAttribute('href', `/leads/${leadId}`)
      await ctx.close()

      await asRole(
        browser,
        'asesor4@importadora.bo',
        ['parts.project.read'],
        'sinlead',
        async (page) => {
          await page.goto(projectUrl(fx.projects.main))
          await expect(page.getByTestId('client-name')).toHaveText(
            fx.clients.main,
          )
          await expect(page.getByText('E2E B4b lead del dueño')).toHaveCount(0)
          await expect(
            page.getByText(
              'Tiene un lead vinculado que no tenés acceso a ver.',
            ),
          ).toBeVisible()
        },
      )
    } finally {
      setProjectLead(fx.projects.main, null)
      deleteLeadsByPrefix('E2E B4b')
    }
  })
})

test.describe('un proyecto que no existe o no se ve', () => {
  test('da 404', async ({ page }) => {
    const res = await page.goto(
      projectUrl('00000000-0000-0000-0000-00000000dead'),
    )
    expect(res?.status()).toBe(404)
    const res2 = await page.goto(projectUrl('no-es-un-uuid'))
    expect(res2?.status()).toBe(404)
  })

  test('un ?item= de otro proyecto o inválido no abre nada', async ({
    page,
  }) => {
    await page.goto(projectUrl(fx.projects.main, `?item=${fx.items.puerta}`))
    await expect(row(page, 'Faro delantero')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.goto(projectUrl(fx.projects.main, '?item=basura'))
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})

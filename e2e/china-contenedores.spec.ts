import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  activeSessionsRunning,
  asUser,
  chinaContainerAuditCount,
  chinaContainerToken,
  chinaUnitStateAndNotes,
  chinaUnitTransportFacts,
  cleanupChinaContainers,
  cleanupPartsKeysRoleFixture,
  createChinaContainersFixture,
  createChinaKeysRoleFixture,
  sessionsWaitingOnLock,
  startPsqlSession,
  touchChinaUnitTransportBehindTheApp,
  waitFor,
  type ChinaContainersFixture,
  type PartsKeysRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'
import { CONTENEDOR_DB } from './fixtures/stack'

/**
 * Verificación en vivo de C4 (`docs/flujos-por-origen.md` §2.3, §2.7, §12): los contenedores de China.
 * Cada bloque es un punto del «terminado» de C4:
 *
 *  - La hoja agrupa las unidades por número de contenedor —sin distinguir mayúsculas ni espacios— y
 *    esconde lo que ya terminó.
 *  - Editar el transporte de un contenedor lo cambia en TODAS sus unidades en curso, deja una fila de
 *    auditoría por unidad y no toca una entregada con el mismo número.
 *  - Si una unidad cambió mientras tanto, `PT409` y no se escribe ninguna: con la pantalla (se cierra y
 *    vuelve a leer) y con DOS sesiones reales de psql, donde la segunda espera el candado de la
 *    primera y recibe PT409 en vez de pisarla.
 *  - «Marcar llegó» mueve las que puede y dice por qué no las otras, con el motivo de la base.
 *  - Quién ve qué botón: sólo lectura, escribir y mover.
 */

let fx: ChinaContainersFixture

test.beforeEach(() => {
  fx = createChinaContainersFixture()
})
test.afterEach(() => cleanupChinaContainers())

const LIVE = () => [fx.states.init, fx.states.boat]

/** La hoja filtrada a los contenedores de este test (el prefijo lleva la marca de tiempo). */
async function openSheet(page: Page, query = '') {
  await page.goto(
    `/china/contenedores?q=${encodeURIComponent(`E2EC4-${fx.containers.main.split('-')[1]}`)}${query}`,
  )
  await expect(page.locator('section[data-container]').first()).toBeVisible()
}

/** El formulario del modal de edición (el `Modal` del proyecto no declara `role="dialog"`). */
function editForm(page: Page): Locator {
  return page.getByRole('form', {
    name: /Editar el transporte del contenedor/,
  })
}

/** La tarjeta de un contenedor, sin depender de cuál escritura del número muestre (mayúsculas o no). */
function card(page: Page, container: string): Locator {
  return page
    .locator('section[data-container]')
    .filter({ hasText: new RegExp(container, 'i') })
}

test.describe('owner: la hoja', () => {
  test('agrupa por contenedor sin distinguir mayúsculas ni espacios y esconde las unidades entregadas', async ({
    page,
  }) => {
    await openSheet(page)
    await expect(page.locator('section[data-container]')).toHaveCount(2)

    const main = card(page, fx.containers.main)
    // a y b (la b con el número escrito de otra forma): en curso. La entregada (c) no se ve.
    await expect(main).toContainText('2 unidades')
    await expect(
      main.locator(`[data-container-unit="${fx.units.a}"]`),
    ).toBeVisible()
    await expect(
      main.locator(`[data-container-unit="${fx.units.b}"]`),
    ).toBeVisible()
    await expect(
      main.locator(`[data-container-unit="${fx.units.c}"]`),
    ).toHaveCount(0)
    // La llegada estimada es un rango: las dos unidades llegan en días distintos.
    await expect(main.locator('[data-eta]')).toContainText('–')

    const other = card(page, fx.containers.other)
    await expect(other).toContainText('1 unidad')
    await expect(
      other.locator(`[data-container-unit="${fx.units.d}"]`),
    ).toBeVisible()

    // Con «Incluir terminados» vuelve la entregada, en la misma tarjeta.
    await openSheet(page, '&terminados=1')
    await expect(
      card(page, fx.containers.main).locator(
        `[data-container-unit="${fx.units.c}"]`,
      ),
    ).toBeVisible()
    await expect(card(page, fx.containers.main)).toContainText('3 unidades')
  })

  test('el ítem «Contenedores» de la sección lleva a la hoja, y un filtro que no deja nada se quita', async ({
    page,
  }) => {
    await page.goto('/china')
    await page
      .getByRole('link', { name: 'Contenedores', exact: true })
      .first()
      .click()
    await page.waitForURL('**/china/contenedores')

    await page.goto('/china/contenedores?q=zzz-no-existe-zzz')
    await expect(
      page.getByText('Ningún contenedor coincide con estos filtros'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Quitar filtros' }).click()
    await page.waitForURL((url) => !url.search.includes('zzz'))
    expect(page.url()).not.toContain('zzz')
  })

  test('a 390 px la hoja no desborda de lado', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openSheet(page)
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test.describe('owner: editar el transporte de un contenedor', () => {
  test('lo cambia en todas sus unidades en curso, audita una fila por unidad y no toca la entregada ni otro contenedor', async ({
    page,
  }) => {
    await openSheet(page)
    const main = card(page, fx.containers.main)
    await main.getByRole('button', { name: 'Editar transporte' }).click()

    const dialog = editForm(page)
    await expect(dialog.locator('input[name="booking_reference"]')).toHaveValue(
      'BK-INICIAL',
    )
    // Guardar no se ofrece hasta que algo cambie.
    await expect(dialog.getByRole('button', { name: 'Guardar' })).toBeDisabled()

    await dialog
      .locator('select[name="carrier"]')
      .selectOption({ label: fx.carrier.name })
    await dialog.locator('input[name="booking_reference"]').fill('BK-E2E-1')
    await dialog.getByRole('button', { name: 'Guardar' }).click()
    await expect(
      page.getByText('Se actualizó el transporte de 2 unidades.'),
    ).toBeVisible()
    await expect(dialog).toHaveCount(0)

    for (const id of [fx.units.a, fx.units.b]) {
      const t = chinaUnitTransportFacts(id)
      expect(t.carrier, id).toBe(fx.carrier.name)
      expect(t.booking, id).toBe('BK-E2E-1')
    }
    // Las fechas no se tocaron: cada unidad conserva la suya.
    expect(chinaUnitTransportFacts(fx.units.a).eta).toBe('2031-06-10')
    expect(chinaUnitTransportFacts(fx.units.b).eta).toBe('2031-06-12')
    // La entregada con el mismo número, y el otro contenedor, no.
    expect(chinaUnitTransportFacts(fx.units.c)).toEqual({
      carrier: null,
      booking: 'BK-ENTREGADA',
      eta: '2031-01-01',
    })
    expect(chinaUnitTransportFacts(fx.units.d).booking).toBe('BK-OTRO')
    // Una fila de auditoría por unidad que cambió.
    expect(chinaContainerAuditCount([fx.units.a, fx.units.b])).toBe(2)
    expect(chinaContainerAuditCount([fx.units.c, fx.units.d])).toBe(0)
  })

  test('si alguien cambió una unidad mientras tanto, avisa, vuelve a leer y no pisa nada', async ({
    page,
  }) => {
    await openSheet(page)
    const main = card(page, fx.containers.main)
    await main.getByRole('button', { name: 'Editar transporte' }).click()
    const dialog = editForm(page)
    await dialog.locator('input[name="booking_reference"]').fill('BK-E2E-2')

    // Otra persona toca la unidad b por detrás de la app.
    touchChinaUnitTransportBehindTheApp(fx.units.b)

    await dialog.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText(/cambió en otra pestaña/).first()).toBeVisible()
    await expect(dialog).toHaveCount(0)

    // Ninguna unidad recibió el cambio: a conserva lo suyo, b lo de la otra persona.
    expect(chinaUnitTransportFacts(fx.units.a).booking).toBe('BK-INICIAL')
    expect(chinaUnitTransportFacts(fx.units.b).booking).toBe('BK-OTRA-PERSONA')
    expect(chinaContainerAuditCount([fx.units.a, fx.units.b])).toBe(0)

    // La hoja se volvió a leer: con la clave nueva, el mismo cambio sí entra.
    await main.getByRole('button', { name: 'Editar transporte' }).click()
    // a y b ya no coinciden en el booking: «Varía», y no viaja si no se toca.
    await expect(
      editForm(page).locator('input[name="booking_reference"]'),
    ).toHaveAttribute('placeholder', 'Varía')
    await editForm(page)
      .locator('input[name="booking_reference"]')
      .fill('BK-E2E-2')
    await editForm(page).getByRole('button', { name: 'Guardar' }).click()
    await expect(
      page.getByText('Se actualizó el transporte de 2 unidades.'),
    ).toBeVisible()
    expect(chinaUnitTransportFacts(fx.units.a).booking).toBe('BK-E2E-2')
    expect(chinaUnitTransportFacts(fx.units.b).booking).toBe('BK-E2E-2')
  })

  test('dos sesiones reales con la misma clave: la segunda espera el candado de la primera y recibe PT409 en vez de pisarla', async () => {
    const token = chinaContainerToken(LIVE(), fx.containers.main)
    expect(token).toBeTruthy()
    const call = (booking: string) =>
      `select public.set_china_container_transport('${fx.containers.main}', '{"booking_reference":"${booking}"}'::jsonb, '${token}'::timestamptz);`

    // A toma los candados del grupo y los retiene unos segundos antes de confirmar.
    const a = startPsqlSession(
      `begin; ${asUser(fx.ownerId, call('BK-SESION-A'))} select pg_sleep(4); commit;`,
    )
    await waitFor(
      'A tomó los candados del contenedor',
      () => activeSessionsRunning('pg_sleep') >= 1,
    )
    // B llega con la MISMA clave y se queda esperando.
    const b = startPsqlSession(
      `begin; ${asUser(fx.ownerId, call('BK-SESION-B'))} commit;`,
    )
    await waitFor(
      'B espera el candado de A',
      () => sessionsWaitingOnLock('set_china_container_transport') >= 1,
    )

    const [ra, rb] = await Promise.all([a.done, b.done])
    expect(ra.code, ra.stderr).toBe(0)
    // B no escribió: PT409 (nunca 40001, que PostgREST reintentaría).
    expect(rb.code).not.toBe(0)
    expect(rb.stderr).toContain('PT409')
    expect(rb.ms).toBeGreaterThan(1500)

    expect(chinaUnitTransportFacts(fx.units.a).booking).toBe('BK-SESION-A')
    expect(chinaUnitTransportFacts(fx.units.b).booking).toBe('BK-SESION-A')
    // La auditoría es la de A: una fila por unidad, no cuatro.
    expect(chinaContainerAuditCount([fx.units.a, fx.units.b])).toBe(2)
  })
})

test.describe('owner: «Marcar llegó»', () => {
  async function openArrival(page: Page) {
    await openSheet(page)
    const main = card(page, fx.containers.main)
    await main.getByRole('button', { name: 'Marcar llegó' }).click()
    return main
  }

  test('mueve las que puede y dice por qué no las otras, con el motivo de la base', async ({
    page,
  }) => {
    const main = await openArrival(page)
    // Todas vienen marcadas, y la nota se propone.
    await expect(main.locator('input[type="checkbox"]:checked')).toHaveCount(2)
    await expect(main.locator('[data-plan]')).toContainText(
      'Se van a mover 2 unidades.',
    )
    await main
      .getByLabel('Pasan a la fase *')
      .selectOption({ label: fx.names.boat })
    await main.getByRole('button', { name: 'Confirmar llegada' }).click()

    // «Embarcado» pide el VIN: a lo tiene y pasa; b no, y la base dice por qué.
    const result = page.getByRole('region', {
      name: 'Resultado del movimiento',
    })
    await expect(result).toBeVisible()
    await expect(result.locator('[data-outcome="moved"]')).toHaveCount(1)
    await expect(result.locator('[data-outcome="moved"]')).toContainText(
      fx.labels.a,
    )
    await expect(result.locator('[data-outcome="failed"]')).toHaveCount(1)
    await expect(result.locator('[data-outcome="failed"]')).toContainText(
      fx.labels.b,
    )
    await expect(result.locator('[data-outcome="failed"]')).toContainText(
      `Faltan datos obligatorios para "${fx.names.boat}": VIN`,
    )

    const a = chinaUnitStateAndNotes(fx.units.a)
    expect(a.stateName).toBe(fx.names.boat)
    expect(a.notes).toHaveLength(1)
    expect(a.notes[0]).toMatch(
      new RegExp(
        `^Llegó en contenedor ${fx.containers.main}, \\d\\d/\\d\\d/\\d{4}$`,
        'i',
      ),
    )
    // La que no se pudo mover queda donde estaba, sin nota.
    expect(chinaUnitStateAndNotes(fx.units.b)).toEqual({
      stateName: fx.names.init,
      notes: [],
    })
  })

  test('las que se desmarcan quedan donde están', async ({ page }) => {
    const main = await openArrival(page)
    await main.getByLabel(`Llegó: ${fx.labels.b}`).uncheck()
    await expect(main.locator('[data-plan]')).toContainText(
      'Se va a mover 1 unidad; 1 queda donde está.',
    )
    await main
      .getByLabel('Pasan a la fase *')
      .selectOption({ label: fx.names.boat })
    await main.getByRole('button', { name: 'Confirmar llegada' }).click()
    const result = page.getByRole('region', {
      name: 'Resultado del movimiento',
    })
    await expect(result.locator('[data-outcome="moved"]')).toHaveCount(1)
    await expect(result.locator('[data-outcome="failed"]')).toHaveCount(0)
    expect(chinaUnitStateAndNotes(fx.units.a).stateName).toBe(fx.names.boat)
    expect(chinaUnitStateAndNotes(fx.units.b).stateName).toBe(fx.names.init)
  })

  test('una unidad que otra persona movió antes da el conflicto sólo en ésa', async ({
    page,
  }) => {
    const main = await openArrival(page)
    // Otra persona mueve a por detrás de la app (a la fase final).
    const { execFileSync } = await import('node:child_process')
    execFileSync(
      'docker',
      [
        'exec',
        '-i',
        CONTENEDOR_DB,
        'psql',
        '-U',
        'postgres',
        '-d',
        'postgres',
        '-qAt',
        '-c',
        `update china_units set current_state_id = '${fx.states.end}' where id = '${fx.units.a}'`,
      ],
      { stdio: 'pipe' },
    )
    await main
      .getByLabel('Pasan a la fase *')
      .selectOption({ label: fx.names.end })
    await main.getByRole('button', { name: 'Confirmar llegada' }).click()
    const result = page.getByRole('region', {
      name: 'Resultado del movimiento',
    })
    // b pasa a la fase final; a ya no estaba donde se la veía.
    await expect(result.locator('[data-outcome="moved"]')).toContainText(
      fx.labels.b,
    )
    await expect(result.locator('[data-outcome="failed"]')).toContainText(
      fx.labels.a,
    )
    await expect(result.locator('[data-outcome="failed"]')).toContainText(
      'Alguien la movió antes que vos',
    )
    await expect(
      result.getByRole('button', { name: 'Recargar la hoja' }),
    ).toBeVisible()
  })
})

test.describe('quién ve qué', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let role: PartsKeysRoleFixture
  test.afterEach(() => {
    if (role) {
      cleanupPartsKeysRoleFixture(role)
    }
  })

  test('sólo china.unit.read: ve la hoja y las unidades, sin «Editar transporte» ni «Marcar llegó»', async ({
    page,
  }) => {
    role = createChinaKeysRoleFixture(
      'asesor4@importadora.bo',
      ['china.unit.read'],
      'c4leer',
    )
    await loginAs(page, role.advisorEmail)
    await openSheet(page)
    await expect(card(page, fx.containers.main)).toContainText('2 unidades')
    await expect(
      page.getByRole('button', { name: 'Editar transporte' }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Marcar llegó' }),
    ).toHaveCount(0)
  })

  test('china.unit.read + write: edita el transporte pero no marca llegó', async ({
    page,
  }) => {
    role = createChinaKeysRoleFixture(
      'asesor4@importadora.bo',
      ['china.unit.read', 'china.unit.write'],
      'c4escribir',
    )
    await loginAs(page, role.advisorEmail)
    await openSheet(page)
    await expect(
      card(page, fx.containers.main).getByRole('button', {
        name: 'Editar transporte',
      }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Marcar llegó' }),
    ).toHaveCount(0)

    // Y la edición entra: la oferta de transporte la lee quien escribe.
    await card(page, fx.containers.main)
      .getByRole('button', { name: 'Editar transporte' })
      .click()
    const dialog = editForm(page)
    await dialog
      .locator('input[name="booking_reference"]')
      .fill('BK-DESDE-ASESOR')
    await dialog.getByRole('button', { name: 'Guardar' }).click()
    await expect(
      page.getByText('Se actualizó el transporte de 2 unidades.'),
    ).toBeVisible()
    expect(chinaUnitTransportFacts(fx.units.a).booking).toBe('BK-DESDE-ASESOR')
  })

  test('china.unit.read + advance: marca llegó pero no edita el transporte', async ({
    page,
  }) => {
    role = createChinaKeysRoleFixture(
      'asesor4@importadora.bo',
      ['china.unit.read', 'china.unit.advance'],
      'c4mover',
    )
    await loginAs(page, role.advisorEmail)
    await openSheet(page)
    await expect(
      card(page, fx.containers.main).getByRole('button', {
        name: 'Marcar llegó',
      }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Editar transporte' }),
    ).toHaveCount(0)
  })

  test('sin china.unit.read la sección es un 404', async ({ page }) => {
    role = createChinaKeysRoleFixture(
      'asesor4@importadora.bo',
      ['china.unit.write', 'china.unit.advance'],
      'c4sinleer',
    )
    await loginAs(page, role.advisorEmail)
    const res = await page.goto('/china/contenedores')
    expect(res?.status()).toBe(404)
  })
})

import { expect, test, type Page } from '@playwright/test'
import {
  chinaUnitExists,
  cleanupChinaPartsFixture,
  createChinaPartsFixture,
  moveChinaUnit,
  partItemStateName,
  projectsOfChinaUnit,
  tryDeleteChinaUnit,
  tryMovePartItem,
  type ChinaPartsFixture,
} from './fixtures/china-parts'
import {
  cleanupPartsKeysRoleFixture,
  createPartsKeysRoleFixture,
  type PartsKeysRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de C6 (`docs/flujos-por-origen.md` §3, §12): China y Repuestos. Cada bloque es
 * un punto del «terminado» de C6:
 *
 *  - Un repuesto que viaja con la unidad aparece en `/china/contenedores` (la cuenta de repuestos
 *    del contenedor, §2.3) y en `/repuestos/contenedores`; uno con su propio contenedor, no cuenta.
 *  - Una unidad con proyecto de repuestos no se borra: ni la ficha ofrece el botón ni la base lo
 *    deja; una sin proyecto sí.
 *  - La ficha de la unidad tiene la tarjeta «Repuestos» y crea el proyecto con la unidad ya elegida.
 *  - La llegada del proyecto sale de la fase de China marcada como llegada, y el requisito
 *    «Llegó el vehículo» de una fase de Repuestos lo respeta.
 *  - Quien sólo tiene `parts.project.read` lee la unidad vinculada y ninguna otra, y no entra a
 *    China.
 *
 * Una fixture por test (dos unidades, un proyecto de tres repuestos y las fases que hacen falta):
 * nada de la semilla se toca.
 */

let fx: ChinaPartsFixture

test.beforeEach(() => {
  fx = createChinaPartsFixture()
})
test.afterEach(() => cleanupChinaPartsFixture())
test.afterAll(() => cleanupChinaPartsFixture())

const projectUrl = () => `/repuestos/proyectos/${fx.project}`
const unitUrl = (id: string) => `/china/unidades/${id}`

/** La tarjeta de un contenedor de China, filtrada por su número. */
function chinaCard(page: Page) {
  return page.locator(`section[data-container="${fx.container}"]`)
}

test.describe('owner: el repuesto que viaja con la unidad', () => {
  test('aparece en /china/contenedores (la cuenta) y en /repuestos/contenedores', async ({
    page,
  }) => {
    // China: la tarjeta del contenedor cuenta UN repuesto —el que viaja—, no el que tiene el suyo.
    await page.goto(`/china/contenedores?q=${fx.container}`)
    await expect(chinaCard(page)).toBeVisible()
    await expect(
      chinaCard(page).locator('[data-part-count="1"]'),
    ).toContainText('1 repuesto viaja')

    // Repuestos: lo lista bajo el contenedor de la unidad; el propio queda en el suyo.
    await page.goto(`/repuestos/contenedores?q=${fx.container}`)
    const card = page.locator(`[data-container="${fx.container}"]`)
    await expect(card).toBeVisible()
    await expect(
      card.locator(`[data-container-item="${fx.items.traveling}"]`),
    ).toBeVisible()
    await expect(
      card.locator(`[data-container-item="${fx.items.own}"]`),
    ).toHaveCount(0)
    await expect(
      card.locator(`[data-container-item="${fx.items.gate}"]`),
    ).toHaveCount(0)

    await page.goto(`/repuestos/contenedores?q=${fx.ownContainer}`)
    await expect(
      page
        .locator(`[data-container="${fx.ownContainer}"]`)
        .locator(`[data-container-item="${fx.items.own}"]`),
    ).toBeVisible()
  })
})

test.describe('owner: una unidad con proyecto no se borra', () => {
  test('la ficha no ofrece «Borrar la unidad» y la base la rechaza; la que no tiene proyecto sí', async ({
    page,
  }) => {
    await page.goto(unitUrl(fx.units.linked))
    await expect(
      page.getByRole('heading', { name: new RegExp(fx.labels.linked) }).first(),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Borrar la unidad' }),
    ).toHaveCount(0)

    const res = tryDeleteChinaUnit(fx, fx.units.linked)
    expect(res.ok).toBe(false)
    expect(res.message).toContain('tiene un proyecto de repuestos')
    expect(chinaUnitExists(fx.units.linked)).toBe(true)

    // Una unidad sin proyecto, que no se movió, sigue pudiendo borrarse.
    await page.goto(unitUrl(fx.units.free))
    await expect(
      page.getByRole('button', { name: 'Borrar la unidad' }),
    ).toBeVisible()
  })
})

test.describe('owner: la tarjeta «Repuestos» de la ficha', () => {
  test('con proyecto lo resume y enlaza; sin proyecto lo crea con la unidad ya elegida', async ({
    page,
  }) => {
    await page.goto(unitUrl(fx.units.linked))
    const summary = page.locator('[data-parts-card="project"]')
    await expect(summary).toBeVisible()
    await expect(
      summary.locator(`a[href*="/repuestos/proyectos/${fx.project}"]`).first(),
    ).toBeVisible()

    await page.goto(unitUrl(fx.units.free))
    await expect(page.locator('[data-parts-card="empty"]')).toBeVisible()
    await page
      .getByRole('button', { name: 'Crear proyecto de repuestos' })
      .click()
    // La unidad llega elegida y el cliente, rellenado con el de la unidad.
    await expect(page.getByLabel('Nombre del cliente')).toHaveValue(
      fx.clients.free,
    )
    await page
      .getByRole('button', { name: 'Crear proyecto', exact: true })
      .click()

    await expect(page.locator('[data-parts-card="project"]')).toBeVisible()
    expect(projectsOfChinaUnit(fx.units.free)).toEqual([fx.clients.free])
    // Ya con proyecto, la ficha deja de ofrecer el borrado.
    await expect(
      page.getByRole('button', { name: 'Borrar la unidad' }),
    ).toHaveCount(0)
  })
})

test.describe('owner: la llegada de la unidad', () => {
  test('sale de la fase de China marcada como llegada y el requisito «Llegó el vehículo» la respeta', async ({
    page,
  }) => {
    await page.goto(projectUrl())
    const arrival = page.getByRole('region', { name: 'Llegada de la unidad' })
    await expect(arrival).toBeVisible()
    await expect(arrival).toHaveAttribute('data-arrival', 'pending')
    await expect(arrival).toContainText(fx.chinaNames.arrival)
    await expect(
      page.getByRole('link', { name: /Ver la unidad/ }),
    ).toHaveAttribute('href', unitUrl(fx.units.linked))

    // Antes de la llegada, la fase que la exige no deja pasar al repuesto.
    const before = tryMovePartItem(fx, fx.items.gate, fx.partStates.dest)
    expect(before.ok).toBe(false)
    expect(partItemStateName(fx.items.gate)).toContain('inicial')

    // La unidad entra a la fase marcada: la llegada se registra y el repuesto pasa.
    moveChinaUnit(fx, fx.units.linked, fx.chinaStates.arrival)
    await page.reload()
    await expect(
      page.getByRole('region', { name: 'Llegada de la unidad' }),
    ).toHaveAttribute('data-arrival', 'arrived')

    const after = tryMovePartItem(fx, fx.items.gate, fx.partStates.dest)
    expect(after.message).toBe('')
    expect(after.ok).toBe(true)
    expect(partItemStateName(fx.items.gate)).toContain('destino')
  })
})

test.describe('quién ve qué: sólo parts.project.read', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let role: PartsKeysRoleFixture
  test.afterEach(() => {
    if (role) {
      cleanupPartsKeysRoleFixture(role)
    }
  })

  test('lee el proyecto y los contenedores de Repuestos, pero no entra a China ni a la unidad', async ({
    page,
  }) => {
    role = createPartsKeysRoleFixture(
      'asesor4@importadora.bo',
      ['parts.project.read'],
      'c6leer',
    )
    await loginAs(page, role.advisorEmail)

    await page.goto(projectUrl())
    const arrival = page.getByRole('region', { name: 'Llegada de la unidad' })
    await expect(arrival).toBeVisible()
    await expect(arrival).toHaveAttribute('data-arrival', 'pending')
    // El rótulo de la unidad es la foto del proyecto; el enlace a su ficha no se ofrece.
    await expect(page.getByText(fx.labels.linked).first()).toBeVisible()
    await expect(page.getByRole('link', { name: /Ver la unidad/ })).toHaveCount(
      0,
    )

    // Lo que viaja con la unidad se ve en Repuestos…
    await page.goto(`/repuestos/contenedores?q=${fx.container}`)
    await expect(
      page.locator(
        `[data-container="${fx.container}"] [data-container-item="${fx.items.traveling}"]`,
      ),
    ).toBeVisible()

    // …y China no existe para esta persona: ni la ficha de la unidad que sí lee su proyecto.
    const ficha = await page.goto(unitUrl(fx.units.linked))
    expect(ficha?.status()).toBe(404)
    const hoja = await page.goto('/china/contenedores')
    expect(hoja?.status()).toBe(404)
  })
})

import { expect, test, type Page } from '@playwright/test'
import {
  cleanupB12ByPrefix,
  cleanupPartsKeysRoleFixture,
  createB12Fixture,
  createPartsKeysRoleFixture,
  partProjectCountOfVehicle,
  type B12Fixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B12 (`docs/repuestos-y-flujos.md` §12): la tarjeta
 * «Repuestos» de la ficha del vehículo. Las dos fichas (`/vehiculos/usa/[id]` y
 * `/logistica/vehiculo/[id]`), en escritorio y en teléfono.
 */

let fx: B12Fixture

test.beforeAll(() => {
  fx = createB12Fixture()
})
test.afterAll(() => {
  cleanupB12ByPrefix()
})

/**
 * Va a la ficha. En USA la tarjeta es un acordeón plegado (como «Transporte»): se abre.
 * En logística es una `card` y no hay nada que abrir.
 */
async function gotoFicha(page: Page, route: string) {
  await page.goto(route)
  const summary = page.locator('summary', { hasText: 'Repuestos' })
  if (await summary.count()) {
    await summary.click()
  }
}

/**
 * Que la tarjeta quepa en el viewport **y que la página no scrollee de lado**, en las dos
 * fichas. En `/vehiculos/usa/[id]` la tira de pestañas «Resumen / Cotizaciones /
 * Seguimientos / Vitrina» mide más que el teléfono (471 px de contenido en un contenedor de
 * 318): tiene que scrollear DENTRO de su contenedor (`overflow-x-auto`) sin empujar la
 * página. Se mide la página entera, no el borde de la última pestaña (esa medida da 117 px
 * a 390 aunque la página no se mueva).
 */
async function cardFits(page: Page) {
  const box = await page.locator('[data-parts-card]').boundingBox()
  expect(box).not.toBeNull()
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

test.describe('como owner', () => {
  test('crear el proyecto desde la ficha (con el vehículo ya elegido) y volver', async ({
    page,
  }) => {
    await gotoFicha(page, `/vehiculos/usa/${fx.empty.id}`)
    await expect(page.getByText('Sin repuestos', { exact: true })).toBeVisible()
    await page
      .getByRole('button', { name: 'Crear proyecto de repuestos' })
      .click()

    // El `Modal` del proyecto no es un `role=dialog`: se busca por su contenido.
    // El vehículo llega elegido: el modal no lo pide de nuevo.
    await expect(
      page.getByRole('button', { name: `${fx.empty.name} · ${fx.empty.lot}` }),
    ).toBeVisible()
    await page.getByLabel('Nombre del cliente').fill('E2E B12 Cliente nuevo')
    await page
      .getByRole('button', { name: 'Crear proyecto', exact: true })
      .click()

    await expect(page.getByRole('link', { name: 'Ver proyecto' })).toBeVisible()
    expect(partProjectCountOfVehicle(fx.empty.id)).toBe(1)
    await expect(
      page.getByRole('button', { name: 'Crear proyecto de repuestos' }),
    ).toHaveCount(0)

    // Al proyecto, con returnTo a la ficha; «Volver» regresa a ella.
    await page.getByRole('link', { name: 'Ver proyecto' }).click()
    await page.waitForURL('**/repuestos/proyectos/**')
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(
      `/vehiculos/usa/${fx.empty.id}`,
    )
    await page.getByRole('link', { name: 'Volver' }).click()
    await page.waitForURL(`**/vehiculos/usa/${fx.empty.id}`)
  })

  test('un proyecto cerrado se muestra cerrado, con sus fases y sin costos; en las dos fichas', async ({
    page,
  }) => {
    for (const route of [
      `/vehiculos/usa/${fx.closed.id}`,
      `/logistica/vehiculo/${fx.closed.id}`,
    ]) {
      await gotoFicha(page, route)
      await expect(page.locator('[data-parts-closed]'), route).toBeVisible()
      await expect(
        page.locator(`[data-phase-count="${fx.phases.init}"]`),
      ).toContainText('2')
      await expect(
        page.locator(`[data-phase-count="${fx.phases.final}"]`),
      ).toContainText('1')
      await expect(page.locator('[data-parts-arrival]')).toBeVisible()
      await expect(page.getByText('Fase más atrasada')).toBeVisible()
      // Nada de costos en la tarjeta, aunque el owner tenga parts.cost.read.
      await expect(page.locator('[data-parts-card]')).not.toContainText(
        /\bBs\b|USD|\$|margen|costo/i,
      )
    }
  })

  test('en teléfono (390 px): la tarjeta se ve, enlaza y la página no scrollea de lado', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    for (const route of [
      `/vehiculos/usa/${fx.closed.id}`,
      `/logistica/vehiculo/${fx.closed.id}`,
    ]) {
      await gotoFicha(page, route)
      await expect(page.locator('[data-parts-closed]'), route).toBeVisible()
      const link = page.getByRole('link', { name: 'Ver proyecto' })
      await expect(link).toBeVisible()
      await expect(link).toHaveAttribute(
        'href',
        new RegExp(`/repuestos/proyectos/${fx.closed.projectId}\\?returnTo=`),
      )
      await cardFits(page)
    }
    // El botón de alta también cabe en teléfono.
    await gotoFicha(page, `/logistica/vehiculo/${fx.bare.id}`)
    await expect(
      page.getByRole('button', { name: 'Crear proyecto de repuestos' }),
    ).toBeVisible()
    await cardFits(page)
  })
})

test.describe('asesor sin la clave', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('no hay tarjeta: ni marcador vacío ni aviso', async ({ page }) => {
    await loginAs(page, 'asesor3@importadora.bo')
    await page.goto(`/vehiculos/usa/${fx.closed.id}`)
    await expect(
      page.getByRole('heading', { name: fx.closed.name }),
    ).toBeVisible()
    await expect(page.locator('[data-parts-card]')).toHaveCount(0)
    await expect(page.getByText('Repuestos', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Sin repuestos')).toHaveCount(0)
  })
})

test.describe('asesor con un rol aditivo que solo tiene parts.project.read', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let role: ReturnType<typeof createPartsKeysRoleFixture>
  test.beforeAll(() => {
    role = createPartsKeysRoleFixture(
      'asesor1@importadora.bo',
      ['parts.project.read'],
      'b12',
    )
  })
  test.afterAll(() => {
    cleanupPartsKeysRoleFixture(role)
  })

  test('ve la tarjeta, con el proyecto y sin el botón de crear', async ({
    page,
  }) => {
    await loginAs(page, role.advisorEmail)

    await gotoFicha(page, `/vehiculos/usa/${fx.closed.id}`)
    await expect(page.locator('[data-parts-closed]')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver proyecto' })).toBeVisible()

    // Sin proyecto: el texto «Sin repuestos» y ningún botón de alta.
    await gotoFicha(page, `/vehiculos/usa/${fx.bare.id}`)
    await expect(page.getByText('Sin repuestos', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Crear proyecto de repuestos' }),
    ).toHaveCount(0)
  })
})

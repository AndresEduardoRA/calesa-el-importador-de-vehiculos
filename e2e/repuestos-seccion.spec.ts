import { expect, test } from '@playwright/test'
import {
  cleanupPartsCatalogE2e,
  cleanupPartsReadRoleFixture,
  createPartsReadRoleFixture,
  partsCatalogNames,
  restorePartsCatalogs,
  setAsidePartsCatalogs,
  type PartsReadRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B1 (`docs/repuestos-y-flujos.md` §12): la sección
 * Repuestos entra por CLAVE (`parts.project.read`), no por rol.
 *
 * Tres actores, uno por describe:
 *  - OWNER (el `storageState` por defecto): tiene las dos claves por la
 *    migración. Entra, ve el ítem de la nav, el estado vacío guía a
 *    `/repuestos/catalogos`, y ahí crea, rechaza un duplicado con mensaje
 *    legible, desactiva, reactiva y borra un valor.
 *  - ASESOR SIN LA CLAVE (asesor3): `notFound()` en todas las rutas de la
 *    sección y ni rastro del enlace en la nav principal.
 *  - ASESOR CON UN ROL ADITIVO que solo tiene `parts.project.read` (asesor1):
 *    entra y ve los catálogos en solo lectura; a 390 px la nav móvil abre el
 *    cajón y navega.
 */

test.describe('owner', () => {
  // El seed trae los catálogos de producción; este spec parte de «sin catálogos».
  test.beforeAll(() => {
    cleanupPartsCatalogE2e()
    setAsidePartsCatalogs()
  })
  test.afterAll(() => {
    cleanupPartsCatalogE2e()
    restorePartsCatalogs()
  })

  test('entra, ve el estado vacío con su guía y administra un catálogo', async ({
    page,
  }) => {
    // El ítem de la nav principal está (la clave lo muestra).
    await page.goto('/dashboard')
    await expect(
      page.getByRole('link', { name: 'Repuestos', exact: true }),
    ).toBeVisible()

    // /repuestos sin nada cargado: guía hacia catálogos y flujos.
    await page.goto('/repuestos')
    await expect(page.getByRole('heading', { name: 'Pedidos' })).toBeVisible()
    await expect(
      page.getByText('Todavía no hay repuestos cargados'),
    ).toBeVisible()
    await expect(page.getByText('0 de 5')).toBeVisible()
    await expect(
      page.getByRole('link', { name: /Armar el flujo/ }),
    ).toHaveAttribute('href', '/configuracion/flujos?flujo=repuestos')
    await page.getByRole('link', { name: /Cargar los catálogos/ }).click()
    await page.waitForURL('**/repuestos/catalogos')

    // Cinco catálogos, con controles de edición.
    for (const title of [
      'Condiciones del repuesto',
      'Vías de transporte',
      'Tipos de pieza',
      'Países de origen',
      'Tipos de documento de repuestos',
    ]) {
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
    }
    const card = page.locator('section', {
      has: page.getByRole('heading', { name: 'Condiciones del repuesto' }),
    })

    // Alta.
    await card.getByRole('button', { name: /Agregar condición/ }).click()
    await expect(card.getByRole('button', { name: 'Crear' })).toBeDisabled()
    await card.getByLabel('Nombre').fill('E2E B1 Usado')
    await card.getByRole('button', { name: 'Crear' }).click()
    await expect(card.getByText('E2E B1 Usado')).toBeVisible()

    // Duplicado (otra capitalización y espacios): mensaje legible, no el 23505.
    await card.getByRole('button', { name: /Agregar condición/ }).click()
    await card.getByLabel('Nombre').fill('  e2e b1 USADO ')
    await card.getByRole('button', { name: 'Crear' }).click()
    const alert = card.getByRole('alert')
    await expect(alert).toContainText('Ya existe')
    await expect(alert).toContainText('Condiciones del repuesto')
    await expect(alert).not.toContainText(/23505|duplicate key|violates/i)
    // El formulario sigue abierto con lo escrito.
    await expect(card.getByLabel('Nombre')).toHaveValue('  e2e b1 USADO ')
    await card.getByRole('button', { name: 'Cancelar' }).click()

    // Desactivar: pasa a «Desactivados», no se borra.
    await card.getByRole('button', { name: 'Desactivar E2E B1 Usado' }).click()
    await expect(card.getByText('Desactivados')).toBeVisible()
    await expect(card.getByText('desactivado', { exact: true })).toBeVisible()
    expect(partsCatalogNames('part_conditions')).toContain('E2E B1 Usado')

    // Reactivar.
    await card.getByRole('button', { name: 'Reactivar E2E B1 Usado' }).click()
    await expect(card.getByText('Desactivados')).toHaveCount(0)

    // Con un valor activo, la guía de /repuestos lo cuenta.
    await page.goto('/repuestos')
    await expect(page.getByText('1 de 5')).toBeVisible()
    await page.goto('/repuestos/catalogos')

    // Borrar (sin referencias): confirma y desaparece de la base.
    await card.getByRole('button', { name: 'Eliminar E2E B1 Usado' }).click()
    await page.getByRole('button', { name: 'Eliminar', exact: true }).click()
    await expect(card.getByText('E2E B1 Usado')).toHaveCount(0)
    expect(partsCatalogNames('part_conditions')).not.toContain('E2E B1 Usado')
  })
})

test.describe('asesor sin la clave', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('notFound() en toda la sección y sin enlace en la nav principal', async ({
    page,
  }) => {
    await loginAs(page, 'asesor3@importadora.bo')
    await expect(
      page.getByRole('link', { name: 'Repuestos', exact: true }),
    ).toHaveCount(0)

    for (const route of ['/repuestos', '/repuestos/catalogos']) {
      const res = await page.goto(route)
      expect(res?.status(), route).toBe(404)
      await expect(page.getByText('Error 404')).toBeVisible()
    }
  })
})

test.describe('asesor con un rol aditivo que solo tiene parts.project.read', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let fixture: PartsReadRoleFixture

  test.beforeAll(() => {
    fixture = createPartsReadRoleFixture()
  })
  test.afterAll(() => {
    cleanupPartsReadRoleFixture(fixture)
  })

  test('entra y ve los catálogos en solo lectura; la nav móvil funciona a 390 px', async ({
    page,
  }) => {
    await loginAs(page, fixture.advisorEmail)

    // El enlace aparece en la nav principal por la clave, aunque sea asesor.
    await expect(
      page.getByRole('link', { name: 'Repuestos', exact: true }),
    ).toBeVisible()

    await page.goto('/repuestos')
    await expect(page.getByRole('heading', { name: 'Pedidos' })).toBeVisible()
    // Sin permiso de edición, la guía le dice quién lo hace en vez de ofrecerle
    // un enlace que no podría usar.
    await expect(
      page.getByText('Lo arma el dueño o un administrador'),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: /Armar el flujo/ }),
    ).toHaveCount(0)

    await page.getByRole('link', { name: 'Ver los catálogos' }).click()
    await page.waitForURL('**/repuestos/catalogos')
    await expect(
      page.getByRole('heading', { name: 'Condiciones del repuesto' }),
    ).toBeVisible()
    await expect(page.getByText('en solo lectura')).toBeVisible()
    await expect(page.getByRole('button', { name: /Agregar/ })).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: /Editar|Eliminar|Desactivar/ }),
    ).toHaveCount(0)

    // Teléfono: la sidebar no se muestra; el cajón abre y navega.
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/repuestos')
    await expect(page.getByRole('heading', { name: 'Pedidos' })).toBeVisible()
    await page
      .getByRole('button', { name: 'Abrir la navegación de repuestos' })
      .click()
    const drawerLink = page.getByRole('link', {
      name: 'Catálogos',
      exact: true,
    })
    await expect(drawerLink).toBeVisible()
    await drawerLink.click()
    await page.waitForURL('**/repuestos/catalogos')
    await expect(
      page.getByRole('button', { name: 'Abrir la navegación de repuestos' }),
    ).toBeVisible()
    // El cajón se cerró al navegar y la página no scrollea de lado.
    await expect(
      page.getByRole('link', { name: 'Catálogos', exact: true }),
    ).toHaveCount(0)
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

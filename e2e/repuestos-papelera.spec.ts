import { expect, test, type Page } from '@playwright/test'
import {
  addB11InProgressPart,
  b11Facts,
  cleanupB11ByPrefix,
  createB11Fixture,
  type B11Fixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B11 (`docs/repuestos-y-flujos.md` §12; decisión #8 de §14;
 * `docs/papelera-vehiculos.md` §7): el aviso «repuestos en curso» al mandar un
 * vehículo a la papelera. Por la UI y con las RPC reales:
 *
 *   · el asesor, bloqueado en la propia vista previa —el modal lo muestra como bloqueo y no
 *     ofrece confirmar—, con un mensaje que NOMBRA los repuestos;
 *   · el owner, con el aviso en la vista previa, y confirmándolo: el vehículo va a la
 *     papelera y su proyecto de repuestos no se mueve;
 *   · con todos los repuestos entregados no hay aviso (y el asesor puede);
 *   · un lote con un vehículo excluido, y el resultado dice cuál y por qué.
 */

let fx: B11Fixture

test.beforeAll(() => {
  fx = createB11Fixture()
})
test.afterAll(() => {
  cleanupB11ByPrefix()
})

/** «Eliminar» vive en el acordeón «Acciones» de la ficha de USA. */
async function abrirEliminar(page: Page, vehicleId: string, name: string) {
  await page.goto(`/vehiculos/usa/${vehicleId}`)
  await expect(page.getByRole('heading', { name })).toBeVisible()
  const acciones = page.locator('details').filter({
    has: page.locator('summary', { hasText: /^\s*Acciones\s*$/ }),
  })
  await acciones.locator('summary').click()
  await acciones.getByRole('button', { name: 'Eliminar' }).click()
  // El `Modal` no es un `role=dialog`: se busca por su contenido.
  await expect(
    page.getByRole('heading', { name: 'Mandar a la papelera' }),
  ).toBeVisible()
}

test.describe('como owner', () => {
  test('con repuestos en curso: el aviso nombra los repuestos y, confirmando, va a la papelera con su proyecto intacto', async ({
    page,
  }) => {
    const v = fx.ownerWarned
    await abrirEliminar(page, v.id, v.name)

    // El aviso, con tres repuestos y su fase, y «y 1 más».
    const aviso = page.getByText(/4 repuesto\(s\) en curso/)
    await expect(aviso).toBeVisible()
    await expect(aviso).toContainText(`E2E B11 Parachoque (${fx.phases.init})`)
    await expect(aviso).toContainText(`E2E B11 Capó (${fx.phases.init})`)
    await expect(aviso).toContainText(`E2E B11 Tapa (${fx.phases.init})`)
    await expect(aviso).toContainText('y 1 más')
    await expect(aviso).not.toContainText('E2E B11 Radiador')
    await expect(aviso).toContainText('Vehículo no disponible')

    // Es advertencia, no bloqueo: hay que confirmarla, y entonces se puede.
    const mandar = page.getByRole('button', { name: 'Mandar a la papelera' })
    await expect(mandar).toBeDisabled()
    await page.getByLabel(/Entiendo lo que se va a esconder/).check()
    await expect(mandar).toBeEnabled()
    await mandar.click()
    await expect(page.getByText('Vehículo mandado a la papelera')).toBeVisible()

    // Quedó en la papelera, y el proyecto de repuestos sigue vinculado, con sus ítems.
    await expect
      .poll(() => b11Facts(v.id).trashed, { timeout: 10_000 })
      .toBe(true)
    expect(b11Facts(v.id)).toEqual({
      trashed: true,
      projectStillLinked: true,
      items: 4,
    })
  })

  test('con todos los repuestos entregados no hay aviso', async ({ page }) => {
    const v = fx.ownerFree
    await abrirEliminar(page, v.id, v.name)
    await expect(
      page.getByText(
        'Se puede restaurar en cualquier momento durante 30 días.',
      ),
    ).toBeVisible()
    await expect(page.getByText(/repuesto\(s\) en curso/)).toHaveCount(0)
    await expect(
      page.getByLabel(/Entiendo lo que se va a esconder/),
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Cancelar' }).click()
    expect(b11Facts(v.id).trashed).toBe(false)
  })
})

test.describe('como asesor', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('no puede mandar su propio vehículo con repuestos en curso: el modal lo muestra como bloqueo, sin confirmar, y nombra los repuestos', async ({
    page,
  }) => {
    const v = fx.advisorBlocked
    await loginAs(page, 'asesor1@importadora.bo')
    await abrirEliminar(page, v.id, v.name)

    // La vista previa ya trae el bloqueo de su rol: un bloqueo, no una advertencia que se
    // confirma para que la base la rechace después.
    const blocker = page.getByTestId('trash-blocker')
    await expect(blocker).toBeVisible()
    await expect(blocker).toContainText('2 repuesto(s) en curso')
    for (const item of v.items) {
      await expect(blocker).toContainText(item)
    }
    await expect(blocker).toContainText(
      'Un asesor no puede mandarlo a la papelera',
    )
    await expect(blocker).toContainText(
      'pedile a un administrador o al dueño que lo haga',
    )

    // Sin botón de confirmar ni casilla: lo único que queda es «Entendido».
    await expect(
      page.getByRole('button', { name: 'Mandar a la papelera' }),
    ).toHaveCount(0)
    await expect(
      page.getByLabel(/Entiendo lo que se va a esconder/),
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Entendido' }).click()
    await expect(blocker).toHaveCount(0)

    // No se movió nada.
    expect(b11Facts(v.id)).toEqual({
      trashed: false,
      projectStillLinked: true,
      items: 2,
    })
  })

  test('con todos los repuestos entregados, el asesor sí puede', async ({
    page,
  }) => {
    const v = fx.advisorFree
    await loginAs(page, 'asesor1@importadora.bo')
    await abrirEliminar(page, v.id, v.name)
    await expect(page.getByText(/repuesto\(s\) en curso/)).toHaveCount(0)
    await page.getByRole('button', { name: 'Mandar a la papelera' }).click()
    await expect(page.getByText('Vehículo mandado a la papelera')).toBeVisible()
    await expect
      .poll(() => b11Facts(v.id).trashed, { timeout: 10_000 })
      .toBe(true)
  })
})

test.describe('borrado por lotes', () => {
  test('un vehículo con repuestos en curso no se propone; si los gana antes de confirmar, el lote lo deja afuera y lo dice', async ({
    page,
  }) => {
    const { free, late, parts } = fx.bulk
    await page.goto('/vehiculos/papelera')
    await page.getByRole('button', { name: 'Ver candidatos' }).click()

    // La lista: los dos que cumplen los criterios y NO tienen repuestos en curso. El que
    // ya los tenía no aparece (la lista se filtra con la vista previa de §7).
    await expect(page.getByText(free.name)).toBeVisible()
    await expect(page.getByText(late.name)).toBeVisible()
    await expect(page.getByText(parts.name)).toHaveCount(0)
    await expect(
      page.getByText(/sin cliente, pagos, finales, repuestos en curso/),
    ).toBeVisible()

    // Sólo los dos de la sonda: lo demás que hubiera, destildado.
    const otros = page
      .locator('li')
      .filter({ has: page.getByRole('checkbox') })
      .filter({ hasNotText: 'E2E B11' })
    for (const checkbox of await otros.getByRole('checkbox').all()) {
      await checkbox.uncheck()
    }
    await expect(
      page.getByText('2 de ', { exact: false }).first(),
    ).toBeVisible()

    // Entre que se armó la lista y se confirma, alguien carga un repuesto en `late`.
    addB11InProgressPart(late.id, late.name, 'E2E B11 Faro llegado tarde')

    await page.getByRole('button', { name: 'Mandar 2 a la papelera' }).click()

    // El lote se hizo con el que podía…
    await expect(
      page.getByText('1 vehículo(s) mandados a la papelera en un lote'),
    ).toBeVisible()
    // …y el resultado dice cuál quedó afuera y por qué.
    const aviso = page.locator('[data-sonner-toast]').filter({
      hasText: 'quedaron afuera',
    })
    await expect(aviso).toBeVisible()
    await expect(aviso).toContainText(late.name)
    await expect(aviso).toContainText('1 repuesto(s) en curso')
    await expect(aviso).toContainText(
      `E2E B11 Faro llegado tarde (${fx.phases.init})`,
    )
    await expect(aviso).toContainText('Un lote no confirma advertencias')

    await expect
      .poll(() => b11Facts(free.id).trashed, { timeout: 10_000 })
      .toBe(true)
    expect(b11Facts(late.id).trashed).toBe(false)
    expect(b11Facts(parts.id).trashed).toBe(false)
  })
})

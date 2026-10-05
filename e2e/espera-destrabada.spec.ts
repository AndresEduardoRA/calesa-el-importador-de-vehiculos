import { expect, test, type Page } from '@playwright/test'
import {
  cleanupEsperaDestrabada,
  createEsperaDestrabadaFixture,
  itemSurplusAt,
  partProjectClosedAt,
  vehiclePhaseAndTrash,
  waitLiftAudit,
  type EsperaDestrabadaFixture,
} from './fixtures/db'
import { waitForItemDrawer } from './fixtures/drawer'

/**
 * Verificación en vivo de H10 (`docs/auditoria-coherencia.md`): una espera que se apaga desde el otro
 * flujo. Cerrar el proyecto de repuestos de un vehículo o de una unidad en curso, o pasar a stock el
 * repuesto que le faltaba, destraba una espera (diseño: `docs/flujos-por-origen.md` §3.3 y §3.4). Lo que se
 * prueba acá es lo que la persona ve, por la UI y con las RPC reales:
 *
 *  1. Repuestos pide confirmar ANTES de actuar, y dice a quién destraba y qué esperaba («0 de 2»); cancelar no
 *     toca nada; sin nadie a quien destrabar el diálogo es el de siempre;
 *  2. la bitácora de la entidad guarda quién, la causa y cuántos repuestos quedaron sin llegar;
 *  3. el panel de esperas de la ficha dice por qué «no aplica», quién y cuándo, y avisa (D7) del repuesto
 *     pendiente que apareció con la entidad ya dentro de la fase;
 *  4. el atajo en el otro sentido: mandar el vehículo a la papelera lo dice en su confirmación.
 *
 * Que ninguna espera cambie de veredicto, la bitácora y los gates los miden `test/sql-parity`
 * (`parts-wait-lift-probe.ts`) y `pnpm verify:leaks` (F41).
 */

let fx: EsperaDestrabadaFixture

test.beforeAll(() => {
  fx = createEsperaDestrabadaFixture()
})
test.afterAll(() => {
  cleanupEsperaDestrabada()
})

const panel = (page: Page) => page.getByTestId('entity-waits')
const entry = (page: Page, kind: string) =>
  page.locator(`[data-testid="entity-wait"][data-kind="${kind}"]`)

/** El diálogo de «Cerrar proyecto» (el `Modal` no es un `role=dialog`: se busca por su contenido). */
async function openCloseDialog(page: Page, projectId: string): Promise<void> {
  await page.goto(`/repuestos/proyectos/${projectId}`)
  await page.getByRole('button', { name: 'Cerrar proyecto' }).click()
  await expect(
    page.getByRole('heading', { name: 'Cerrar proyecto' }),
  ).toBeVisible()
}

test.describe.configure({ mode: 'serial' })

test.describe('cerrar el proyecto', () => {
  test('USA: la confirmación dice a quién destraba; cancelar no cierra; confirmar cierra, queda en la bitácora y la ficha lo explica', async ({
    page,
  }) => {
    const v = fx.usaClose
    await openCloseDialog(page, v.projectId)

    // A quién destraba, qué espera y cuántos llegaron.
    const lines = page.getByTestId('confirm-detail')
    await expect(lines).toHaveCount(1)
    await expect(lines).toContainText(
      `Destraba al vehículo ${v.label}, que espera «${fx.phases.awaited}» para pasar a «${fx.phases.usa}»: llegaron 0 de 2.`,
    )

    // Cancelar no toca nada.
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(
      page.getByRole('heading', { name: 'Cerrar proyecto' }),
    ).toHaveCount(0)
    expect(partProjectClosedAt(v.projectId)).toBeNull()
    expect(waitLiftAudit(v.id)).toEqual([])

    // Confirmar cierra, sin pedir otra clave.
    await page.getByRole('button', { name: 'Cerrar proyecto' }).click()
    await expect(page.getByTestId('confirm-detail')).toHaveCount(1)
    await page.getByRole('button', { name: 'Sí, cerrar' }).click()
    await expect(page.getByText('Proyecto cerrado.')).toBeVisible()
    await expect
      .poll(() => partProjectClosedAt(v.projectId), { timeout: 10_000 })
      .not.toBeNull()

    // La bitácora de la entidad: quién, la causa, la fase que la frenaba y cuántos no llegaron.
    expect(waitLiftAudit(v.id)).toEqual([
      {
        cause: 'project_closed',
        actor: fx.ownerName,
        waits: [
          {
            state: fx.phases.usa,
            waits_for: fx.phases.awaited,
            total: 2,
            arrived: 0,
            ended: 0,
            pending: 2,
          },
        ],
      },
    ])
    // El historial de fases (el reloj de la fase) y la fase no se tocaron.
    expect(vehiclePhaseAndTrash(v.id)).toMatchObject({
      trashed: false,
      history: 0,
    })

    // La ficha explica por qué la espera no aplica: el proyecto se cerró, quién y cuándo.
    await page.goto(`/vehiculos/usa/${v.id}`)
    await expect(panel(page)).toBeVisible()
    await expect(panel(page)).toContainText('Esperas a Repuestos')
    const noAplica = entry(page, 'not-applicable')
    await expect(noAplica).toHaveCount(1)
    await expect(noAplica).toContainText(`Para entrar a «${fx.phases.usa}»`)
    await expect(noAplica).toContainText(
      'No aplica: el proyecto de repuestos se cerró el',
    )
    await expect(noAplica).toContainText(`por ${fx.ownerName}`)
    // Y ya no frena.
    await expect(entry(page, 'blocks')).toHaveCount(0)
  })

  test('USA: el repuesto que ya llegó no deja a nadie esperando: el diálogo es el de siempre y no se escribe nada en la bitácora', async ({
    page,
  }) => {
    const v = fx.usaNoOne
    await openCloseDialog(page, v.projectId)
    await expect(
      page.getByText('Cerrar el proyecto lo archiva', { exact: false }),
    ).toBeVisible()
    await expect(page.getByTestId('confirm-details')).toHaveCount(0)
    await expect(page.getByText('Destraba', { exact: false })).toHaveCount(0)
    await page.getByRole('button', { name: 'Sí, cerrar' }).click()
    await expect(page.getByText('Proyecto cerrado.')).toBeVisible()
    await expect
      .poll(() => partProjectClosedAt(v.projectId), { timeout: 10_000 })
      .not.toBeNull()
    expect(waitLiftAudit(v.id)).toEqual([])
  })

  test('China: lo mismo con una unidad: la confirmación nombra la unidad, queda en su bitácora y su ficha lo explica', async ({
    page,
  }) => {
    const u = fx.chinaClose
    await openCloseDialog(page, u.projectId)
    await expect(page.getByTestId('confirm-detail')).toContainText(
      `Destraba a la unidad ${u.label}, que espera «${fx.phases.awaited}» para pasar a «${fx.phases.china}»: llegaron 0 de 2.`,
    )
    await page.getByRole('button', { name: 'Sí, cerrar' }).click()
    await expect(page.getByText('Proyecto cerrado.')).toBeVisible()
    await expect
      .poll(() => waitLiftAudit(u.id).length, { timeout: 10_000 })
      .toBe(1)
    const [row] = waitLiftAudit(u.id)
    expect(row).toMatchObject({
      cause: 'project_closed',
      actor: fx.ownerName,
    })

    await page.goto(`/china/unidades/${u.id}`)
    await expect(panel(page)).toBeVisible()
    const noAplica = entry(page, 'not-applicable')
    await expect(noAplica).toContainText(`Para entrar a «${fx.phases.china}»`)
    await expect(noAplica).toContainText(
      'No aplica: el proyecto de repuestos se cerró el',
    )
    await expect(noAplica).toContainText(`por ${fx.ownerName}`)
  })
})

test.describe('pasar a stock', () => {
  async function passToStock(
    page: Page,
    projectId: string,
    itemId: string,
  ): Promise<void> {
    await page.goto(`/repuestos/proyectos/${projectId}?item=${itemId}`)
    await waitForItemDrawer(page)
    await page.getByRole('button', { name: 'Pasar a stock' }).click()
    await page.getByLabel('¿Por qué pasa a stock?').fill('Sobra para este caso')
    await page.getByRole('button', { name: 'Pasar a stock' }).click()
  }

  test('el primero de dos pendientes pasa sin preguntar; el último —el que faltaba— pide confirmar y deja la fila', async ({
    page,
  }) => {
    const v = fx.usaStock
    const [first, last] = v.itemIds as [string, string]

    // El primero: el otro sigue pendiente, así que no destraba a nadie ni se pregunta nada.
    await passToStock(page, v.projectId, first)
    await expect(page.getByText('Repuesto pasado a stock.')).toBeVisible()
    expect(itemSurplusAt(first)).not.toBeNull()
    expect(waitLiftAudit(v.id)).toEqual([])

    // El último: destraba al vehículo. Cancelar no lo pasa.
    await page.goto(`/repuestos/proyectos/${v.projectId}?item=${last}`)
    await waitForItemDrawer(page)
    await page.getByRole('button', { name: 'Pasar a stock' }).click()
    await page.getByLabel('¿Por qué pasa a stock?').fill('Sobra el último')
    await page.getByRole('button', { name: 'Pasar a stock' }).click()
    await expect(
      page.getByRole('heading', { name: 'Pasar a stock' }),
    ).toBeVisible()
    await expect(page.getByTestId('confirm-detail')).toContainText(
      `Destraba al vehículo ${v.label}, que espera «${fx.phases.awaited}» para pasar a «${fx.phases.usa}»: llegaron 0 de 1.`,
    )
    await page.getByRole('button', { name: 'Cancelar' }).last().click()
    expect(itemSurplusAt(last)).toBeNull()
    expect(waitLiftAudit(v.id)).toEqual([])

    // Confirmar: pasa, y queda la fila con el repuesto y la nota.
    await page.getByRole('button', { name: 'Pasar a stock' }).last().click()
    await page.getByRole('button', { name: 'Sí, pasar a stock' }).click()
    await expect(page.getByText('Repuesto pasado a stock.')).toBeVisible()
    await expect
      .poll(() => itemSurplusAt(last), { timeout: 10_000 })
      .not.toBeNull()
    expect(waitLiftAudit(v.id)).toEqual([
      {
        cause: 'parts_to_stock',
        actor: fx.ownerName,
        waits: [
          {
            state: fx.phases.usa,
            waits_for: fx.phases.awaited,
            total: 1,
            arrived: 0,
            ended: 0,
            pending: 1,
          },
        ],
      },
    ])

    // La ficha: no aplica porque todos sus repuestos pasaron a stock, y quién.
    await page.goto(`/vehiculos/usa/${v.id}`)
    const noAplica = entry(page, 'not-applicable')
    await expect(noAplica).toHaveCount(1)
    await expect(noAplica).toContainText(
      'No aplica: sus repuestos pasaron a stock',
    )
    await expect(noAplica).toContainText(`por ${fx.ownerName}`)
  })
})

test.describe('la ficha', () => {
  test('D7: un vehículo que ya está en la fase y hoy tiene un repuesto que no llegó lo avisa, sin frenarlo', async ({
    page,
  }) => {
    const v = fx.usaInside
    await page.goto(`/vehiculos/usa/${v.id}`)
    await expect(panel(page)).toBeVisible()
    const late = entry(page, 'late-pending')
    await expect(late).toHaveCount(1)
    await expect(late).toContainText(
      `«${fx.phases.usa}» espera repuestos en «${fx.phases.awaited}»`,
    )
    await expect(late).toContainText('Hoy faltan 1 de 1')
    await expect(late).toContainText(
      'se agregó o volvió un repuesto que todavía no llegó',
    )
    await expect(late).toContainText('No lo frena')
  })
})

test.describe('el atajo en el otro sentido: la papelera', () => {
  test('mandar el vehículo a la papelera dice cuántos repuestos dejan de esperarlo, queda en su bitácora y el proyecto lo explica', async ({
    page,
  }) => {
    const v = fx.usaTrash
    await page.goto(`/vehiculos/usa/${v.id}`)
    const acciones = page.locator('details').filter({
      has: page.locator('summary', { hasText: /^\s*Acciones\s*$/ }),
    })
    await acciones.locator('summary').click()
    await acciones.getByRole('button', { name: 'Eliminar' }).click()
    await expect(
      page.getByRole('heading', { name: 'Mandar a la papelera' }),
    ).toBeVisible()

    const notice = page.getByTestId('trash-wait-lift')
    await expect(notice).toBeVisible()
    await expect(notice).toContainText(
      `1 repuesto de «${fx.phases.partWaitsVehicle}» deja de esperar que el vehículo llegue a «${fx.phases.usa}» mientras esté en la papelera.`,
    )
    // No hay otra casilla: es la de siempre para las advertencias.
    await page.getByLabel(/Entiendo lo que se va a esconder/).check()
    await page.getByRole('button', { name: 'Mandar a la papelera' }).click()
    await expect(page.getByText('Vehículo mandado a la papelera')).toBeVisible()
    await expect
      .poll(() => vehiclePhaseAndTrash(v.id).trashed, { timeout: 10_000 })
      .toBe(true)

    expect(waitLiftAudit(v.id)).toEqual([
      {
        cause: 'vehicle_trashed',
        actor: fx.ownerName,
        waits: [
          {
            state: fx.phases.partWaitsVehicle,
            waits_for: fx.phases.usa,
            items: 1,
          },
        ],
      },
    ])

    // El proyecto de repuestos lo dice: mientras no se pueda leer, las esperas al vehículo no aplican.
    await page.goto(`/repuestos/proyectos/${v.projectId}`)
    await expect(page.getByTestId('arrival-wait-note')).toContainText(
      'las esperas de los repuestos a una fase del vehículo no aplican',
    )
  })
})

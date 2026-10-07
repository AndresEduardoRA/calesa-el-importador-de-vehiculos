import { expect, test, type Page } from '@playwright/test'
import {
  cleanupPartsFlowRoleFixture,
  cleanupPartStatesByName,
  createPartsFlowRoleFixture,
  partFlowAuditCount,
  partStateNames,
  partTransitionCount,
  restorePartFlow,
  setAsidePartFlow,
  vehicleFlowCounts,
  type PartsFlowRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B2b (`docs/repuestos-y-flujos.md` §1.1, §1.3, §4.3,
 * §5.3, §12): `/configuracion/flujos` gobierna también el flujo de repuestos.
 *
 *  - OWNER (el `storageState` por defecto): arma desde la UI las doce fases del
 *    Excel con sus transiciones, con el selector `?flujo=repuestos`.
 *  - UN ROL ADITIVO con SOLO `flows.parts.write` (asesor2): entra a la
 *    pantalla, ve sólo la pestaña Repuestos, y un `?flujo=vehiculos` cae a ella.
 *  - BORRAR una fase muestra cuántas transiciones se van, antes de confirmar.
 *
 * Los nombres y el orden de las fases son los del desplegable «Estado» del
 * Excel de origen (COMPRANDO … ENTREGADO CLIENTE), PERDIDO incluido.
 */

const PHASES = [
  'COMPRANDO',
  'EN TRANSITO',
  'RUTA MARITIMA',
  'BODEGA DON JUAN',
  'RUTA AEREA',
  'PUERTO ARICA',
  'SANTA CRUZ',
  'RUTA TALLER',
  'RUTA CAMIONERO',
  'ENTREGADO TALLER',
  'PERDIDO',
  'ENTREGADO CLIENTE',
] as const

const MOBILE_PHASE = 'E2E B2b móvil'

const FINAL = new Set<string>(['ENTREGADO CLIENTE', 'PERDIDO'])

/**
 * El camino es la lista sin PERDIDO: ésa sólo se alcanza como salida desde
 * cualquier fase anterior a la entrega, no es un paso de la cadena.
 */
const CHAIN = PHASES.filter((name) => name !== 'PERDIDO')
/** Las fases desde las que se sale: todas las del camino menos la última. */
const PRE_DELIVERY = CHAIN.slice(0, -1)

function chainTargetOf(name: string): string {
  return CHAIN[CHAIN.indexOf(name as (typeof CHAIN)[number]) + 1] as string
}

async function openPartsFlow(page: Page) {
  await page.goto('/configuracion/flujos?flujo=repuestos')
  await expect(
    page.getByRole('heading', { name: 'El camino del repuesto' }),
  ).toBeVisible()
}

/** El nodo de «El camino» o de las salidas, por nombre. */
function phaseButton(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(`\\b${name}\\b`) }).first()
}

async function createPhase(page: Page, name: string) {
  await page.getByRole('button', { name: 'Nueva fase' }).click()
  // El modal no declara role="dialog" y `Field` no asocia su label: se ubica
  // por el campo oculto de orden que sólo tiene este formulario.
  const form = page.locator('form', {
    has: page.locator('input[name="sort_order"]'),
  })
  await form.locator('input[name="name"]').fill(name)
  if (name === PHASES[0]) {
    await form.locator('input[name="is_initial"]').check()
  }
  if (FINAL.has(name)) {
    await form.locator('input[name="is_final"]').check()
  }
  await form.getByRole('button', { name: /Crear/ }).click()
  await expect(form).toBeHidden()
}

async function addExit(page: Page, from: string, to: string) {
  await phaseButton(page, from).click()
  await page.getByRole('button', { name: 'Añadir salida' }).click()
  await page.getByLabel('Fase destino').selectOption({ label: to })
  const before = partTransitionCount()
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  await expect.poll(() => partTransitionCount()).toBe(before + 1)
}

test.describe('owner', () => {
  // El seed trae el flujo de repuestos de producción, con estas mismas doce fases: el spec
  // lo arma desde cero, así que lo aparta y lo devuelve.
  test.beforeAll(() => {
    setAsidePartFlow()
    cleanupPartStatesByName(PHASES)
  })
  test.afterAll(() => {
    cleanupPartStatesByName(PHASES)
    restorePartFlow()
  })

  test('arma las doce fases del Excel con sus transiciones, borra una y ve cuántas transiciones se van', async ({
    page,
  }) => {
    test.setTimeout(300_000)
    const vehicles = vehicleFlowCounts()
    // La bitácora es persistente: se mide lo que ESTE spec agrega, no el total.
    const deletedBefore = partFlowAuditCount('state_deleted')

    // ── El selector: las dos pestañas y la de repuestos activa ──────────────
    await page.goto('/configuracion/flujos')
    const tabs = page.getByRole('navigation', { name: 'Flujo' })
    await expect(
      page.getByRole('heading', { name: 'El camino del vehículo' }),
    ).toBeVisible()
    await expect(
      tabs.getByRole('link', { name: 'USA', exact: true }),
    ).toHaveAttribute('aria-current', 'page')
    await tabs.getByRole('link', { name: 'Repuestos' }).click()
    await page.waitForURL('**/configuracion/flujos?flujo=repuestos')
    await expect(
      page.getByRole('heading', { name: 'El camino del repuesto' }),
    ).toBeVisible()
    await expect(tabs.getByRole('link', { name: 'Repuestos' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // ── Las doce fases ──────────────────────────────────────────────────────
    for (const name of PHASES) {
      await createPhase(page, name)
      await expect.poll(() => partStateNames()).toContain(name)
    }
    expect(partStateNames()).toEqual([...PHASES])

    // ── Las transiciones: el camino y la salida a PERDIDO desde cada fase ───
    for (const name of PRE_DELIVERY) {
      await addExit(page, name, chainTargetOf(name))
      await addExit(page, name, 'PERDIDO')
    }
    expect(partTransitionCount()).toBe(PRE_DELIVERY.length * 2)

    // «Revisar» las ve completas: ninguna fase sin salida ni inalcanzable.
    await page.reload()
    await expect(page.getByText('Ninguna fase quedó sin salida')).toBeVisible()
    await expect(page.getByText(/inalcanzable/)).toHaveCount(0)
    // El chequeo de umbral es de vehículos.
    await expect(page.getByText(/usan el umbral por defecto/)).toHaveCount(0)

    // ── El inspector de repuestos: sin lo que es de vehículos ───────────────
    await phaseButton(page, 'RUTA AEREA').click()
    await expect(page.getByText('Qué pide para entrar')).toBeVisible()
    await expect(
      page.getByText('Quién puede mover un repuesto hasta acá'),
    ).toBeVisible()
    for (const absent of [
      'Participación en logística',
      'Alerta por demora',
      'Vitrina del sitio público',
      'Portal del cliente',
    ]) {
      // Encabezados: el inspector titula sus secciones con un `h3`. El panel
      // «Ajustes del flujo» (F1) sí nombra las cuatro reglas, apagadas y como
      // «no disponible en este flujo», pero en un párrafo, no en una sección.
      await expect(page.getByRole('heading', { name: absent })).toHaveCount(0)
    }
    await expect(page.getByText('No disponible en este flujo')).toHaveCount(4)

    // ── Borrar una fase: cuenta lo que se va ANTES de confirmar ────────────
    // PUERTO ARICA llega desde RUTA AEREA (PERDIDO no entra a ella) y sale a
    // SANTA CRUZ y a PERDIDO: 1 + 2 = 3.
    await phaseButton(page, 'PUERTO ARICA').click()
    await expect(
      page.getByText('Al borrarla se van también 3 transiciones'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Borrar fase' }).click()
    await expect(
      page.getByText('Con ella se van 3 transiciones.'),
    ).toBeVisible()
    // Cancelar no borra nada.
    await page.getByRole('button', { name: 'Cancelar' }).click()
    expect(partStateNames()).toContain('PUERTO ARICA')
    expect(partTransitionCount()).toBe(PRE_DELIVERY.length * 2)

    await page.getByRole('button', { name: 'Borrar fase' }).click()
    await page.getByRole('button', { name: 'Borrar', exact: true }).click()
    await expect.poll(() => partStateNames()).not.toContain('PUERTO ARICA')
    // Se fueron exactamente las 3 que el diálogo dijo, y quedó el registro.
    expect(partTransitionCount()).toBe(PRE_DELIVERY.length * 2 - 3)
    expect(partFlowAuditCount('state_deleted')).toBe(deletedBefore + 1)

    // ── Lo de vehículos no se movió, y su historial no ve nada de esto ─────
    expect(vehicleFlowCounts()).toEqual(vehicles)
    await page.goto('/configuracion/flujos?flujo=vehiculos')
    await page.getByRole('radio', { name: 'Historial de cambios' }).click()
    await expect(page.getByText('COMPRANDO')).toHaveCount(0)
    await expect(page.getByText('PUERTO ARICA')).toHaveCount(0)
    // Y el de repuestos sí las ve.
    await openPartsFlow(page)
    await page.getByRole('radio', { name: 'Historial de cambios' }).click()
    await expect(page.getByText('Estado eliminado').first()).toBeVisible()
    await expect(page.getByText('PUERTO ARICA').first()).toBeVisible()
  })
})

test.describe('un rol aditivo con sólo flows.parts.write', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let fixture: PartsFlowRoleFixture

  test.beforeAll(() => {
    cleanupPartStatesByName([MOBILE_PHASE])
    fixture = createPartsFlowRoleFixture()
  })
  test.afterAll(() => {
    cleanupPartStatesByName([MOBILE_PHASE])
    cleanupPartsFlowRoleFixture(fixture)
  })

  test('entra, ve sólo la pestaña repuestos, un ?flujo=vehiculos cae a ella y puede editar; a 390 px no scrollea de lado', async ({
    page,
  }) => {
    await loginAs(page, fixture.advisorEmail)

    // Asesor de rol base: sin el ítem de Configuración del hub, pero la
    // pantalla lo recibe por la clave.
    const res = await page.goto('/configuracion/flujos?flujo=repuestos')
    expect(res?.status()).toBe(200)
    const tabs = page.getByRole('navigation', { name: 'Flujo' })
    await expect(tabs.getByRole('link', { name: 'Repuestos' })).toBeVisible()
    await expect(
      tabs.getByRole('link', { name: 'USA', exact: true }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: 'El camino del repuesto' }),
    ).toBeVisible()
    // Edita: tiene la clave de esta pestaña.
    await expect(page.getByRole('button', { name: 'Nueva fase' })).toBeVisible()

    // Un ?flujo= que no puede ver cae a la pestaña que sí: sin 404 ni vacío.
    for (const url of [
      '/configuracion/flujos?flujo=vehiculos',
      '/configuracion/flujos',
      '/configuracion/flujos?flujo=motos',
    ]) {
      const r = await page.goto(url)
      expect(r?.status(), url).toBe(200)
      await expect(
        page.getByRole('heading', { name: 'El camino del repuesto' }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'El camino del vehículo' }),
      ).toHaveCount(0)
    }

    // Edita de verdad: crea una fase (la RPC pide flows.parts.write, y es la
    // única clave que este rol tiene).
    await page.getByRole('button', { name: 'Nueva fase' }).click()
    const form = page.locator('form', {
      has: page.locator('input[name="sort_order"]'),
    })
    await form.locator('input[name="name"]').fill(MOBILE_PHASE)
    await form.getByRole('button', { name: /Crear/ }).click()
    await expect(form).toBeHidden()
    await expect.poll(() => partStateNames()).toContain(MOBILE_PHASE)

    // Teléfono: con el inspector y el editor de la regla de roles abiertos
    // (lo más ancho de la pantalla) no hay scroll horizontal.
    await page.setViewportSize({ width: 390, height: 844 })
    await openPartsFlow(page)
    await expect(tabs.getByRole('link', { name: 'Repuestos' })).toBeVisible()
    await phaseButton(page, MOBILE_PHASE).click()
    await expect(
      page.getByText('Quién puede mover un repuesto hasta acá'),
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Editar', exact: true })
      .first()
      .click()
    await expect(page.getByText('Roles que pueden mover')).toBeVisible()
    // Cualquier rol se ofrece, también los de sistema, y no hay casilla de asesor.
    await expect(page.getByLabel('Dueño')).toBeVisible()
    await expect(page.getByText('Los asesores pueden')).toHaveCount(0)
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test.describe('un asesor sin ninguna de las dos claves', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('notFound(): no hay pantalla que mostrar', async ({ page }) => {
    await loginAs(page, 'asesor3@importadora.bo')
    for (const url of [
      '/configuracion/flujos',
      '/configuracion/flujos?flujo=repuestos',
    ]) {
      const res = await page.goto(url)
      expect(res?.status(), url).toBe(404)
    }
  })
})

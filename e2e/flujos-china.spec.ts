import { expect, test, type Page } from '@playwright/test'
import {
  chinaFlowAuditCount,
  chinaRpcError,
  chinaStateIdByName,
  chinaStateNames,
  chinaTransitionCount,
  cleanupChinaFlowRoleFixture,
  cleanupChinaStatesByName,
  createChinaFlowRoleFixture,
  partFlowCounts,
  removeAdminKey,
  restoreAdminKey,
  vehicleFlowCounts,
  type ChinaFlowRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de C1 (`docs/flujos-por-origen.md` §1.3, §6.3, §6.6, §12): el flujo
 * China se arma desde `/configuracion/flujos`, y sólo con su clave.
 *
 *  - OWNER (el `storageState` por defecto): ve la pestaña China entre USA y Repuestos, arma
 *    fases con sus transiciones, ve lo que cada una pide (nada todavía) y borra una contando lo
 *    que se va. USA y Repuestos no se mueven.
 *  - Un documento sí se puede pedir en China desde C5 (con su catálogo propio): la base pide el tipo
 *    (23502) en vez de rechazar el documento entero (22023), que era lo de C1.
 *  - UN ROL ADITIVO con SOLO `flows.china.write`: ve sólo la pestaña China y puede editarla.
 *  - QUITARLE LA CLAVE AL ÚLTIMO ROL no se puede, y el interruptor lo dice antes.
 *  - Un asesor sin ninguna clave de flujo: 404.
 */

const PHASES = [
  'E2E C1 PAGADO',
  'E2E C1 EN FABRICA',
  'E2E C1 EN PUERTO CHINA',
  'E2E C1 ENTREGADO',
  'E2E C1 PERDIDO',
] as const
const MOBILE_PHASE = 'E2E C1 móvil'
const FINAL = new Set<string>(['E2E C1 ENTREGADO', 'E2E C1 PERDIDO'])

const KEY = 'flows.china.write'
const KEY_NAME = 'Configurar el flujo China'

async function openChinaFlow(page: Page) {
  await page.goto('/configuracion/flujos?flujo=china')
  await expect(
    page.getByRole('heading', { name: 'El camino de la unidad China' }),
  ).toBeVisible()
}

function phaseButton(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(`\\b${name}\\b`) }).first()
}

async function createPhase(page: Page, name: string) {
  await page.getByRole('button', { name: 'Nueva fase' }).click()
  // El modal no declara role="dialog": se ubica por el campo oculto de orden.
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
  const before = chinaTransitionCount()
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  await expect.poll(() => chinaTransitionCount()).toBe(before + 1)
}

test.describe('owner', () => {
  test.beforeAll(() => cleanupChinaStatesByName(PHASES))
  test.afterAll(() => cleanupChinaStatesByName(PHASES))

  test('ve la pestaña China entre USA y Repuestos, arma fases con transiciones, un documento no se pide, y borra una contando lo que se va', async ({
    page,
  }) => {
    test.setTimeout(300_000)
    const usa = vehicleFlowCounts()
    const parts = partFlowCounts()
    const deletedBefore = chinaFlowAuditCount('state_deleted')

    // ── El selector: tres pestañas, en orden, y China activa al abrirla ────
    await page.goto('/configuracion/flujos')
    const tabs = page.getByRole('navigation', { name: 'Flujo' })
    await expect(tabs.getByRole('link')).toHaveText([
      'USA',
      'China',
      'Repuestos',
    ])
    await tabs.getByRole('link', { name: 'China' }).click()
    await page.waitForURL('**/configuracion/flujos?flujo=china')
    await expect(
      page.getByRole('heading', { name: 'El camino de la unidad China' }),
    ).toBeVisible()
    await expect(tabs.getByRole('link', { name: 'China' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // ── Las fases, y el camino y la salida a PERDIDO ───────────────────────
    for (const name of PHASES) {
      await createPhase(page, name)
      await expect.poll(() => chinaStateNames()).toContain(name)
    }
    expect(chinaStateNames()).toEqual([...PHASES])
    const chain = PHASES.filter((n) => n !== 'E2E C1 PERDIDO')
    for (const [i, name] of chain.slice(0, -1).entries()) {
      await addExit(page, name, chain[i + 1] as string)
      await addExit(page, name, 'E2E C1 PERDIDO')
    }
    expect(chinaTransitionCount()).toBe((chain.length - 1) * 2)

    await page.reload()
    await expect(page.getByText('Ninguna fase quedó sin salida')).toBeVisible()
    await expect(page.getByText(/inalcanzable/)).toHaveCount(0)

    // ── El inspector de China: lo suyo, sin lo que es de USA ───────────────
    await phaseButton(page, 'E2E C1 EN FABRICA').click()
    await expect(page.getByText('Qué pide para entrar')).toBeVisible()
    await expect(
      page.getByText('Quién puede mover una unidad hasta acá'),
    ).toBeVisible()
    // Desde C2 hay datos para pedir (las ocho claves unit.*): ya no dice «nada que pedir» y
    // «Agregar» está. El documento llegó con C5 y la espera con C6 (la mide `flujos-china-conexiones.spec.ts`).
    await expect(
      page.getByText(/Todavía no hay nada que pedir en una fase de este flujo/),
    ).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Agregar' })).toBeVisible()
    for (const absent of [
      'Participación en logística',
      'Alerta por demora',
      'Vitrina del sitio público',
      'Portal del cliente',
    ]) {
      await expect(page.getByRole('heading', { name: absent })).toHaveCount(0)
    }
    // Desde D1 la demora SÍ está disponible en China (nace apagada: el interruptor está y la
    // sección del inspector no); las otras tres siguen sin lector. `demora-china.spec.ts` la mide.
    await expect(page.getByText('No disponible en este flujo')).toHaveCount(3)
    await expect(
      page.getByRole('switch', { name: 'Alerta por demora: apagada' }),
    ).toBeVisible()
    // El bloque «Transporte» de la pestaña llega con C3 (la unidad ya tiene transporte que
    // ofrecerle): C1 afirmaba que no estaba. Lo que muestra lo mide `china-pantallas.spec.ts`.
    await expect(
      page.getByRole('heading', { name: 'Transporte' }),
    ).toBeVisible()

    // ── Un requisito de documento se acepta (C5): sin tipo, la base lo pide ────────────────────────
    // En C1 se rechazaba el documento entero (22023: «no existen aún»); desde C5 se valida como en
    // Repuestos —tipo exigido, 23502—. El flujo completo lo mide `china-documentos.spec.ts`.
    const stateId = chinaStateIdByName('E2E C1 EN FABRICA')
    expect(
      chinaRpcError(
        'owner@importadora.bo',
        `select public.add_china_unit_state_requirement(p_state_id => '${stateId}'::uuid, p_kind => 'document')`,
      ),
    ).toBe('Elegí qué documento pide este requisito.')

    // ── Borrar una fase: cuenta lo que se va ANTES de confirmar ────────────
    // EN PUERTO CHINA llega desde EN FABRICA y sale a ENTREGADO y a PERDIDO
    // (PERDIDO no entra a ella): 1 + 2 = 3.
    await phaseButton(page, 'E2E C1 EN PUERTO CHINA').click()
    await expect(
      page.getByText('Al borrarla se van también 3 transiciones'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Borrar fase' }).click()
    await expect(
      page.getByText('Con ella se van 3 transiciones.'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    expect(chinaStateNames()).toContain('E2E C1 EN PUERTO CHINA')

    await page.getByRole('button', { name: 'Borrar fase' }).click()
    await page.getByRole('button', { name: 'Borrar', exact: true }).click()
    await expect
      .poll(() => chinaStateNames())
      .not.toContain('E2E C1 EN PUERTO CHINA')
    expect(chinaTransitionCount()).toBe((chain.length - 1) * 2 - 3)
    expect(chinaFlowAuditCount('state_deleted')).toBe(deletedBefore + 1)

    // ── USA y Repuestos no se movieron, y sus historiales no ven nada de esto
    expect(vehicleFlowCounts()).toEqual(usa)
    expect(partFlowCounts()).toEqual(parts)
    for (const flujo of ['usa', 'repuestos']) {
      await page.goto(`/configuracion/flujos?flujo=${flujo}`)
      await page.getByRole('radio', { name: 'Historial de cambios' }).click()
      await expect(page.getByText('E2E C1 PAGADO')).toHaveCount(0)
      await expect(page.getByText('E2E C1 EN PUERTO CHINA')).toHaveCount(0)
    }
    // Y el de China sí las ve.
    await openChinaFlow(page)
    await page.getByRole('radio', { name: 'Historial de cambios' }).click()
    await expect(page.getByText('Estado eliminado').first()).toBeVisible()
    await expect(page.getByText('E2E C1 EN PUERTO CHINA').first()).toBeVisible()
  })
})

test.describe('un rol aditivo con sólo flows.china.write', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  let fixture: ChinaFlowRoleFixture

  test.beforeAll(() => {
    cleanupChinaStatesByName([MOBILE_PHASE])
    fixture = createChinaFlowRoleFixture()
  })
  test.afterAll(() => {
    cleanupChinaStatesByName([MOBILE_PHASE])
    cleanupChinaFlowRoleFixture(fixture)
  })

  test('entra, ve sólo la pestaña China, cualquier otro ?flujo= cae a ella y puede editar; a 390 px no scrollea de lado', async ({
    page,
  }) => {
    await loginAs(page, fixture.advisorEmail)

    const res = await page.goto('/configuracion/flujos?flujo=china')
    expect(res?.status()).toBe(200)
    const tabs = page.getByRole('navigation', { name: 'Flujo' })
    await expect(tabs.getByRole('link')).toHaveText(['China'])
    await expect(
      page.getByRole('heading', { name: 'El camino de la unidad China' }),
    ).toBeVisible()
    // Edita: tiene la clave de esta pestaña.
    await expect(page.getByRole('button', { name: 'Nueva fase' })).toBeVisible()

    // Un ?flujo= que no puede ver cae a la pestaña que sí: sin 404 ni vacío.
    for (const url of [
      '/configuracion/flujos?flujo=vehiculos',
      '/configuracion/flujos?flujo=repuestos',
      '/configuracion/flujos',
    ]) {
      const r = await page.goto(url)
      expect(r?.status(), url).toBe(200)
      await expect(
        page.getByRole('heading', { name: 'El camino de la unidad China' }),
      ).toBeVisible()
    }

    // Edita de verdad: crea una fase (la RPC pide flows.china.write, la única clave que tiene).
    await page.getByRole('button', { name: 'Nueva fase' }).click()
    const form = page.locator('form', {
      has: page.locator('input[name="sort_order"]'),
    })
    await form.locator('input[name="name"]').fill(MOBILE_PHASE)
    await form.getByRole('button', { name: /Crear/ }).click()
    await expect(form).toBeHidden()
    await expect.poll(() => chinaStateNames()).toContain(MOBILE_PHASE)

    // Y no escribe USA ni Repuestos aunque llame a sus RPC a mano.
    for (const call of [
      `select public.create_vehicle_state('E2E C1 intruso USA')`,
      `select public.create_part_state('E2E C1 intruso Rep')`,
    ]) {
      expect(chinaRpcError(fixture.advisorEmail, call), call).toMatch(
        /No tenés permiso/,
      )
    }

    // Teléfono: con el inspector y el editor de la regla de roles abiertos (lo más
    // ancho de la pantalla) no hay scroll horizontal.
    await page.setViewportSize({ width: 390, height: 844 })
    await openChinaFlow(page)
    await phaseButton(page, MOBILE_PHASE).click()
    await expect(
      page.getByText('Quién puede mover una unidad hasta acá'),
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Editar', exact: true })
      .first()
      .click()
    await expect(page.getByText('Roles que pueden mover')).toBeVisible()
    // La clave de mover existe desde C2, pero con el editor recién abierto no hay ningún rol
    // elegido: no hay nada que avisar.
    await expect(page.getByText(/Nadie puede mover/)).toHaveCount(0)
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test('la última clave protegida no se puede apagar y dice por qué (el guardián, espejado)', async ({
  page,
}) => {
  const had = removeAdminKey(KEY)
  try {
    await page.goto('/configuracion/roles')
    // El dueño es ahora el único con la clave.
    await expect(page.getByRole('switch', { name: KEY_NAME })).toBeDisabled()
    await expect(
      page.getByText(`Es el último rol con «${KEY_NAME}»`),
    ).toBeVisible()
  } finally {
    restoreAdminKey(KEY, had)
  }
})

test.describe('un asesor sin ninguna clave de flujo', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('notFound(): no hay pantalla que mostrar', async ({ page }) => {
    await loginAs(page, 'asesor3@importadora.bo')
    for (const url of [
      '/configuracion/flujos',
      '/configuracion/flujos?flujo=china',
    ]) {
      const res = await page.goto(url)
      expect(res?.status(), url).toBe(404)
    }
  })
})

import { expect, test, type Page } from '@playwright/test'
import {
  cleanupDemoraFixture,
  createDemoraFixture,
  runStalledCron,
  showcaseMarkedPhaseNames,
  usaStaleAlertInDb,
  type DemoraFixture,
} from './fixtures/db'

/**
 * F1 de `docs/DECISIONES.md` › «Flujos por origen» y la decisión del 2026-10-03: la
 * regla «alerta por demora» de USA, encendida y apagada desde
 * `/configuracion/flujos`, y los tres lectores del umbral —el cron
 * `notify_stalled_logistics_vehicles`, el KPI «Trabados» del dashboard
 * (`admin-operations.ts`) y la cifra «Vehículos trabados» de Medición
 * (`logistics-metrics.ts`)— dando **el mismo número**, con la regla encendida y
 * con la regla apagada.
 *
 * La fixture envejece N vehículos que ya están en fase de logística (20 a 20+N-1
 * días en su fase) y no toca nada más: con el umbral por defecto de la semilla
 * (15 días) el número que los tres tienen que dar es exactamente N.
 *
 * Como OWNER (el `storageState` por defecto), por la pantalla de verdad.
 */
let fixture: DemoraFixture

test.beforeEach(() => {
  fixture = createDemoraFixture(6)
})

test.afterEach(() => {
  cleanupDemoraFixture()
})

/** El número de un KPI de `KpiTileButton`: «6 Trabados» → 6. */
async function dashboardStalled(page: Page): Promise<number> {
  await page.goto('/dashboard')
  const tile = page.locator('button', { hasText: 'Trabados' }).first()
  await expect(tile).toBeVisible()
  const text = (await tile.textContent()) ?? ''
  return Number(/\d+/.exec(text)?.[0])
}

/** La cifra principal de «Vehículos trabados» de Medición. */
async function panelStalled(page: Page): Promise<number> {
  await page.goto('/logistica/medicion')
  const value = page
    .locator('p.kicker', { hasText: 'Vehículos trabados' })
    .locator('xpath=../following-sibling::p[1]')
  await expect(value).toBeVisible()
  return Number((await value.textContent())?.trim())
}

/** Las pestañas de flujo (no el ítem «Repuestos» del menú lateral). */
function flowTabs(page: Page) {
  return page.getByLabel('Flujo', { exact: true })
}

async function alertSwitch(page: Page) {
  await page.goto('/configuracion/flujos?flujo=usa')
  return page.getByRole('switch', { name: /^Alerta por demora:/ })
}

test('el cron, el dashboard y el panel dan el mismo número con la alerta encendida y con la alerta apagada', async ({
  page,
}) => {
  // ── Encendida (sin fila en flow_settings: es lo de hoy) ─────────────────
  expect(usaStaleAlertInDb()).toBeNull()
  const cronOn = runStalledCron()
  const dashOn = await dashboardStalled(page)
  const panelOn = await panelStalled(page)
  expect({ cronOn, dashOn, panelOn }).toEqual({
    cronOn: fixture.stalled,
    dashOn: fixture.stalled,
    panelOn: fixture.stalled,
  })

  // ── Se apaga desde la pantalla, con la confirmación que lo cuenta ───────
  const toggle = await alertSwitch(page)
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(page.getByText('deja de avisar')).toBeVisible()
  await page.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect(
    page.getByRole('switch', { name: /^Alerta por demora: apagada/ }),
  ).toHaveAttribute('aria-checked', 'false')
  expect(usaStaleAlertInDb()).toBe(false)

  const cronOff = runStalledCron()
  const dashOff = await dashboardStalled(page)
  const panelOff = await panelStalled(page)
  expect({ cronOff, dashOff, panelOff }).toEqual({
    cronOff: 0,
    dashOff: 0,
    panelOff: 0,
  })
  // Medición lo dice en el pie de «Vehículos trabados» (y otra vez en su resumen).
  await expect(
    page.getByText('La alerta por demora está apagada').first(),
  ).toBeVisible()

  // ── Y se vuelve a encender: los tres vuelven a N ────────────────────────
  const toggleAgain = await alertSwitch(page)
  await toggleAgain.click()
  await expect(page.getByText('Desde mañana')).toBeVisible()
  await page.getByRole('button', { name: 'Encender', exact: true }).click()
  await expect(
    page.getByRole('switch', { name: /^Alerta por demora: encendida/ }),
  ).toHaveAttribute('aria-checked', 'true')
  expect(usaStaleAlertInDb()).toBe(true)

  const cronBack = runStalledCron()
  const dashBack = await dashboardStalled(page)
  const panelBack = await panelStalled(page)
  expect({ cronBack, dashBack, panelBack }).toEqual({
    cronBack: fixture.stalled,
    dashBack: fixture.stalled,
    panelBack: fixture.stalled,
  })
})

test('con flow_settings vacía /configuracion/flujos es el de siempre, y ?flujo=vehiculos sigue funcionando como usa', async ({
  page,
}) => {
  expect(usaStaleAlertInDb()).toBeNull()
  await page.goto('/configuracion/flujos?flujo=vehiculos')
  await expect(
    page.getByRole('heading', { name: 'El camino del vehículo USA' }),
  ).toBeVisible()
  await expect(
    flowTabs(page).getByRole('link', { name: 'USA', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  // China tiene su pestaña desde C1, entre USA y Repuestos.
  await expect(flowTabs(page).getByRole('link')).toHaveText([
    'USA',
    'China',
    'Repuestos',
  ])
  for (const label of [
    'Participación en logística',
    'Alerta por demora',
    'Vitrina del sitio',
    'Portal del cliente',
  ]) {
    await expect(
      page.getByRole('switch', { name: new RegExp(`^${label}:`) }),
    ).toHaveAttribute('aria-checked', 'true')
  }
  // Leer no crea la fila: sigue sin haber ninguna.
  expect(usaStaleAlertInDb()).toBeNull()

  // Repuestos: las cuatro reglas, apagadas y con su motivo.
  await flowTabs(page)
    .getByRole('link', { name: 'Repuestos', exact: true })
    .click()
  await expect(page.getByText('No disponible en este flujo')).toHaveCount(4)
})

test('apagar la vitrina con fases marcadas no se ofrece: se dice qué desmarcar', async ({
  page,
}) => {
  await page.goto('/configuracion/flujos?flujo=usa')
  const showcase = page.getByRole('switch', { name: /^Vitrina del sitio:/ })
  await expect(showcase).toBeDisabled()
  // Las fases marcadas son las del seed (producción): la frase las nombra como la pantalla.
  const marked = showcaseMarkedPhaseNames()
  expect(marked.length).toBeGreaterThan(0)
  const quoted = marked.map((n) => `«${n}»`)
  const names =
    quoted.length <= 1
      ? quoted.join('')
      : `${quoted.slice(0, -1).join(', ')} y ${quoted[quoted.length - 1]}`
  await expect(
    page.getByText(`Para apagarla, desmarcá primero ${names}.`),
  ).toBeVisible()
})

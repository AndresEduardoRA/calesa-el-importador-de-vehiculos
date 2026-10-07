import { expect, test, type Page } from '@playwright/test'
import {
  cleanupProyectoFixture,
  createProyectoFixture,
  deleteWaitsByHand,
  insertWaitsByHand,
  restoreUsaWaitsOnParts,
  setAsideUsaWaitsOnParts,
  waitCounts,
  type ProyectoFixture,
} from './fixtures/db'

/**
 * Verificación en vivo de E1 (`docs/flujos-por-origen.md` §3.2, §12): una espera
 * insertada a mano **no cambia ningún número** de la cadena, la bandeja, el
 * explicador, el dashboard, flujos, la ficha de un vehículo ni la hoja de
 * repuestos. Nadie la evalúa todavía (E2) y nadie la muestra (E3): cada pantalla
 * tiene que verse EXACTAMENTE igual con ellas que sin ellas.
 *
 * **Desde E3 las dos pestañas de `/configuracion/flujos` SÍ las muestran** («Espera a
 * otro flujo» en cada fase, el bloque «Conexiones»): son las dos únicas pantallas que
 * tienen que cambiar, y el spec lo exige —que no cambien sería que la pantalla no las
 * ve—. Las otras siete siguen idénticas.
 *
 * **Desde E2 la espera se evalúa**, y este spec sigue en pie por una razón concreta: la fixture
 * (B4b) no tiene ningún repuesto PENDIENTE en un proyecto vinculado a un vehículo —el único,
 * `capo`, está en una fase final: «terminó sin llegar»—, así que ninguna espera aplica con
 * efecto y las nueve pantallas siguen iguales. Es una prueba de que **una espera que no aplica
 * no cambia nada**; la que sí aplica (con sus números, en los dos sentidos) es
 * `flujos-esperas-evaluadas.spec.ts`.
 *
 * Se mide por el texto entero de cada pantalla (no por un número elegido): si un
 * lector contara una espera como requisito, como documento o como bloqueo, algo
 * del texto cambiaría. Como OWNER (el `storageState` por defecto), por la
 * pantalla de verdad. La fixture es la de B4b (fases y proyectos de repuestos de
 * prueba); las esperas se escriben por `psql` en las dos tablas, en todas las
 * fases de USA de la semilla y en todas las de la fixture de repuestos.
 */
let fx: ProyectoFixture

test.beforeEach(() => {
  fx = createProyectoFixture()
  // El seed trae una espera de USA hacia Repuestos; el spec cuenta las que escribe él.
  setAsideUsaWaitsOnParts()
})

test.afterEach(() => {
  // Primero las esperas: la FK de la fase esperada es RESTRICT.
  deleteWaitsByHand()
  cleanupProyectoFixture()
  restoreUsaWaitsOnParts()
})

test.afterAll(() => {
  deleteWaitsByHand()
  cleanupProyectoFixture()
  restoreUsaWaitsOnParts()
})

/** El texto de un contenedor una vez que dejó de cambiar (dos lecturas seguidas iguales). */
async function settledText(page: Page, selector: string): Promise<string> {
  const locator = page.locator(selector).first()
  await expect(locator).toBeVisible()
  let previous = ''
  for (let i = 0; i < 20; i++) {
    const current = (await locator.innerText()).replace(/\s+/g, ' ').trim()
    if (current === previous && current.length > 0) {
      return normalize(current)
    }
    previous = current
    await page.waitForTimeout(250)
  }
  return normalize(previous)
}

/** Lo único que cambia solo con el tiempo: «hace 3 min», «hace 2 h». */
function normalize(text: string): string {
  return text.replace(
    /hace \d+ ?(?:s|seg|min|h|d|días?|horas?|minutos?)\b/gi,
    'hace N',
  )
}

async function screen(page: Page, url: string): Promise<string> {
  await page.goto(url)
  return settledText(page, 'main')
}

/** El drawer «Cómo funciona la logística»: el explicador de flujo, con los requisitos de cada fase. */
async function explainer(page: Page): Promise<string> {
  await page.goto('/logistica/cadena')
  await page.getByRole('button', { name: 'Cómo funciona la logística' }).click()
  const dialog = page.getByRole('dialog', {
    name: 'Cómo funciona la logística',
  })
  await expect(dialog).toBeVisible()
  // Espera a que los datos carguen (el spinner se va).
  await expect(dialog.locator('svg.animate-spin')).toHaveCount(0)
  const text = await settledText(page, '[role="dialog"]')
  await page.keyboard.press('Escape')
  return text
}

async function captureScreens(page: Page): Promise<Record<string, string>> {
  const urls: Record<string, string> = {
    dashboard: '/dashboard',
    bandeja: '/logistica',
    cadena: '/logistica/cadena',
    medicion: '/logistica/medicion',
    flujosUsa: '/configuracion/flujos?flujo=usa',
    flujosRepuestos: '/configuracion/flujos?flujo=repuestos',
    fichaVehiculo: `/vehiculos/usa/${fx.vehicles.live}`,
    hojaRepuestos: `/repuestos/proyectos/${fx.projects.main}`,
    hojaRepuestosVinculado: `/repuestos/proyectos/${fx.projects.linked}`,
  }
  const out: Record<string, string> = {}
  for (const [name, url] of Object.entries(urls)) {
    out[name] = await screen(page, url)
  }
  out['explicador'] = await explainer(page)
  return out
}

test('una espera bloqueante insertada a mano no cambia ningún número ni ninguna pantalla', async ({
  page,
}) => {
  const before = await captureScreens(page)
  // La comparación tiene qué comparar: ninguna pantalla vino vacía.
  for (const [name, text] of Object.entries(before)) {
    expect(text.length, `${name} vino casi vacía`).toBeGreaterThan(100)
  }

  const written = insertWaitsByHand(fx)
  // Y las esperas existen de verdad, de los dos lados.
  expect(written.vehicleSide).toBeGreaterThan(10)
  expect(written.partSide).toBe(4)
  expect(waitCounts()).toEqual(written)

  const after = await captureScreens(page)
  // Las dos pantallas de configuración muestran las esperas (E3): cambian, y dicen cuáles.
  const SHOW_WAITS = ['flujosUsa', 'flujosRepuestos']
  for (const name of Object.keys(before)) {
    if (SHOW_WAITS.includes(name)) {
      expect(after[name], `${name} no mostró las esperas`).not.toBe(
        before[name],
      )
      expect(after[name]).toContain('Este flujo espera a…')
      continue
    }
    expect(after[name], `${name} cambió por una espera`).toBe(before[name])
  }
  expect(before['flujosUsa']).toContain(
    'Ninguna fase de este flujo espera a una fase de Repuestos.',
  )
})

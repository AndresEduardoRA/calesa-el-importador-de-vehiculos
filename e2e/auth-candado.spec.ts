import { expect, test } from '@playwright/test'
import {
  cleanupDealerVehicles,
  DEALER_VEHICLE_PREFIX,
  seedDealerVehicle,
} from './fixtures/db'

/**
 * El candado de auth de supabase-js (`navigator.locks`) retenido por otro documento del mismo origen no
 * deja la app sin cargar: a los 5 s se roba (`lockAcquireTimeout`, `src/lib/supabase/client.ts`).
 *
 * Causa de que antes no se robara nunca: supabase-js 2.106.1 le pasa a auth-js `lockAcquireTimeout: undefined`
 * y eso pisa el 5000 por defecto; sin temporizador, `initialize()` esperaba el candado para siempre y toda
 * lectura del navegador (la lista, la campanita) esperaba detrás. Diagnóstico completo, con versión y línea:
 * `docs/diagnostico-candado-auth.md`.
 *
 * El retenedor es un documento del mismo origen **sin la app** (`/__holder`, servido por la ruta de
 * Playwright): pide el candado y no lo suelta. No se usa `/auth/login`: con sesión redirige a `/dashboard`,
 * que trae su propio cliente y sus propios pedidos de candado.
 *
 * El nombre del candado es `lock:` + `storageKey`, que supabase-js arma con la primera etiqueta del host de
 * `NEXT_PUBLIC_SUPABASE_URL` (`sb-127-auth-token` con `http://127.0.0.1:54341`).
 *
 * Cota de 8 s = los 5 s del robo + la carga. Medido con el arreglo: ~6 s. Sin él: la lista no llega nunca.
 */

const LIST = '/vehiculos?origen=dealer&estado=active'
const LIST_BUDGET_MS = 8_000

const SUPABASE_HOST = new URL(process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? '')
  .hostname
const LOCK_NAME = `lock:sb-${SUPABASE_HOST.split('.')[0]}-auth-token`

test.beforeEach(() => cleanupDealerVehicles())
test.afterAll(() => cleanupDealerVehicles())

test('un candado de auth retenido por otra pestaña se roba a los 5 s y la lista dealer aparece', async ({
  page,
  context,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} candado`
  seedDealerVehicle({ title, priceNewUsd: 15000 })

  await context.route('**/__holder', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>holder</title><script>
navigator.locks.request(${JSON.stringify(LOCK_NAME)}, { mode: 'exclusive' }, () => {
  console.log('retenedor: concedido')
  return new Promise(() => {})
})
</script>`,
    }),
  )
  const holder = await context.newPage()
  const granted = holder.waitForEvent('console', (m) =>
    m.text().includes('retenedor: concedido'),
  )
  await holder.goto('/__holder')
  await granted

  const t0 = Date.now()
  await page.goto(LIST)
  await expect(
    page.getByTestId('dealer-vehicle-card').filter({ hasText: title }),
  ).toBeVisible({ timeout: LIST_BUDGET_MS })
  const ms = Date.now() - t0
  test
    .info()
    .annotations.push({ type: 'lista-visible-ms', description: `${ms}` })
})

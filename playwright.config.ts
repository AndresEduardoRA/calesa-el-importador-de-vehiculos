import { defineConfig, devices } from '@playwright/test'

// El CLI de `playwright test` NO carga `.env` solo —a diferencia de `next
// dev`/`next build`—, y `auth.setup.ts` necesita `NEXT_PUBLIC_SUPABASE_URL`
// para su guardia de "nunca contra algo que no sea el stack local" (mismo
// problema que ya documentó `../elimportador-web/playwright.config.ts` para
// `.env.local`). Los workers heredan el `process.env` de este proceso.
try {
  process.loadEnvFile('.env')
} catch {
  // Sin .env en el disco: los tests que necesiten una env var van a fallar
  // con su propio mensaje, no acá.
}

/**
 * e2e contra el stack local (`supabase start` + `pnpm dev`) — las
 * verificaciones en vivo de `docs/repuestos-y-flujos.md` §12: A6 (crear un
 * requisito de dato y uno de documento desde `/configuracion/flujos` y ver
 * que la cadena y el avance del vehículo los respetan) y A7 (un asesor con un
 * rol adicional concedido en una transición mueve el vehículo desde
 * `/vehiculos/usa/[id]`; sin la concesión, no).
 *
 * No hay `@playwright/test` config en ningún otro repo de este workspace
 * salvo `../elimportador-web` (otro sitio, otro puerto): acá arranca de cero,
 * misma versión (`1.62.1`) que la `playwright` plana ya instalada.
 *
 * `workers: 1` a propósito: estos tests escriben estado persistente en la
 * base local de ESTE dev (requisitos de fase, un vehículo de prueba) — a
 * diferencia de `rbac-smoke.sh`, no corren dentro de un `BEGIN … ROLLBACK`.
 * Correr dos specs de flujos en paralelo sería una condición de carrera
 * real, no una optimización gratis.
 *
 * `pnpm dev` ya ocupa el puerto 3000 en local (`../elimportador-web` corre
 * en 3001 justamente por esto) — `reuseExistingServer` en no-CI reaprovecha
 * el que ya esté corriendo.
 */
const PORT = 3000
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html']] : 'list',
  timeout: 60_000,
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: process.env['CI'] ? 'pnpm build && pnpm start' : 'pnpm dev',
    url: BASE_URL,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
  projects: [
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
    },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
      },
      dependencies: ['setup'],
    },
  ],
})

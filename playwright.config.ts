import { defineConfig, devices } from '@playwright/test'

// El CLI de `playwright test` NO carga `.env` solo —a diferencia de `next
// dev`/`next build`—, y `auth.setup.ts` necesita `NEXT_PUBLIC_SUPABASE_URL`
// para su guardia de "nunca contra algo que no sea el stack local" (mismo
// problema que ya documentó `../elimportador-web/playwright.config.ts` para
// `.env.local`). Los workers heredan el `process.env` de este proceso.
//
// Antes que `.env`, el `.env.carril` de un carril (scripts/worktree/preparar.sh): su `E2E_PORT` y su stack. `loadEnvFile`
// no pisa lo que ya está en el entorno, así que una variable que se pasa a mano sigue mandando. En la principal y en el CI
// no hay `.env.carril` y todo queda como antes (3210 y el stack de config.toml).
for (const archivo of ['.env.carril', '.env']) {
  try {
    process.loadEnvFile(archivo)
  } catch {
    // Sin el archivo en el disco: los tests que necesiten una env var van a fallar
    // con su propio mensaje, no acá.
  }
}

/**
 * e2e contra el stack local (`supabase start` + su propio `next dev`, ver abajo) — las
 * verificaciones en vivo de `docs/DECISIONES.md` › «Repuestos»: A6 (crear un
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
 * **Servidor propio, en un puerto propio.** El `pnpm dev` de quien trabaja en
 * el repo ocupa el 3000 y otras sesiones lo reinician cuando quieren: una
 * corrida que lo reaprovechaba quedó colgada a mitad de camino cuando el
 * servidor compartido se reinició, por algo que la suite no controla. Por eso `webServer` levanta SU
 * `next dev` en `E2E_PORT` (3210 por defecto) con `NEXT_DIST_DIR=.next-e2e` —
 * `next dev` toma un candado en `<distDir>/lock`, así que sin un directorio
 * propio no puede convivir con el otro— y **sin `reuseExistingServer`**: si el
 * puerto ya está ocupado, Playwright aborta en vez de adoptar un servidor
 * ajeno. El stack de Supabase es el de este árbol: en la principal, el de config.toml; en un carril, el suyo
 * (`.env.carril`), con su propio `E2E_PORT`.
 *
 * **Sobre la app compilada, no sobre dev.** `pnpm test:e2e` compila en `.next-e2e` y corre con
 * `E2E_PROD=1`, que levanta `next start`. Sobre `next dev` la suite tardaba 25-30 min y caía
 * sola por el servidor saturado; y escondía dos defectos que sólo existen compilados, que es
 * como la usan las personas (`docs/DECISIONES.md`, 2026-10-05). `pnpm test:e2e:dev` sigue
 * corriendo sobre dev. Sin reintentos en ninguno de los dos: un `retries` taparía justo esto.
 */
const PORT = Number(process.env['E2E_PORT'] ?? 3210)
const DIST_DIR = '.next-e2e'
const BASE_URL = `http://localhost:${PORT}`
const SERVER = 'node scripts/e2e-server.mjs'

// Una carpeta de salida por corrida, para que el `test-results/` de una no borre el de otra. La marca se fija
// en `process.env` para que los workers (que recargan este archivo) usen la misma. Se puede fijar a mano con
// `E2E_RUN_ID`. Los rastros de lo que falla quedan además en `e2e-fallos/<corrida>/` (e2e/reporters).
process.env['E2E_RUN_ID'] ??= new Date()
  .toISOString()
  .replace(/[-:]/g, '')
  .replace('T', '-')
  .slice(0, 15)
const RUN_ID = process.env['E2E_RUN_ID']

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  // Sin reintentos, tampoco en CI: un test que pasa al segundo intento esconde el defecto que lo hizo caer (CLAUDE.md).
  retries: 0,
  reporter: process.env['CI']
    ? [['github'], ['html'], ['./e2e/reporters/failure-artifacts.ts']]
    : [['list'], ['./e2e/reporters/failure-artifacts.ts']],
  outputDir: `test-results/${RUN_ID}`,
  timeout: 60_000,
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    // Sin GPU ni rasterizador de respaldo. En una máquina donde el de Chromium headless se
    // cuelga, `requestAnimationFrame` no dispara nunca (ni en una página en blanco), y la
    // comprobación de «estable» de Playwright —que espera un frame— deja cada `click()`
    // esperando hasta el timeout. Medido: sólo con `--disable-software-rasterizer` vuelve;
    // `--disable-gpu-compositing` solo no alcanza. La suite no mira píxeles, y en CI no
    // cambia nada.
    //
    // `--proxy-server=direct://`: el proxy «automático» del sistema (GNOME) hace que Chromium frene
    // toda resolución de proxy ~2 s tras cada cambio de IP del host (p. ej. otro stack de Docker
    // bajando contenedores), y un `expect` de 5 s cae. Sin proxy, esa espera no existe. No usar
    // `--no-proxy-server`: el headless shell lo ignora en los contextos de Playwright. Lo vigila
    // `test/playwright-config.test.ts`; ver .claude/rules/e2e.md › «Dos esperas conocidas».
    launchOptions: {
      args: [
        '--disable-gpu',
        '--disable-gpu-compositing',
        '--disable-software-rasterizer',
        '--proxy-server=direct://',
      ],
    },
  },
  webServer: {
    // `E2E_PROD=1` (lo pone `pnpm test:e2e`, que compila antes, y el CI, que baja la build de su job `e2e-build`) o `CI`
    // sin él: la app compilada. Sólo CI sin `E2E_PROD` compila acá mismo.
    //
    // Los tres pasan por `scripts/e2e-server.mjs`, que lanza `next` y guarda su salida con hora en
    // `test-results/<RUN_ID>/servidor.log` (y, si el servidor muere antes que la suite, cuándo, con qué señal o
    // código y qué test corría). El reporter copia ese log a `e2e-fallos/` si algo falla. Lo vigila
    // `test/playwright-config.test.ts`.
    command: process.env['E2E_PROD']
      ? `${SERVER} start -p ${PORT}`
      : process.env['CI']
        ? `pnpm build && ${SERVER} start -p ${PORT}`
        : `${SERVER} dev -p ${PORT}`,
    url: BASE_URL,
    env: {
      NEXT_DIST_DIR: DIST_DIR,
      // Scrape de apibara con respuestas grabadas (`vehiculos/lib/vehicle-auction/fixture.ts`):
      // sólo sobre lo compilado. Sobre dev el scrape sigue siendo el real. Sin esto el e2e no puede
      // actualizar un vehículo por scrape (cada llamada es paga). El servidor exige las dos
      // variables; en CI (compila y arranca acá) `E2E_PROD` no la pone nadie más, así que va aquí.
      ...(process.env['E2E_PROD'] || process.env['CI']
        ? { APIBARA_FIXTURE: '1', E2E_PROD: '1' }
        : {}),
    },
    reuseExistingServer: false,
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
    // Un celular de 390 px, táctil, sólo para los specs que miran el ancho de la página (lo que en escritorio no se
    // ve): `testMatch` lo acota a ellos, el resto de la suite sigue corriendo una sola vez, en `chromium`.
    {
      name: 'movil',
      testMatch:
        /(fichas-tira-pestanas|compartir-dealer-pareja|cotizacion-dealer-pareja|cotizacion-dealer-catalogo|catalogo-dealer|cotizaciones-dealer-fotos|auth-candado|auth-invitacion|auth-recuperar|drawers-rapidos-cierre)\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        storageState: 'e2e/.auth/owner.json',
      },
      dependencies: ['setup'],
    },
  ],
})

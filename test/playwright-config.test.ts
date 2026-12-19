import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Con el proxy «automático» del sistema, Chromium frena todos los pedidos ~2 s tras cada cambio de IP del host
// y un `expect` corto de la suite cae sin que la app tenga nada. `--proxy-server=direct://` lo evita, y como es
// un argumento suelto de una config, es fácil que se pierda en un refactor. Causa en .claude/rules/e2e.md ›
// «Dos esperas conocidas»; por qué no sirve `--no-proxy-server`, en `playwright.config.ts`.
//
// `playwright.config.ts` tiene efectos al importarlo: `process.loadEnvFile('.env')` vuelca el `.env` en
// `process.env` y `process.env.E2E_RUN_ID ??=` lo fija. Por eso se importa dentro del test y se restaura el
// entorno entero al terminar, para que no se filtre a otros archivos de `pnpm test`.
describe('playwright.config.ts', () => {
  let envBefore: NodeJS.ProcessEnv

  beforeEach(() => {
    envBefore = { ...process.env }
  })

  afterEach(() => {
    for (const k of Object.keys(process.env)) {
      if (!(k in envBefore)) {
        delete process.env[k]
      }
    }
    Object.assign(process.env, envBefore)
  })

  it('los proyectos de navegador heredan --proxy-server=direct:// de use.launchOptions.args', async () => {
    const { default: config } = await import('../playwright.config')

    expect(config.use?.launchOptions?.args).toContain(
      '--proxy-server=direct://',
    )

    // `chromium` y `movil` heredan `use.launchOptions`: ninguno puede pisarlo con el suyo.
    const browsers = (config.projects ?? []).filter((p) => p.name !== 'setup')
    expect(browsers.map((p) => p.name)).toEqual(['chromium', 'movil'])
    for (const p of browsers) {
      expect(p.use?.launchOptions).toBeUndefined()
    }
  })

  // El `next start` del 3210 se cayó una vez a mitad de una corrida y no quedó rastro de por qué: Playwright
  // descarta la salida estándar del servidor. `scripts/e2e-server.mjs` la guarda con hora (y, si el servidor
  // muere antes que la suite, la señal o el código y el test en curso), y el reporter copia ese log a
  // `e2e-fallos/`. Si alguien vuelve a lanzar `next` directo desde `webServer.command`, o saca el reporter, la
  // captura se pierde sin que ninguna corrida sana lo note.
  it('el servidor del e2e se lanza por scripts/e2e-server.mjs, en los tres modos, y el reporter sigue puesto', async () => {
    const modes: Array<Record<string, string | undefined>> = [
      { CI: undefined, E2E_PROD: '1' },
      { CI: undefined, E2E_PROD: undefined },
      { CI: '1', E2E_PROD: undefined },
      { CI: '1', E2E_PROD: '1' },
    ]
    for (const mode of modes) {
      vi.resetModules()
      for (const [k, v] of Object.entries(mode)) {
        if (v === undefined) {
          delete process.env[k]
        } else {
          process.env[k] = v
        }
      }
      const { default: config } = await import('../playwright.config')
      const webServer = Array.isArray(config.webServer)
        ? config.webServer[0]
        : config.webServer

      expect(webServer?.command, JSON.stringify(mode)).toMatch(
        /node scripts\/e2e-server\.mjs (start|dev) -p \d+$/,
      )
      expect(webServer?.command).not.toMatch(/pnpm exec next/)
      // En el CI la build viene del job e2e-build: con E2E_PROD no se vuelve a compilar.
      if (mode.E2E_PROD) {
        expect(webServer?.command).not.toMatch(/pnpm build/)
      }
      // Sin reintentos en ningún modo: un test que pasa al segundo intento esconde lo que lo hizo caer.
      expect(config.retries).toBe(0)
      // Sigue sin adoptar un servidor ajeno: con el puerto ocupado, Playwright aborta.
      expect(webServer?.reuseExistingServer).toBe(false)

      const reporters = (config.reporter as unknown as string[][]).map(
        (r) => r[0],
      )
      expect(reporters).toContain('./e2e/reporters/failure-artifacts.ts')
    }

    // El envoltorio guarda el log donde el reporter lo busca.
    const wrapper = readFileSync('scripts/e2e-server.mjs', 'utf8')
    const reporter = readFileSync('e2e/reporters/failure-artifacts.ts', 'utf8')
    for (const name of ['servidor.log', 'test-en-curso.json']) {
      expect(wrapper).toContain(name)
      expect(reporter).toContain(name)
    }
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// Con el proxy «automático» del sistema, Chromium frena todos los pedidos ~2 s tras cada cambio de IP del host
// y un `expect` corto de la suite cae sin que la app tenga nada. `--proxy-server=direct://` lo evita, y como es
// un argumento suelto de una config, es fácil que se pierda en un refactor. Causa, medición y por qué no sirve
// `--no-proxy-server`: docs/diagnostico-espera-5s.md.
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
})

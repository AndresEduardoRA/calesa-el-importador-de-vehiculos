#!/usr/bin/env node
// `pnpm test:e2e [specs…]`: compila la app en `.next-e2e` y corre Playwright
// sobre su propio `next start` (`E2E_PROD=1`, ver `playwright.config.ts`).
//
// Por qué existe: pnpm agrega los argumentos al final de la línea del script,
// así que `pnpm test:e2e -- e2e/x.spec.ts` llega a Playwright como
// `playwright test -- e2e/x.spec.ts`. Playwright toma ese `--` como fin de
// opciones y descarta los filtros de archivo: corre los 596 tests en vez de los
// del spec pedido (medido con `playwright test --list`). Acá se quita el `--`
// inicial y el resto pasa tal cual, así que `pnpm test:e2e e2e/x.spec.ts` y
// `pnpm test:e2e -- e2e/x.spec.ts` filtran igual. Sin argumentos, corre la suite.

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bin = (name) => path.join(root, 'node_modules', '.bin', name)

const argv = process.argv.slice(2)
const playwrightArgs = argv[0] === '--' ? argv.slice(1) : argv

function run(command, args, extraEnv) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  })
  if (result.error) {
    console.error(result.error)
    return 1
  }
  return result.status ?? 1
}

const buildStatus = run(bin('next'), ['build'], { NEXT_DIST_DIR: '.next-e2e' })
if (buildStatus !== 0) {
  process.exit(buildStatus)
}

process.exit(run(bin('playwright'), ['test', ...playwrightArgs], { E2E_PROD: '1' }))

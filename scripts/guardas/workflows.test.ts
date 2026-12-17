import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  jobsDe,
  problemasDeAcciones,
  problemasDelWorkflow,
  problemasDePlaywright,
} from './workflows'

// Los workflows y las acciones de .github cumplen las reglas de scripts/guardas/workflows.ts, y cada regla cae ante su violación
// (sobre una copia en memoria: ningún archivo real se toca).
const RAIZ = resolve(import.meta.dirname, '../..')
const leer = (f: string) => readFileSync(join(RAIZ, f), 'utf8')
const CI = leer('.github/workflows/ci.yml')

describe('los workflows de verdad', () => {
  const workflows = readdirSync(join(RAIZ, '.github/workflows')).map(
    (f) => `.github/workflows/${f}`,
  )
  const acciones = readdirSync(join(RAIZ, '.github/acciones')).map(
    (d) => `.github/acciones/${d}/action.yml`,
  )

  it.each(workflows)('%s cumple', (f) => {
    expect(problemasDelWorkflow(leer(f), f)).toEqual([])
  })

  it.each(acciones)('%s cumple', (f) => {
    expect(problemasDeAcciones(leer(f), f)).toEqual([])
  })

  it('playwright.config.ts: sin reintentos y un solo worker', () => {
    expect(problemasDePlaywright(leer('playwright.config.ts'))).toEqual([])
  })

  it('ci.yml tiene el Nivel 1, la base, el e2e y el listo', () => {
    expect(jobsDe(CI).map((j) => j.nombre)).toEqual([
      'nivel-1',
      'pruebas',
      'cambios',
      'base',
      'e2e-build',
      'e2e',
      'listo',
    ])
  })

  // Sin la locale en el sistema, glibc cae a ASCII aunque LANG la nombre, y Chromium descarta el nombre de una descarga con «·»
  // (la llama «download»): compartir-dealer-pareja cayó así en el primer CI.
  it('la locale de LANG existe en el runner: la acción preparar la genera', () => {
    const lang = /^ {2}LANG: (\S+)$/m.exec(CI)?.[1]
    expect(lang).toBeDefined()
    expect(leer('.github/acciones/preparar/action.yml')).toContain(
      `sudo locale-gen ${lang ?? ''}`,
    )
  })

  it('Node: el de .nvmrc en las acciones', () => {
    expect(leer('.github/acciones/preparar/action.yml')).toContain(
      'node-version-file: .nvmrc',
    )
  })
})

describe('cada regla cae ante su violación', () => {
  const cae = (texto: string, patron: RegExp) =>
    expect(problemasDelWorkflow(texto, 'ci.yml').join('\n')).toMatch(patron)

  it('una acción sin SHA, una de terceros o «latest»', () => {
    cae(
      CI.replace(/actions\/checkout@[0-9a-f]{40}/, 'actions/checkout@v7'),
      /no está fijada por SHA/,
    )
    cae(
      CI.replace(
        'uses: ./.github/acciones/pila',
        `uses: supabase/setup-cli@${'a'.repeat(40)}`,
      ),
      /de terceros/,
    )
    cae(
      CI.replace(
        "NEXT_TELEMETRY_DISABLED: '1'",
        "NEXT_TELEMETRY_DISABLED: '1'\n  X: latest",
      ),
      /latest/,
    )
  })

  it('un secreto del repo o la CLI de Supabase fuera de pnpm exec', () => {
    cae(
      CI.replace(
        "NEXT_TELEMETRY_DISABLED: '1'",
        "NEXT_TELEMETRY_DISABLED: '1'\n  X: ${{ secrets.TOKEN }}",
      ),
      /secreto del repo/,
    )
    cae(
      CI.replace('pnpm exec supabase status -o env', 'supabase status -o env'),
      /pnpm exec supabase/,
    )
    cae(
      CI.replace(
        'pnpm exec supabase status -o env',
        'npx supabase status -o env',
      ),
      /pnpm exec supabase/,
    )
  })

  it('un permiso de escritura, o sin contents: read', () => {
    cae(
      CI.replace(
        'permissions:\n  contents: read',
        'permissions:\n  contents: write',
      ),
      /contents: read|escritura/,
    )
  })

  it('sin merge_group la cola no tendría su check', () => {
    cae(
      CI.replace('  merge_group:\n    types: [checks_requested]\n', ''),
      /merge_group/,
    )
  })

  it('un job sin timeout, o el de cambios sin fetch-depth: 0', () => {
    cae(CI.replace('    timeout-minutes: 30\n', ''), /no tiene timeout-minutes/)
    cae(CI.replace('fetch-depth: 0', 'fetch-depth: 1'), /fetch-depth: 0/)
  })

  it('el e2e sin bloques, con reintentos o sin las respuestas grabadas de apibara', () => {
    cae(
      CI.replace('playwright test --shard=', 'playwright test --x='),
      /sin bloques/,
    )
    cae(
      CI.replace(
        'playwright test --shard=',
        'playwright test --retries=2 --shard=',
      ),
      /reintentos/,
    )
    cae(
      CI.replace("APIBARA_FIXTURE: '1'", "APIBARA_FIXTURE: '0'"),
      /APIBARA_FIXTURE=1/,
    )
  })

  it('el listo: su nombre, siempre, y espera a todos', () => {
    cae(CI.replace('name: Listo · todo en verde', 'name: Listo'), /se llama/)
    cae(CI.replace('    if: always()\n    needs:', '    needs:'), /if: always/)
    cae(
      CI.replace(
        '      - e2e-build\n      - e2e\n    runs-on',
        '      - e2e-build\n    runs-on',
      ),
      /no espera a e2e/,
    )
  })

  it('el dispatch con su propio grupo de concurrencia', () => {
    cae(
      CI.replace(
        "format('ci-manual-{0}-{1}', github.ref, github.run_id)",
        "format('ci-{0}', github.ref)",
      ),
      /propio grupo/,
    )
  })

  it('playwright con reintentos o con más de un worker', () => {
    const config = leer('playwright.config.ts')
    expect(
      problemasDePlaywright(
        config.replace('retries: 0,', "retries: process.env['CI'] ? 1 : 0,"),
      ),
    ).not.toEqual([])
    expect(
      problemasDePlaywright(config.replace('workers: 1,', 'workers: 2,')),
    ).not.toEqual([])
  })
})

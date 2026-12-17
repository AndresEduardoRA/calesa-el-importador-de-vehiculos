// Los caídos de una corrida de e2e (las líneas de `caidos.txt`, scripts/e2e-fallos.ts › lineasDeCaidos:
// `e2e/x.spec.ts:12 › título (proyecto)`) y el comando que los verifica, cada spec en el proyecto en que cayó. Lo usan la spec del
// aviso de la noche (scripts/flujo/noche-textos.mjs) y la tarea de main en rojo antes del cierre (cierre-main.sh, por la CLI: las
// líneas por la entrada estándar, el comando por la salida). Puro; sólo node. Se prueba en scripts/flujo/noche.test.ts y
// cierre-main.test.ts.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// ip: ESLint sólo permite console.warn y console.error; la salida de un guion va por stdout con esto.
/** @param {unknown} t */
const decir = (t) => void process.stdout.write(`${String(t)}\n`)

const PROYECTOS = ['chromium', 'movil']
const SPEC = /^(\S+\.spec\.ts):\d+ › /
const PROYECTO = /\((chromium|movil)\)$/

/**
 * Los specs de una lista de caídos, sin repetir. Una línea que no nombra un spec (un job) no suma. Puro. @param {string[]} caidos
 */
export const specsDe = (caidos) => [
  ...new Set(caidos.flatMap((c) => SPEC.exec(c)?.[1] ?? [])),
]

/** El proyecto en que cayó una línea; sin él, `chromium`. Puro. @param {string} caido */
const proyectoDe = (caido) => PROYECTO.exec(caido.trim())?.[1] ?? 'chromium'

/**
 * Un comando por proyecto caído, con sus specs. Sin ningún spec en la lista, cómo armarlo desde `caidos.txt`. Puro.
 * @param {string[]} caidos
 */
export function comandoDeCaidos(caidos) {
  const comandos = PROYECTOS.flatMap((p) => {
    const specs = specsDe(caidos.filter((c) => proyectoDe(c) === p))
    return specs.length
      ? [`\`pnpm test:e2e ${specs.join(' ')} --project=${p}\``]
      : []
  })
  return comandos.length
    ? comandos.join(' y ')
    : '`pnpm test:e2e <specs> --project=<el que cayó>` con los specs y el proyecto de cada línea de `caidos.txt` (en los artefactos de la corrida)'
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  decir(comandoDeCaidos(readFileSync(0, 'utf8').split('\n').filter(Boolean)))
}

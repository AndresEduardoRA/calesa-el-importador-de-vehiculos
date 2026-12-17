// Las capturas de una tarea que toca interfaz (scripts/orquestador/prompts/tarea.md › «Capturas»): las sube a la rama `capturas/<ID>`
// del repo y escribe la tabla en markdown que va en el cuerpo del PR, con el antes y el después de cada pantalla en 1280 y 390 px.
//
//   node scripts/flujo/capturas.mjs <ID> <carpeta>     (ID: T<n>; en la carpeta, <antes|despues>-<pantalla>-<1280|390>.png)
//
// La rama no lleva código: es un commit sin padres de main con las imágenes en la raíz (una segunda corrida suma un commit encima).
// Se arma por la API de git de GitHub (`gh api`: blobs, árbol, commit y ref), así que la sesión no cambia de rama ni empuja otra
// que la suya. Las imágenes se enlazan por el sha del commit. El repo es público: sólo capturas de la app del carril con datos
// sembrados como los siembran los e2e. La rama se borra al cerrar la tanda (scripts/flujo/limpiar-tanda.sh). Se prueba en
// capturas.test.ts.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// ip: ESLint sólo permite console.warn y console.error; la salida de un guion va por stdout con esto.
/** @param {unknown} t */
const decir = (t) => void process.stdout.write(`${String(t)}\n`)

export const NOMBRE =
  /^(antes|despues)-([a-z0-9]+(?:-[a-z0-9]+)*)-(1280|390)\.png$/
export const ANCHOS = ['1280', '390']
// Una imagen más grande es casi seguro una página entera sin recortar: se rechaza antes de subirla.
export const MAX_BYTES = 5 * 1024 * 1024

/**
 * Las capturas de una carpeta, validadas: cada archivo es `<antes|despues>-<pantalla>-<1280|390>.png`, y cada pantalla tiene su
 * después. Puro sobre la lista de nombres.
 * @param {string[]} nombres
 * @returns {{ capturas: { archivo: string, momento: string, pantalla: string, ancho: string }[], errores: string[] }}
 */
export function leerCapturas(nombres) {
  const errores = []
  const capturas = []
  for (const archivo of [...nombres].sort()) {
    const m = NOMBRE.exec(archivo)
    if (!m) {
      errores.push(
        `«${archivo}» no es <antes|despues>-<pantalla>-<1280|390>.png`,
      )
      continue
    }
    capturas.push({ archivo, momento: m[1], pantalla: m[2], ancho: m[3] })
  }
  if (capturas.length === 0 && errores.length === 0) {
    errores.push('la carpeta no tiene capturas')
  }
  const pantallas = new Set(capturas.map((c) => c.pantalla))
  for (const p of pantallas) {
    for (const a of ANCHOS) {
      if (
        !capturas.some(
          (c) => c.pantalla === p && c.ancho === a && c.momento === 'despues',
        )
      ) {
        errores.push(`a «${p}» le falta despues-${p}-${a}.png`)
      }
    }
  }
  return { capturas, errores }
}

/**
 * La tabla del PR: una fila por pantalla y ancho, con el antes (o «nueva», si no hay) y el después. Puro.
 * @param {{ archivo: string, momento: string, pantalla: string, ancho: string }[]} capturas
 * @param {string} base la URL a la que se le suma el nombre del archivo
 */
export function tabla(capturas, base) {
  const img = (c) =>
    c
      ? `<img src="${base}/${c.archivo}" width="${c.ancho === '390' ? 195 : 400}">`
      : 'nueva'
  const filas = [
    '| Pantalla | Ancho | Antes | Después |',
    '| --- | --- | --- | --- |',
  ]
  for (const p of [...new Set(capturas.map((c) => c.pantalla))].sort()) {
    for (const a of ANCHOS) {
      const de = (m) =>
        capturas.find(
          (c) => c.pantalla === p && c.ancho === a && c.momento === m,
        )
      filas.push(
        `| \`${p}\` | ${a} px | ${img(de('antes'))} | ${img(de('despues'))} |`,
      )
    }
  }
  return filas.join('\n')
}

/** `gh api` con un cuerpo JSON por stdin (una imagen en base64 no entra en un argumento). */
function ghApi(ruta, metodo = 'GET', cuerpo) {
  const args = ['api', '-X', metodo, ruta]
  if (cuerpo !== undefined) {
    args.push('--input', '-')
  }
  return JSON.parse(
    execFileSync('gh', args, {
      encoding: 'utf8',
      input: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    }) || 'null',
  )
}

/**
 * Sube las capturas a `capturas/<id>` y devuelve la tabla. `gh` y `leer` se inyectan en las pruebas.
 * @param {string} id @param {string} carpeta
 * @param {{ gh?: typeof ghApi, leer?: (ruta: string) => Buffer, listar?: (c: string) => string[], tam?: (ruta: string) => number }} [d]
 */
export function subir(id, carpeta, d = {}) {
  const gh = d.gh ?? ghApi
  const leer = d.leer ?? ((r) => readFileSync(r))
  const listar =
    d.listar ?? ((c) => readdirSync(c).filter((f) => !f.startsWith('.')))
  const tam = d.tam ?? ((r) => statSync(r).size)
  if (!/^T\d+$/.test(id)) {
    throw new Error(`el id va como T<n>: «${id}»`)
  }
  const { capturas, errores } = leerCapturas(listar(carpeta))
  for (const c of capturas) {
    if (tam(join(carpeta, c.archivo)) > MAX_BYTES) {
      errores.push(`«${c.archivo}» pesa más de 5 MB: recórtala a la pantalla`)
    }
  }
  if (errores.length > 0) {
    throw new Error(errores.join('\n'))
  }

  const repo = gh('repos/{owner}/{repo}').full_name
  const rama = `capturas/${id}`
  let padre = null
  try {
    padre = gh(`repos/${repo}/git/ref/heads/${rama}`).object.sha
  } catch {
    padre = null // la rama no existe todavía
  }
  const arbol = capturas.map((c) => ({
    path: c.archivo,
    mode: '100644',
    type: 'blob',
    sha: gh(`repos/${repo}/git/blobs`, 'POST', {
      content: leer(join(carpeta, c.archivo)).toString('base64'),
      encoding: 'base64',
    }).sha,
  }))
  const base = padre
    ? gh(`repos/${repo}/git/commits/${padre}`).tree.sha
    : undefined
  const tree = gh(`repos/${repo}/git/trees`, 'POST', {
    ...(base ? { base_tree: base } : {}),
    tree: arbol,
  }).sha
  const commit = gh(`repos/${repo}/git/commits`, 'POST', {
    message: `capturas de ${id}`,
    tree,
    parents: padre ? [padre] : [],
  }).sha
  if (padre) {
    gh(`repos/${repo}/git/refs/heads/${rama}`, 'PATCH', {
      sha: commit,
      force: false,
    })
  } else {
    gh(`repos/${repo}/git/refs`, 'POST', {
      ref: `refs/heads/${rama}`,
      sha: commit,
    })
  }
  return tabla(capturas, `https://raw.githubusercontent.com/${repo}/${commit}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [id, carpeta] = process.argv.slice(2)
  if (!id || !carpeta) {
    console.error('uso: node scripts/flujo/capturas.mjs <ID> <carpeta>')
    process.exit(64)
  }
  try {
    decir(subir(id, carpeta))
  } catch (e) {
    console.error(`✗ ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
}

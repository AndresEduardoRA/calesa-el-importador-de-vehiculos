// El `.env` de un carril o del CI, por lista blanca: lo de Supabase sale del stack local (`supabase status -o env`), lo demás son valores
// de prueba generados aquí. Nunca se lee el `.env` de la principal ni se copia una clave de un servicio de afuera (apibara, DeepSeek,
// VAPID, WhatsApp): un carril o el CI no pueden alcanzar nada real, y una clave real no llega a un árbol que la sesión lee.
//
//   supabase status -o env | node scripts/lib/env-de-prueba.mjs --estado -   (preparar.sh y cada bloque e2e del CI)
//   node scripts/lib/env-de-prueba.mjs --sin-estado                          (el build del CI, antes de que haya stack)
//
// --sin-estado toma la URL y la clave pública de URL_API_LOCAL y CLAVE_ANON_LOCAL (las fijas de la CLI local) y no escribe la clave de
// servicio: `next build` no la usa. --misma-build falla si las `NEXT_PUBLIC_*` de Supabase cambiarían: el CI compila una vez y cada
// bloque comprueba que su stack es el que quedó en la build. --salida <archivo> cambia el destino (por defecto `.env`).
//
// Los valores generados (CLIENT_SESSION_SECRET, PUSH_WEBHOOK_SECRET y el par VAPID) se conservan si el `.env` que ya está lo escribió
// este script (lleva la MARCA en la primera línea); un `.env` sin la marca (p. ej. copiado de la principal) se reemplaza sin leer sus
// valores. Falla, sin escribir nada, si la URL de Supabase no es 127.0.0.1/localhost o no es el puerto del stack de este árbol.
// Se prueba en `env-de-prueba.test.ts`.
import {
  chmodSync,
  existsSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { randomBytes } from 'node:crypto'
import { parseEnv } from 'node:util'
import { pathToFileURL } from 'node:url'
import webpush from 'web-push'
import { stackLocal, leerEnvCarril } from './stack-local.mjs'

export const MARCA =
  '# env-de-prueba: lo escribe scripts/lib/env-de-prueba.mjs. No se edita a mano; no lleva ninguna clave real.'

// Las únicas claves que puede tener el `.env` de un carril o del CI.
export const LISTA_BLANCA = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_SITE_URL',
  'CLIENT_SESSION_SECRET',
  'NEXT_PUBLIC_VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
  'PUSH_WEBHOOK_SECRET',
  'APIBARA_API_KEY',
  'NEXT_PUBLIC_ENABLE_SW',
]

const GENERADAS = [
  'CLIENT_SESSION_SECRET',
  'PUSH_WEBHOOK_SECRET',
  'NEXT_PUBLIC_VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
]
const PUBLICAS_DE_LA_BUILD = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
]

export class EntornoInvalido extends Error {}

/** `supabase status -o env` (líneas `CLAVE="valor"`) a un mapa. Puro. @param {string} texto */
export function leerEstado(texto) {
  return /** @type {Record<string, string>} */ ({ ...parseEnv(texto) })
}

/**
 * El `.env` que ya estaba, sólo si lo escribió este script (su primera línea es la MARCA); si no, vacío: sus valores no se leen. Puro.
 * @param {string | null} texto
 */
export function previoPropio(texto) {
  if (!texto || texto.split('\n')[0] !== MARCA) {
    return {}
  }
  return /** @type {Record<string, string>} */ ({ ...parseEnv(texto) })
}

/**
 * Las variables del `.env` de prueba. Puro salvo `generar` (que se inyecta en las pruebas).
 * @param {{ url: string, anon: string, servicio?: string | undefined, puertoApi: number, puertoApp: number,
 *   previo: Record<string, string>, generar?: () => Record<string, string> }} o
 */
export function entornoDePrueba({
  url,
  anon,
  servicio,
  puertoApi,
  puertoApp,
  previo,
  generar = generarSecretos,
}) {
  let u
  try {
    u = new URL(url)
  } catch {
    throw new EntornoInvalido(`la URL de Supabase «${url}» no es una URL`)
  }
  if (!['127.0.0.1', 'localhost'].includes(u.hostname)) {
    throw new EntornoInvalido(
      `la URL de Supabase (${u.origin}) no es del stack local (127.0.0.1): no se escribe nada`,
    )
  }
  if (Number(u.port) !== puertoApi) {
    throw new EntornoInvalido(
      `la URL de Supabase (${u.origin}) no es la del stack de este árbol (puerto ${String(puertoApi)}): no se escribe nada`,
    )
  }
  if (!anon) {
    throw new EntornoInvalido(
      'falta la clave pública (ANON_KEY) del stack local',
    )
  }
  const conservadas = GENERADAS.every((k) => previo[k])
    ? Object.fromEntries(GENERADAS.map((k) => [k, previo[k]]))
    : generar()
  /** @type {Record<string, string>} */
  const v = {
    NEXT_PUBLIC_SUPABASE_URL: u.origin,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: anon,
    ...(servicio ? { SUPABASE_SERVICE_ROLE_KEY: servicio } : {}),
    NEXT_PUBLIC_SITE_URL: `http://localhost:${String(puertoApp)}`,
    ...conservadas,
    VAPID_SUBJECT: 'mailto:e2e@ejemplo.test',
    // Con APIBARA_FIXTURE=1 y E2E_PROD=1 (el e2e) el scrape usa respuestas grabadas; fuera de eso, esta clave falla sin costar nada.
    APIBARA_API_KEY: 'prueba-sin-red',
    NEXT_PUBLIC_ENABLE_SW: 'false',
  }
  for (const k of Object.keys(v)) {
    if (!LISTA_BLANCA.includes(k)) {
      throw new EntornoInvalido(`${k} no está en la lista blanca`)
    }
  }
  return v
}

/** Los secretos de prueba: al azar y de este árbol, nunca de otro lado. */
export function generarSecretos() {
  const vapid = webpush.generateVAPIDKeys()
  return {
    CLIENT_SESSION_SECRET: randomBytes(32).toString('hex'),
    PUSH_WEBHOOK_SECRET: randomBytes(32).toString('hex'),
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
  }
}

/** El texto del `.env`: la MARCA y una línea por variable. Puro. @param {Record<string, string>} v */
export const textoDelEnv = (v) =>
  `${MARCA}\n${Object.entries(v)
    .map(([k, x]) => `${k}=${x}`)
    .join('\n')}\n`

/**
 * Las `NEXT_PUBLIC_*` de Supabase que cambiarían respecto del `.env` que ya estaba (vacío si son las mismas). Puro.
 * @param {Record<string, string>} previo  @param {Record<string, string>} nuevo
 */
export const publicasQueCambian = (previo, nuevo) =>
  PUBLICAS_DE_LA_BUILD.filter((k) => previo[k] !== nuevo[k])

function principal(argv) {
  const opcion = (nombre) => {
    const i = argv.indexOf(nombre)
    return i === -1 ? undefined : argv[i + 1]
  }
  const salida = opcion('--salida') ?? '.env'
  const archivoEstado = opcion('--estado')
  const sinEstado = argv.includes('--sin-estado')
  if (!sinEstado && archivoEstado === undefined) {
    console.error(
      'uso: node scripts/lib/env-de-prueba.mjs --estado <archivo|-> | --sin-estado  [--misma-build] [--salida .env]',
    )
    process.exit(64)
  }
  const stack = stackLocal()
  const carril = leerEnvCarril()
  const previo = previoPropio(
    existsSync(salida) ? readFileSync(salida, 'utf8') : null,
  )
  let url, anon, servicio
  if (sinEstado) {
    url = process.env['URL_API_LOCAL'] ?? stack.urlApi
    anon = process.env['CLAVE_ANON_LOCAL'] ?? ''
  } else {
    const estado = leerEstado(
      readFileSync(archivoEstado === '-' ? 0 : archivoEstado, 'utf8'),
    )
    url = estado['API_URL'] ?? ''
    anon = estado['ANON_KEY'] ?? ''
    servicio = estado['SERVICE_ROLE_KEY']
    if (!servicio) {
      throw new EntornoInvalido('`supabase status` no dio SERVICE_ROLE_KEY')
    }
  }
  const v = entornoDePrueba({
    url,
    anon,
    servicio,
    puertoApi: stack.puertoApi,
    puertoApp: Number(carril['PUERTO_APP'] ?? 3000),
    previo,
  })
  if (argv.includes('--misma-build')) {
    const cambian = publicasQueCambian(previo, v)
    if (cambian.length) {
      throw new EntornoInvalido(
        `el stack no es el de la build: cambiarían ${cambian.join(', ')} (la build se hizo con otra clave o URL)`,
      )
    }
  }
  const tmp = `${salida}.nuevo`
  writeFileSync(tmp, textoDelEnv(v), { mode: 0o600 })
  chmodSync(tmp, 0o600)
  renameSync(tmp, salida)
  console.error(
    `✓ ${salida}: ${Object.keys(v).length} variables de la lista blanca (Supabase de ${v['NEXT_PUBLIC_SUPABASE_URL']})`,
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    principal(process.argv.slice(2))
  } catch (e) {
    console.error(
      `✗ env-de-prueba: ${e instanceof Error ? e.message : String(e)}`,
    )
    process.exit(1)
  }
}

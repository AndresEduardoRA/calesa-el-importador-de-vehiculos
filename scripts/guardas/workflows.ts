// Las reglas de los workflows de GitHub Actions de ip, leídas por líneas: sin dependencias para parsear YAML. Cada función devuelve la
// lista de problemas en palabras; vacía es que cumple. Las prueba `workflows.test.ts`. Viene de calesa-app, con lo que ip suma: ningún
// secreto del repo, la CLI de Supabase sólo por `pnpm exec`, el e2e siempre con las respuestas grabadas de apibara y sin reintentos.

const SHA = /^[0-9a-f]{40}$/
const MINIMO_DE_MOTIVO = 40
export const NOMBRE_DE_LISTO = 'Listo · todo en verde'

interface Linea {
  n: number
  texto: string
}
interface Excepcion {
  accion: string
  motivo: string
  n: number
}
export interface Job {
  nombre: string
  n: number
  bloque: string
}

const sinComentario = (texto: string) =>
  texto.replace(/(^|\s)#.*$/, '').trimEnd()
const lineas = (texto: string): Linea[] =>
  texto.split('\n').map((t, i) => ({ n: i + 1, texto: t }))
const lineasDeCodigo = (texto: string): Linea[] =>
  lineas(texto).map((l) => ({ n: l.n, texto: sinComentario(l.texto) }))

// Las acciones de terceros admitidas: `# accion-de-terceros: <dueño/repo> — <motivo>`.
export function excepcionesDeTerceros(texto: string): Excepcion[] {
  const excepciones: Excepcion[] = []
  for (const { n, texto: t } of lineas(texto)) {
    const m = /^\s*#\s*accion-de-terceros:\s*(\S+)\s*(?:—|-)?\s*(.*)$/.exec(t)
    if (m) {
      excepciones.push({ accion: m[1] ?? '', motivo: (m[2] ?? '').trim(), n })
    }
  }
  return excepciones
}

function usosRemotos(
  texto: string,
): { n: number; uso: string; repo: string; ref: string }[] {
  const usos = []
  for (const { n, texto: t } of lineas(texto)) {
    const uso = /^\s*(?:-\s*)?uses:\s*['"]?([^'"\s#]+)/.exec(t)?.[1]
    if (!uso || uso.startsWith('./')) {
      continue
    }
    const [accion = '', ref = ''] = uso.split('@')
    usos.push({ n, uso, repo: accion.split('/').slice(0, 2).join('/'), ref })
  }
  return usos
}

// `uses:` de un workflow o de una acción compuesta: local, o fijada por SHA y de `actions/` (o de la lista de excepciones). Y lo que
// vale para los dos: ningún secreto del repo y la CLI de Supabase sólo como devDependency (`pnpm exec supabase`, la 2.109.1).
export function problemasDeAcciones(texto: string, archivo: string): string[] {
  const problemas: string[] = []
  const excepciones = excepcionesDeTerceros(texto)
  const usadas = new Set<string>()
  for (const { n, uso, repo, ref } of usosRemotos(texto)) {
    if (!SHA.test(ref)) {
      problemas.push(`${archivo}:${n}: ${uso} no está fijada por SHA`)
    }
    if (repo.startsWith('actions/')) {
      continue
    }
    if (excepciones.some((e) => e.accion === repo)) {
      usadas.add(repo)
    } else {
      problemas.push(
        `${archivo}:${n}: ${repo} es de terceros y no está en la lista de excepciones`,
      )
    }
  }
  for (const e of excepciones) {
    if (e.motivo.length < MINIMO_DE_MOTIVO) {
      problemas.push(
        `${archivo}:${e.n}: la excepción de ${e.accion} no dice su motivo (≥ ${MINIMO_DE_MOTIVO} caracteres)`,
      )
    }
    if (!usadas.has(e.accion)) {
      problemas.push(
        `${archivo}:${e.n}: la excepción de ${e.accion} no la usa ningún paso`,
      )
    }
  }
  for (const { n, texto: t } of lineasDeCodigo(texto)) {
    if (/\blatest\b/.test(t)) {
      problemas.push(`${archivo}:${n}: «latest» no fija versión`)
    }
    if (/\bsecrets\./.test(t)) {
      problemas.push(
        `${archivo}:${n}: un secreto del repo (el CI de ip no usa ninguno)`,
      )
    }
    // El nombre o la descripción de un paso no es un comando.
    const esNombre = /^\s*(-\s*)?(name|description):/.test(t)
    if (
      !esNombre &&
      /(^|[\s;&|(])(npx\s+|pnpm\s+dlx\s+)?supabase\s/.test(t) &&
      !/pnpm exec supabase\s/.test(t)
    ) {
      problemas.push(
        `${archivo}:${n}: la CLI de Supabase va por «pnpm exec supabase» (la fijada en package.json)`,
      )
    }
  }
  return problemas
}

/** Los jobs de un workflow: nombre, línea y el texto de su bloque. */
export function jobsDe(texto: string): Job[] {
  const todas = lineas(texto)
  const inicio = todas.findIndex((l) => /^jobs:\s*$/.test(l.texto))
  if (inicio < 0) {
    return []
  }
  const resto = todas.slice(inicio + 1)
  const corte = resto.findIndex(
    (l) => /^\S/.test(l.texto) && !l.texto.startsWith('#'),
  )
  const cuerpo = corte < 0 ? resto : resto.slice(0, corte)
  const cabezas = cuerpo.flatMap((l, i) => {
    const nombre = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(l.texto)?.[1]
    return nombre ? [{ nombre, n: l.n, desde: i }] : []
  })
  return cabezas.map((c, k) => ({
    nombre: c.nombre,
    n: c.n,
    bloque: cuerpo
      .slice(c.desde, cabezas[k + 1]?.desde ?? cuerpo.length)
      .map((l) => l.texto)
      .join('\n'),
  }))
}

const codigoDe = (job: Job) =>
  lineasDeCodigo(job.bloque)
    .map((l) => l.texto)
    .join('\n')

function problemasDelJob(job: Job, archivo: string): string[] {
  const problemas: string[] = []
  const donde = `${archivo}:${job.n}: el job ${job.nombre}`
  const codigo = codigoDe(job)
  if (!/^ {4}timeout-minutes:\s*\d+\s*$/m.test(codigo)) {
    problemas.push(`${donde} no tiene timeout-minutes`)
  }
  if (
    codigo.includes('scripts/ci-cambios.sh') &&
    !/fetch-depth:\s*0\b/.test(codigo)
  ) {
    problemas.push(
      `${donde} decide por el diff y no pide fetch-depth: 0 (con un clon superficial todo corre)`,
    )
  }
  if (!codigo.includes('playwright test')) {
    return problemas
  }
  const corridas = codigo
    .split('\n')
    .filter((l) => l.includes('playwright test'))
  if (corridas.some((l) => !l.includes('--shard='))) {
    problemas.push(`${donde} corre el e2e sin bloques (--shard=)`)
  }
  if (corridas.some((l) => /--(retries|repeat-each|workers)\b/.test(l))) {
    problemas.push(
      `${donde} cambia los reintentos, las repeticiones o los workers del e2e (playwright.config.ts manda)`,
    )
  }
  for (const variable of ['E2E_PROD', 'APIBARA_FIXTURE']) {
    if (!new RegExp(`${variable}:\\s*['"]?1['"]?`).test(codigo)) {
      problemas.push(
        `${donde} corre el e2e sin ${variable}=1 (el scrape de apibara, siempre con respuestas grabadas)`,
      )
    }
  }
  return problemas
}

// Un dispatch tiene su propio grupo, con run_id, y nunca se cancela; push y pull_request cancelan a su corrida anterior.
const NO_CANCELA_EL_DISPATCH =
  "${{ github.event_name != 'workflow_dispatch' && github.event_name != 'schedule' }}"

function problemasDeConcurrencia(texto: string, archivo: string): string[] {
  if (!/^ {2}workflow_dispatch:/m.test(texto)) {
    return []
  }
  const bloque =
    /^concurrency:\s*\n((?: {2}.*(?:\n|$))+)/m.exec(texto)?.[1] ?? ''
  const grupo = /^ {2}group:\s*(.+?)\s*$/m.exec(bloque)?.[1] ?? ''
  const cancela =
    /^ {2}cancel-in-progress:\s*(.+?)\s*$/m.exec(bloque)?.[1] ?? ''
  const problemas: string[] = []
  if (!grupo.includes('ci-manual-') || !grupo.includes('github.run_id')) {
    problemas.push(
      `${archivo}: concurrency: un workflow_dispatch necesita su propio grupo (ci-manual-… con github.run_id)`,
    )
  }
  if (cancela !== NO_CANCELA_EL_DISPATCH) {
    problemas.push(
      `${archivo}: concurrency: cancel-in-progress tiene que ser ${NO_CANCELA_EL_DISPATCH}`,
    )
  }
  return problemas
}

// El único check que main exige: corre siempre (`if: always()`) y espera a todos los demás jobs.
function problemasDeListo(jobs: Job[], archivo: string): string[] {
  const listo = jobs.find((j) => j.nombre === 'listo')
  if (!listo) {
    return [
      `${archivo}: falta el job «listo» (${NOMBRE_DE_LISTO}), el único check que main exige`,
    ]
  }
  const codigo = codigoDe(listo)
  const problemas: string[] = []
  if (!codigo.includes(`name: ${NOMBRE_DE_LISTO}`)) {
    problemas.push(
      `${archivo}:${listo.n}: el job listo se llama «${NOMBRE_DE_LISTO}» (es el nombre que exige la protección de main)`,
    )
  }
  if (!/^ {4}if:\s*always\(\)\s*$/m.test(codigo)) {
    problemas.push(
      `${archivo}:${listo.n}: el job listo corre siempre (if: always())`,
    )
  }
  const necesita = [
    ...(/^ {4}needs:\s*\n((?: {6}- .*\n?)+)/m.exec(codigo)?.[1] ?? '').matchAll(
      /- ([A-Za-z0-9_-]+)/g,
    ),
  ].map((m) => m[1])
  for (const job of jobs.filter((j) => j.nombre !== 'listo')) {
    if (!necesita.includes(job.nombre)) {
      problemas.push(
        `${archivo}:${listo.n}: el job listo no espera a ${job.nombre}: si cae, main lo integraría igual`,
      )
    }
  }
  if (
    !/^ {6}- env:\s*\n {10}RESULTADOS: \$\{\{ join\(needs\.\*\.result, ' '\) \}\}/m.test(
      codigo,
    ) ||
    !codigo.includes('*" failure "* | *" cancelled "*')
  ) {
    problemas.push(
      `${archivo}:${listo.n}: el job listo cae si algún job cayó o se canceló (join(needs.*.result))`,
    )
  }
  return problemas
}

export function problemasDelWorkflow(texto: string, archivo: string): string[] {
  const problemas = problemasDeAcciones(texto, archivo)
  if (!/^permissions:\s*\n {2}contents: read\s*$/m.test(texto)) {
    problemas.push(
      `${archivo}: falta «permissions: contents: read» al nivel del workflow`,
    )
  }
  for (const { n, texto: t } of lineasDeCodigo(texto)) {
    if (/^\s+[a-z-]+:\s*write\b/.test(t)) {
      problemas.push(`${archivo}:${n}: un permiso de escritura`)
    }
  }
  if (!/^ {2}merge_group:/m.test(texto)) {
    problemas.push(
      `${archivo}: sin «merge_group» la cola de integración espera un check que nunca llega`,
    )
  }
  const jobs = jobsDe(texto)
  if (jobs.length === 0) {
    problemas.push(`${archivo}: no se encontraron jobs`)
  }
  problemas.push(...jobs.flatMap((job) => problemasDelJob(job, archivo)))
  problemas.push(...problemasDeConcurrencia(texto, archivo))
  problemas.push(...problemasDeListo(jobs, archivo))
  return problemas
}

// playwright.config.ts: sin reintentos (tampoco en CI) y un solo worker (los specs escriben en la base).
export function problemasDePlaywright(texto: string): string[] {
  const problemas: string[] = []
  const reintentos = [...texto.matchAll(/^\s*retries:\s*(.+?),?\s*$/gm)].map(
    (m) => m[1],
  )
  if (!(reintentos.length === 1 && reintentos[0] === '0')) {
    problemas.push(
      `playwright.config.ts: tiene que decir «retries: 0» una sola vez (dice ${JSON.stringify(reintentos)})`,
    )
  }
  const workers = [...texto.matchAll(/^\s*workers:\s*(.+?),?\s*$/gm)].map(
    (m) => m[1],
  )
  if (!(workers.length === 1 && workers[0] === '1')) {
    problemas.push(
      `playwright.config.ts: tiene que decir «workers: 1» una sola vez (dice ${JSON.stringify(workers)})`,
    )
  }
  return problemas
}

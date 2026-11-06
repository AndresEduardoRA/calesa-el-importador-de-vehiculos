#!/usr/bin/env node
// El servidor del e2e, con su salida guardada: `node scripts/e2e-server.mjs <args de next>`
// (p. ej. `start -p 3210`). Lo lanza el `webServer` de `playwright.config.ts`.
//
// Por qué existe: el `next start` del 3210 se cayó una vez a mitad de una corrida (`ERR_CONNECTION_REFUSED`
// en el test 45, `e2e-fallos/20261106-032109/`) y no quedó nada que dijera por qué: Playwright descarta la
// salida estándar del servidor y sólo muestra la de error. Acá se la guarda, con la hora en cada línea, en
// `test-results/<E2E_RUN_ID>/servidor.log`, y el reporter la copia a `e2e-fallos/<corrida>/` si algo falla.
//
// Si el servidor termina antes que la suite, el log dice cuándo, con qué código o señal y cuál era el último
// test (lo anota el reporter en `test-en-curso.json`). Con eso se distingue un crash de Node (código ≠ 0 y
// el error en las líneas de arriba), un kill (SIGTERM/SIGINT/SIGHUP) y un OOM (SIGKILL sin una línea antes).
//
// Una corrida sana no cambia: la salida de error del servidor sigue yendo a la de este proceso, que Playwright
// ya mostraba, y la estándar sigue sin mostrarse. Al final de la suite Playwright lo mata con SIGKILL junto con
// todo su grupo, sin dar tiempo a escribir; el cierre normal lo anota el reporter.

import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { constants } from 'node:os'
import path from 'node:path'

const runId = process.env.E2E_RUN_ID ?? 'sin-corrida'
const logDir = path.join('test-results', runId)
const logFile = path.join(logDir, 'servidor.log')
const stateFile = path.join(logDir, 'test-en-curso.json')

mkdirSync(logDir, { recursive: true })

// Next pinta con colores; en un archivo sólo estorban.
const ANSI = /\u001b\[[0-9;]*m/g

function log(source, text) {
  appendFileSync(
    logFile,
    `[${new Date().toISOString()}] [${source}] ${text.replace(ANSI, '')}\n`,
  )
}

function lastTest() {
  try {
    const t = JSON.parse(readFileSync(stateFile, 'utf8'))
    const estado = t.endedAt
      ? `terminó ${t.endedAt} (${t.status})`
      : 'seguía en curso'
    return `${t.title} — inició ${t.startedAt}, ${estado}`
  } catch {
    return 'ninguno todavía (el servidor cayó antes del primer test)'
  }
}

const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next')
const args = process.argv.slice(2)

log('servidor', `arranca: next ${args.join(' ')} (pid del envoltorio ${process.pid})`)

const child = spawn(process.execPath, [nextBin, ...args], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: process.env,
})
log('servidor', `next-server pid ${child.pid}`)

// Parte la salida en líneas completas para ponerle la hora a cada una.
function tap(stream, source, mirror) {
  let rest = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    mirror?.write(chunk)
    const lines = (rest + chunk).split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) {
      log(source, line)
    }
  })
  stream.on('end', () => {
    if (rest) {
      log(source, rest)
    }
  })
}
tap(child.stdout, 'out', null)
tap(child.stderr, 'err', process.stderr)

let stopping = null
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    stopping = signal
    log('servidor', `el envoltorio recibió ${signal}; se lo paso a next-server`)
    child.kill(signal)
  })
}

child.on('error', (err) => {
  log('servidor', `no se pudo lanzar next: ${err.message}`)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  const how =
    signal != null
      ? `por la señal ${signal}${
          signal === 'SIGKILL'
            ? ' (sin mensaje previo: un kill externo o el OOM del kernel; mirar `journalctl -k | grep -i oom`)'
            : ''
        }`
      : `con código ${code}`
  log('servidor', `next-server terminó ${how}`)
  log('servidor', `último test: ${lastTest()}`)
  if (stopping) {
    log('servidor', `(lo había pedido ${stopping} a este envoltorio)`)
  }
  // Mismo estado de salida que el hijo, como si Playwright lo hubiera lanzado a él.
  process.exit(code ?? 128 + (constants.signals[signal] ?? 0))
})

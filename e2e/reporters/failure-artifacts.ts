import { execFileSync } from 'node:child_process'
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from '@playwright/test/reporter'
import { CONTENEDOR_KONG } from '../fixtures/stack'

/**
 * Deja los rastros de cada test que falla en `e2e-fallos/<corrida>/<test>/`, fuera de `test-results/`
 * (que cada corrida recrea): la traza, el `error-context.md`, la consola del navegador de ese test y el tramo
 * del access log de Kong entre su inicio y su fin.
 *
 * La consola sale de la propia traza (`retain-on-failure`): los 70 specs importan `@playwright/test`
 * directo, así que no hay un fixture común donde colgar `page.on('console')`, y la traza ya registra los
 * mensajes y los `pageerror` de cada página. El log de Kong sólo se pide al fallar; sin `docker` o sin ese
 * contenedor (CI) se omite el archivo y nada falla. Una corrida en verde no hace nada.
 *
 * También le da al servidor (`scripts/e2e-server.mjs`, que guarda su salida en `test-results/<corrida>/servidor.log`)
 * lo que él no puede saber: cuál es el test en curso (`test-en-curso.json`, que él lee si `next` muere) y cuándo
 * terminó la suite. Si la corrida tuvo fallos, copia ese log a `e2e-fallos/<corrida>/servidor.log`, entero o sus
 * últimos `MAX_SERVER_LOG` bytes.
 *
 * Se conservan las últimas `KEEP_RUNS` corridas con fallos (y los `test-results/` de las últimas `KEEP_RUNS`);
 * las anteriores se borran.
 */
const KEEP_RUNS = 10
const ROOT = 'e2e-fallos'
const KONG = CONTENEDOR_KONG
const RUN_DIR = /^\d{8}-\d{6}$/
const MAX_SERVER_LOG = 256 * 1024

interface TraceEvent {
  type?: string
  messageType?: string
  text?: string
  time?: number
  method?: string
  params?: {
    error?: {
      error?: { message?: string; name?: string }
      message?: string
      name?: string
    }
  }
}

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

function consoleFromTrace(tracePath: string): string | null {
  try {
    const raw = execFileSync('unzip', ['-p', tracePath, '*.trace'], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    const lines: string[] = []
    for (const line of raw.split('\n')) {
      if (!line.startsWith('{')) {
        continue
      }
      let ev: TraceEvent
      try {
        ev = JSON.parse(line) as TraceEvent
      } catch {
        continue
      }
      if (ev.type === 'console') {
        lines.push(`[${ev.messageType ?? 'log'}] ${ev.text ?? ''}`)
      } else if (ev.type === 'event' && ev.method === 'pageError') {
        const e = ev.params?.error?.error ?? ev.params?.error
        lines.push(`[pageerror] ${e?.name ?? ''} ${e?.message ?? ''}`.trim())
      }
    }
    return lines.length > 0 ? `${lines.join('\n')}\n` : '(sin mensajes)\n'
  } catch {
    return null
  }
}

function kongLog(from: Date, to: Date): string | null {
  try {
    return execFileSync(
      'docker',
      [
        'logs',
        KONG,
        '--since',
        new Date(from.getTime() - 1000).toISOString(),
        '--until',
        new Date(to.getTime() + 1000).toISOString(),
      ],
      {
        encoding: 'utf8',
        timeout: 15_000,
        maxBuffer: 256 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
  } catch {
    return null
  }
}

function testLabel(test: TestCase): string {
  return `${test.parent.project()?.name ?? ''} ${test.titlePath().slice(2).join(' › ')}`.trim()
}

class FailureArtifacts implements Reporter {
  private runId = process.env['E2E_RUN_ID'] ?? ''
  private wrote = false
  private current: { title: string; startedAt: string } | null = null

  private get stateFile(): string {
    return path.join('test-results', this.runId, 'test-en-curso.json')
  }

  private get serverLog(): string {
    return path.join('test-results', this.runId, 'servidor.log')
  }

  // El servidor, si cae, anota este test como el último (lo lee `scripts/e2e-server.mjs`). Es un extra: no puede
  // hacer fallar nada.
  private writeState(state: Record<string, string>) {
    try {
      mkdirSync(path.dirname(this.stateFile), { recursive: true })
      writeFileSync(this.stateFile, JSON.stringify(state))
    } catch {
      // idem
    }
  }

  onTestBegin(test: TestCase) {
    if (!this.runId) {
      return
    }
    this.current = {
      title: testLabel(test),
      startedAt: new Date().toISOString(),
    }
    this.writeState(this.current)
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (this.runId && this.current) {
      this.writeState({
        ...this.current,
        endedAt: new Date().toISOString(),
        status: result.status,
      })
    }
    if (result.status === 'passed' || result.status === 'skipped') {
      return
    }
    if (!this.runId) {
      return
    }
    try {
      const dir = path.join(
        ROOT,
        this.runId,
        slug(
          `${test.parent.project()?.name ?? ''} ${test.titlePath().slice(2).join(' ')} r${test.repeatEachIndex} t${result.retry}`,
        ),
      )
      mkdirSync(dir, { recursive: true })
      this.wrote = true
      for (const a of result.attachments) {
        if (!a.path || !existsSync(a.path)) {
          continue
        }
        if (a.name === 'trace') {
          copyFileSync(a.path, path.join(dir, 'trace.zip'))
          const consola = consoleFromTrace(a.path)
          if (consola != null) {
            writeFileSync(path.join(dir, 'consola.txt'), consola)
          }
        } else if (a.name === 'error-context') {
          copyFileSync(a.path, path.join(dir, 'error-context.md'))
        }
      }
      const kong = kongLog(
        result.startTime,
        new Date(result.startTime.getTime() + result.duration),
      )
      if (kong != null) {
        writeFileSync(path.join(dir, 'kong.log'), kong)
      }
    } catch (e) {
      console.error('[failure-artifacts] no se pudieron copiar los rastros:', e)
    }
  }

  // El log del servidor de esta corrida, o su final, junto a los rastros de los tests que fallaron.
  private copyServerLog() {
    try {
      if (!existsSync(this.serverLog)) {
        return
      }
      const dir = path.join(ROOT, this.runId)
      mkdirSync(dir, { recursive: true })
      const target = path.join(dir, 'servidor.log')
      const size = statSync(this.serverLog).size
      if (size <= MAX_SERVER_LOG) {
        copyFileSync(this.serverLog, target)
        return
      }
      const tail = readFileSync(this.serverLog).subarray(size - MAX_SERVER_LOG)
      const fromLine = tail.indexOf(0x0a) + 1
      writeFileSync(
        target,
        `(servidor.log tenía ${size} bytes; acá sólo el final, el entero está en ${this.serverLog})\n${tail.subarray(fromLine).toString('utf8')}`,
      )
    } catch (e) {
      console.error('[failure-artifacts] no se pudo copiar servidor.log:', e)
    }
  }

  onEnd(result: FullResult) {
    if (this.runId && existsSync(this.serverLog)) {
      try {
        appendFileSync(
          this.serverLog,
          `[${new Date().toISOString()}] [suite] terminó: ${result.status}\n`,
        )
      } catch {
        // idem
      }
      if (this.wrote || result.status !== 'passed') {
        this.copyServerLog()
      }
    }
    // Sólo cuentan las carpetas con nombre de marca de tiempo (una por corrida).
    for (const root of [ROOT, 'test-results']) {
      try {
        if (!existsSync(root)) {
          continue
        }
        const runs = readdirSync(root)
          .filter((d) => RUN_DIR.test(d))
          .sort()
        for (const old of runs.slice(0, Math.max(0, runs.length - KEEP_RUNS))) {
          rmSync(path.join(root, old), { recursive: true, force: true })
        }
      } catch {
        // la poda es un extra: nunca hace fallar la corrida
      }
    }
  }
}

export default FailureArtifacts

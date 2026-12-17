import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

// Las llaves implícitas del orquestador (llaves-implicitas.txt): dos tareas que tocan el mismo registro compartido no salen juntas
// aunque declaren llaves de pantalla distintas.
const GUION = resolve('scripts/orquestador/orquestador.sh')
const raices: string[] = []
let datos = ''
let llaves: string | undefined

beforeEach(() => {
  datos = mkdtempSync(join(tmpdir(), 'orquestador-llaves-'))
  raices.push(datos)
  llaves = undefined
})
afterAll(() => {
  for (const r of raices) {
    rmSync(r, { recursive: true, force: true })
  }
})

function orquestador(...args: string[]) {
  const r = spawnSync('bash', [GUION, ...args], {
    encoding: 'utf8',
    env: {
      NODE_ENV: 'test',
      HOME: datos,
      PATH: process.env['PATH'] ?? '',
      ORQ_DATOS: datos,
      ORQ_SOLO_LOCAL: '1',
      ...(llaves === undefined ? {} : { LLAVES_IMPLICITAS: llaves }),
    },
  })
  return { salida: r.stdout + r.stderr }
}

describe('orquestador.sh: llaves implícitas', () => {
  const tarea = (
    id: string,
    estado: string,
    titulo: string,
    conflicto = '',
  ) => {
    mkdirSync(join(datos, 'cola'), { recursive: true })
    writeFileSync(
      join(datos, 'cola', `${id}-x.md`),
      `---\nid: ${id}\ntitulo: ${titulo}\nrama: feat/${id}\nconflicto: ${conflicto}\n---\n\n## Objetivo\n\nalgo\n`,
    )
    mkdirSync(join(datos, 'estado', id), { recursive: true })
    writeFileSync(join(datos, 'estado', id, 'estado'), `${estado}\n`)
  }
  const archivo = (texto: string) => {
    llaves = join(datos, 'llaves.txt')
    writeFileSync(llaves, texto)
  }

  it('dos specs con llaves declaradas distintas y la misma preferencia por persona no salen juntas', () => {
    archivo('preferencia|recordad[oa] por persona equipo-preferencias\n')
    tarea(
      'T50',
      'corriendo',
      'Tabla | Tarjetas recordada por persona en repuestos',
      'repuestos-proyecto',
    )
    tarea(
      'T51',
      'pendiente',
      'Tabla | Tarjetas recordada por persona en agenda',
      'agenda',
    )
    expect(orquestador('plan').salida).toContain(
      'T51  espera el área que ocupa T50 (equipo-preferencias)',
    )
  })

  it('sin coincidencia sale como hoy, y una llave ya declarada no se duplica', () => {
    archivo('demo demo\n')
    tarea('T50', 'corriendo', 'cambiar colores', 'otra')
    tarea('T51', 'pendiente', 'ajustar otra cosa', 'agenda')
    expect(orquestador('plan').salida).toContain('T51  LISTA para lanzar')
    tarea('T52', 'pendiente', 'sembrar la demo', 'demo')
    tarea('T50', 'corriendo', 'sembrar la demo', 'demo')
    expect(orquestador('plan').salida).toContain(
      'T52  espera el área que ocupa T50 (demo)',
    )
  })

  it('una línea mala avisa y se salta; archivo ausente: como hoy', () => {
    archivo('(sin-cerrar equipo-x\nsolo-regex\nbuena Equipo\ndemo demo\n')
    tarea('T50', 'corriendo', 'sembrar la demo')
    tarea('T51', 'pendiente', 'sembrar la demo')
    const plan = orquestador('plan').salida
    expect(plan).toContain('línea mal escrita')
    expect(plan).toContain('T51  espera el área que ocupa T50 (demo)')
    llaves = join(datos, 'no-existe.txt')
    expect(orquestador('plan').salida).toContain('T51  LISTA para lanzar')
  })
})

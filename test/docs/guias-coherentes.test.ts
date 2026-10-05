import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * `docs/guia-equipo.md` y `docs/recorrido-prueba-local.md` citan rótulos de pantalla entre «».
 * Si el texto cambia en `src/` y el documento no, la guía manda a un botón que no existe. Acá se
 * fijan los rótulos de los arreglos de pantalla de la guía (ventana de la nota, listas propias,
 * nombre del permiso de roles): cada uno tiene que estar en el documento **y** en el código.
 */

const ROOT = path.resolve(import.meta.dirname, '../..')
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8')

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) {
      sources(full, out)
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) {
      out.push(full)
    }
  }
  return out
}

const code = sources(path.join(ROOT, 'src'))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n')
// El JSX parte las líneas: se compara sin saltos ni sangría.
const codeFlat = code.replace(/\s+/g, ' ')

const guia = read('docs/guia-equipo.md').replace(/\s+/g, ' ')
const recorrido = read('docs/recorrido-prueba-local.md').replace(/\s+/g, ' ')

describe('guía del equipo: la ventana de la nota', () => {
  it('ya no advierte que «Cancelar» mueve igual', () => {
    expect(guia).not.toContain('no cancela el movimiento')
    expect(guia).not.toContain('Ojo con la nota')
  })

  it('dice que «Cancelar» no mueve nada y nombra «Mover sin nota»', () => {
    expect(guia).toContain('«Mover sin nota»')
    expect(guia).toMatch(
      /«Cancelar» \(o cerrar la ventana\) \*\*no mueve nada\*\*/,
    )
  })

  it('«Mover sin nota» y «Bloquear sin motivo» existen en el código', () => {
    expect(codeFlat).toContain("skipLabel: 'Mover sin nota'")
    expect(codeFlat).toContain("skipLabel: 'Bloquear sin motivo'")
  })
})

describe('guías: las listas propias de las transiciones', () => {
  for (const [nombre, texto] of [
    ['guia-equipo', guia],
    ['recorrido-prueba-local', recorrido],
  ] as const) {
    it(`${nombre}: «Lista propia» y «Transiciones de entrada» existen en la pantalla`, () => {
      expect(texto).toContain('«Lista propia»')
      expect(texto).toContain('«Transiciones de entrada»')
      expect(codeFlat).toContain("'Lista propia'")
      expect(codeFlat).toContain('Transiciones de entrada (')
    })
  }

  it('el recorrido cita el aviso «Hoy no manda en ninguna entrada», que sigue en la pantalla', () => {
    expect(recorrido).toContain('«Hoy no manda en ninguna entrada»')
    expect(codeFlat).toContain('Hoy no manda en ninguna entrada')
  })

  it('«Regla de la fase» y «Guardar regla de la transición» existen en la pantalla', () => {
    for (const label of [
      'Regla de la fase',
      'Guardar regla de la transición',
      'Guardar regla de la fase',
    ]) {
      expect(guia + recorrido).toContain(`«${label}»`)
      expect(codeFlat).toContain(label)
    }
  })
})

describe('guía del equipo: el permiso de roles', () => {
  it('la guía lo llama «Crear y editar roles», como la matriz', () => {
    expect(guia).toContain('«Crear y editar roles»')
    expect(guia).not.toContain('Administrar roles')
    expect(recorrido).not.toContain('Administrar roles')
  })

  it('las pantallas lo llaman igual', () => {
    expect(codeFlat).toContain('"Crear y editar roles" (rbac.role.write)')
    expect(codeFlat).not.toContain('Administrar roles')
  })
})

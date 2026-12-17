import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Un carril vive en `.claude/worktrees/` (scripts/worktree/preparar.sh): no es código de este árbol. `.gitignore` solo no alcanza:
// `tsc` (`include: **/*.ts`), ESLint (no ignora carpetas con punto), Vitest y Prettier lo leerían, y el typecheck, el lint o las
// pruebas de otra sesión caerían por archivos que no son suyos. Viene del kit, recortado a lo que ip usa.
const RAIZ = resolve(import.meta.dirname, '../..')
const leer = (archivo: string) => readFileSync(join(RAIZ, archivo), 'utf8')
const lineas = (archivo: string) =>
  leer(archivo)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))

describe('lo que los carriles dejan fuera de las herramientas', () => {
  it('.gitignore ignora los carriles y sus .env (`.env*` cubre `.env.carril`)', () => {
    const ignoradas = lineas('.gitignore')
    expect(ignoradas).toContain('.claude/worktrees/')
    expect(ignoradas).toContain('.env*')
  })

  it('tsconfig.json los excluye de tsc', () => {
    const { exclude } = JSON.parse(leer('tsconfig.json')) as {
      exclude: string[]
    }
    expect(exclude).toContain('.claude/worktrees')
  })

  it('eslint.config.mjs los ignora globalmente', () => {
    expect(leer('eslint.config.mjs')).toContain("'.claude/worktrees/**'")
  })

  it('.prettierignore los ignora', () => {
    expect(lineas('.prettierignore')).toContain('.claude/worktrees')
  })

  it('vitest no corre las pruebas de un carril ni las del kit (`*.test.mjs`, que corren con node --test)', () => {
    const config = leer('vitest.config.mts')
    expect(config).toContain("'.claude/worktrees/**'")
    expect(config).toContain("'**/*.test.mjs'")
  })

  // Un `.worktreeinclude` copia archivos de la principal a cada worktree nuevo: con un `.env` ahí, las claves de producción
  // llegarían al carril. El `.env` de un carril lo escribe scripts/lib/env-de-prueba.mjs, por lista blanca.
  it('no hay un .worktreeinclude que copie un .env de la principal', () => {
    const ruta = join(RAIZ, '.worktreeinclude')
    const lista = existsSync(ruta) ? lineas('.worktreeinclude') : []
    expect(lista.filter((l) => l.includes('.env'))).toEqual([])
  })
})

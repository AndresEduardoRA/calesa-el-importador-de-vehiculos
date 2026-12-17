import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// La CLI de Supabase va fijada en package.json, exacta, y todo la toma de node_modules: la global (3.x en esta máquina) o
// `pnpm dlx supabase` sin versión dejan a `anon` con privilegios de tabla que las migraciones no pretenden (CLAUDE.md,
// «Supabase local»; docs/DECISIONES.md, 2026-10-02). `pnpm verify:leaks` en verde lo confirma en el CI.
const RAIZ = resolve(import.meta.dirname, '../..')
const VERSION = '2.109.1'
const leer = (f: string) => readFileSync(join(RAIZ, f), 'utf8')
const sinComentarios = (texto: string) =>
  texto
    .split('\n')
    .filter((l) => !/^\s*(#|\/\/|\*|\/\*)/.test(l))
    .join('\n')

describe('la CLI de Supabase está fijada', () => {
  const pkg = JSON.parse(leer('package.json')) as {
    devDependencies: Record<string, string>
    scripts: Record<string, string>
  }

  it(`package.json la fija exacta en ${VERSION} (sin ^ ni ~) y el lockfile la resuelve en esa`, () => {
    expect(pkg.devDependencies['supabase']).toBe(VERSION)
    expect(leer('pnpm-lock.yaml')).toMatch(
      new RegExp(
        `\\n {6}supabase:\\n {8}specifier: ${VERSION.replace(/\./g, '\\.')}\\n {8}version: ${VERSION.replace(/\./g, '\\.')}\\n`,
      ),
    )
  })

  it('ningún script la baja de la red (dlx, npx) ni llama a otra que la de node_modules', () => {
    const scripts = readdirSync(join(RAIZ, 'scripts'), {
      recursive: true,
      encoding: 'utf8',
    })
      // Sin las pruebas ni las guardas: sus tablas nombran justo los comandos que se bloquean.
      .filter(
        (f) =>
          /\.(sh|mjs|ts)$/.test(f) &&
          !f.includes('.test.') &&
          !/^(diagnosticos|guardas)\//.test(f),
      )
      // Sin comentarios: los que dicen «nunca `pnpm dlx supabase`» no la llaman.
      .map(
        (f) => [`scripts/${f}`, sinComentarios(leer(`scripts/${f}`))] as const,
      )
    const todo = [
      ['package.json', JSON.stringify(pkg.scripts)] as const,
      ...scripts,
    ]
    for (const [archivo, texto] of todo) {
      expect(texto, archivo).not.toMatch(/(dlx|npx)\s+supabase/)
      expect(texto, archivo).not.toMatch(
        /(\/usr\/local\/bin|linuxbrew|~\/\.local\/bin)\/supabase/,
      )
    }
  })

  it('Node 24, el mismo en .nvmrc que en el CI', () => {
    expect(leer('.nvmrc').trim()).toBe('24')
  })
})

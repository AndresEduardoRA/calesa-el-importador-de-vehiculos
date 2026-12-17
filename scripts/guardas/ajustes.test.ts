import { accessSync, constants, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// `.claude/settings.json` es lo que el motor de permisos de Claude Code lee: ahí no se puede correr Vitest, así que se prueba que
// cada regla esté escrita y que el hook de Bash esté cableado a un archivo que existe y se puede ejecutar. La prueba de lo que
// bloquea es la del hook (`bloquear-peligrosos.test.ts`). Las reglas `deny` valen en todo modo de permisos y le ganan al hook.
const RAIZ = resolve(import.meta.dirname, '../..')

interface Hook {
  type: string
  command: string
}
interface Ajustes {
  permissions: { allow?: string[]; deny: string[] }
  hooks: Record<string, { matcher?: string; hooks: Hook[] }[]>
}
const ajustes = JSON.parse(
  readFileSync(join(RAIZ, '.claude/settings.json'), 'utf8'),
) as Ajustes

// Lo que ninguna sesión corre sola: lo irreversible, lo remoto (en ip, entero), matar por nombre y las dependencias.
const DENEGADAS = [
  'git commit --no-verify*',
  'git push --force*',
  'git reset --hard*',
  'git clean*',
  'git branch -D*',
  'gh workflow run*',
  'vercel*',
  'npx vercel*',
  'supabase db push*',
  'npx supabase db push*',
  'pnpm exec supabase db push*',
  'supabase link*',
  'supabase secrets*',
  'supabase migration repair*',
  'pkill*',
  'killall*',
  'pnpm add*',
]

describe('.claude/settings.json › permisos', () => {
  it.each(DENEGADAS)('deniega Bash(%s)', (regla) => {
    expect(ajustes.permissions.deny).toContain(`Bash(${regla})`)
  })

  it('no lee los .env (el de la principal tiene las claves de producción)', () => {
    for (const env of [
      '.env',
      '.env.local',
      '.env.*.local',
      '.env.production',
    ]) {
      expect(ajustes.permissions.deny).toContain(`Read(${env})`)
    }
  })

  it('ninguna regla de deny está también en allow', () => {
    for (const regla of ajustes.permissions.deny) {
      expect(ajustes.permissions.allow ?? []).not.toContain(regla)
    }
  })
})

describe('.claude/settings.json › hooks', () => {
  it('el PreToolUse de Bash es el hook del repo, que existe y se puede ejecutar', () => {
    const bash = (ajustes.hooks['PreToolUse'] ?? []).filter(
      (g) => g.matcher === 'Bash|Monitor',
    )
    const comandos = bash.flatMap((g) => g.hooks.map((h) => h.command))
    expect(comandos).toEqual([
      '${CLAUDE_PROJECT_DIR}/.claude/hooks/bloquear-peligrosos.sh',
    ])
    for (const ruta of [
      '.claude/hooks/bloquear-peligrosos.sh',
      '.claude/hooks/solo-lectura.sh',
    ]) {
      expect(
        () => accessSync(join(RAIZ, ruta), constants.X_OK),
        ruta,
      ).not.toThrow()
    }
  })

  // Sin avisos de escritorio (notify.sh): la persona pidió quitar el de «Claude terminó la tarea» (Stop) y el de «Claude necesita
  // tu atención» (Notification) el 2026-12-17. Al terminar sólo corre la verificación del orquestador (verificar-al-terminar.sh),
  // que no avisa a nadie: le devuelve a la sesión lo que falta.
  it('no hay avisos de escritorio al terminar ni al pedir atención', () => {
    const comandos = (evento: string) =>
      (ajustes.hooks[evento] ?? []).flatMap((g) =>
        g.hooks.map((h) => h.command),
      )
    expect(comandos('Notification')).toEqual([])
    expect(comandos('Stop')).toEqual([
      '${CLAUDE_PROJECT_DIR}/.claude/hooks/verificar-al-terminar.sh',
    ])
    for (const evento of Object.keys(ajustes.hooks)) {
      for (const c of comandos(evento)) {
        expect(c, evento).not.toMatch(/notify|ntfy|notify-send/)
      }
    }
  })

  it('cada hook es un archivo del repo que se puede ejecutar', () => {
    for (const evento of Object.keys(ajustes.hooks)) {
      for (const c of (ajustes.hooks[evento] ?? []).flatMap((g) =>
        g.hooks.map((h) => h.command),
      )) {
        const ruta = c.replace('${CLAUDE_PROJECT_DIR}/', '')
        expect(
          () => accessSync(join(RAIZ, ruta), constants.X_OK),
          ruta,
        ).not.toThrow()
      }
    }
  })
})

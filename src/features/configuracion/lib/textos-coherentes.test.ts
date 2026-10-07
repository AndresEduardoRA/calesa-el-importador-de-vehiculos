import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { roleDeleteDisabledReason } from './role-guards'

/**
 * Textos de pantalla que se contradecían (arreglos de la guía f013d363): un mismo permiso con
 * dos nombres, un subtítulo que manda a una pantalla que se llama de otra forma, y un motivo
 * que ofrece cambiar algo que el formulario no permite. Leen el código y la seed, no los
 * documentos: lo que se fija es lo que ve la persona.
 */

const ROOT = path.resolve(import.meta.dirname, '../../../..')
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) {
      walk(full, out)
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) {
      out.push(full)
    }
  }
  return out
}

describe('el permiso rbac.role.write tiene un solo nombre: el de la matriz', () => {
  const seed = read(
    'supabase/migrations/20261007120001_datos_de_referencia.sql',
  )
  // (key, module, resource, action, name, …): el quinto valor es el nombre.
  const nameInMatrix =
    /\('rbac\.role\.write', '[^']*', '[^']*', '[^']*', '([^']+)'/.exec(
      seed,
    )?.[1]

  it('el nombre de la matriz es «Crear y editar roles»', () => {
    expect(nameInMatrix).toBe('Crear y editar roles')
  })

  it('ningún texto de src/ lo llama «Administrar roles»', () => {
    const offenders = walk(path.join(ROOT, 'src')).filter((f) =>
      readFileSync(f, 'utf8').includes('Administrar roles'),
    )
    expect(offenders).toEqual([])
  })

  it('los avisos de falta de permiso usan el nombre de la matriz', () => {
    const reason = roleDeleteDisabledReason(
      {
        isSystem: false,
        isDominated: true,
        userCount: 0,
        name: 'X',
      } as Parameters<typeof roleDeleteDisabledReason>[0],
      false,
    )
    expect(reason).toContain(`"${nameInMatrix}" (rbac.role.write)`)
    for (const rel of [
      'src/features/configuracion/components/equipo/role-editor.tsx',
      'src/features/configuracion/components/roles/roles-admin.tsx',
    ]) {
      expect(read(rel)).toContain(`"${nameInMatrix}" (rbac.role.write)`)
    }
  })
})

describe('el subtítulo de Roles manda a la pantalla que existe', () => {
  it('«Equipo» es el nombre de la pantalla en el hub de configuración', () => {
    expect(
      read('src/features/configuracion/components/hub/config-hub.tsx'),
    ).toContain("title: 'Equipo'")
  })

  it('dice «desde Equipo», no «desde Usuarios»', () => {
    const page = read('src/app/(dashboard)/configuracion/roles/page.tsx')
    expect(page).toContain('se le asignan a las personas desde Equipo')
    expect(page).not.toContain('desde Usuarios')
  })
})

describe('el motivo por el que un rol de sistema no se borra', () => {
  const reason = roleDeleteDisabledReason(
    {
      isSystem: true,
      isDominated: true,
      userCount: 0,
      name: 'Dueño',
    } as Parameters<typeof roleDeleteDisabledReason>[0],
    true,
  )!
  const form = read(
    'src/features/configuracion/components/roles/role-form-modal.tsx',
  )

  it('no ofrece cambiar el color: el formulario no lo permite en un rol de sistema', () => {
    expect(form).toContain('disabled={role?.isSystem === true}')
    expect(reason).not.toMatch(/color/i)
  })

  it('sí ofrece lo que el formulario permite: el nombre visible y el orden', () => {
    expect(form).toContain('Nombre visible *')
    expect(form).toContain('label="Orden"')
    expect(reason).toContain('el nombre visible y el orden')
  })
})

describe('supabase/seed/README.md', () => {
  const readme = read('supabase/seed/README.md')

  it('resetea con `supabase db reset`, la CLI instalada, como CLAUDE.md', () => {
    expect(readme).toContain('supabase db reset')
    expect(readme).not.toMatch(/pnpm (dlx )?supabase/)
  })
})

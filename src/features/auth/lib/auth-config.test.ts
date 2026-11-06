import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  EMAIL_LINK_TTL_SECONDS,
  MIN_PASSWORD_LENGTH,
  PASSWORD_REQUIREMENTS,
} from './password-rules'

/**
 * La configuración local de Auth (`supabase/config.toml`) y la plantilla de la invitación (docs/DECISIONES.md, 2026-11-06).
 *
 * Es lo único que cierra el alta por Google y por la API pública, y no se puede ejercitar con un navegador: hay que leer el
 * archivo. El caso de Google con un correo no invitado depende de `enable_signup = false` y de lo que GoTrue devuelve
 * (`signup_disabled`); ese viaje real no se automatiza.
 */
const ROOT = path.resolve(import.meta.dirname, '../../../..')
const toml = readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf8')

/** Las líneas `clave = valor` de una sección `[nombre]`, sin comentarios. */
function section(name: string): Record<string, string> {
  const out: Record<string, string> = {}
  let current = ''
  let key: string | null = null
  let value = ''
  for (const raw of toml.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('#') || line === '') {
      continue
    }
    const header = /^\[([^\]]+)\]$/.exec(line)
    if (header && key == null) {
      current = header[1] as string
      continue
    }
    if (current !== name) {
      continue
    }
    if (key == null) {
      const kv = /^([a-z_]+)\s*=\s*(.*)$/.exec(line)
      if (!kv) {
        continue
      }
      key = kv[1] as string
      value = kv[2] as string
    } else {
      value += ` ${line}`
    }
    // Un arreglo multilínea termina en `]`.
    if (!value.startsWith('[') || value.endsWith(']')) {
      out[key] = value.trim()
      key = null
      value = ''
    }
  }
  return out
}

const auth = section('auth')
const authEmail = section('auth.email')
const invite = section('auth.email.template.invite')
const recovery = section('auth.email.template.recovery')

describe('el alta pública está cerrada', () => {
  it('[auth] enable_signup = false (cierra el alta pública y la de Google; la invitación del admin sigue andando)', () => {
    expect(auth['enable_signup']).toBe('false')
  })

  it('[auth.email] NO apaga el proveedor de correo: enable_signup ahí desactiva el login con contraseña, no cierra el alta', () => {
    expect(authEmail['enable_signup']).toBeUndefined()
    expect(authEmail['enable_signup'] ?? 'true').not.toBe('false')
  })
})

describe('las reglas de contraseña y el vencimiento coinciden con las constantes de TS', () => {
  it('largo mínimo y requisitos', () => {
    expect(Number(auth['minimum_password_length'])).toBe(MIN_PASSWORD_LENGTH)
    expect(auth['password_requirements']).toBe(`"${PASSWORD_REQUIREMENTS}"`)
  })

  it('el enlace de correo vence en una hora', () => {
    expect(Number(authEmail['otp_expiry'])).toBe(EMAIL_LINK_TTL_SECONDS)
  })
})

describe('las URLs a las que Auth puede redirigir son exactas', () => {
  const urls = JSON.parse(
    (auth['additional_redirect_urls'] ?? '[]').replace(/,\s*]$/, ']'),
  ) as string[]

  it.each(
    ['localhost', '127.0.0.1'].flatMap((host) =>
      [3000, 3210].flatMap((port) =>
        ['/auth/invitacion', '/auth/restablecer', '/auth/callback'].map(
          (p) => `http://${host}:${port}${p}`,
        ),
      ),
    ),
  )('permite %s', (url) => {
    expect(urls).toContain(url)
  })

  it('no hay comodines (un comodín deja que el enlace de una invitación termine en otro sitio)', () => {
    expect(urls.filter((u) => u.includes('*'))).toEqual([])
  })

  it('la Site URL es el panel local', () => {
    expect(auth['site_url']).toBe('"http://localhost:3000"')
  })
})

describe('la plantilla de la invitación', () => {
  const contentPath = (invite['content_path'] ?? '').replace(/"/g, '')
  const html = readFileSync(path.join(ROOT, contentPath), 'utf8')

  it('está en español y tiene su asunto', () => {
    expect(invite['subject']).toMatch(/invitaron/i)
    expect(html).toContain('lang="es"')
  })

  it('enlaza a la página de la app con el token_hash, y NO al /verify de Auth (un escáner de correo que abre el enlace gastaría el token)', () => {
    expect(html).toContain(
      '{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite',
    )
    expect(html).not.toContain('{{ .ConfirmationURL }}')
  })

  it('dice cuánto dura el enlace y que, vencido, se le pide otro al administrador', () => {
    expect(html).toMatch(/vence en 1 hora/i)
    expect(html).toMatch(/administrador/i)
  })
})

describe('la plantilla de recuperar la contraseña (parte 4b)', () => {
  const contentPath = (recovery['content_path'] ?? '').replace(/"/g, '')
  const html = readFileSync(path.join(ROOT, contentPath), 'utf8')

  it('está cableada en config.toml, en español y con su asunto (sin ella GoTrue manda la suya, en inglés)', () => {
    expect(contentPath).not.toBe('')
    expect(recovery['subject']).toMatch(/contraseña/i)
    expect(html).toContain('lang="es"')
  })

  it('enlaza a la pantalla de la app con el token_hash y type=recovery, y NO al /verify de Auth', () => {
    expect(html).toContain(
      '{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery',
    )
    expect(html).not.toContain('{{ .ConfirmationURL }}')
  })

  it('dice cuánto dura el enlace, que sirve una vez y qué hacer si no lo pidió', () => {
    expect(html).toMatch(/vence en 1 hora/i)
    expect(html).toMatch(/una sola vez/i)
    expect(html).toMatch(/ignóralo/i)
  })

  it('usa el mismo vencimiento que la invitación: uno solo para todos los enlaces por correo', () => {
    expect(Number(authEmail['otp_expiry'])).toBe(EMAIL_LINK_TTL_SECONDS)
  })
})

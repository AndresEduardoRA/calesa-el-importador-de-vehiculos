import { describe, expect, it } from 'vitest'

import { invitacionesProbe, sqlFunction } from './catalog'

/**
 * Alta sólo por invitación (docs/DECISIONES.md, 2026-11-06; migración `20261106131000_alta_por_invitacion.sql`).
 *
 * El comportamiento sale de la sonda (`invitaciones-probe.ts`): corre en `gen:sql-snapshot` como `supabase_admin`, imita a
 * GoTrue con `supabase_auth_admin` y deshace cada caso. Acá se lee el resultado congelado, así que `pnpm test` no necesita
 * docker. Lo que importa de cada grupo:
 *   · el ROL de la persona sale de la invitación, nunca del metadata (el `raw_user_meta_data` de la sonda dice `owner`);
 *   · el dominio de roles se aplica en el servidor;
 *   · `auth.users` no admite altas sin invitación (segunda pared) y una revocada no se puede aceptar.
 */
const cells = invitacionesProbe().cells
const cell = (key: string): string => {
  const value = cells[key]
  if (value == null) {
    throw new Error(`la sonda de invitaciones no midió «${key}»`)
  }
  return value
}

describe('quién puede invitar con qué rol (el servidor, no la interfaz)', () => {
  it('un admin no puede invitar con el rol de dueño: 42501 y ninguna fila', () => {
    expect(cell('adminInvitaDueno/devuelve')).toBe('err:42501')
    expect(cell('adminInvitaDueno/filas')).toBe('0')
  })

  it('un asesor no invita', () => {
    expect(cell('asesorInvita/devuelve')).toBe('err:42501')
  })

  it('un admin invita con un rol que domina; el correo se guarda normalizado y queda pendiente', () => {
    expect(cell('adminInvitaAdmin/devuelve')).toBe('uuid')
    expect(cell('adminInvitaAdmin/email')).toBe('sonda-3@example.com')
    expect(cell('adminInvitaAdmin/estado')).toBe('pending')
  })

  it('no se invita a quien ya tiene cuenta ni dos veces al mismo correo', () => {
    expect(cell('cuentaActiva/devuelve')).toBe('err:P0001')
    expect(cell('pendienteDuplicada/devuelve')).toBe('err:P0001')
  })

  it('sólo quien tiene `rbac.user_role.write` lee las invitaciones', () => {
    expect(cell('lectura/admin')).toBe('1')
    expect(cell('lectura/asesor')).toBe('0')
  })
})

describe('el perfil nace al aceptar, con el rol de la invitación', () => {
  it('el usuario de auth nace sin perfil y la invitación lo enlaza', () => {
    expect(cell('aceptar/altaDeAuth')).toBe('ok')
    expect(cell('aceptar/perfilesAntes')).toBe('0')
    expect(cell('aceptar/enlazada')).toBe('si')
  })

  it('confirmar crea el perfil con el rol de la invitación aunque el metadata diga `owner`', () => {
    expect(cell('aceptar/confirmar')).toBe('ok')
    expect(cell('aceptar/rolDelPerfil')).toBe('admin')
    expect(cell('aceptar/rolPrimario')).toBe('admin')
    // El nombre sí sale del metadata: es visible y se edita en /perfil.
    expect(cell('aceptar/nombre')).toBe('Sonda Seis')
  })

  it('queda aceptada y auditada, y ya no se puede reenviar ni revocar (PT409)', () => {
    expect(cell('aceptar/estado')).toBe('accepted')
    expect(cell('aceptar/auditoria')).toBe('1')
    expect(cell('aceptar/reenviar')).toBe('err:PT409')
    expect(cell('aceptar/revocar')).toBe('err:PT409')
  })

  it('un usuario que nace ya confirmado se acepta en el acto, con el rol de la invitación', () => {
    expect(cell('naceConfirmado/altaDeAuth')).toBe('ok')
    expect(cell('naceConfirmado/rolDelPerfil')).toBe('advisor')
    expect(cell('naceConfirmado/estado')).toBe('accepted')
  })
})

describe('la segunda pared de auth.users y la invitación revocada', () => {
  it('un alta sin invitación pendiente se rechaza y no deja usuario', () => {
    expect(cell('altaSinInvitacion/devuelve')).toBe('err:P0001')
    expect(cell('altaSinInvitacion/usuarios')).toBe('0')
  })

  it('los seeds pasan con `ip.alta_sin_invitacion` explícito (y nacen con perfil)', () => {
    expect(cell('seedConBypass/devuelve')).toBe('ok')
    expect(cell('seedConBypass/perfiles')).toBe('1')
  })

  it('revocar devuelve el user_id de auth; aunque ese usuario no se borre, confirmar levanta y no hay perfil', () => {
    expect(cell('revocada/devuelveUserId')).toBe('uuid')
    expect(cell('revocada/estado')).toBe('revoked')
    expect(cell('revocada/confirmar')).toBe('err:P0001')
    expect(cell('revocada/perfiles')).toBe('0')
    expect(cell('revocada/otraVez')).toBe('err:PT409')
  })
})

describe('anon y el registro abierto', () => {
  it.each([
    'team_invitation_create',
    'team_invitation_resend',
    'team_invitation_mark_sent',
    'team_invitation_revoke',
    '_accept_team_invitation',
    'accept_team_invitation_on_confirm',
    'auth_users_require_invitation',
    'tabla',
  ])('anon no ejecuta ni lee %s', (name) => {
    expect(cell(`anon/${name}`)).toBe('false')
  })

  it('get_registration_open y app_settings.registration_open ya no existen', () => {
    expect(cell('registroAbierto/funcion')).toBe('no existe')
    expect(cell('registroAbierto/columna')).toBe('no existe')
  })
})

describe('el rol nunca se lee del metadata (lo que ningún caso de la sonda cubre: una lectura nueva)', () => {
  it.each([
    '_accept_team_invitation',
    'accept_team_invitation_on_confirm',
    'handle_new_user',
    'auth_users_require_invitation',
  ])(
    '%s no lee un rol de raw_user_meta_data, raw_app_meta_data ni user_metadata',
    (name) => {
      const { src } = sqlFunction(name)
      expect(src).not.toMatch(/raw_app_meta_data/i)
      expect(src).not.toMatch(
        /(meta|raw_user_meta_data)\s*->>?\s*'(role|rol)'/i,
      )
      expect(src).not.toMatch(/user_metadata/i)
    },
  )

  it('las funciones que mueven el alta son SECURITY DEFINER con search_path fijo', () => {
    for (const name of [
      '_accept_team_invitation',
      'accept_team_invitation_on_confirm',
      'auth_users_require_invitation',
      'handle_new_user',
      'team_invitation_create',
      'team_invitation_resend',
      'team_invitation_mark_sent',
      'team_invitation_revoke',
    ]) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner, name).toBe(true)
      expect(fn.config, name).toContain('search_path=public')
    }
  })
})

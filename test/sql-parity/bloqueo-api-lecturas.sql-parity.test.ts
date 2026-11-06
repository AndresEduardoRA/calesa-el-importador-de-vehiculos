import { describe, expect, it } from 'vitest'

import { readMigration, sqlFunction } from './catalog'
import { BLOQUEO_READ_RPCS } from './bloqueo-api-probe'

/**
 * `20261105150000_bloqueo_api_lecturas.sql` (docs/DECISIONES.md, 2026-11-05, «las sesiones y el cierre de las lecturas
 * DEFINER»): la guarda del bloqueo en las trece DEFINER de lectura que `20261105140000` dejó fuera, y el cierre de sesiones de
 * `set_user_blocked`. El COMPORTAMIENTO lo mide `bloqueo-api.sql-parity.test.ts` (sección `rpcRead`: un bloqueado recibe NULL,
 * `false` o cero filas, y un activo, lo de antes) y el e2e `bloqueo-sesiones.spec.ts` (el refresh token). Acá, el texto y las
 * propiedades que la sonda no ve: que cada función conserve su atributo DEFINER y su `search_path`, y la forma de la guarda.
 *
 * No necesita una base levantada: lee el catálogo congelado.
 */

const FILE = '20261105150000_bloqueo_api_lecturas.sql'
const migration = readMigration(FILE)
const code = migration
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')

/** La guarda de las funciones SQL: va en el WHERE, una vez por sentencia, con selectividad ~1. */
const SQL_GUARD =
  '(auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)'
/** La de las plpgsql: la primera sentencia. Sin sesión (service_role, pg_cron) no frena a nadie. */
const PLPGSQL_GUARD =
  /^(?:begin|BEGIN)\s*\n\s*IF auth\.uid\(\) IS NOT NULL AND public\.caller_is_blocked\(\) THEN\s*\n\s*RETURN NULL;\s*\n\s*END IF;/m

const PLPGSQL = [
  'get_lead_phone',
  'get_lead_phones',
  'get_vehicle_margin',
  'storage_object_refcount',
] as const

describe('la migración', () => {
  it('es un solo BEGIN … COMMIT, sin EXECUTE format, sin GRANT a anon ni a PUBLIC y sin quitarle el EXECUTE a authenticated', () => {
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
    expect(code).not.toMatch(/\bGRANT\b[^;]*\bTO\s+(anon|PUBLIC)\b/i)
    // Se comprobó quién las usa: ninguna sale del alcance de authenticated (las llaman funciones INVOKER, la aplicación o el servicio).
    expect(code).not.toMatch(
      /REVOKE\s+(ALL|EXECUTE)[^;]*FROM\s+authenticated\b/i,
    )
  })

  it('redefine exactamente las trece de lectura y set_user_blocked, cada una con su REVOKE ALL … FROM anon con la firma', () => {
    const defined = [
      ...code.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)\(/g),
    ].map((m) => m[1])
    expect([...defined].sort()).toEqual(
      [...BLOQUEO_READ_RPCS, 'set_user_blocked'].sort(),
    )
    const revoked = [
      ...code.matchAll(
        /REVOKE ALL ON FUNCTION public\.(\w+)\([^)]*\) FROM anon;/g,
      ),
    ].map((m) => m[1])
    expect([...revoked].sort()).toEqual([...defined].sort())
  })

  it('set_user_blocked, que es una función NUEVA (DROP + CREATE), cierra EXECUTE a PUBLIC y a anon: anon hereda de PUBLIC', () => {
    expect(code).toContain(
      'REVOKE ALL ON FUNCTION public.set_user_blocked(uuid, boolean, text) FROM PUBLIC;',
    )
    expect(code).toContain(
      'REVOKE ALL ON FUNCTION public.set_user_blocked(uuid, boolean, text) FROM anon;',
    )
  })

  it('no toca los candados, las políticas ni ninguna tabla', () => {
    expect(code).not.toMatch(
      /\b(CREATE|ALTER|DROP)\s+(POLICY|TABLE|VIEW|TRIGGER|INDEX)\b/i,
    )
  })
})

describe('las trece funciones de lectura: mismo atributo, misma guarda', () => {
  it.each([...BLOQUEO_READ_RPCS])(
    '%s sigue siendo DEFINER con search_path fijo y llama a caller_is_blocked()',
    (name) => {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner).toBe(true)
      expect(fn.config).toContain('search_path=public')
      expect(fn.src).toContain('caller_is_blocked()')
      // No levanta: una política o una vista tiene que negar filas, no reventar la consulta.
      expect(fn.src).not.toMatch(/bloquead/i)
    },
  )

  it.each([...PLPGSQL])(
    '%s: la guarda es la PRIMERA sentencia y devuelve NULL',
    (name) => {
      expect(sqlFunction(name).src).toMatch(PLPGSQL_GUARD)
    },
  )

  it.each(BLOQUEO_READ_RPCS.filter((n) => !PLPGSQL.includes(n as never)))(
    '%s (SQL): lleva la guarda con la forma medida, no «NOT caller_is_blocked()»',
    (name) => {
      const src = sqlFunction(name).src
      expect(src).toContain(SQL_GUARD)
      expect(src).not.toMatch(
        /\bNOT\s+(\(\s*SELECT\s+)?public\.caller_is_blocked/i,
      )
    },
  )

  it('storage_object_refcount sigue levantando por un path vacío o un bucket desconocido, y no frena a quien no tiene sesión', () => {
    const src = sqlFunction('storage_object_refcount').src
    expect(src).toContain(
      'auth.uid() IS NOT NULL AND public.caller_is_blocked()',
    )
    expect(src).toContain('hace falta un path')
    expect(src).toContain('no está en el mapa de referencias')
  })
})

describe('set_user_blocked: el bloqueo no depende del cierre de sesiones', () => {
  const src = (): string => sqlFunction('set_user_blocked').src
  const code = (): string =>
    src()
      .replace(/--[^\n]*/g, '')
      .replace(/\s+/g, ' ')

  it('cambia de void a boolean con DROP FUNCTION IF EXISTS + CREATE FUNCTION (CREATE OR REPLACE no puede cambiar el retorno)', () => {
    expect(migration).toMatch(
      /DROP FUNCTION IF EXISTS public\.set_user_blocked\(uuid, boolean, text\);\s+CREATE FUNCTION public\.set_user_blocked\(/,
    )
    expect(migration).toMatch(/RETURNS boolean/)
  })

  it('sigue llamando a assert_not_blocked() primero y marca el perfil como antes', () => {
    const s = src()
    expect(s.indexOf('assert_authenticated')).toBeGreaterThanOrEqual(0)
    expect(s.indexOf('assert_not_blocked')).toBeGreaterThan(
      s.indexOf('assert_authenticated'),
    )
    expect(s).toContain('No puedes bloquearte a ti mismo')
    expect(s).toContain('Un admin no puede bloquear al dueño')
    expect(s).toContain(
      'blocked_reason = case when p_blocked then p_reason else null end',
    )
  })

  it('el borrado de auth.sessions va en su PROPIO bloque, DESPUÉS de marcar el perfil, sólo si p_blocked, y un error lo deja en false', () => {
    const s = code()
    expect(s).toContain(
      'if p_blocked then begin delete from auth.sessions where user_id = p_user_id; exception when others then v_sessions_closed := false;',
    )
    // La marca del perfil queda FUERA del bloque con EXCEPTION: si el borrado falla, se deshace sólo el borrado.
    expect(s.indexOf('update public.profiles')).toBeLessThan(
      s.indexOf('begin delete from auth.sessions'),
    )
    expect(s.match(/delete from auth\./g)).toHaveLength(1)
    expect(s).not.toContain('auth.refresh_tokens')
    expect(s).not.toContain('auth.users')
  })

  it('devuelve v_sessions_closed (true si anduvo o si desbloquea, false si no), no levanta por el cierre y lo anota en la auditoría', () => {
    const s = code()
    expect(s).toContain('v_sessions_closed boolean := true')
    expect(s).toContain('return v_sessions_closed;')
    expect(s).toContain('raise warning')
    expect(s).toContain(
      "case when p_blocked then jsonb_build_object('sessions_closed', v_sessions_closed)",
    )
    // El único `raise exception` son los de siempre (usuario, rol), ninguno por las sesiones.
    expect(s.match(/raise exception/g)).toHaveLength(4)
  })

  it('sigue siendo DEFINER con search_path fijo', () => {
    expect(sqlFunction('set_user_blocked').securityDefiner).toBe(true)
    expect(sqlFunction('set_user_blocked').config).toContain(
      'search_path=public',
    )
  })
})

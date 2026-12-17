import { describe, expect, it } from 'vitest'

import {
  EntornoInvalido,
  entornoDePrueba,
  LISTA_BLANCA,
  MARCA,
  previoPropio,
  publicasQueCambian,
  textoDelEnv,
} from './env-de-prueba.mjs'

// El `.env` de un carril o del CI se arma por lista blanca: lo de Supabase sale del stack local y lo demás son valores de
// prueba. La prueba de punta a punta (una principal con claves falsas que no llegan al carril) está en
// scripts/worktree/preparar.test.ts.
const fijos = () => ({
  CLIENT_SESSION_SECRET: 's'.repeat(64),
  PUSH_WEBHOOK_SECRET: 'p'.repeat(64),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'vapid-publica',
  VAPID_PRIVATE_KEY: 'vapid-privada',
})
const base = {
  url: 'http://127.0.0.1:54441',
  anon: 'anon-local',
  servicio: 'servicio-local',
  puertoApi: 54441,
  puertoApp: 3120,
  previo: {},
  generar: fijos,
}

describe('env-de-prueba › entornoDePrueba', () => {
  it('lo de Supabase sale del stack y lo demás son valores de prueba, todos de la lista blanca', () => {
    const v = entornoDePrueba(base)
    expect(v['NEXT_PUBLIC_SUPABASE_URL']).toBe('http://127.0.0.1:54441')
    expect(v['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']).toBe('anon-local')
    expect(v['SUPABASE_SERVICE_ROLE_KEY']).toBe('servicio-local')
    expect(v['NEXT_PUBLIC_SITE_URL']).toBe('http://localhost:3120')
    expect(v['APIBARA_API_KEY']).toBe('prueba-sin-red')
    expect(v['NEXT_PUBLIC_ENABLE_SW']).toBe('false')
    for (const k of Object.keys(v)) {
      expect(LISTA_BLANCA).toContain(k)
    }
    // Ninguna clave de un servicio de afuera que no sea de prueba.
    expect(Object.keys(v)).not.toContain('DEEPSEEK_API_KEY')
  })

  it('una URL que no es del stack local, o de otro puerto, falla sin devolver nada', () => {
    expect(() =>
      entornoDePrueba({ ...base, url: 'https://abcd.supabase.co' }),
    ).toThrow(EntornoInvalido)
    expect(() =>
      entornoDePrueba({ ...base, url: 'https://abcd.supabase.co' }),
    ).toThrow(/127\.0\.0\.1/)
    expect(() =>
      entornoDePrueba({ ...base, url: 'http://127.0.0.1:54341' }),
    ).toThrow(/stack de este árbol/)
    expect(() => entornoDePrueba({ ...base, url: 'no es url' })).toThrow(
      EntornoInvalido,
    )
    expect(() => entornoDePrueba({ ...base, anon: '' })).toThrow(/ANON_KEY/)
  })

  it('los secretos generados se conservan si el .env anterior es de este script; si no, se generan', () => {
    const previo = { ...fijos(), CLIENT_SESSION_SECRET: 'anterior' }
    expect(entornoDePrueba({ ...base, previo })['CLIENT_SESSION_SECRET']).toBe(
      'anterior',
    )
    let llamadas = 0
    const generar = () => {
      llamadas++
      return fijos()
    }
    entornoDePrueba({
      ...base,
      previo: { CLIENT_SESSION_SECRET: 'sólo uno' },
      generar,
    })
    expect(llamadas).toBe(1)
  })

  it('sin clave de servicio (la build del CI) no la escribe', () => {
    const v = entornoDePrueba({ ...base, servicio: undefined })
    expect(v).not.toHaveProperty('SUPABASE_SERVICE_ROLE_KEY')
  })
})

describe('env-de-prueba › el .env anterior', () => {
  it('sólo se leen los valores de un .env que lleva la marca: uno copiado de la principal no se lee', () => {
    const propio = textoDelEnv({ CLIENT_SESSION_SECRET: 'x' })
    expect(propio.split('\n')[0]).toBe(MARCA)
    expect(previoPropio(propio)).toEqual({ CLIENT_SESSION_SECRET: 'x' })
    expect(
      previoPropio(
        'CLIENT_SESSION_SECRET=de-la-principal\nDEEPSEEK_API_KEY=real\n',
      ),
    ).toEqual({})
    expect(previoPropio(null)).toEqual({})
  })

  it('--misma-build: dice qué NEXT_PUBLIC_* de Supabase cambiarían respecto de la build', () => {
    const v = entornoDePrueba(base)
    expect(publicasQueCambian(v, v)).toEqual([])
    expect(
      publicasQueCambian(
        { ...v, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'otra' },
        v,
      ),
    ).toEqual(['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'])
  })
})

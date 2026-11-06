import { expect, test, type APIRequestContext } from '@playwright/test'
import { authSessionCount, resetUserBlockState } from './fixtures/db'

/**
 * Bloquear a un usuario le cierra las sesiones (docs/DECISIONES.md, 2026-11-05, «las sesiones y el cierre de las lecturas
 * DEFINER»). Hasta entonces `set_user_blocked(id, true)` sólo marcaba `profiles.is_blocked`: el refresh token del bloqueado
 * seguía vivo y con él sacaba JWT nuevos para siempre, así que todo lo que la API le dejara abierto (una RPC sin guarda, una
 * URL firmada, un bucket público) quedaba abierto sin límite de tiempo.
 *
 * Contra el GoTrue y el PostgREST reales del stack local, sin navegador:
 *  1. el asesor inicia sesión y se guarda su refresh token;
 *  2. el dueño lo bloquea con la RPC real (`set_user_blocked`);
 *  3. ese refresh token YA NO sirve (GoTrue lo rechaza, no entrega un JWT nuevo);
 *  4. el bloqueado puede volver a entrar (no hay ban en Auth: la pantalla `/bloqueado` depende de eso), y con la sesión nueva
 *     la base le contesta su fila de `profiles` con `is_blocked: true` y nada más;
 *  5. el dueño lo desbloquea: la sesión que ya tenía sigue valiendo (desbloquear no toca sesiones) y la API vuelve a darle datos.
 *
 * El usuario es `asesor5` del seed: ningún otro spec lo usa. Al terminar se deja como estaba.
 */

const AUTH_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
const API_KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''
const PASSWORD = 'password123'
const OWNER = 'owner@importadora.bo'
const VICTIM = 'asesor5@importadora.bo'
const VICTIM_ID = '00000000-0000-0000-0000-000000000009'

interface Session {
  access_token: string
  refresh_token: string
}

async function signIn(
  request: APIRequestContext,
  email: string,
): Promise<Session> {
  const res = await request.post(
    `${AUTH_URL}/auth/v1/token?grant_type=password`,
    {
      headers: { apikey: API_KEY },
      data: { email, password: PASSWORD },
    },
  )
  expect(res.status(), `iniciar sesión como ${email}`).toBe(200)
  return (await res.json()) as Session
}

function refresh(request: APIRequestContext, refreshToken: string) {
  return request.post(`${AUTH_URL}/auth/v1/token?grant_type=refresh_token`, {
    headers: { apikey: API_KEY },
    data: { refresh_token: refreshToken },
  })
}

async function setBlocked(
  request: APIRequestContext,
  ownerToken: string,
  blocked: boolean,
) {
  const res = await request.post(`${AUTH_URL}/rest/v1/rpc/set_user_blocked`, {
    headers: { apikey: API_KEY, Authorization: `Bearer ${ownerToken}` },
    data: { p_user_id: VICTIM_ID, p_blocked: blocked, p_reason: 'e2e' },
  })
  expect(res.status(), `set_user_blocked(${String(blocked)})`).toBeLessThan(300)
}

async function readOwnProfile(request: APIRequestContext, token: string) {
  const res = await request.get(
    `${AUTH_URL}/rest/v1/profiles?select=id,is_blocked`,
    { headers: { apikey: API_KEY, Authorization: `Bearer ${token}` } },
  )
  expect(res.status()).toBe(200)
  return (await res.json()) as { id: string; is_blocked: boolean }[]
}

test.beforeEach(() => resetUserBlockState(VICTIM_ID))
test.afterEach(() => resetUserBlockState(VICTIM_ID))

test('al bloquear a alguien su refresh token deja de servir, puede volver a entrar y ve /bloqueado; al desbloquear entra normal', async ({
  request,
}) => {
  const owner = await signIn(request, OWNER)
  const old = await signIn(request, VICTIM)
  expect(authSessionCount(VICTIM_ID), 'una sesión antes de bloquear').toBe(1)

  // Mientras no está bloqueado, su refresh token sirve (el canario de que la prueba mide algo).
  const alive = await refresh(request, old.refresh_token)
  expect(alive.status(), 'refrescar antes de bloquear').toBe(200)
  const live = (await alive.json()) as Session

  await setBlocked(request, owner.access_token, true)

  expect(authSessionCount(VICTIM_ID), 'sin sesiones tras bloquear').toBe(0)
  const dead = await refresh(request, live.refresh_token)
  expect(
    dead.status(),
    'el refresh token vivo hasta recién ya no sirve',
  ).toBeGreaterThanOrEqual(400)
  const deadOld = await refresh(request, old.refresh_token)
  expect(deadOld.status(), 'tampoco el anterior').toBeGreaterThanOrEqual(400)

  // Puede volver a entrar: no hay ban en Auth. Con la sesión nueva ve su fila (is_blocked) y nada más.
  const again = await signIn(request, VICTIM)
  expect(await readOwnProfile(request, again.access_token)).toEqual([
    { id: VICTIM_ID, is_blocked: true },
  ])

  // Desbloquear no toca sesiones: la que ya tenía sigue valiendo, y la API vuelve a darle los perfiles de todos.
  await setBlocked(request, owner.access_token, false)
  expect(authSessionCount(VICTIM_ID), 'desbloquear no borra sesiones').toBe(1)
  const back = await refresh(request, again.refresh_token)
  expect(back.status(), 'la sesión nueva sigue valiendo').toBe(200)
  const fresh = (await back.json()) as Session
  const profiles = await readOwnProfile(request, fresh.access_token)
  expect(profiles.length).toBeGreaterThan(1)
  expect(profiles.find((p) => p.id === VICTIM_ID)?.is_blocked).toBe(false)
})

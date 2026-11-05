# Diagnóstico: el candado de auth de supabase-js y el intermitente de `catalogo-dealer` «archivar»

**Estado (2026-11-05): causa encontrada para el cuelgue; arreglo A pendiente; (a) no probada.**

- **(b) Otra pestaña retiene el candado y la app no carga nunca: causa probada.** supabase-js 2.106.1 le pasa a auth-js
  `lockAcquireTimeout: undefined` y eso borra el límite de 5 s. Sin límite no hay robo: la página espera para siempre.
  Con el límite restituido en vuelo (arreglo A), la misma prueba pasa a los 5,9 s.
- **(a) Una lectura y la campanita esperaron 5,3 s en un e2e real: no probada.** Se descartaron cuatro causas (abajo).
  La pista que queda: lo destrabó el informe de fallo de Playwright, así que fue una espera dentro del propio
  documento.
- Pendiente en [`PLAN.md`](PLAN.md) («el candado de auth…»).

## Mecanismo (versiones del lockfile)

`@supabase/supabase-js` 2.106.1 · `@supabase/auth-js` 2.106.1 · `@supabase/ssr` 0.10.3 · `@supabase/realtime-js`
2.106.1.

1. `src/lib/supabase/client.ts` crea el cliente con `createBrowserClient(url, key)`, sin opciones. `@supabase/ssr`
   (`dist/module/createBrowserClient.js`) lo hace singleton y no toca `lock` ni `lockAcquireTimeout`.
2. supabase-js `dist/index.mjs:779-799` (`_initSupabaseAuthClient`) desestructura `lockAcquireTimeout` de las opciones
   de auth. Nadie lo pasa, así que vale `undefined`, y se lo reenvía a auth-js **como clave explícita**.
3. auth-js `dist/module/GoTrueClient.js:110` mezcla con `Object.assign({}, DEFAULT_OPTIONS, options)`. Una clave
   presente con `undefined` pisa el `lockAcquireTimeout: 5000` de la línea 25, y `:142` lo guarda así.
4. En el navegador el candado es `navigatorLock` (`:146-147`). En `lib/locks.js:97`, `if (acquireTimeout > 0)` es falso
   con `undefined`: no se arma el temporizador. La petición sale con un `signal` que nunca aborta (`:115-123`) y la
   rama del robo (`:183-205`, `steal: true` y el aviso «was not released within…») nunca se alcanza.

Pruebas del mecanismo:

- `node -e` con el paquete instalado da `createClient(...).auth.lockAcquireTimeout === undefined`. Con
  `auth: { lockAcquireTimeout: 5000 }` explícito, da 5000.
- El bundle compilado (`.next-e2e/static/chunks/0dt_6dagkyx02.js`) trae lo mismo: la guarda `t>0&&`, el reenvío y una
  sola asignación `this.lockAcquireTimeout=i.lockAcquireTimeout`.
- P1, abajo, lo muestra en el navegador.

**Upstream ya no tiene este candado.** `@supabase/auth-js` 2.107.0 (2026-06-02) pasó a «lockless coordination»: sin
`navigator.locks` por defecto, con refresco en vuelo único. La última es 2.119.0. supabase-js 2.119 sigue reenviando
`lockAcquireTimeout` sin valor, pero ahí el timeout sólo cuenta con un `lock` propio. `@supabase/ssr` 0.12.7 pide
`supabase-js ^2.114.0`.

## Quién pide el candado en la app

Todas las rutas esperan sin límite (el `undefined` de arriba), salvo el tick.

| Quién                                        | Dónde                                                                                                                                                                                                                           | Cuánto lo retiene                                                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialize()`, una vez por documento        | `GoTrueClient.js:263-272`                                                                                                                                                                                                       | Lo que tarda leer la cookie. Si el token vence en <90 s, refresca **adentro** (`:3852-3856`): reintenta hasta ~30 s y el `fetch` no tiene timeout |
| `getSession()` en cada lectura del navegador | `fetchWithAuth → _getAccessToken` (supabase-js `index.mjs:775-777`). Antes espera `initializePromise` (`:2238`), así que **todas** las lecturas de una carga esperan al `initialize` de esa carga                               | Milisegundos (lee la cookie), o un refresco si el token está por vencer                                                                           |
| Realtime (campanita, chat, comentarios)      | Al conectar y en cada heartbeat de 25 s: `realtime-js RealtimeClient.js:571` → `accessToken()` → `getSession()`                                                                                                                 | Igual que `getSession`                                                                                                                            |
| Tick de refresco cada 30 s                   | `:4186-4203`. Sólo corre en pestañas visibles y pide con `ifAvailable` (si está ocupado, no espera)                                                                                                                             | El `POST /token` cuando faltan ≤3 ticks                                                                                                           |
| Oculto → visible                             | `:4275`: espera sin límite y después `_recoverAndRefresh`                                                                                                                                                                       | Igual que `initialize`                                                                                                                            |
| `getUser()` antes de subir un archivo        | `logistica/queries/common-document-upload.client.ts:121`, `vehiculos/queries/vehicle-documents.client.ts:77,116`, `cotizaciones/queries/quote-attachments.client.ts:98`, `catalogo/queries/catalog-vehicle-files.client.ts:102` | Un `GET /auth/v1/user` completo (red bajo el candado)                                                                                             |
| `chat/queries/chat-realtime.client.ts:59`    | `getSession()` antes del join del canal                                                                                                                                                                                         | Milisegundos                                                                                                                                      |

No hay ningún `onAuthStateChange` en `src/`. El único suscriptor es el interno de supabase-js (`_listenForAuthEvents`),
que es síncrono y no alarga la retención.

## P1: la prueba roja, dónde espera, y el arreglo A en vuelo

Corrida sobre la app compilada (`E2E_PROD=1`, proyecto `movil`). El retenedor es un documento del mismo origen sin la
app (`/__holder`, servido con `route.fulfill`), que pide `lock:sb-127-auth-token` y no lo suelta.

El diagnóstico anterior retenía desde `/auth/login`. Con sesión, esa ruta redirige a `/dashboard`, que trae su propio
cliente: probablemente de ahí venía el segundo pedido pendiente que se vio entonces. Con el retenedor limpio hay uno
solo.

**Sin parche: roja.**

- La página pide el candado una vez, a los 350 ms de navegar, con `signal`.
- A los 8,3 s sigue pendiente, con `signal.aborted === false`.
- `navigator.locks.query()` da `held: 1` (el retenedor) y `pending: 1`.
- 0 avisos, 0 `fetch` a Supabase, 0 tarjetas.
- El stack del pedido pendiente es `rF.rd [as lock]` (`navigatorLock`, `0dt_6dagkyx02.js:24:53292`, el
  `navigator.locks.request(e, 0===t ? {ifAvailable} : {signal})`) ← `rF._acquireLock` ← `24:72887`. Ese último marco es
  el `async ()=>await this._acquireLock(this.lockAcquireTimeout, …)` de `initialize()`.
- La lista y la campanita no piden candado: esperan `initializePromise` dentro de `getSession`.

**Con el arreglo A en vuelo: verde.** `context.route` del chunk reemplaza la única
`this.lockAcquireTimeout=i.lockAcquireTimeout` por `(i.lockAcquireTimeout??5e3)`. La corrida exige exactamente un
reemplazo por respuesta y una marca en consola, y obtuvo `[1]`.

| t (ms desde que la página carga) | Qué pasa                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 533                              | Pide el candado (`initialize`)                                                                                                                                                  |
| 5.525                            | `AbortError` (4.992 ms después). Aviso «Lock "lock:sb-127-auth-token" was not released within 5000ms…». Pide con `steal: true`                                                  |
| 5.526–5.528                      | Robo concedido; `initialize` termina                                                                                                                                            |
| 5.528–5.538                      | Los 7 pedidos encolados detrás (`getSession` de lecturas y realtime) se conceden y sueltan en 10 ms. El tick con `ifAvailable` recibe `lock=null` y no espera, como corresponde |
| 5.886 desde el `goto`            | La tarjeta está visible                                                                                                                                                         |

### El código de la prueba roja (fuera del repo: está en rojo a propósito)

Se copia a `e2e/` con un nombre que calce con el `testMatch` de `movil` (por ejemplo
`e2e/diag-candado-catalogo-dealer.spec.ts`). Se corre con
`E2E_PROD=1 pnpm exec playwright test e2e/diag-candado-catalogo-dealer.spec.ts --project=movil` después de compilar con
`NEXT_DIST_DIR=.next-e2e pnpm exec next build`, y se borra. Hoy falla a los 8 s con `element(s) not found`. Con el
arreglo A aplicado, pasa (la variante en vuelo: 5,9 s). Con el arreglo B también debería pasar, porque ya no habría
candado; eso queda por medir.

```ts
import { expect, test } from '@playwright/test'
import {
  cleanupDealerVehicles,
  DEALER_VEHICLE_PREFIX,
  seedDealerVehicle,
} from './fixtures/db'

/**
 * Roja hoy: un documento del mismo origen retiene el candado de auth de supabase-js
 * ('lock:sb-127-auth-token' = `sb-<primera etiqueta del host de NEXT_PUBLIC_SUPABASE_URL>-auth-token`).
 * auth-js promete robarlo a los 5 s (`lockAcquireTimeout`), pero supabase-js 2.106 le pasa `undefined` y
 * espera para siempre: la lista no llega nunca.
 */
test.beforeEach(() => cleanupDealerVehicles())
test.afterAll(() => cleanupDealerVehicles())

test('con otra pestaña reteniendo el candado de auth, la lista dealer aparece en ≤8 s', async ({
  page,
  context,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} candado`
  seedDealerVehicle({ title, priceUsd: 15000 })
  await context.route('**/__holder', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script>
navigator.locks.request('lock:sb-127-auth-token', { mode: 'exclusive' }, () => {
  console.log('retenedor: concedido'); return new Promise(() => {}) })
</script>`,
    }),
  )
  const holder = await context.newPage()
  const granted = holder.waitForEvent('console', (m) =>
    m.text().includes('retenedor: concedido'),
  )
  await holder.goto('/__holder')
  await granted

  await page.goto('/vehiculos?origen=dealer&estado=active')
  await expect(
    page.getByTestId('dealer-vehicle-card').filter({ hasText: title }),
  ).toBeVisible({ timeout: 8000 })
})
```

El arreglo A en vuelo, para comprobarlo sin tocar el repo (se agrega antes del primer `goto`):

```ts
const TARGET = 'this.lockAcquireTimeout=i.lockAcquireTimeout' // nombre minificado: verificar en el chunk actual
await context.route('**/_next/static/chunks/*.js', async (route) => {
  const resp = await route.fetch()
  const body = await resp.text()
  const n = body.split(TARGET).length - 1
  if (n > 1) {
    throw new Error(`${n} reemplazos`)
  }
  return route.fulfill({
    response: resp,
    body: body.replace(
      TARGET,
      'this.lockAcquireTimeout=(i.lockAcquireTimeout??5e3)',
    ),
  })
})
```

## S4: el riesgo propio del arreglo A

Robar el candado, o perder a quien lo tenía, a mitad de un refresco puede producir dos `POST /token` con el mismo
refresh token. Se midió con el arreglo A en vuelo y una sesión nueva por caso (login real).

- B refresca en su `initialize`: el `expires_at` de la cookie se lee como «ahora+60 s» sólo dentro de esa página; el
  tarro de cookies y el servidor ven la real.
- Su `/token` llega a GoTrue (`route.fetch()`), pero la respuesta no vuelve a B: el token rotó en el servidor y la
  cookie del navegador sigue vieja. Ese instante es T.
- Después, A navega y refresca con el mismo token padre.
- La sesión final se juzga desde una página nueva (`/cotizaciones`), con `GET /auth/v1/user` y un refresco del token
  de la cookie final.

GoTrue local: v2.197.0, `JWT_EXP=3600`, rotación activa, reutilización 10 s.

| Caso                                            | `/token` de A                | Qué responde GoTrue                       | Sesión al final                                               |
| ----------------------------------------------- | ---------------------------- | ----------------------------------------- | ------------------------------------------------------------- |
| cierre: B se cierra a T+0,5 s; A navega a T+2 s | T+2,5 s                      | 200, **el mismo hijo** que había rotado B | Viva: `/cotizaciones` carga, `/user` 200, refresco 200        |
| cierre: A navega a T+15 s                       | T+15,6 s (fuera de los 10 s) | 200, el mismo hijo                        | Viva, ídem                                                    |
| robo: A navega a T+0,5 s y roba a los 5 s       | T+5,9 s                      | 200, el mismo hijo                        | Viva. B recibe su respuesta a T+7,5 s y guarda el mismo token |
| robo: A navega a T+10 s y roba a los 5 s        | T+15,9 s                     | 200, el mismo hijo                        | Viva. B lo recibe a T+17,4 s                                  |

Detalles de esas corridas:

- **Hubo `/token` doble en los cuatro casos, sin daño.** Kong lo confirma con hora fina: el de B y el de A, los dos 200. En los cierres aparece además un `499` del navegador, una conexión cortada al cerrarse B.
- En el robo, el pedido de B se rechaza con `AbortError` en el mismo milisegundo en que A avisa y roba. El callback de
  B sigue corriendo huérfano, como dice `locks.js:230-240`.

Para cubrir el caso que S4 no ejercita, se probó contra GoTrue directo con un script de Node: `fetch` a GoTrue local
(login con la contraseña del seed, refrescar, volver a presentar el padre):

| Hijo                     | Padre de nuevo a +2 s        | Padre de nuevo a +12 s               | El último token después      |
| ------------------------ | ---------------------------- | ------------------------------------ | ---------------------------- |
| sin usar (el caso de S4) | —                            | 200, devuelve el mismo hijo          | sirve                        |
| ya usado (rotó otra vez) | 200, devuelve un token nuevo | **400 `refresh_token_already_used`** | sirve (no revoca la familia) |

**Lectura para el arreglo A.** El doble refresco que produce un robo es inofensivo mientras el hijo no se haya vuelto a
usar: GoTrue devuelve el mismo hijo aunque pasen más de 10 s. Hay un solo caso dañino:

- el hijo ya rotó otra vez, y
- alguien presenta el padre pasados 10 s.

Ahí GoTrue da 400, y auth-js borra la sesión (`GoTrueClient.js:3929-3930` en `_callRefreshToken`, `:3857-3862` en
`_recoverAndRefresh`). La cookie es compartida, así que eso cierra la sesión de todas las pestañas. Para que ocurra,
una pestaña tendría que haber quedado con el padre en mano más de 10 s mientras otra ya refrescó dos veces. Como
auth-js relee la cookie en cada `__loadSession`, haría falta un refresco de ~1 h de duración: no se ve camino práctico.
No se midió.

## (a) Los 5,3 s del e2e real: no probada

`e2e/catalogo-dealer.spec.ts:395-396`, proyecto `movil`, una vez y sin reproducirse (A1/A2/B del diagnóstico anterior:
0 en 330 repeticiones, ≈2.100 cargas). El último `goto(&estado=active)` no vio la tarjeta en 5 s.

Kong con hora fina (`docker logs -t supabase_kong_ip`), 2026-11-05 UTC:

- 02:29:04.676: cierra el WebSocket del documento anterior. Ese documento ya no existe.
- 02:29:10.0067: terminan la lista (`search_dealer_vehicles`, 303 B, la fila correcta) y la campanita, con 30 µs de
  diferencia. Salieron juntas de la misma espera.
- 02:29:10.653: cierra el WebSocket del documento que falló, 650 ms **después**.
- Ningún `/auth/v1/token` entre 02:28 y 02:30. El único `/auth/v1/` es un login a las 02:29:55.

Descartado:

- **Un refresco de token**: no hubo ninguno.
- **El documento anterior como retenedor**: su WebSocket cerró antes, y Playwright lanza Chromium con
  `--disable-back-forward-cache`.
- **El cierre del contexto como lo que soltó la espera**: ocurrió 650 ms después.
- **El robo a los 5 s de auth-js**: no existe (el mecanismo de arriba).

La pista: las lecturas salieron justo cuando venció el `expect` y Playwright armó el informe del fallo (el snapshot de
`error-context`). Otro documento no habría soltado su candado por eso. Apunta a una espera **dentro del propio
documento**: en esta app, todo lo que precede a la primera lectura es `initialize` y la hidratación.

Queda sin saber qué fue. La próxima falla trae consola y traza (`e2e/reporters/failure-artifacts.ts`). Si se quiere
buscarlo: un barrido de ~9.000 cargas (95 % de verlo una vez si la tasa es 1 en 3.000) con la instrumentación de
`LockManager.request` y `fetch` de «Cómo se midió».

## Arreglos posibles (no aplicados)

- **A. `auth: { lockAcquireTimeout: 5000 }` en `createBrowserClient`** (`src/lib/supabase/client.ts`).
  - Una línea. Restituye lo que auth-js documenta: a los 5 s avisa y roba. P1 pasa a verde (5,9 s).
  - Costo: cada retención trabada sigue costando 5 s de pantalla vacía, una vez por episodio.
  - El robo puede producir `/token` doble. S4 lo mostró inofensivo en los cuatro casos medidos; el único caso dañino
    (hijo ya rotado y padre presentado pasados 10 s) no tiene camino práctico con la cookie compartida.
  - Conviene con un test unitario que fije `createClient().auth.lockAcquireTimeout === 5000`. Ese test deja de tener
    sentido con B.
- **B. Subir a supabase-js ≥2.107 (hoy 2.119) y `@supabase/ssr` 0.12** (0.12.7 pide `supabase-js ^2.114.0`).
  - Sin `navigator.locks`: refresco en vuelo único más una guarda al guardar. Desaparece la clase entera de esperas
    entre pestañas, incluida cualquier retención larga dentro de un refresco.
  - Costo: 13 minors de supabase-js y un salto de ssr. Hay que leer la guía `lockless-coordination.md` de upstream y
    los cambios de ssr 0.11–0.12, correr la suite e2e completa (~12 min) y volver a medir P1 y S4.
  - Va como parte aparte.
- **C. `lock` propio** (`navigatorLock` con timeout corto envuelto, o un candado por pestaña).
  - Costo: código propio en el camino de auth, y la opción está deprecada en las versiones nuevas (avisa en consola).
  - Un candado por pestaña deja refrescar en paralelo a dos pestañas con el mismo token: lo que S4 midió como
    inofensivo, pero sin la serialización.
  - No resuelve nada que A no resuelva con menos.

## Lo que sigue sin probar

- (a), arriba.
- El arreglo B contra P1 y S4. Se espera P1 verde sin espera, pero no se midió.
- Retenciones largas reales: un refresco con red caída (reintentos hasta ~30 s dentro del candado), un `fetch` de
  `/token` colgado, una pestaña congelada a mitad de un refresco, una PWA instalada junto a una pestaña. Con el código
  de hoy, cualquiera de ellas cuelga sin límite a las demás pestañas. Con A, les cuesta 5 s.
- El caso dañino de S4 (hijo ya rotado y padre a más de 10 s), probado sólo contra GoTrue, no en el navegador.

## Cómo se midió

Spec temporal sin trackear con:

- un envoltorio de `LockManager.prototype.request` y de `fetch` por `addInitScript` (pedido, concesión, liberación,
  stack con marcos `async`);
- el retenedor `/__holder`;
- el arreglo A en vuelo;
- para S4, un `route` sobre `/auth/v1/token?grant_type=refresh_token` que deja pasar el pedido de B a GoTrue y retiene
  su respuesta.

El cruce con Kong se hizo por hora y UA (`Mozilla…Android` = navegador; `node` = la sonda final del test). Los logs de las
corridas no se guardaron en el repo. La técnica de los rastros de un fallo está
en la sección de e2e de `CLAUDE.md`.

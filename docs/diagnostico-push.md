# Diagnóstico: por qué las notificaciones push nunca llegan

**Fecha**: 2026-09-17 · **Build de producción medido**: `6adbd5c` (primera
línea de `/sw.js`; coincide con `HEAD`) · **Alcance**: diagnóstico. No se
corrigió nada.

> Cómo leer este documento: cada afirmación va marcada como **[MEDIDO]** (hay
> una salida de comando o una línea de código que lo prueba) o **[INFERIDO]**
> (se deduce de algo medido, pero no se observó directamente). Lo que no se
> pudo comprobar desde acá está aparte, en
> [Lo que quedó sin comprobar](#lo-que-quedó-sin-comprobar).

## Resumen

Hay **dos fallas independientes**. No comparten causa y ninguna es
consecuencia de la otra. Las dos son bloqueantes por sí solas.

| #   | Falla                                                        | Estado del diagnóstico                 |
| --- | ------------------------------------------------------------ | -------------------------------------- |
| A   | El webhook **nunca se ejecutó**, ni una vez desde 2026-06-17 | **Probada.** Causa raíz identificada   |
| B   | **Nunca existió una suscripción** que enviar                 | **Acotada** a 3 candidatos, no cerrada |

**A** — El gate de sesión de [`src/proxy.ts`](../src/proxy.ts) redirige
`POST /api/push/webhook` a `/auth/login` con un **307**, porque `pg_net` no
manda cookies de sesión y para el gate eso es "un anónimo". `pg_net` **sigue
el redirect**, la pantalla de login responde **200 con HTML**, y eso es lo que
quedó guardado en `net._http_response`. El código del webhook nunca corrió:
`web-push` nunca se invocó.

**B** — Es anterior y ajena a A: aunque el webhook corriera, la tabla está
vacía, y con `push_subscriptions` vacía la ruta devuelve `{ok:true}` sin
enviar nada ([`webhook/route.ts:49-51`](../src/app/api/push/webhook/route.ts)).
Se descartaron midiendo las dos sospechas más citadas —
`NEXT_PUBLIC_ENABLE_SW` y la RLS de la tabla —; el corte está **entre el clic
del usuario y el `POST`**, y quedan tres candidatos que no se pueden
distinguir sin tocar el navegador o el panel de Vercel.

Corolario incómodo: **arreglar solo A no hace que llegue ninguna push**, y
arreglar solo B tampoco. Hay que cerrar las dos.

## El camino completo de una notificación, del `INSERT` al teléfono

```
    ①  INSERT en public.notifications
        └─ trigger my_notifications (AFTER INSERT, FOR EACH ROW)
    ②     └─ notify_push_webhook()
    ③         ├─ lee 'notifications_push_webhook_secret' de vault
    ④         └─ net.http_post(.../api/push/webhook, {record: NEW, ...},
                               header x-push-secret)
    ⑤              └─ pg_net (libcurl, worker asíncrono) hace el POST
    ⑥                  └─ [Vercel] src/proxy.ts → updateSession()
    ⑦                      └─ src/app/api/push/webhook/route.ts
    ⑧                          ├─ valida x-push-secret
    ⑨                          ├─ SELECT * FROM push_subscriptions
                               │   WHERE user_id = record.recipient_id
    ⑩                          └─ webpush.sendNotification() → FCM/APNs
    ⑪                              └─ sw.js: addEventListener('push')
    ⑫                                  └─ showNotification() → teléfono
```

Vía paralela, la que puebla ⑨:

```
    Ⓐ  layout.tsx:60 renderiza <UpdateBanner/> si NEXT_PUBLIC_ENABLE_SW==='true'
    Ⓑ     └─ navigator.serviceWorker.register('/sw.js')   [UpdateBanner.tsx:24]
    Ⓒ  campanita → usePushSubscription() → swReady() (timeout 5 s)
    Ⓓ     └─ el botón se muestra / se oculta según `state`
    Ⓔ  clic → Notification.requestPermission()
    Ⓕ     └─ pushManager.subscribe({applicationServerKey: VAPID pública})
    Ⓖ         └─ POST /api/push/subscribe (con cookies de sesión)
    Ⓗ             └─ upsert en push_subscriptions (RLS: user_id = auth.uid())
```

Estado de cada eslabón, medido:

| Paso | Estado                                | Evidencia                                                                                                                                    |
| ---- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| ①–④  | ✅ funciona                           | 1.063 filas en `notifications`, 90 en 7 días (dado). El trigger y la función están en `20260907123007_remote_schema.sql:3810` y encolan bien |
| ⑤    | ✅ funciona                           | Hay filas en `net._http_response` (dado)                                                                                                     |
| ⑥    | ❌ **corta acá (falla A)**            | 307 → `/auth/login`. Ver abajo                                                                                                               |
| ⑦–⑫  | ⛔ nunca se alcanzó                   | Consecuencia de ⑥                                                                                                                            |
| Ⓐ–Ⓑ  | ✅ funciona                           | `NEXT_PUBLIC_ENABLE_SW==='true'` medido en el bundle servido; `/sw.js` responde 200                                                          |
| Ⓒ–Ⓗ  | ❓ **corta en algún punto (falla B)** | 0 filas. Tres candidatos, ver abajo                                                                                                          |

## Falla A — el `POST` al webhook muere en el gate de sesión

### Qué se midió

```console
$ curl -s -i -X POST https://cli-el-importador-de-vehiculos.vercel.app/api/push/webhook \
    -H "content-type: application/json" -H "x-push-secret: dummy" -d '{"test":1}'
HTTP/2 307
cache-control: public, max-age=0, must-revalidate
content-type: text/plain
date: Thu, 17 Sep 2026 17:53:10 GMT
location: /auth/login?next=%2Fapi%2Fpush%2Fwebhook
server: Vercel
strict-transport-security: max-age=63072000; includeSubDomains; preload
x-vercel-id: gru1::cjnfz-1789667590796-428f2b727374

Redirecting...
```

Y siguiendo el redirect, que es lo que hace `pg_net`:

```console
$ curl -sL -X POST .../api/push/webhook -H "x-push-secret: dummy" -d '{"test":1}' \
    -w 'final_url=%{url_effective}\nstatus=%{http_code}\nredirects=%{num_redirects}\ncontent_type=%{content_type}\nsize=%{size_download}\n'
final_url=https://cli-el-importador-de-vehiculos.vercel.app/auth/login?next=%2Fapi%2Fpush%2Fwebhook
status=200
redirects=1
content_type=text/html; charset=utf-8
size=23135

$ head -c 220 <cuerpo>
<!DOCTYPE html><html lang="es" class="geist_22e2a02c-module__MwEO2a__variable geist_mono_42eec60-module__Gb1_vG__variable"><head><meta charSet="utf-8"/>...
```

**[MEDIDO]** El cuerpo reproduce carácter por carácter el prefijo que se ve en
`net._http_response`: `<!DOCTYPE html><html lang="es" class="geist_...module__variable">`.
El HTML que guarda Postgres **es la pantalla de login de este CRM**, no una
página de error de Vercel ni una del framework.

### La causa raíz, en el código

[`src/lib/supabase/session.ts:85-90`](../src/lib/supabase/session.ts#L85-L90):

```ts
if (!user && !isPublic && pathname !== '/') {
  const url = request.nextUrl.clone()
  url.pathname = '/auth/login'
  url.searchParams.set('next', pathname)
  return NextResponse.redirect(url)
}
```

`isPublic` sale de `PUBLIC_PATHS`, que tiene cuatro entradas
(`/auth/login`, `/auth/callback`, `/manifest.json`, `/sw.js`) y **ninguna ruta
de API**. `pg_net` llega sin cookies ⇒ `user` es `null` ⇒ redirect. El
`location` que devolvió el curl (`/auth/login?next=%2Fapi%2Fpush%2Fwebhook`)
es exactamente lo que construyen esas cinco líneas. **[MEDIDO]**

El archivo que ejecuta ese gate es [`src/proxy.ts`](../src/proxy.ts). **No
existe `src/middleware.ts`** — y eso no significa que no haya middleware:
**Next.js 16 renombró `middleware.ts` a `proxy.ts`**, y este repo ya está en
el nombre nuevo. Buscar `middleware.ts` para descartar un middleware da un
falso negativo. **[MEDIDO]**

### Por qué el síntoma es un 200 y no un error

Tres cosas se combinan para que una falla total se vea como éxito:

1. El gate responde **307**, no 401/403. Un 307 preserva método y cuerpo.
2. `pg_net` usa libcurl **con seguimiento de redirects activado**, así que
   reintenta el `POST` contra `/auth/login`. **[INFERIDO]** — no se leyó el
   código de `pg_net`, pero es la única explicación posible de que
   `net._http_response` tenga `status_code = 200` y HTML: el gate devuelve
   307 con `content-type: text/plain` y cuerpo `Redirecting...`, de modo que
   un cliente que **no** siguiera redirects habría guardado `307` y 13 bytes.
3. `/auth/login` es una página, no un handler: responde **200** a un `POST`.

Resultado: quien audite `net._http_response` mirando `status_code` ve `200` y
concluye que el webhook anduvo.

### Descarte de las otras causas candidatas

Cada una con su medición, no por plausibilidad:

| Causa candidata                                                        | Veredicto                     | Evidencia                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Deployment Protection de Vercel** (Vercel Authentication / password) | **DESCARTADA**                | Si estuviera activa, _todo_ el dominio devolvería 401 y la página de SSO de Vercel. Medido: `GET /` → **200**, `GET /manifest.json` → **200 `application/json`**, sin cookies ni bypass token. Y el 307 no trae ningún header de protección (`_vercel_sso_nonce`, `set-cookie`): trae `location: /auth/login?next=...`, que es de esta app |
| **Un `redirect` o `rewrite` de `next.config.ts`**                      | **DESCARTADA**                | Hay exactamente un redirect (`/usuarios` → `/configuracion/equipo`) y un rewrite (`/sw.js` → `/api/sw`, solo en producción). Ninguno menciona `/api/push`. Además, `permanent: true` daría **308**, y el observado es **307**, el código que emite `NextResponse.redirect()`. No existe `vercel.json`                                      |
| **El runtime de la ruta** (edge vs node)                               | **DESCARTADA como causa**     | `webhook/route.ts` no declara `runtime`, solo `dynamic = 'force-dynamic'` ⇒ Node. Irrelevante de todos modos: el 307 se emite **antes** de que la ruta se resuelva                                                                                                                                                                         |
| **El build desplegado no incluye el archivo**                          | **DESCARTADA**                | `/sw.js` dice `// build: 6adbd5c`, y `git ls-tree 6adbd5c -- src/app/api/push/webhook/route.ts` lo lista. (El build que vos mediste, `f6d2ec7`, también lo tenía, y `git diff f6d2ec7 HEAD -- src/lib/supabase/session.ts src/proxy.ts` sale **vacío**: el gate es idéntico en los dos, la conclusión no cambia)                           |
| **`pg_net` sigue un redirect**                                         | **CONFIRMADA como mecanismo** | Es el paso que convierte el 307 en el 200 guardado (ver arriba). No es la _causa_: la causa es que haya un redirect que seguir                                                                                                                                                                                                             |
| **El secreto del Vault está mal**                                      | **IRRELEVANTE**               | `x-push-secret` viaja (dado: el secreto existe), pero nadie lo lee nunca: la validación vive en la línea 27 de una ruta que no se ejecuta                                                                                                                                                                                                  |

Un control que vale la pena anotar, porque cambia cómo se lee el síntoma:

```console
$ curl -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST .../api/push/inexistente -d '{}'
307 https://cli-el-importador-de-vehiculos.vercel.app/auth/login?next=%2Fapi%2Fpush%2Finexistente
$ curl -o /dev/null -w '%{http_code} %{redirect_url}\n' .../api/build-id
307 https://cli-el-importador-de-vehiculos.vercel.app/auth/login?next=%2Fapi%2Fbuild-id
```

**Una ruta que no existe devuelve exactamente lo mismo que una que sí.** El
gate corre antes de resolver la ruta, así que desde afuera el 307 **no**
distingue "ruta ausente del build" de "ruta presente pero tapada". Por eso la
existencia del archivo se verificó contra git, no contra la respuesta HTTP.

### Desde cuándo

El push nació en `95835f61` (2026-06-17). En **ese mismo commit**,
`session.ts` ya redirigía a `/auth/login` todo lo que no estuviera en
`PUBLIC_PATHS`, y la lista de entonces (10 entradas) tampoco incluía ninguna
ruta de API. **[MEDIDO]** — `git show 95835f61:src/lib/supabase/session.ts`.

⇒ **El webhook nunca funcionó, ni un solo día.** No es una regresión: nunca
hubo una versión en la que esto anduviera.

## Falla B — ninguna suscripción llegó nunca a la tabla

### Lo que se descartó midiendo

**`NEXT_PUBLIC_ENABLE_SW` está bien puesta.** Es la sospecha obvia (el propio
README de `notificaciones` la nombra primera: _"sin él nadie registra el SW y
el push es inalcanzable"_), y **es falsa**. Se midió en el JavaScript que
produce Vercel, que es donde la variable queda inlineada:

```console
$ grep -o 'useEffect.\{0,420\}serviceWorker\.register' <chunk servido en producción>
useEffect)(()=>{if(!("serviceWorker"in navigator))return;localStorage.setItem(s,"6adbd5c"),navigator.serviceWorker.register
```

El fuente de [`UpdateBanner.tsx:14`](../src/components/layout/UpdateBanner.tsx#L14)
dice `if (!ENABLE_SW || !('serviceWorker' in navigator)) { return }`. En el
bundle desplegado **el `!ENABLE_SW ||` no está**: el compilador plegó la
constante porque valía `true`. Si `NEXT_PUBLIC_ENABLE_SW` faltara o fuera
distinta de `'true'`, la condición sería `!false → true`, el efecto entero
sería código muerto y **no habría ningún `serviceWorker.register` en el
chunk**. Refuerzos de que el mecanismo es ese: `NEXT_PUBLIC_BUILD_ID` aparece
inlineado en la misma línea (`localStorage.setItem(s,"6adbd5c")`), y
`grep -oh 'NEXT_PUBLIC_[A-Z_]*'` sobre los 14 chunks públicos no devuelve
**nada** — ninguna `NEXT_PUBLIC_*` sobrevive como lectura en runtime.
**[MEDIDO]**

El chunk se obtuvo bajando los 14 `/_next/static/chunks/*.js` que referencia
el HTML público de `/auth/login`; `crm_build_id` y `Actualización disponible`
—dos literales exclusivos de `UpdateBanner`— están ahí. **[MEDIDO]**

**El service worker se sirve bien y con el scope correcto:**

```console
$ curl -I https://cli-el-importador-de-vehiculos.vercel.app/sw.js
HTTP/2 200
cache-control: no-cache, no-store, must-revalidate
content-type: application/javascript; charset=utf-8
service-worker-allowed: /
x-matched-path: /api/sw
x-nextjs-rewritten-path: /api/sw
```

`/sw.js` está en `PUBLIC_PATHS`, así que el gate lo deja pasar, y el rewrite a
`/api/sw` funciona. Su cuerpo trae `push` y `notificationclick`. **[MEDIDO]**

**La RLS de `push_subscriptions` no bloquea nada.** Del dump del catálogo:

```sql
CREATE POLICY "push_subscriptions: gestionar propias" ON "public"."push_subscriptions"
  TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));
CREATE POLICY "push_subscriptions: service role lee todas" ON "public"."push_subscriptions"
  FOR SELECT TO "service_role" USING (true);
GRANT ALL ON TABLE "public"."push_subscriptions" TO "authenticated";
```

[`subscribe/route.ts:22-27`](../src/app/api/push/subscribe/route.ts#L22-L27)
hace el `upsert` con el cliente **de servidor con la sesión del usuario** y
`user_id: user.id`, que es literalmente `auth.uid()` ⇒ pasa el `WITH CHECK`.
El `onConflict: 'user_id,endpoint'` corresponde a la constraint real
`push_subscriptions_user_endpoint_key (user_id, endpoint)`. Nada acá rechaza
la fila. **[MEDIDO por lectura del catálogo + el código]**

**El gate no bloquea `/api/push/subscribe`.** Sin cookies devuelve 307 igual
que todo (medido), pero esa llamada la hace el navegador del usuario **con
sesión**, y el gate solo redirige cuando `!user`. **[INFERIDO]** — coherente
con que el resto del CRM (que usa las mismas rutas autenticadas) funciona.

### Dónde queda el corte

Entre Ⓒ y Ⓗ. Quedan **tres candidatos**, y no se pueden distinguir desde acá.
Los tres explican "0 filas, cero históricas" igual de bien; los tres son
silenciosos.

**Candidato 1 — falta `NEXT_PUBLIC_VAPID_PUBLIC_KEY` en Vercel.**
[`use-push-subscription.ts:81-84`](../src/hooks/use-push-subscription.ts#L81-L84)
lanza `'Falta NEXT_PUBLIC_VAPID_PUBLIC_KEY en el build.'` **antes** de
`pushManager.subscribe()`, y el `catch` deja `state = 'unsubscribed'`.
_Cómo se ve para el usuario_: aprieta el ícono, el navegador le pide permiso,
lo concede… y el ícono vuelve a como estaba. **No hay toast, ni texto, ni
nada**: el mensaje de error vive solo en el atributo `title` del botón
([`notifications-bell.tsx:59-67`](../src/features/notificaciones/components/notifications-bell.tsx#L59-L67)),
o sea que se ve **solo pasando el mouse por encima y esperando** — y en un
teléfono, que es donde se querría la push, **no se ve nunca**.

**Candidato 2 — nadie apretó el botón.** El control es un ícono `BellOff` de
**13 px, sin etiqueta**, dentro del panel desplegable de la campanita, al lado
de "Marcar todo". No hay onboarding ni prompt. _Cómo se ve para el usuario_:
no se ve. Es un botón que hay que saber que existe.

**Candidato 3 — el equipo usa iPhone y el CRM no está instalado como PWA.**
En iOS, `PushManager` **no existe** en Safari salvo que la app esté agregada a
la pantalla de inicio. El hook pone `state = 'unsupported'` sin `error`
([`use-push-subscription.ts:44-48`](../src/hooks/use-push-subscription.ts#L44-L48)),
y la campanita renderiza el botón solo si
`push.state !== 'unsupported' || push.error` ⇒ **el botón desaparece por
completo**. _Cómo se ve para el usuario_: no hay botón, no hay error, no hay
explicación.

Los tres candidatos comparten una propiedad, y esa sí es una conclusión firme:
**el sistema no tiene forma de contar que falló.** No hay log, ni toast, ni
estado en servidor. Por eso "cero históricas" fue compatible con creer que
andaba.

## Lo que quedó sin comprobar

Nada de esto se puede ver desde esta máquina. Son tres cosas y cada una tiene
un paso exacto.

**1. Las variables de entorno de producción en Vercel.** El MCP de Vercel de
esta sesión no llega a este proyecto: `list_teams` devuelve `{"teams": []}` y
`get_project` devuelve **403 Forbidden**. Tampoco existe `.vercel/project.json`
en el repo.

> **Paso exacto**: en Vercel → el proyecto → _Settings_ → _Environment
> Variables_, con el scope **Production**, decime cuáles de estas cinco
> aparecen (solo si están o no, **no hace falta el valor**):
> `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
> `PUSH_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
> Equivalente por CLI: `vercel env ls production`.
> Si `NEXT_PUBLIC_VAPID_PUBLIC_KEY` **no** está → el candidato 1 queda
> confirmado y los otros dos pasan a segundo plano.

**2. Qué le pasa al toggle en un navegador real.** No tengo navegador acá.

> **Paso exacto** (2 minutos, en Chrome de escritorio, **no** en móvil):
> abrí el CRM logueado → F12 → pestaña _Application_ → _Service Workers_:
> anotá si aparece uno **activated and running** para este dominio. Después,
> con la pestaña _Console_ abierta, abrí la campanita y **dejá el mouse quieto
> sobre el iconito de campana tachada** un segundo: el tooltip amarillo que
> aparece es el diagnóstico. Si dice _"Falta NEXT_PUBLIC_VAPID_PUBLIC_KEY en
> el build"_ → candidato 1. Si dice _"Activar notificaciones push"_ → el
> camino está sano hasta ahí: hacé clic, aceptá el permiso, y contame si el
> ícono queda como campana **sonando** (`BellRing`) o vuelve a tachada.

**3. Si alguien alguna vez intentó suscribirse.** Se vería en los _Runtime
Logs_ de Vercel como `POST /api/push/subscribe`. Sin acceso al proyecto no
puedo consultarlos.

> **Paso exacto**: Vercel → el proyecto → _Logs_, filtrando por
> `/api/push/subscribe`, rango "últimos 30 días". **Cero líneas** ⇒ nadie
> apretó nunca el botón (candidato 2 o 3). Líneas con **401/500** ⇒ el corte
> está en el servidor y hay que mirar ahí.

También quedó sin comprobar, por decisión: **no se leyó el código fuente de
`pg_net`** para confirmar que sigue redirects. Se dio por establecido desde el
síntoma (200 + HTML de login), que no admite otra explicación.

## Qué habría que cambiar — descrito, no implementado

### Para la falla A

**El cambio mínimo** es que `/api/push/webhook` deje de pasar por el gate de
sesión: agregarlo a `PUBLIC_PATHS` en
[`src/lib/supabase/session.ts`](../src/lib/supabase/session.ts) (o excluirlo
en el `matcher` de [`src/proxy.ts`](../src/proxy.ts)). La ruta **ya tiene su
propia autenticación**, el `x-push-secret` de la línea 27; no queda expuesta.

**Pero hay una trampa que hay que cerrar en el mismo movimiento.** La
validación actual es:

```ts
const secret = process.env.PUSH_WEBHOOK_SECRET
if (secret && req.headers.get('x-push-secret') !== secret) { … 403 }
```

Si `PUSH_WEBHOOK_SECRET` **no está definida** en Vercel, `secret` es
`undefined`, la condición es `false` y **la ruta acepta a cualquiera**.
Mientras el gate la tapaba eso no se notaba; al sacarla del gate, pasa a ser
un endpoint público que dispara pushes. El arreglo tiene que volver el secreto
**obligatorio**: sin él, responder 500 y no procesar. (Por eso el punto 1 de
"lo que quedó sin comprobar" es parte del arreglo, no una curiosidad.)

**No** conviene excluir `/api/` entero del `matcher`: `/api/logistica/*`,
`/api/share/*` y `/api/build-id` dependen del gate para no quedar abiertas.
La lista explícita es lo correcto.

**Tercera cosa, aparte de arreglar**: que el fallo vuelva a ser invisible es
la parte cara del incidente, no el redirect. Vale considerar que
`notify_push_webhook()` registre el `status_code` **y el `content_type`** de
la respuesta, o que se revise `net._http_response` mirando el cuerpo y no el
código — un `200 text/html` desde un endpoint que solo devuelve JSON es, por
definición, un fallo.

### Para la falla B

Depende de cuál de los tres candidatos confirme el paso 1 o el 2 de arriba:

- **Candidato 1**: cargar `NEXT_PUBLIC_VAPID_PUBLIC_KEY` en Vercel (scope
  Production) **y redeployar** — es `NEXT_PUBLIC_*`, se inlinea en build, no
  alcanza con guardarla. El valor tiene que ser el par público de
  `VAPID_PRIVATE_KEY`; si no son par, `subscribe()` igual guarda la fila pero
  el envío falla después con 403.
- **Candidato 2**: el control necesita ser descubrible. Hoy es un ícono de
  13 px sin etiqueta dentro de un dropdown.
- **Candidato 3**: en iOS el botón **desaparece** en vez de explicar. Debería
  decir que hay que instalar la app en la pantalla de inicio.

**Transversal a los tres**, y lo que hizo que esto durara tres meses: el error
del hook vive solo en el `title` del botón. Un `toast.error()` —`sonner` ya
está montado en el layout— habría contado la falla la primera vez.

### Orden sugerido

1. Confirmar env vars (paso 1) — resuelve a la vez el secreto del webhook y el
   candidato 1.
2. Arreglar A (lista + secreto obligatorio). Verificable de inmediato: el
   `POST` de curl debe pasar a devolver **JSON**, no HTML.
3. Arreglar B según lo que haya dado el paso 2.
4. Recién ahí una prueba de punta a punta: suscribirse, insertar una
   `notification`, y mirar que llegue.

## Anexo — todo lo que se corrió

Contra producción, **solo lecturas** (`GET`, y `POST` con cuerpo de prueba que
no llega a escribir nada porque el gate lo desvía). No se tocó ninguna
configuración, ni Vercel, ni la base.

```console
POST /api/push/webhook          → 307 → /auth/login?next=%2Fapi%2Fpush%2Fwebhook
POST /api/push/webhook  (-L)    → 200 text/html, 23.135 bytes, 1 redirect
POST /api/push/subscribe        → 307 → /auth/login?next=%2Fapi%2Fpush%2Fsubscribe
POST /api/push/inexistente      → 307 → /auth/login?next=%2Fapi%2Fpush%2Finexistente
GET  /api/build-id              → 307 → /auth/login?next=%2Fapi%2Fbuild-id
GET  /                          → 200
GET  /manifest.json             → 200 application/json
GET  /sw.js                     → 200 application/javascript, service-worker-allowed: /
GET  /auth/login                → 200 text/html (+ sus 14 chunks JS)
```

En el repo: `src/proxy.ts`, `src/lib/supabase/session.ts`,
`src/app/api/push/{webhook,subscribe}/route.ts`, `src/app/api/sw/route.ts`,
`src/hooks/use-push-subscription.ts`,
`src/components/layout/UpdateBanner.tsx`, `src/app/layout.tsx`,
`src/features/notificaciones/components/notifications-bell.tsx`,
`next.config.ts`, `supabase/migrations/20260907123007_remote_schema.sql`
(función `notify_push_webhook`, tabla y políticas de `push_subscriptions`).

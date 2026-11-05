# Diagnóstico: la espera de 5 s de `cotizacion-dealer-pareja` y de «archivar» en los e2e

**Estado (2026-11-05): causa probada y reproducida. No es el candado de auth. Arreglo F1 aplicado (`951fac33`).**

- **La espera la pone Chromium, no la app.** El proxy de esta máquina está en «automático»: en GNOME,
  `org.gnome.system.proxy mode` vale `'auto'` y `autoconfig-url` está vacío. Chromium lo hereda como `auto_detect`. Cada
  vez que cambian las direcciones IP del host, frena **todas** las resoluciones de proxy hasta 2 s después del último cambio
  (`PAC_FILE_DECIDER_WAIT`). Mientras tanto no sale ningún pedido nuevo, a ningún host.
- **El cambio de red lo producen los contenedores de otro stack de Supabase de la máquina**
  (`supabase_network_importadora-a`). Cada vez que Docker para o levanta uno, se va o aparece un `veth` con su IPv6 de
  enlace. Una ráfaga de ~3 s, más los 2 s, son los ~5 s de los dos fallos. Que coincida con el `expect` de 5 s es lo que
  los hace fallar.
- **Reproducido con un cambio de red provocado:**
  - con un cambio provocado, 20 de 20 iteraciones con espera (~2 s);
  - en ráfaga, 5 de 5 (hasta 3,7 s);
  - sin provocar nada, 0 de 20.
- **Con `--proxy-server=direct://`, 0 de 20 y 0 de 5** con los mismos cambios provocados.
- El caso (a) de [`diagnostico-candado-auth.md`](diagnostico-candado-auth.md) (`catalogo-dealer`, `movil`, 5,3 s) es la
  misma causa.
- El arreglo B (supabase-js ≥2.107, sin `navigator.locks`) **no** lo resolvería (abajo).

## Las hipótesis

| Hipótesis                                                          | Veredicto               | Evidencia                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1: robo del candado de auth a los 5 s                             | Descartada              | Un robo deja en la consola de la traza `[warning] @supabase/gotrue-js: Lock "lock:sb-127-auth-token" was not released within 5000ms…` y `[pageerror] AbortError Lock broken by another request with the 'steal' option.` (`e2e/auth-candado.spec.ts` verde, con `--trace on`). La traza del fallo da «(sin mensajes)». Además, los pedidos se crearon a tiempo (abajo) |
| H2: cola de 6 sockets al host de Supabase o conexión colgada       | Descartada en esa forma | La espera sí fue en la pila de red. Pero Supabase no tenía 6 pedidos HTTP en vuelo, el WebSocket del documento anterior ya había cerrado, y `localhost:3210` (el Next) y `127.0.0.1:54341` (Supabase) se liberaron en los mismos 3 ms                                                                                                                                  |
| H3: espera en el propio documento (`getSession`, `setAuth`, timer) | Descartada              | `fetchWithAuth` (supabase-js 2.106.1, `dist/index.mjs:322-330`) espera `getAccessToken()` y **después** llama a `fetch`. Los pedidos existían desde 24,990, así que el JS ya había hecho su parte. Los prefetch RSC del Next, que no pasan por supabase-js, esperaron lo mismo. La pantalla siguió pintando                                                            |
| H4: cambio de red del host → resolución de proxy frenada           | **Probada**             | Las dos ventanas coinciden con bajas de `veth` del mismo bridge al milisegundo. Reproducida 20/20 y 5/5 con un cambio provocado, 0/20 sin él. NetLog: `PROXY_RESOLUTION_SERVICE_WAITING_FOR_INIT_PAC`                                                                                                                                                                  |

## Línea de tiempo de `cotizacion-dealer-pareja.spec.ts:915` (UTC, 2026-11-05)

Fuentes:

- la traza (`e2e-fallos/20261105-144659/…/trace.zip`): las acciones de `0-trace.trace`, y `startedDateTime` y `timings` de
  `0-trace.network`;
- `docker logs -t supabase_kong_ip`;
- `journalctl -o short-precise`: el kernel (`veth`) y avahi, que registra cuándo se va o aparece cada IPv6 de enlace.

| Hora            | Qué                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| 14:53:24.370    | `POST /auth/v1/token` (login del admin), 85 ms                                                         |
| 24.683          | `goto /cotizaciones/nuevo?source=dealer`; se abortan los prefetch RSC del `/dashboard` (`ERR_ABORTED`) |
| 24.845          | dockerd para un contenedor de `supabase_network_importadora-a`                                         |
| 24.923          | `load` de la página                                                                                    |
| 24.939–.963     | Últimos pedidos normales: logo, 4 prefetch RSC, WebSocket en 22 ms                                     |
| 24.953          | avahi: se va la IPv6 de `veth7fc14d5`; el kernel lo da de baja a las 24.954                            |
| 24.971–.979     | 4 prefetch RSC a `localhost:3210` creados → quedan en espera                                           |
| 24.990          | `notifications` y `quote_card_template_versions` creados → en espera                                   |
| 24.991–25.028   | Clic en «Elegir destino». Dos de los tres pedidos a Supabase son de **antes** del clic                 |
| 25.031          | `transport_routes` creado → en espera                                                                  |
| 25.044          | Empieza `expect(getByTestId('dealer-rates-table')).toBeVisible()` (5 s)                                |
| 25.493          | Alta de `veth9e197f2` (contenedor nuevo)                                                               |
| 26.751          | Se va la IPv6 de `veth4db6c57`; alta de `veth65ce0dd` a las 26.908                                     |
| 27.353          | Aparece la IPv6 de `veth9e197f2`                                                                       |
| **27.993**      | Aparece la IPv6 de `veth65ce0dd`: **el último cambio de la ráfaga**                                    |
| **29.992–.995** | **Los 7 pedidos abren socket nuevo a la vez, en los dos hosts** (27.993 + 2.000)                       |
| 29.99x          | Kong: `OPTIONS quote_card_template_versions`, `OPTIONS transport_routes`, `GET notifications`          |
| 30.002–.004     | Terminan `transport_routes` y `quote_card_template_versions`                                           |
| 30.046          | Vence el `expect` (5.002 ms). La liberación fue 53 ms antes: no la causó el informe del fallo          |

Cómo se leen los tiempos de la traza (Playwright 1.62.1, `coreBundle.js:24697-24705` y `36079-36086`):

- `ssl` es `connectEnd − sslStart`, y en HTTP `sslStart = −1`, así que `ssl − 1` es la hora del `connect` contada desde el
  `requestTime`;
- `receive` mezcla dos relojes: el fin, contado desde el `requestWillBeSent`, y `receiveHeadersEnd`, contado desde el
  `requestTime`. Por eso un `receive` chico prueba que el pedido entró a la pila de red al crearse.

Para `notifications`: `requestTime − timestamp ≈ 0` y `connectEnd` ≈ +5.005 ms. El pedido entró a la pila de red a las
24.990 y no pidió conexión hasta las 29.995.

## El caso (a): `catalogo-dealer.spec.ts:395-396`, `movil` (UTC, 2026-11-05)

No dejó rastros en `e2e-fallos/` porque es anterior al reporter. Sí quedan los logs de Kong (el contenedor es del
2026-10-30) y el journal.

| Hora           | Qué                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 02:29:03–04.6  | El test hace un `goto` cada ~300 ms; cada uno sale normal                                                               |
| 04.676         | Kong: cierra el WebSocket del documento anterior (el último `goto`)                                                     |
| 04.722         | dockerd para tres contenedores de `supabase_network_importadora-a`                                                      |
| 04.810, 04.855 | Se van las IPv6 de `vethbd6e67e` y `veth681ce4c`                                                                        |
| 04.977, 05.001 | Altas de `vethd0e12e6` y `vethe48621c`                                                                                  |
| 05.923         | Se va la IPv6 de `veth32ba851`; alta de `vethcd799a6` a las 06.252                                                      |
| 06.323, 06.781 | Aparecen las IPv6 de `vethe48621c` y `vethd0e12e6`                                                                      |
| **07.986**     | Aparece la IPv6 de `vethcd799a6`: el último cambio                                                                      |
| **10.0067**    | Kong: terminan la lista (`search_dealer_vehicles`) y la campanita, con 30 µs de diferencia (07.986 + 2 s + la consulta) |

Calza con la misma causa. Por eso no se reprodujo en las 330 repeticiones del diagnóstico anterior: sin cambios de red
del host no hay espera.

## El mecanismo en Chromium (NetLog)

Se midió con `--log-net-log` en `chrome-headless-shell` 151 (el que usa Playwright 1.62.1). Este es el ejemplo de la
iteración 1 de la variante provocada:

| Hora (UTC)   | Evento                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------- |
| 15:58:16.497 | Al arrancar: `PROXY_CONFIG_CHANGED {"new_config": {"auto_detect": true, "from_system": true}}`  |
| 15:58:17.788 | avahi: se va la IPv6 del `veth` del contenedor provocado                                        |
| 17.794       | `NETWORK_IP_ADDRESSES_CHANGED` → empieza `PAC_FILE_DECIDER` con `PAC_FILE_DECIDER_WAIT`         |
| 17.883       | El preflight de `quote_card_template_versions`: `PROXY_RESOLUTION_SERVICE_WAITING_FOR_INIT_PAC` |
| 19.795       | Termina `PAC_FILE_DECIDER_WAIT` (2.001 ms)                                                      |
| 19.796       | `PROXY_RESOLUTION_SERVICE_RESOLVED_PROXY_LIST {"proxy_info": "DIRECT"}` → stream, socket, envío |

- `PAC_FILE_DECIDER_WAIT` midió entre 2.000 y 2.005 ms en las 52 veces en que se registró.
- Un cambio que llega durante la espera la alarga hasta 2 s después de ese cambio. Medido en la ráfaga: el último cambio
  fue a las 16:04:21.435 y la liberación a las 23.438. En los dos casos reales, 27.993 → 29.993 y 07.986 → ~10.00.
- La resolución de proxy es por contexto y va **antes** del pool de sockets. Por eso se frenan juntos el Next y Supabase.
- CDP lo muestra como `timing.proxyStart … proxyEnd` ≈ 1,9 s.
- **`--no-proxy-server` no sirve acá.** Playwright crea cada contexto con `Target.createBrowserContext` sin `proxyServer`,
  y el headless shell ignora ese switch para esos contextos: la config sigue en `auto_detect` (medido: 20/20 y 5/5 con
  espera). `--proxy-server=direct://` sí llega: `PROXY_CONFIG_CHANGED {"single_proxy": ["direct://"]}`, sin
  `PAC_FILE_DECIDER`.
- En la suite de hoy (22,5 min) hubo 16 bajas de `veth`, todas en ese bridge y en dos ráfagas: 10:53:24–42 y 11:08:17–35
  hora local. La primera coincidió con el `expect` de `:915`. La segunda no hizo fallar nada: sólo falla un `expect` corto
  que esté esperando una lectura justo en ese momento.
- En CI no se midió. Un runner sin GNOME no hereda `auto_detect`, así que no se espera ver la espera ahí.

## Reproducción

Spec temporal, sin trackear y ya borrado, sobre la app compilada (`E2E_PROD=1`, proyecto `chromium`). Repite la secuencia
de `:915`:

1. `storageState` vacío y `seedDealerTransport`;
2. `loginAs(admin)`;
3. `goto /cotizaciones/nuevo?source=dealer`;
4. clic en «Elegir destino»;
5. la tabla, esperada con 30 s sólo para medir.

El cambio de red provocado es un contenedor de prueba en una red Docker descartable (`espera5s-net`). Se levanta 7 s antes,
para que su `veth` tenga IPv6, y se borra con `docker rm -f` 150 ms después de lanzar el `goto`. En la ráfaga, además se
levanta otro contenedor apenas termina el `rm`. Cuenta como espera un pedido que tarda ≥ 1 s entre que se crea y que se
envía.

| Variante                               | Iteraciones con espera | Tabla tras el clic (mediana / máx.) | Cuándo salen los pedidos                         |
| -------------------------------------- | ---------------------- | ----------------------------------- | ------------------------------------------------ |
| Control (sin provocar)                 | 0/20                   | 111 / 274 ms                        | —                                                |
| Provocado (una baja)                   | **20/20**              | 2.395 / 2.518 ms                    | ~2,0 s después de la baja, todos juntos, 2 hosts |
| Ráfaga (baja + alta)                   | **5/5**                | 2.434 / 4.012 ms                    | hasta 3,9 s después del `rm`                     |
| Provocado + `--no-proxy-server`        | 20/20                  | 2.029 / 2.454 ms                    | igual que sin el switch                          |
| Ráfaga + `--no-proxy-server`           | 5/5                    | 2.065 / 3.493 ms                    | igual que sin el switch                          |
| Provocado + `--proxy-server=direct://` | **0/20**               | 81 / 170 ms                         | —                                                |
| Ráfaga + `--proxy-server=direct://`    | **0/5**                | 96 / 136 ms                         | —                                                |

- Playwright lanzó un navegador nuevo por iteración (un NetLog por cada una), así que la espera no depende de un navegador
  de larga vida.
- El `addInitScript` sobre `LockManager.request` y `fetch` vio lo mismo en las 20 iteraciones con espera:
  - ningún candado tardó más de 72 ms en concederse, y no hubo ningún `steal`;
  - en la iteración 1, el `fetch` de `quote_card_template_versions` se llama a +338,5 ms del `goto`, y CDP lo ve salir a
    +2.279 ms.

## Arreglos posibles (F1 aplicado)

- **F1. `--proxy-server=direct://` en los `launchOptions.args` de `playwright.config.ts`. Aplicado en `951fac33`.**
  - Es una línea de infraestructura de tests y no toca el producto.
  - Medido: 0/25 con cambios de red provocados, contra 25/25 sin el switch.
  - Costo: ninguno visible, porque la suite no usa proxy. Si algún día un test necesita uno, se le pone el suyo con la
    opción `proxy` de Playwright.
  - Conviene un comentario junto al switch con la causa, igual que los tres de GPU que ya están ahí.
- **F1b. Poner el proxy de GNOME en `'none'`.** No cuesta nada, pero cambia una preferencia de la máquina que afecta a
  todas las apps, y no viaja a otra máquina.
- **F2. No reiniciar otros stacks de Docker durante una suite completa.** No cuesta nada, pero depende de otras sesiones y
  no garantiza nada: cualquier cambio de red del host vuelve a frenar los pedidos.
- **F3. Correr el navegador de los e2e en su propio espacio de red** (un contenedor), donde los `veth` del host no se ven.
  Costo M; sobra si F1 está.
- **Rechazado: subir los timeouts.** Esconde la espera en vez de quitarla, y CLAUDE.md lo prohíbe.
- **Producto: nada que arreglar.** Un Chrome de usuario con proxy automático hace la misma pausa de 2 s cuando cambia su
  red (cambio de wifi, VPN). Es comportamiento de Chromium y la app no lo puede evitar.

## El arreglo aplicado (F1, `951fac33`)

El argumento está en `use.launchOptions.args`, que heredan los proyectos `chromium` y `movil`, con un comentario que apunta
acá. `test/playwright-config.test.ts` lo exige y además exige que ningún proyecto pise `launchOptions`. Importa la config
dentro del test y restaura `process.env`, porque la config hace `loadEnvFile('.env')` y fija `E2E_RUN_ID`.

Mismo spec temporal de la reproducción (login admin → cotizador dealer → tabla de destinos, con una baja de red provocada a
los 150 ms del `goto`), ×20, sin ningún switch puesto a mano. El spec ya está borrado:

| Config                                | Iteraciones con espera ≥ 1 s | Tabla tras el clic (mediana / máx.) |
| ------------------------------------- | ---------------------------- | ----------------------------------- |
| Antes (sin `--proxy-server`)          | **19/20**                    | 2.409 / 2.485 ms                    |
| Después (con el arreglo en la config) | **0/20**                     | 81 / 119 ms                         |

En 2 de las 19 iteraciones con espera el frenazo cayó antes del clic, así que la tabla no se retrasó (138 y 233 ms). En las
otras 17 la tabla tardó entre 1,9 y 2,5 s.

Suite completa sobre la base recién reseteada (`pnpm test:e2e`): 542 verdes, 0 fallos, 38 omitidos, 22,7 min.

## ¿Lo resuelve el arreglo B?

No. B (supabase-js ≥2.107 + `@supabase/ssr` 0.12) quita `navigator.locks`, y el candado no participó:

1. los pedidos se crearon a tiempo, con `getSession` ya resuelto;
2. los prefetch RSC del Next, que no pasan por supabase-js, esperaron igual;
3. la espera está en la resolución de proxy de Chromium y termina 2 s después del último cambio de red, no en un candado.

B sigue teniendo su propio motivo ([`diagnostico-candado-auth.md`](diagnostico-candado-auth.md)).

## Cómo se midió

- **Traza:** `unzip -p trace.zip 0-trace.network` (y `0-trace.trace`) a stdout, sin extraer. La hora de pared se ancla en
  `context-options.wallTime` ↔ `monotonicTime`.
- **Kong:** `docker logs -t supabase_kong_ip --since <ISO> --until <ISO>`. Kong registra cada pedido al terminar, y un
  WebSocket al cerrarse.
- **Host:**
  - `journalctl --since … --until … -o short-precise` (hora local, UTC−4);
  - avahi: `Withdrawing address record` y `Registering new address record`;
  - kernel: `(unregistering)` y `entered forwarding state`;
  - el bridge se identifica con `docker network ls --no-trunc`.
- **H1:** `E2E_PROD=1 pnpm exec playwright test e2e/auth-candado.spec.ts --project=chromium --trace on`. La consola de la
  traza se lee con la misma lógica que `consoleFromTrace` (`e2e/reporters/failure-artifacts.ts`).
- **Reproducción:** después de `NEXT_DIST_DIR=.next-e2e pnpm exec next build`, el spec temporal se corrió con
  `--repeat-each` y la variante por variable de entorno. Medía cuatro cosas:
  - `addInitScript` sobre `LockManager.prototype.request` y `fetch`;
  - una sesión CDP (`Network.enable`) con el `timing` crudo: `requestTime`, `proxyStart/End`, `connectStart`,
    `sendStart`, `connectionId`;
  - el NetLog: `--log-net-log=<archivo> --net-log-capture-mode=Default` en `test.use({ launchOptions })`, junto a los
    tres switches de GPU de la config;
  - el cambio de red: `docker run -d --rm --network espera5s-net --entrypoint sleep
public.ecr.aws/supabase/vector:0.53.0-alpine 600`, y después `docker rm -f`.
- Los datos (JSONL y NetLog, ~55 MB) no se guardaron en el repo.

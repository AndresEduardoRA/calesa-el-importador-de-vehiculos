# Próximos pasos

Extraído de lo que el propio código y los README de features ya documentan
como incompleto o diferido — no son propuestas nuevas, son gaps que alguien
ya dejó anotados y nadie cerró todavía. Cada punto tiene su archivo/línea.
Ver [ESTADO.md](ESTADO.md) para la foto completa por feature.

## `catalogo` — (3) importar «PRECIOS DEALER USA.xlsx» al catálogo dealer · **hecha el 2026-11-06 (el script está; falta correrlo en producción al desplegar)**

Cargar en `dealer_vehicles` los modelos del Excel de precios dealer. **Hecho** como script idempotente y no como migración (son datos de negocio, no de
esquema: un `db reset` y los e2e siguen viendo el catálogo vacío):

- **Datos**: [`scripts/datos/precios-dealer-usa.csv`](../scripts/datos/precios-dealer-usa.csv) — la tabla explícita `brand, model, trim, year, price_new,
price_used, vehicle_type`, **68 filas** (una por fila del Excel, ya limpias: sin espacios sobrantes y «HIGH COUNRTY» → «HIGH COUNTRY»). El `.xlsx` no se
  versiona. BMW y «Plantilla» no traen filas.
- **Script**: [`scripts/importar-precios-dealer.ts`](../scripts/importar-precios-dealer.ts), `pnpm importar:precios-dealer` (`--dry-run`, `--autor`,
  `--fecha`, `--confirmar-base`; la cabecera del archivo lo explica). La lógica pura —leer el CSV, fusionar y planear— está en
  `features/catalogo/lib/dealer-import.ts`, con sus tests.
- **Resultado**: 68 filas → **66 fichas** (CORVETTE STINGRAY 1LT y 2LT traen dos filas cada una, nuevo y usado, y se fusionan): **16 con los dos
  precios, 45 sólo con el nuevo y 5 sólo con el usado**; 23 híbridas (todo «HYBRID», los LX 700h y los tres MUSTANG MACH-E, que van como Híbrido por decisión
  del usuario) y 43 auto gasolina. Título «Marca Modelo Versión Año» (`Toyota 4RUNNER LIMITED 4WD 2026`), con el modelo y la versión como vienen en el Excel.
- **Idempotente** por clave natural (marca, modelo, versión, año; sin distinguir mayúsculas): una ficha que ya existe sólo cambia los precios que difieren
  (y su fecha), nunca fotos, notas, tipo ni título; la segunda pasada da 0 cambios. Escribe con el cliente de servicio, reproduciendo el gating de las
  actions (el autor es owner/admin) y `invalidDealerPayload`.
- **Verificado en local** (base con 0 fichas): `--dry-run` → crear 66; carga → 66 creadas y la verificación releyendo da 0; segunda pasada → 0 cambios.
- **Efecto en la base local**: las specs de `catalogo-dealer` y `cotizacion-dealer-catalogo` suponen el catálogo vacío («Todavía no hay fichas dealer», conteos
  de 1, 2 o 3 tarjetas) y `test/sql-parity/snapshot-freshness.test.ts` lee la base viva (sus sondas ven `dealer_vehicles` con filas): con la carga puesta,
  14 de las 52 pruebas de esas dos specs y ese test dan rojo; tras `supabase db reset` (sin cargar) dan 52/52 y 8219/8219. Es el estado de la base, no una
  regresión: cargar el script sólo cuando se quiere ver el catálogo, y `supabase db reset` antes de medir.
- **Pendiente al desplegar**: correrlo **en producción, después de las migraciones** — [`despliegue-repuestos.md`](despliegue-repuestos.md) §5, punto 8.

## `auth` — (4a) registro sólo por invitación · **hecha el 2026-11-06 (falta la lista de pendientes de producción en el panel de Supabase)**

El panel dejó de tener registro público: un dueño o admin invita por correo desde `/configuracion/equipo`, elige el rol **base**, la
persona abre el enlace, fija su contraseña y entra con ese rol; después entra con contraseña o con Google (el mismo correo). Nadie sin
invitación consigue cuenta, ni por formulario ni por Google. Diseño y porqués: [`DECISIONES.md`](DECISIONES.md#2026-11-06--alta-sólo-por-invitación-invitación-sí-registro-público-no-y-el-rol-no-sale-del-metadata),
[`features/auth/README.md`](../src/features/auth/README.md) y [`features/configuracion/README.md`](../src/features/configuracion/README.md).

- **Cierre del alta**: `[auth] enable_signup = false` (`supabase/config.toml`; producción: «Allow new users to sign up» apagado) y una
  segunda pared en la base (el trigger de `auth.users` sólo deja insertar con una invitación pendiente). Se comprobó en el código de
  Supabase Auth que la invitación del admin y `verify` no miran `DisableSignup`, y que Google con un correo no invitado da
  `signup_disabled`. ⚠ `[auth.email] enable_signup` no cierra el alta: apaga el login con contraseña.
- **El rol** vive en `team_invitations` (escribe sólo `team_invitation_*`, con el gate de `rbac_grant_role`: `rbac.user_role.write` y
  dominancia) y se aplica al aceptar; nunca sale de `user_metadata`.
- **`registration_open` y `get_registration_open`** se borraron (el sitio público no las usa): `anon` ya no ejecuta ninguna función
  `SECURITY DEFINER` de `public`.
- **Equipo**: «Invitar persona», «Invitaciones pendientes» con Reenviar y Revocar, paginadas de a 20.
- **Verificado**: `pnpm lint` / `typecheck` / `test` / `build`; la sonda `invitaciones.sql-parity`; `e2e/auth-invitacion.spec.ts` (el correo se
  lee del Mailpit local) y la suite e2e completa; `scripts/medicion-invitaciones.sql` con 50.000 filas.
- **Sin cubrir por automatización**: el viaje real a Google y el SMTP de producción.
- **Pendiente al desplegar**: [`despliegue-repuestos.md`](despliegue-repuestos.md), el blockquote «Alta sólo por invitación» (dos migraciones y la
  lista de pendientes del dueño en el panel de Supabase).

## `auth` — (4b) recuperar la contraseña y cambiarla desde el perfil · **hecha el 2026-11-06 (falta la lista de pendientes de producción en el panel de Supabase)**

«¿Olvidaste tu contraseña?» en el login y la tarjeta «Contraseña» en `/perfil`. Sirve también al que la olvidó y al que **nunca tuvo una**
(quien sólo entra con Google, o el invitado que cerró la pestaña antes de guardarla: el hueco que dejó la 4a). **Sin migración**: es Auth más una
lectura de `profiles`. Diseño y porqués: [`DECISIONES.md`](DECISIONES.md#2026-11-06--recuperar-y-cambiar-la-contraseña-el-enlace-por-token_hash-una-respuesta-idéntica-para-todos-y-las-otras-sesiones-se-cierran).

- **El enlace** es el mismo patrón que el de la invitación (`{{ .RedirectTo }}?token_hash=…&type=recovery`, plantilla en español
  `supabase/templates/recuperacion.html`): la pantalla `/auth/restablecer` verifica al enviar, no al abrir, y el enlace vencido o usado ofrece
  «Pedir otro enlace». Se comparte con la invitación la máquina de estados (`SetPasswordForm`), las actions (`verifyLinkAndSetPassword`), los campos
  y el «enlace muerto».
- **Una respuesta idéntica para todos** en `/auth/recuperar`: el correo sólo sale si hay un perfil (no a inexistentes, invitaciones pendientes ni
  revocadas), el envío corre en `after()` y todo error de Auth se traga. La espera entre pedidos es una cuenta atrás en el botón (60 s).
- **Cambiar desde `/perfil`** pide la contraseña actual (cliente sin sesión, `createEphemeralClient`); quien nunca tuvo una pide un enlace por correo desde la misma tarjeta.
- **Sesiones**: cambiar o restablecer cierra las demás (`signOut({ scope: 'others' })`); «Cerrar sesión» sigue siendo global.
- **Verificado**: `pnpm lint` / `typecheck` / `build` en 0/0 y `pnpm test` con 8.403 verdes; `e2e/auth-recuperar.spec.ts` (10 casos × `chromium` y `movil`, 20 verdes); la suite
  e2e completa: **659 verdes, 42 omitidos y 1 rojo** (`documentos-vencidos.spec.ts:99`, un tiempo agotado esperando el calendario del cajón de Documentos; ajeno a esta tanda y
  **resuelto después en el producto**, `16fb0c45`: el `DateTimePicker` se cerraba con cualquier scroll; detalle en
  [DECISIONES](DECISIONES.md#2026-11-06--el-calendario-del-datetimepicker-se-cerraba-con-cualquier-scroll-resuelto-en-el-producto)). Con el arreglo, la suite completa da 662 verdes y 0 rojos.
- **Sin cubrir por automatización**: el SMTP de producción y el tope de correos por hora del Supabase alojado (lo comparten las invitaciones).
- **Pendiente al desplegar**: [`despliegue-repuestos.md`](despliegue-repuestos.md), el blockquote «Alta sólo por invitación» (puntos 2, 9, 10 y 11: la _Redirect URL_
  de `/auth/restablecer`, la plantilla «Reset password» y la comprobación a mano). **Sin migraciones nuevas.**
- **Propuestos para después**: el aviso por correo de «tu contraseña cambió» (`[auth.email.notification.password_changed]`) y una fila en `audit_logs` por cambio.

## `catalogo` + `cotizaciones` — el catálogo de vehículos de Compra dealer USA ([catalogo-dealer.md](catalogo-dealer.md)) · **diseño del 2026-11-04, preguntas respondidas; D1, D2 y D3 hechas el 2026-11-04 y D4 el 2026-11-05: tanda cerrada; D5 (precio nuevo y usado) el 2026-11-06**

El título del cotizador dealer pasa a funcionar como el de China: `QuoteVehiclePostButton` → drawer con un catálogo propio (elegir, crear,
desvincular), y elegir llena el título, las fotos (tarjeta y Compartir), el tipo de vehículo y un precio dealer sugerido que precarga «Precio
del dealer». Tabla nueva (`dealer_vehicles` + `dealer_vehicle_images`, no `catalog_vehicles` con un origen: cada lector de China tendría que
filtrar), vínculo en `quotes.dealer_vehicle_id` como columna compartida de la pareja, bucket público `dealer`, escritura sólo de dueño y admin por rol (como China, sin clave nueva),
una RPC con cursor y trigram, y una pestaña «Dealer» en `/vehiculos`. Es la parte que dejó «pendiente» la entrada del 2026-11-04 de
[DECISIONES.md](DECISIONES.md) sobre el tipo de vehículo de Compra dealer USA. Las tres preguntas del §12 del documento están respondidas
(2026-11-04): vitrina pública (no), quién crea y edita (sólo dueño y admin, por rol, como China: el asesor lee y vincula) y el precio sugerido que
envejece (sólo mostrar su fecha).

Dealer no está en producción: el catálogo viaja en su misma tanda, con la migración antes que el código. La ficha ya se elige desde el
cotizador (D3) y sus fotos llegan a la tarjeta, al drawer y a Compartir (D4): **la tanda está cerrada**. Criterio común de terminado
en el §11 del documento.

| Parte | Qué entrega                                                                                                                                                                          | Se verifica con                                                                                                                                                                                    | Estado           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| D1    | Datos: las dos tablas, el bucket `dealer`, `quotes.dealer_vehicle_id` en la pareja, la RPC `search_dealer_vehicles` con cursor y sus índices medidos a 50.000. Ninguna pantalla      | `test/sql-parity/dealer-catalog-probe.ts`, `dealer-catalog.sql-parity.test.ts`, `dealer-pair.sql-parity.test.ts`; los tres specs dealer de hoy sin cambios; `scripts/medicion-catalogo-dealer.sql` | hecha 2026-11-04 |
| D2    | `/vehiculos?origen=dealer`: pestaña, lista con cursor y tope, drawer por id (`?dvid=`), modal con fotos, archivar y borrar, «Cotizar»                                                | `e2e/catalogo-dealer.spec.ts`                                                                                                                                                                      | hecha 2026-11-04 |
| D3    | El cotizador: botón + drawer, elegir (título, precio sugerido, tipo), desvincular, ficha archivada, «Cotizar de nuevo», el rol dueño/admin en `/nuevo` y `/editar`                   | `e2e/cotizacion-dealer-catalogo.spec.ts`; `cotizacion-dealer-pareja` y `cotizacion-compra-directa` adaptados                                                                                       | hecha 2026-11-04 |
| D4    | Fotos en la tarjeta y el drawer, Compartir (una y «Las dos») sin dealer, ubicación, enlace, VIN, nota ni precio, `/compartir`, pestaña Cotizaciones de la ficha y el buscador global | `e2e/cotizaciones-dealer-fotos.spec.ts`, `e2e/buscador-dealer.spec.ts`; medición antes/después de `/cotizaciones`                                                                                  | hecha 2026-11-05 |
| D5    | Precio nuevo y usado en la ficha (una fecha); en el cotizador, elegir Nuevo o Usado al vincular y recordar la condición en `constants_snapshot` (igual en la pareja)                 | `dealer-catalog.sql-parity.test.ts` y su sonda; `scripts/medicion-relleno-precio-dealer.sql`; `e2e/catalogo-dealer.spec.ts`, `e2e/cotizacion-dealer-catalogo.spec.ts`                              | hecha 2026-11-06 |

### Lo que D5 dejó pendiente (2026-11-06)

- ~~Borrar `dealer_price_usd`~~ **hecho el 2026-11-06** (`20261105137000_dealer_quita_precio_viejo.sql`, antes de las dos del bloqueo; guía de despliegue
  actualizada). Los tests de fuga que la nombran (`share-linked-vehicle.test.ts`, `build-editor-quote.dealer.test.ts`, `buscador-dealer.spec.ts`) se quedan: buscan que no viaje.
- **Un e2e que abra el selector de país** (`CountryDialCodeSelect`, formulario de lead y perfil). Ningún spec lo ejercita: hoy lo cubren sólo typecheck, lint y la suite completa.
- **Llevar `selector-fecha-scroll.spec.ts` al proyecto `movil`** (agregarlo a su `testMatch`) **y sumar un caso de scroll táctil** (arrastre con el dedo sobre el cuerpo del cajón con el
  calendario abierto). Hoy el scroll del `DateTimePicker` sólo se prueba con ratón, en `chromium`.

### Lo que D4 dejó pendiente (2026-11-05)

- **Una página profunda de `/cotizaciones` paga el embed `dealerCover` también por las filas que salta** (PostgREST pone el `LATERAL` en el mismo `SELECT` que el `OFFSET`): a un desplazamiento de 10.000 son ~1.000 fichas y ~2.000 fotos de más (9.106 → 16.085 buffers, 30 → 41 ms). La página 1 no lo nota. Sólo se arregla paginando `/cotizaciones` por cursor, que es otro trabajo (`DECISIONES.md`, 2026-11-05).
- ~~**«Cotizar de nuevo» del drawer del lead** sigue como lo dejó D3 (abajo): no se tocó, va aparte.~~ — **resuelto el 2026-11-05** en [`d176ea67`](https://github.com/AndresAlpiri/cli-ip/commit/d176ea67183f4317c1e466a11633af3ecc9af850) (abajo).

### Lo que D3 dejó pendiente (2026-11-04)

- ~~**El enlace «Cotizar de nuevo» del drawer del lead no navega con un clic en e2e**: lleva `onClick={onClose}` y el cierre del drawer quita `?lead=` de la URL del listado, que le gana a la navegación del enlace. No se investigó si le pasa a una persona; el spec de D3 comprueba el `href` y lo abre. Mirarlo aparte (el código del enlace es anterior a D3).~~ — **resuelto el 2026-11-05** en [`d176ea67`](https://github.com/AndresAlpiri/cli-ip/commit/d176ea67183f4317c1e466a11633af3ecc9af850). Le pasaba a cualquiera, desde `0f0e1196` (2026-08-10), y también a «Nueva cotización» del mismo drawer y a la del drawer del vehículo en `/vehiculos`. Se quitó el `onClick={onClose}` de los tres enlaces (como ya había hecho `6274266c` en el drawer de la cotización); el spec de D3 vuelve a hacer clic. Mecanismo y alcance en `DECISIONES.md`, 2026-11-05.

### Lo que dejó el arreglo del drawer del lead (2026-11-05)

- **`where-is-it-search.tsx:62` podría tener el mismo problema** (`src/features/logistica/components/where-is-it/where-is-it-search.tsx`): escribe `q` con un `setTimeout` de debounce y `shallow: false`; un clic en un resultado hecho dentro de esa ventana dejaría una escritura de URL pendiente que podría descartar la navegación del enlace, por el mismo mecanismo (un `ACTION_RESTORE`/navegación que gana a la pendiente). **Leído, no medido**: no se reprodujo ni se probó con un clic real, y no se tocó.
- **El comentario de `quotes_dealer_preventa_chk`** en `20261030120000` sigue diciendo que una dealer no tiene vehículo (es cierto de la **ancla**; ya no de la ficha). Corregirlo cambia el sha256 de una migración ya aplicada: se hace si algún día se regenera ese archivo por otra razón.

### Lo que D2 dejó fuera o aparte (2026-11-04)

- ~~**Filtro por tipo en `/vehiculos?origen=dealer`** (el §6.1 lo nombra): `search_dealer_vehicles` no tiene `p_type`, y filtrar en el
  navegador una lista ya paginada por cursor escondería fichas sin avisar. Hacerlo bien es una migración chica (un parámetro más, una
  línea por rama, medir de nuevo a 50.000). Hoy la pantalla filtra sólo por estado.~~ — **hecho el 2026-11-06**: la migración
  `20261105135000_catalogo_dealer_tipo.sql` (`p_type` + dos índices parciales por tipo; un tipo raro dejó de leer 5.043 fichas por 12
  devueltas) en [`08b4d2ae`](https://github.com/AndresAlpiri/cli-ip/commit/08b4d2ae03f081c7c39088783844274479c8955d) y la pantalla (`?tipo=`
  en el `FilterShell`) en [`603317a5`](https://github.com/AndresAlpiri/cli-ip/commit/603317a50c05ea71725e3518b3dedfdd83ddac0c). La medición está en [`DECISIONES.md`](DECISIONES.md), 2026-11-06. **Lo que no se tocó**: `?dvid=` con
  `estado=all` (la pendiente de `useFilterMemory`, más abajo).
- ~~**La pestaña «Cotizaciones» del drawer de la ficha**~~ — **hecha en D4** (2026-11-05), con `keepPairsTogether`: el mensaje del borrado
  bloqueado ya cuenta las cotizaciones y ahora hay dónde verlas.

## `catalogo` — las políticas de `catalog_vehicles`, sus imágenes y el bucket `catalog` no miran `is_blocked` · **hecha 2026-11-05**

Un admin o dueño **bloqueado** escribía el catálogo China y el de Oficina por la API: las políticas pedían sólo
`get_my_role() = ANY (admin, owner)`, y `get_my_role()` no mira el bloqueo. **Cerrado** con `20261105130000_catalogo_bloqueo.sql`:
18 `ALTER POLICY` que conservan la expresión de cada una y le suman la condición de dealer,
`AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true)`.

- **Alcance real, medido en `pg_policies`** (no en el texto de las migraciones): de China, `catalog_vehicles`, `catalog_vehicle_images`,
  `catalog_vehicle_files` y `catalog_categories` (FOR ALL), el bucket `catalog` (**seis** políticas: dos juegos repetidos,
  `catalog_*_admin` y `catalog_*_admin_owner`, que se cerraron los dos) y el bucket privado `catalog-files` (tres); de Oficina,
  `office_vehicles`, `office_vehicle_images` y el bucket `office` (tres). Oficina tenía la misma forma que China.
- **La lectura no cambió**: cada tabla tiene su `leer autenticado` (`USING true`), así que las FOR ALL no se partieron; las de storage
  que se tocaron son de escritura. La vitrina (`web.*`), el asesor y las funciones `SECURITY DEFINER` siguen igual.
- **Se verifica con** `test/sql-parity/catalog-blocked-probe.ts` + `catalog-blocked.sql-parity.test.ts` (roja antes, verde después),
  `rbac-smoke --check` y la suite e2e. Detalle: [DECISIONES.md](DECISIONES.md), 2026-11-05; despliegue:
  [despliegue-repuestos.md](despliegue-repuestos.md) (no depende de código).

## RLS — un usuario bloqueado no escribe ni lee por la API ni por Storage · **hecha 2026-11-05**

Hasta hoy a un `profiles.is_blocked` sólo lo frenaba la interfaz (`requireProfile` → `/bloqueado`); la base le dejaba escribir, y leer, con su sesión.
**Cerrado** con `20261105140000_bloqueo_api.sql`. El inventario de 69 políticas era **un tercio** del problema: sólo miraba `get_my_role()`. Medido en
`pg_policies`/`pg_proc` de la base local: **202** políticas de escritura permisivas `TO authenticated` sin `is_blocked` (las 69, unas 98 por
`has_permission()` —`my_permissions()` tampoco mira el bloqueo— y unas 35 por propiedad `auth.uid()` o por un ayudante), **10** RPC `SECURITY DEFINER` que
escriben sin llamar a `assert_not_blocked()` (se saltan la RLS) y **171** de lectura.

- **La forma** (comparada en [DECISIONES.md](DECISIONES.md), 2026-11-05): **no se toca `get_my_role()`** (devolviendo NULL al bloqueado _abriría_ cuatro RPC) ni se
  reescribe ninguna política: **un candado RESTRICTIVE por tabla**, `TO authenticated`, `(SELECT caller_is_blocked())::integer <> 1` (**170** políticas: 166 en 124
  tablas de `public` y 4 en `storage.objects`; un candado sólo en cada comando que alguna permisiva ya abre) + `PERFORM assert_not_blocked()` como primera sentencia
  de las **10** RPC. Una permisiva nueva mañana nace cerrada, y `bloqueo-api.sql-parity.test.ts` falla si una tabla nueva abre una puerta sin candado.
- **La forma del candado está medida, no es un gusto**: `NOT caller_is_blocked()` a secas se evalúa por fila en la RLS (`logistics_admin_operations_facts` 0,02 s → 33 s)
  y `NOT (SELECT …)` tiene selectividad por defecto ½ (con seis tablas con candado en un join el estimado cae a 1 fila y el planner elige bucles anidados: 3 s, y
  `chain_summary` pasa de 8 s). `x <> 1` sobre un entero tiene selectividad 0,995. Con esa forma, a 50.000 vehículos, **todas las lecturas calientes quedan igual que sin
  candados** (ratio 1,0; tabla en DECISIONES) y un bloqueado lee 0 filas en 3-8 ms.
- **Lo que un bloqueado conserva**: su propia fila de `profiles` (`requireProfile` la lee para mandar a `/bloqueado`; si la RLS la escondiera, bucle de redirects a
  `/auth/login`) y el catálogo de venta, **a propósito** (ver abajo). `/bloqueado` no pide nada a la base. Un dueño bloqueado no se desbloquea solo y otro dueño activo
  sí; dueño, admin y asesor **activos** y `anon` no cambian en una sola celda (381 de 1.265 celdas de la sonda cambiaron: todas de un bloqueado).
- **Se verifica con** `test/sql-parity/bloqueo-api-probe.ts` + `bloqueo-api.sql-parity.test.ts` (rojo antes, verde después; `bloqueo-api.pre.json` es la foto de antes),
  `rbac-smoke --check` (sólo cambian las filas del asesor bloqueado y los conteos de `meta`), `verify:leaks` (881 OK), `verify:demo`, las sondas de China, Oficina y
  dealer (sin tocar) y la suite e2e. Medición: `scripts/medicion-bloqueo-api.sql`. Despliegue: [despliegue-repuestos.md](despliegue-repuestos.md) (no depende de código;
  el arreglo de `update-failure.ts` conviene antes).

### Lo que quedó fuera (decidido o hallado, nada se tocó)

- **Lectura del catálogo de venta** (decidido con el usuario): un bloqueado sigue leyendo `catalog_*`, `office_*` y `dealer_*` (ocho tablas) y los buckets `catalog`,
  `catalog-files` y `office`. Las sondas de China y dealer afirman que lee, la Red 3 de `trash-policies` prohíbe toda RESTRICTIVE en las imágenes, y un candado de lectura
  en `dealer_vehicles` le quita el índice trigram a `search_dealer_vehicles`. Su **escritura** ya estaba cerrada (`20261105120000`, `20261105130000`). Cerrarla es medir
  esa búsqueda a 50.000 con el candado y reescribir esas aserciones.
- **RPC `SECURITY DEFINER` de lectura sin guarda de bloqueo** · **trece cerradas el 2026-11-05** con `20261105150000_bloqueo_api_lecturas.sql`:
  `get_lead_phone(s)` (un asesor bloqueado sacaba el teléfono completo de sus leads), `get_vehicle_margin` (un admin bloqueado conserva el permiso de margen),
  `get_vehicle_estimate`, `vehicle_reservation_summary`, las cuatro de esperas, los tres `_vehicle_*` y `storage_object_refcount` devuelven NULL, `false` o cero filas a un
  bloqueado y lo de siempre a un activo (sin levantar nada: `leads_safe` llama a `get_lead_phone` por fila). **Siguen abiertas, a propósito, y ahora con su motivo en
  `test/sql-parity/bloqueo-api-definer.ts`** (una DEFINER nueva sin guarda ni decisión hace fallar el test): los **oráculos booleanos sobre un id** (`can_access_*`,
  `can_see_*_directly`, `can_write_lead`, `is_chat_member`, `is_lead_dormant`…, 22) —un bloqueado que conozca un id sólo aprende que existe y si estaba a su alcance— y las de
  **rol** (`get_my_role`, `has_permission`, `my_permissions`, `my_effective_permissions`, `my_role_context`, `rbac_*`). Cerrarlos es otra decisión: las políticas RLS los
  usan como INVOKER, así que no se les puede quitar el EXECUTE.
- **`get_vehicle_estimate` no acota a los activos**: no llama a ningún `can_*` ni a `has_permission`: cualquier autenticado activo con el id de un vehículo recibe el total de su
  cotización activa. Anterior a este trabajo; `20261105150000` sólo le sumó la guarda del bloqueo. Acotarla (`can_access_vehicle_logistics`) cambia a los activos.
- **Bloquear cierra las sesiones, pero el JWT que ya tenga vale hasta su vencimiento** (`jwt_expiry`, 3600 s): `set_user_blocked(…, true)` borra `auth.sessions` (el refresh
  token cae por CASCADE) y el bloqueado no saca otro; con el que tiene, los candados le dan cero filas. Un ban de Auth lo cerraría del todo, pero perdería la pantalla `/bloqueado`
  (decisión del dueño, 2026-11-05). **Si en Supabase alojado a `postgres` le falta el DELETE sobre `auth.sessions`** el bloqueo
  se aplica igual (el borrado va en su propio bloque), `set_user_blocked` devuelve `false` y la pantalla de Equipo avisa al dueño que las sesiones siguen abiertas: GoTrue no tiene un
  endpoint admin que las cierre por id sin banear (`auth.admin.signOut` pide el JWT del usuario), así que no hay otro cierre; la consulta de la guía de despliegue dice cuál de los dos casos es.
- **`leads_safe` evalúa `get_lead_phone` por fila y la guarda suma ~17 µs por fila**: medido a 50.000 leads, la lista (50 filas) y el contador no cambian (×1,03 y ×1,07), pero
  proyectar el teléfono de TODO el ámbito pasa de 1,75 s a 2,62 s (dueño) y de 1,67 s a 2,09 s (asesor). Ninguna pantalla lo hace (todas paginan en 50), así que se aceptó. Lo
  evitaría calcular el teléfono en la vista con un `CASE` sobre `phone_visible` en vez de llamar a la función por fila: cambia la vista y su orden de columnas.
- **Realtime: un DELETE llega a todos los suscriptores, un bloqueado incluido, sólo con la PK** (`realtime.apply_rls`: la RLS no filtra DELETE). Vale igual para los activos, en
  las cuatro tablas publicadas (`chat_messages`, `chat_conversation_members`, `notifications`, `quote_comments`). El INSERT y el UPDATE sí los frena el candado (medido).
- **`web-testimonials` es un bucket público con política de lectura sólo de admin y dueño**: la URL `/object/public/` la lee cualquiera, también `anon`. Anterior a este trabajo; los
  otros cinco públicos (`avatars`, `catalog`, `dealer`, `office`, `web-articles`) sí son material de venta. Decidir si pasa a privado.
- **`next_invoice_number` la ejecuta cualquier activo** y cada llamada avanza el contador: huecos en la numeración de facturas. Anterior; es una de las seis RPC sin guarda de rol (abajo).
- **Dos triggers BEFORE responden 23514 antes que la RLS** (`china_unit_state_requirements`, `vehicle_note_documents`): a un bloqueado le dan 23514 en vez de 42501. Las dos tablas
  tienen su candado y no se escribe nada; sólo cambia el código del error.
- **Seis RPC siguen sin guarda de rol**: `next_invoice_number`, `web_purge_old_events`, `web_anonymize_stale_contact_requests`, `web_expire_stale_requests`,
  `trash_purge_due` y `trash_storage_gc_dispatch` ahora paran a un bloqueado, pero las ejecuta **cualquier autenticado activo** (la ACL las deja a `authenticated`).
  Cerrarlas cambia a los activos: es otra decisión.
- **Un usuario sin fila en `profiles`** cuenta como bloqueado en la RLS (`COALESCE(…, true)`), pero `assert_not_blocked()` lo deja pasar (a propósito) y cuatro RPC
  (`grant/revoke_lead_portal_access`, `confirm_web_contact`, `link_web_contact_to_lead`) tienen una guarda `… AND get_my_role() NOT IN (…)` que con `NULL` no levanta: sólo
  las frena una FK. Un usuario así no existe (Auth crea la fila), pero `assert_authenticated()` en esas cuatro lo cerraría.
- **El push le sigue llegando a un bloqueado** (`api/push/webhook` usa el cliente admin y no filtra por `is_blocked`).
- **Un bloqueado a mitad de sesión ve páginas vacías, no `/bloqueado`**: 31 páginas de los grupos de rutas no llaman a `requireProfile` (lo hace el layout, que Next no
  vuelve a correr al navegar dentro del grupo). Antes veía datos; ahora ve nada. Sólo `configuracion/flujos` mira el bloqueo y da 404.
- **`profiles.is_blocked` de otro**: un admin o dueño activo puede cambiarlo por el UPDATE directo (sin `blocked_at/by/reason` ni `audit_logs`); la migración sólo cierra
  al bloqueado. El comentario de `equipo-actions.ts` dice que no se puede.
- **`logistics_chain_summary` a 50.000 vehículos tarda ~15 s con y sin candados** (medido): pasa el `statement_timeout` de 8 s. Pre-existente: hoy la cadena tiene
  decenas de vehículos; el RPC es el que se creó para escalar y agrega por fase en SQL, pero su plan a ese volumen no está medido en `verify:chain-scale` (que fabrica 2.053).
- **Limpieza (no cambia comportamiento)**: los dos pares repetidos de `storage.objects` (`catalog_{insert,update,delete}_admin` junto a `…_admin_owner`;
  `quote_files_{update,delete}_admin` junto a `…_admin_owner`) se podrían dejar en uno: un `DROP POLICY` en producción. Y el título de
  `trash-purge.sql-parity.test.ts:180` dice que `authenticated` no llama a `trash_purge_due`; sí la llama (su ACL se dejó a propósito en `20261008220000`).

## `cotizaciones` — la pareja 20/40 Tn de Compra dealer USA ([dealer-pareja.md](dealer-pareja.md)) · **P1, P2, P3 y P4 hechas el 2026-11-04**

Una cotización dealer nace a la vez en su versión de 20 Tn y en la de 40 Tn: dos filas de `quotes` con el
mismo `dealer_pair_id` (sin FK), un trigger diferido que exige 0 o 2 filas iguales en lo compartido, alta
con un solo insert en bloque y edición con una RPC que levanta `PT409`. Las cuatro decisiones de negocio
están respondidas (póliza única, Compartir «las dos o una», cuenta 2, las sueltas quedan sueltas); tres
menores quedan marcadas en el documento con su recomendación. Es la parte que dejó «pendiente a
propósito» la entrada del 2026-10-31 de [DECISIONES.md](DECISIONES.md) sobre las tarifas de transporte
dealer.

La pareja no se puede crear desde la pantalla hasta P4: P2 y P3 se prueban con parejas sembradas, así que
ningún estado a medias llega a un usuario. Criterio común de terminado en el §11 del documento.

| Parte | Qué entrega                                                                                                                                                             | Se verifica con                                                                                                   | Estado           |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------- |
| P1 ✓  | Datos: `dealer_pair_id` y `dealer_destination`, índice único, trigger diferido, `updated_at` sin contadores, RPC `update_dealer_quote_pair`, borrar/invalidar de pareja | `test/sql-parity/dealer-pair-probe.ts`, `dealer-pair.sql-parity.test.ts`; `cotizacion-compra-directa` sin cambios | hecha 2026-11-04 |
| P2    | Listado, detalle y ciclo de vida: orden con desempate, índice medido, páginas que no parten parejas, la hermana en tarjeta y drawer, historial del lead, confirmaciones | `e2e/cotizaciones-dealer-pareja-listado.spec.ts` + medición `scripts/medicion-dealer-pareja-listado.sql`          | hecha 2026-11-04 |
| P3    | Compartir: selector «Las dos · 20 Tn · 40 Tn», imagen con las dos tarjetas, texto combinado                                                                             | `e2e/compartir-dealer-pareja.spec.ts`                                                                             | hecha 2026-11-04 |
| P4    | El cotizador de la pareja: celdas gemelas, dos totales, destino que llena las dos, alta y edición con 409, «Cotizar de nuevo»                                           | `e2e/cotizacion-dealer-pareja.spec.ts`; `cotizacion-compra-directa` adaptado                                      | hecha 2026-11-04 |

Deuda que el diseño encontró y no arregla (§6.7): el tope de 2000 del colapsado de `/cotizaciones` es 1000
en la práctica y trunca en silencio (`quotes-list.ts:317`, `max_rows`), y la consulta del monto del lead
(`leads/queries/leads-list.ts:284`) no tiene cota. **Costo** S cada una.

## `configuracion/flujos` + `china` — flujos por origen: USA, China y Repuestos ([flujos-por-origen.md](flujos-por-origen.md)) · **en curso: F1, R1–R2, T1–T2, E1–E3, C1–C6 y D1 hechos (2026-10-04)**

Tres flujos en `/configuracion/flujos` (USA, China —nuevo: cada unidad vendida, con tablas gemelas— y Repuestos), esperas entre
fases de flujos vinculados que generalizan B5, reglas del flujo (vitrina, portal, logística, demora) que se encienden desde la
pantalla, oferta de puertos y navieras por flujo con repuestos que viajan con su vehículo, y claves por flujo con un bloque
«Flujos» en `/configuracion/roles`. Va **encima de la tanda de repuestos, que todavía no está
desplegada** ([despliegue-repuestos.md](despliegue-repuestos.md)), sin reescribir sus migraciones, y se despliega después. Plan en
su §12 (F1 → R1–R2 → T1–T2 → E1–E3 → C1–C6 → D1); las nueve decisiones del dueño de su §14 están respondidas.
Tres respuestas cambiaron el plan: la demora se construye **sólo en China (D1)** —la de Repuestos (D2) salió del plan y está
en su §13 con su costo—, **una cotización China crea N unidades** (C2 rediseñado) y **N vive en una tabla propia,
`china_quote_units`, que anota quien crea las unidades** (#9, 2026-10-04): `quotes` no se toca y el wizard no cambia.

## `repuestos` + `configuracion/flujos` — repuestos y flujos configurables ([repuestos-y-flujos.md](repuestos-y-flujos.md)) · **terminado (2026-10-03)**

El plan de [repuestos-y-flujos.md](repuestos-y-flujos.md) §12 —A1–A8 sobre vehículos y B1–B12 de repuestos— está hecho
y commiteado; B13 (importar el Excel) lo descartó el dueño el 2026-10-03. Ese documento es **el diseño**; lo que se decidió
en cada paso, con sus números y cómo se probó, está en `docs/DECISIONES.md` (columna «Entrada»). Lo que falta no es código:
**desplegarlo**, que es a mano y lo hace el dueño — [despliegue-repuestos.md](despliegue-repuestos.md).

| Paso       | Qué entregó                                                                                                                 | Entrada                                                                                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1         | Módulo «Flujos» en la matriz de roles; el guardián anti-bloqueo pasa a un arreglo de claves protegidas                      | [entrada](DECISIONES.md#2026-10-01--logisticsstate_configwrite-pasa-al-módulo-flujos-a1-de-repuestos-y-flujos)                                                                                                            |
| A2         | «Se usa como» en las categorías de contactos (naviera, taller, proveedor, bodega EEUU, courier) y el selector por propósito | [entrada](DECISIONES.md#2026-10-01--a2-de-repuestos-y-flujos-se-usa-como-en-categorías-de-contactos)                                                                                                                      |
| A3         | `vehicle_transport`: naviera, puertos y contenedor a nivel vehículo, con su backfill desde embarques                        | [entrada](DECISIONES.md#2026-10-01--a3-de-repuestos-y-flujos-vehicle_transport)                                                                                                                                           |
| A4         | Tarjeta «Transporte» en las dos fichas del vehículo (y el hueco que dejó A2)                                                | [entrada](DECISIONES.md#2026-10-01--a4-de-repuestos-y-flujos-tarjeta-transporte--el-hueco-que-dejó-a2)                                                                                                                    |
| A5a        | `vehicle_state_requirements` admite requisitos de dato, con lectores tolerantes                                             | [entrada](DECISIONES.md#2026-10-01--a5a-de-repuestos-y-flujos-vehicle_state_requirements-admite-requisitos-de-dato)                                                                                                       |
| A5b        | `change_vehicle_state` evalúa cantidad, formato y dato                                                                      | [entrada](DECISIONES.md#2026-10-01--a5b-de-repuestos-y-flujos-change_vehicle_state-evalúa-cantidad-formato-y-dato)                                                                                                        |
| A6         | UI de requisitos de documento y de dato en `/configuracion/flujos`                                                          | [entrada](DECISIONES.md#2026-10-02--a6-de-repuestos-y-flujos-ui-de-requisitos-de-documento-y-de-dato)                                                                                                                     |
| A7 / A7b   | Roles adicionales en el flujo de vehículos (base y espejo) y el inspector por transición                                    | [entrada](DECISIONES.md#2026-10-02--a7-de-repuestos-y-flujos-base-y-espejo-roles-adicionales-en-el-flujo-de-vehículos)                                                                                                    |
| A8         | `XCell`: núcleo en `ui/` sin features                                                                                       | [entrada](DECISIONES.md#2026-10-02--xcell-núcleo-en-ui-sin-features-con-un-solo-slot-para-el-)                                                                                                                            |
| B1         | Sección Repuestos por clave y cinco catálogos propios                                                                       | [entrada](DECISIONES.md#2026-10-02--b1-de-repuestos-y-flujos-la-sección-entra-por-clave-y-los-catálogos-son-cinco-tablas-con-seis-rpc-genéricas)                                                                          |
| B2a / B2b  | Flujo de repuestos: base (cuatro tablas, once RPC, `flows.parts.write`) y pantalla                                          | [entrada](DECISIONES.md#2026-10-02--b2a-de-repuestos-y-flujos-la-base-del-flujo-de-repuestos-cuatro-tablas-once-rpc-gemelas-y-flowspartswrite)                                                                            |
| B3a / B3b  | Proyectos, ítems, historial y notas; cambio de fase de un repuesto y evaluador de datos                                     | [entrada](DECISIONES.md#2026-10-02--b3a-de-repuestos-y-flujos-proyectos-ítems-historial-y-notas-la-parte-de-datos-de-b3)                                                                                                  |
| B4a / B4b  | Hoja de pedidos, alta de proyecto, detalle del proyecto, hoja editable y borrar un repuesto                                 | [entrada](DECISIONES.md#2026-10-02--b4a-de-repuestos-y-flujos-la-hoja-de-pedidos-el-alta-de-proyecto-el-lead-que-sólo-se-vincula-si-se-ve-y-los-conteos-por-fase)                                                         |
| B5         | Llegada del vehículo (marca en `vehicle_states`, dato `project.vehicle_arrived`)                                            | [entrada](DECISIONES.md#2026-10-02--b5-de-repuestos-y-flujos-la-llegada-del-vehículo-la-marca-en-vehicle_states-part_projects_vehicle_status-el-dato-projectvehicle_arrived-y-la-política-aditiva-de-vehicle_transport)   |
| B6         | Documentos de un repuesto, políticas de `storage.objects` por prefijo `parts/` y refcount                                   | [entrada](DECISIONES.md#2026-10-02--b6-de-repuestos-y-flujos-los-documentos-de-un-repuesto-part_item_documents-las-políticas-de-storageobjects-por-prefijo-el-refcount-y-la-cuenta-real-de-documentos)                    |
| B7         | Compras, pagos del cliente y margen por moneda (`parts.cost.*`, sólo owner)                                                 | [entrada](DECISIONES.md#2026-10-03--b7-de-repuestos-y-flujos-compras-pagos-del-cliente-y-el-margen-por-moneda-part_purchases-part_project_payments-partscost-y-el-dato-projectclient_paid)                                |
| B8         | Contenedores y stock (mover a otro proyecto, venta suelta)                                                                  | [entrada](DECISIONES.md#2026-10-03--b8-de-repuestos-y-flujos-contenedores-y-stock-part_projectskind-mark_part_item_surplus-move_part_item_to_project-part_container_groups-y-el-proveedor-que-ya-no-se-borra-en-silencio) |
| B9         | Configuración del cotizador (factor, recargo, tramos, cajas)                                                                | [entrada](DECISIONES.md#2026-10-03--b9-de-repuestos-y-flujos-la-configuración-del-cotizador-part_quote_settings-part_logistics_brackets-part_type_box_rates-y-partsquote_configwrite)                                     |
| B10 / B10b | Cotizaciones de repuestos: base, motor puro, `accept_part_quote` y la pantalla como la planilla                             | [entrada](DECISIONES.md#2026-10-03--b10-base-de-repuestos-y-flujos-las-cotizaciones-de-repuestos-part_quotes-part_quote_lines-el-motor-puro-y-accept_part_quote)                                                          |
| B11        | Aviso «repuestos en curso» en la papelera                                                                                   | [entrada](DECISIONES.md#2026-10-03--b11-de-repuestos-y-flujos-el-aviso-repuestos-en-curso-en-la-papelera-_trash_preview-trash_vehicles-y-un-golden-de-lo-que-no-cambió)                                                   |
| B12        | Tarjeta «Repuestos» en la ficha del vehículo                                                                                | [entrada](DECISIONES.md#2026-10-03--b12-la-tarjeta-repuestos-en-la-ficha-del-vehículo)                                                                                                                                    |
| B13        | **Descartado** por el dueño (2026-10-03): los proyectos se cargan a mano, no hay importador del Excel                       | —                                                                                                                                                                                                                         |
| Cierre     | Bodega de origen de la cotización, bloqueo de rol en la vista previa de la papelera, e2e del desborde de la ficha           | [entrada](DECISIONES.md#2026-10-03--cierre-de-repuestos-la-bodega-de-origen-de-la-cotización-el-bloqueo-de-rol-en-la-vista-previa-de-la-papelera-y-el-desborde-de-la-ficha-de-usa)                                        |

### Deuda que dejó el plan

Lo que fue quedando dicho en `docs/DECISIONES.md` como «no se hizo, a propósito», «sin tocar» o «fuera de alcance», junto en un
solo lugar. Ninguno se ve hoy en producción: casi todos se decidió dejarlos; el 16 es un defecto latente (comprobado) que apareció al revisar el despliegue. **Costo** = estimación gruesa de quien lo haría (S ≈ 1–2 h, M ≈ ½ día,
L ≈ 1 día), sin contar la decisión de producto cuando la hay.

| #   | Qué es                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Entrada                                                                                                                                                                                                                                                                                                                                                                                   | Costo                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Regla de ESLint para que `src/components/ui` no importe `@/features/*`.** Hoy sólo lo sostiene la revisión: un import de `@/features/live/...` dentro del núcleo de `XCell` pasa `eslint` con 0 errores. Hoy no hay ningún import así en `src/components/ui` (se comprobó con `grep`), así que la regla entra sin tocar código.                                                                                                                                                                                                                                                                                                                                                                                                                                     | [entrada](DECISIONES.md#2026-10-02--xcell-núcleo-en-ui-sin-features-con-un-solo-slot-para-el-)                                                                                                                                                                                                                                                                                            | S (~1 h: `no-restricted-imports` en un bloque `files` de `eslint.config.mjs` + una prueba en negativo)                         |
| 2   | **El guardado de la regla de fase usa dos RPC sin transacción común** (`setStateRoleRule`: `set_vehicle_state_allowed_roles` y, si cambió el asesor, `update_vehicle_state`). Se llama primero la que puede rechazar por dominancia y, si la segunda falla, el mensaje dice qué quedó guardado; pero puede quedar la mitad.                                                                                                                                                                                                                                                                                                                                                                                                                                           | [entrada](DECISIONES.md#2026-10-02--a7b-de-repuestos-y-flujos-el-inspector-muestra-y-edita-la-regla-de-roles-por-transición)                                                                                                                                                                                                                                                              | M (una RPC `set_vehicle_state_rule` que haga las dos en una transacción, con su PT409, la migración, `sql-parity` y la action) |
| 3a  | **`can_access_vehicle_logistics` en 4 sitios convierte un error en `false`** (`vehicle-logistics-summary.client.ts`, `logistics-files.ts`, `vehicle-logistics-reference.ts`, `vehicle-logistics.ts`): un 502 esconde la logística del vehículo sin dejar registro.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | [entrada](DECISIONES.md#2026-10-02--un-fallo-de-la-rpc-de-permisos-o-roles-ya-no-se-lee-como-sin-permisos)                                                                                                                                                                                                                                                                                | S (~2 h: `readWithRetry`, como `getEffectivePermissions`)                                                                      |
| 3b  | **`rbac_permission_admin_count`** (`configuracion/queries/equipo.ts`; `roles.ts` ya con `readWithRetry` desde R1): `adminCount ?? 0` alimenta el guardián anti-bloqueo de la UI; un error se lee como «no queda nadie».                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | [entrada](DECISIONES.md#2026-10-02--un-fallo-de-la-rpc-de-permisos-o-roles-ya-no-se-lee-como-sin-permisos)                                                                                                                                                                                                                                                                                | S (~1 h)                                                                                                                       |
| 3c  | **Los `?? []` de roles — resuelto en `roles.ts` y `flujos-roles.ts` (R1, 2026-10-03); queda `flujos-repuestos.ts` (`getPartFlowRoleGrants`)** (`roles`, `role_permissions`, `permissions` y las tablas puente): un error se pinta como «sin roles».                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [entrada](DECISIONES.md#2026-10-02--un-fallo-de-la-rpc-de-permisos-o-roles-ya-no-se-lee-como-sin-permisos)                                                                                                                                                                                                                                                                                | S (~2 h)                                                                                                                       |
| 3d  | **El proxy** (`src/lib/supabase/session.ts`): `getUser()` con error se lee como «sin usuario» y redirige a `/auth/login`. Es el mismo patrón, pero es el gate: hay que decidir si falla abierto o cerrado, y un proxy no tiene error boundary.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | [entrada](DECISIONES.md#2026-10-02--un-fallo-de-la-rpc-de-permisos-o-roles-ya-no-se-lee-como-sin-permisos)                                                                                                                                                                                                                                                                                | S una vez decidido; **la decisión es el costo**                                                                                |
| 4   | **~90–100 `HEAD` por render de `/configuracion/flujos`** (87 `HEAD` + 19 `GET` + 4 RPC medidos el 2026-10-02): un `count` por fase, en paralelo, y el costo crece con el número de fases. Ver [la sección de abajo](#configuracionflujos--90-conteos-head-por-render-deuda-de-rendimiento-2026-10-02).                                                                                                                                                                                                                                                                                                                                                                                                                                                                | [entrada](DECISIONES.md#2026-10-02--b2b-de-repuestos-y-flujos-la-pantalla-del-flujo-de-repuestos-selector-gate-por-clave-capacidades-y-la-cascada-de-delete_part_state)                                                                                                                                                                                                                   | M (una consulta agregada `GROUP BY current_state_id` —excepción de agregados de `CLAUDE.md`— leída con `readWithRetry`)        |
| 5   | **Auditoría de documentos, compras y pagos.** Subir/aprobar/borrar un documento de repuesto, y las altas, ediciones y bajas de compras y pagos, no escriben en `audit_logs` (quedan `created_by`/`updated_by` y fechas). `vehicle_documents` de logística tampoco la tiene.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | [B6](DECISIONES.md#2026-10-02--b6-de-repuestos-y-flujos-los-documentos-de-un-repuesto-part_item_documents-las-políticas-de-storageobjects-por-prefijo-el-refcount-y-la-cuenta-real-de-documentos) · [B7](DECISIONES.md#2026-10-03--b7-de-repuestos-y-flujos-compras-pagos-del-cliente-y-el-margen-por-moneda-part_purchases-part_project_payments-partscost-y-el-dato-projectclient_paid) | L (valores de `log_action` en su propia migración, la fila por trigger o RPC, etiquetas y tonos en `/actividad`, tests)        |
| 6   | **Sin filtros ni buscador en `/repuestos/stock`** (25 por página, el más reciente primero): el pedido no los pide y un sobrante es poco frecuente.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | [entrada](DECISIONES.md#2026-10-03--b8-de-repuestos-y-flujos-contenedores-y-stock-part_projectskind-mark_part_item_surplus-move_part_item_to_project-part_container_groups-y-el-proveedor-que-ya-no-se-borra-en-silencio)                                                                                                                                                                 | M (nuqs + `FilterShell` como la hoja de pedidos), sólo si el dueño lo pide                                                     |
| 7   | **`part_projects.vehicle_id` sin trigger de visibilidad.** Un `vehicle_id` ajeno por la API no lo rechaza ningún trigger (el `lead_id` sí); la acción lo lee por RLS, pero lo que filtra es «ese vehículo ya tiene proyecto». Un trigger que mire `vehicles` entra a la red `trash-readers` / `TRASH_FOREIGN_KEYS` y pide su decisión.                                                                                                                                                                                                                                                                                                                                                                                                                                | [entrada](DECISIONES.md#2026-10-02--b4a-de-repuestos-y-flujos-la-hoja-de-pedidos-el-alta-de-proyecto-el-lead-que-sólo-se-vincula-si-se-ve-y-los-conteos-por-fase)                                                                                                                                                                                                                         | M (el trigger o una RPC de alta que valide, más clasificarlo en la red de la papelera)                                         |
| 8   | **Funciones `SECURITY INVOKER` que `anon` todavía ejecuta por el `EXECUTE` de PUBLIC.** Medido en la base local el 2026-10-03: 15 funciones de `public` (11 propias —`create_chat_conversation`, `create_chat_event`, `create_chat_task`, `chat_unread_total`, `mark_visited`, `web_slugify`, `web_new_ref_code`, `web_unique_slug`, `catalog_body_style_label`, `catalog_drivetrain_label`, `transmission_type_label`—, y 4 de la extensión `unaccent`) y 5 triggers invoker. Corren con los permisos de `anon`, que no tiene grants de tabla: lo que puedan tocar lo frena el ACL; quedan en la auditoría de producción (urgencias 4 y 5). Antes de revocar hay que comprobar cuáles llama el sitio público con la anon key (`web_*`) o el login.                   | [entrada](DECISIONES.md#2026-10-02--anon-cerrado-segunda-parte-36-funciones-security-definer-de-public-seguían-ejecutables-por-public)                                                                                                                                                                                                                                                    | M (un `REVOKE` estático por función, la sonda `anon_rpc` de `rbac-smoke` y bajar las urgencias 4 y 5 de la auditoría a cero)   |
| 9   | **Limpieza de objetos huérfanos de Storage** de `vehicle-files`: los documentos de logística (`vehicle_documents` se borra suave y no toca Storage) y ahora los de repuestos (`parts/…`); tampoco hay «reemplazar» un documento. Es el equivalente de `avatar-gc` que no existe.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | [entrada](DECISIONES.md#2026-10-02--b6-de-repuestos-y-flujos-los-documentos-de-un-repuesto-part_item_documents-las-políticas-de-storageobjects-por-prefijo-el-refcount-y-la-cuenta-real-de-documentos)                                                                                                                                                                                    | L (una función de barrido con gracia, como `avatar-gc`, sobre `storage_object_refcount`)                                       |
| 10  | **«¿Por qué no me propone éste?»** en el borrado por lotes: un vehículo excluido de los candidatos por repuestos en curso no se explica en la pantalla (sólo el texto de los márgenes lo menciona).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [entrada](DECISIONES.md#2026-10-03--b11-de-repuestos-y-flujos-el-aviso-repuestos-en-curso-en-la-papelera-_trash_preview-trash_vehicles-y-un-golden-de-lo-que-no-cambió)                                                                                                                                                                                                                   | M (tocar `trash_bulk_candidates`)                                                                                              |
| 11  | **El bloqueo de rol del asesor en la vista previa de la papelera no cubre lo que se decide mirando tablas**: que el vehículo sea suyo (`created_by`) y que no tenga cotizaciones de otro asesor lo sigue rechazando `trash_vehicles` al confirmar, con un toast.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | [entrada](DECISIONES.md#2026-10-03--cierre-de-repuestos-la-bodega-de-origen-de-la-cotización-el-bloqueo-de-rol-en-la-vista-previa-de-la-papelera-y-el-desborde-de-la-ficha-de-usa)                                                                                                                                                                                                        | M (leerlo desde el envoltorio lo vuelve un lector de vehículos y cotizaciones: clasificarlo en `trash-readers`)                |
| 12  | **`change_vehicle_state` no bloquea la fila** (repuestos nace con `FOR UPDATE` y `p_expected_state_id`; vehículos queda como está): la función lee el vehículo sin `FOR UPDATE` (comprobado en `20261002110000`), así que dos cambios simultáneos parten del mismo estado de origen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `docs/repuestos-y-flujos.md` §13 · `src/features/logistica/README.md` (pendientes)                                                                                                                                                                                                                                                                                                        | M                                                                                                                              |
| 13  | **La búsqueda de la hoja de pedidos no cubre la etiqueta del vehículo ni el cliente** (PostgREST no permite un `.or()` que mezcle columnas del proyecto y del repuesto): para eso están los filtros de cliente y VIN.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | [entrada](DECISIONES.md#2026-10-02--b4a-de-repuestos-y-flujos-la-hoja-de-pedidos-el-alta-de-proyecto-el-lead-que-sólo-se-vincula-si-se-ve-y-los-conteos-por-fase)                                                                                                                                                                                                                         | M (una vista o RPC con el join hecho)                                                                                          |
| 14  | **La lista de documentos de un proyecto se lee hasta el tope de la API** (1000 archivos), sin paginar ni realtime: se relee con `router.refresh()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [entrada](DECISIONES.md#2026-10-02--b6-de-repuestos-y-flujos-los-documentos-de-un-repuesto-part_item_documents-las-políticas-de-storageobjects-por-prefijo-el-refcount-y-la-cuenta-real-de-documentos)                                                                                                                                                                                    | M                                                                                                                              |
| 15  | **`networkidle` que quedan en los e2e** (`flujos-requisitos` 4, `flujos-roles-ui` 2): los de repuestos se cambiaron por un estado observable; éstos se dejaron.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | [entrada](DECISIONES.md#2026-10-03--e2e-abrir-y-cerrar-el-drawer-de-un-repuesto-se-espera-por-un-estado-observable-no-por-networkidle)                                                                                                                                                                                                                                                    | S (~1–2 h)                                                                                                                     |
| 16  | **Los triggers `stamp_*` anulan el `ON DELETE SET NULL` de `created_by`.** `stamp_part_cost_row` (compras y pagos) y `stamp_part_quote_config_row` (tramos, cajas por tipo, tamaños, cotizaciones y sus líneas) hacen `new.created_by := old.created_by` en todo `UPDATE`, y la acción `SET NULL` de la FK es un `UPDATE` interno. **Comprobado en la base local, con `ROLLBACK`, sobre un tramo de logística:** borrar el usuario que lo cargó **falla** con «violates foreign key constraint `part_logistics_brackets_created_by_fkey`». Las otras seis tablas comparten los dos triggers y no se probaron una por una. Nada de `origin/main` ni de `HEAD` borra perfiles, así que es latente: aparece el día que se pueda borrar un usuario (hoy sólo se bloquea). | [B7](DECISIONES.md#2026-10-03--b7-de-repuestos-y-flujos-compras-pagos-del-cliente-y-el-margen-por-moneda-part_purchases-part_project_payments-partscost-y-el-dato-projectclient_paid) · [B9](DECISIONES.md#2026-10-03--b9-de-repuestos-y-flujos-la-configuración-del-cotizador-part_quote_settings-part_logistics_brackets-part_type_box_rates-y-partsquote_configwrite)                  | S (~2 h: en las dos funciones, restaurar `created_by` sólo si el valor nuevo no es `NULL`; más una sonda que borre un usuario) |
| 17  | **Dos migraciones con varios `BEGIN … COMMIT` en el mismo archivo** (`20261001150000`: 2 bloques; `20261001160000`: 3). Si falla un bloque tardío los anteriores quedan confirmados y el archivo no se puede volver a correr (`ADD COLUMN` y `CREATE TRIGGER` sin `IF NOT EXISTS`/`OR REPLACE`). Ninguna otra migración nueva tiene más de un bloque. Es un riesgo de la aplicación a mano ([despliegue-repuestos.md](despliegue-repuestos.md), §4 y §7), no de una base ya desplegada: **mientras no estén aplicadas en producción se podrían unir en un solo bloque**.                                                                                                                                                                                              | [A5a](DECISIONES.md#2026-10-01--a5a-de-repuestos-y-flujos-vehicle_state_requirements-admite-requisitos-de-dato) · [A5b](DECISIONES.md#2026-10-01--a5b-de-repuestos-y-flujos-change_vehicle_state-evalúa-cantidad-formato-y-dato)                                                                                                                                                          | S (~1–2 h, más un `db reset` limpio y las redes)                                                                               |

### Decisiones abiertas del dueño (`docs/repuestos-y-flujos.md` §14)

No bloquean nada ni piden código hasta que se contesten:

- **#5 · `vehicles.port_id` en producción.** Ninguna pantalla lo escribe hoy. Si en producción tiene datos, ¿es puerto de origen o de
  destino?, ¿el filtro «Puerto» de `/vehiculos` pasa a usar el destino de `vehicle_transport`? _Costo si se decide cambiarlo:_ S–M.
- **#7 · «Vencimiento AP».** ¿Qué es y tiene que avisar antes de vencer? La columna existe igual. _Costo si avisa:_ M (una alerta, como
  las de la agenda).

### Fuera de alcance declarado (`docs/repuestos-y-flujos.md` §13)

Dichos como «no se hace sin que alguien lo pida»: alertas por demora en las fases de repuestos (`stale_after_days`; L), aviso al equipo
de repuestos cuando llega el vehículo (extender `notify_vehicle_state_change`; M), abrir `(logistica)` a roles aditivos (L), el resto
de la Fase 6 del RBAC (rellenar roles de sistema y dejar de leer el enum; varios días, ver [la sección de RBAC](#rbac--fases-47-diferidas-docsrbacreadmemd-srcfeaturesauthreadmemd165-170)),
y una vista consolidada de márgenes de repuestos (L).

## `configuracion/flujos` — ~90 conteos HEAD por render (deuda de rendimiento, 2026-10-02)

Renderizar `/configuracion/flujos` dispara, del servidor a PostgREST, **87
`HEAD` + 19 `GET` + 4 `POST` (RPC)** — medido contando en el log de Kong las
peticiones de `node` a `/rest/v1/` tras cargar la ruta como dueño en el stack
local (tres corridas seguidas, el mismo número cada vez; ~1,7 s de render con
el servidor ya caliente). Los HEAD son los `count: 'exact', head: true` de
`countVehiclesByState` y sus gemelas en `queries/flujos.ts`: uno **por fase**,
en paralelo, y la ruta carga el catálogo entero.

No es un fallo: cada HEAD no baja ni una fila y el costo no crece con el
inventario, sino con el número de fases. Pero es una ráfaga de ~90 peticiones
para pintar una pantalla de configuración, y cada una es una oportunidad de
502 (ver la nota de abajo).

**Opción pendiente («4» del diagnóstico):** empujar los conteos a SQL, una sola
consulta agregada (`GROUP BY current_state_id`, o una vista/RPC `STABLE` que
devuelva una fila por fase) en vez de N HEAD. Es agregación: aplica la
excepción de `CLAUDE.md` («una vista pre-agregada se consulta entera»).

**No implementada** a propósito: se anota para decidir cuándo.

**Relacionado:** esos HEAD hacen `count ?? 0`, así que un 502 en uno de ellos
se pinta como «0 vehículos» sin registro — el mismo patrón que se cerró en
`getEffectivePermissions()`/`getRoleContext()` (`lib/supabase/read-retry.ts`).
Al pasar a una sola consulta, que lea con `readWithRetry` y no con `?? 0`.

## `logistica` — 4 "pendientes conocidos" de la propia README (líneas 1069–1104)

El rediseño cerró F0–F13; estos son los límites que ese cierre aceptó a
propósito, no deuda oculta:

- **Índice de `document_type_id` (F11)**: `/logistica/archivos/tipo/[id]` es
  un scan filtrado sobre `vehicle_documents` (no hay índice standalone por
  tipo). Candidato a índice si esa hoja se pone lenta.
- ~~**8 de 12 fases logísticas sin documento esperado (F3/F4)**~~ **✅ RESUELTO
  en G3 (2026-09-07), y el número estaba mal**: eran **5**, no 8 — el conteo
  daba por cubiertas solo las 4 fases que tocó F3 y no sumaba las 3 que ya
  cubrían los 6 requisitos bloqueantes previos. La migración `20260907160000`
  sembró las 5
  que faltaban, todas `is_blocking = false`. **Cobertura: 12/12.**
- **Borrado seguro de documento común de embarque/DUI**
  (`src/features/logistica/README.md:1130`): pendiente de **decisión**, no de
  implementación — las tres opciones ya están descritas en la sección
  "Documento común".
- **Bug menor de contraste**: `customs-card.tsx`'s `AFORO_STYLE` pinta texto
  con el hue base del tema en vez del token `-ink` correspondiente — viola la
  regla de `CLAUDE.md` sobre color de texto. `shipment-card.tsx` no tiene este
  problema. ⚠ Desde G11 ese archivo **no se renderiza en ningún lado**
  (`CustomsCard` murió con G8 y `TaxDueBadge` con el drawer operativo); se
  conserva a pedido. El reemplazo vivo es `lib/tax-payment.ts`, sin el bug y
  además consciente del pago.

Además, fuera de esa lista: **el reporte consolidado de márgenes entre
vehículos** es "la única fase que queda sin construir" del alcance de
`logistica` (`src/features/logistica/README.md:18`).

## `logistica`/fechas — seguimiento tras el fix de `shipments` timestamptz (2026-09-09)

El fix de `shipments.departure_at`/`eta`/`arrived_at` (ver
`docs/DECISIONES.md#2026-09-09` — la entrada de "se anclan a medianoche de
Bolivia") resolvió el hallazgo de mayor consecuencia de
`docs/fechas-inventario.md` (§4, §6 paso 6). Quedan deliberadamente afuera de
ese fix, solo anotados acá:

- Los 4 hallazgos colaterales de `docs/fechas-inventario.md` §3.1:
  `vehicles-list.ts:182` ordena `auction_date` sin el `COALESCE` que sí usa
  `quote_picker_vehicles.auction_sort_at` (bug de orden real en el filtro
  "próxima" de subastas); `notify_customs_tax_due()` calcula "hoy" con
  `current_date` del servidor en vez de recibir `p_today`, a diferencia de
  sus funciones hermanas; `agenda/components/agenda-parts/{task,event}-form-fields.tsx`
  reimplementan localmente `parseLocalInput`/`toLocalInputValue` en vez de
  importarlas de `lib/dates.ts`; `src/lib/filter-params.ts` define su propia
  `parseDateOnly` privada, casi idéntica a la exportada en `lib/dates.ts`.
- El resto del roadmap `<input type="date">` → `DateTimePicker` del mismo
  doc (§6, pasos 1–5, menor a mayor riesgo): `add-payment.tsx` → `payment_date`;
  `invoice-tab.tsx` → `invoice_date`; `expense-form-modal.tsx` +
  `allocate-expense-modal.tsx` + `prorate-freight-modal.tsx` → `expense_date`;
  `customs-form-modal.tsx` → `accepted_at`/`tax_due_date`;
  `comprobantes-tab.tsx` → `issued_at` (reemplaza además su default roto,
  `new Date().toISOString().slice(0,10)` en vez de `boliviaToday()`).
- Nuevo, no listado en `fechas-inventario.md`: `notify_shipment_eta_due()`
  (cron, `supabase/migrations/20260907123007_remote_schema.sql:3888-3961`)
  tiene el mismo antipatrón que el hallazgo colateral de
  `notify_customs_tax_due()` — usa `eta::date`/`current_date` del servidor en
  vez de recibir `p_today` como sí hace `logistics_inbox_facts()`. El fix de
  `shipments` no le cambia el comportamiento (Bolivia es UTC-4 fijo, así que
  hoy coincide con el día UTC correcto por la misma razón que el bug no se
  notaba), pero queda inconsistente con sus funciones hermanas.

## RBAC — Fases 4–7 diferidas (`docs/rbac/README.md`, `src/features/auth/README.md:165-170`)

Fases 0–3 + RPC de otorgamiento están hechas. Diferidas hasta que aparezca
caso de negocio: llevar las claves de permiso de **configuración, vehículos,
cotizaciones y leads** a `getEffectivePermissions()`. Mientras tanto ~20
páginas siguen comparando `role` de la perspectiva directamente, y
`getPerspective()` conserva su clampeo por eso mismo.

## `rbac-smoke --check` estaba en rojo por algo ajeno a permisos · **cerrado 2026-10-01**

Encontrado haciendo A1 de `repuestos-y-flujos.md`, causa confirmada y
corregida el mismo día (ver `docs/DECISIONES.md`, "`quotes_reject_trashed_anchor()`
rechazaba un `UPDATE` que no cambiaba el ancla"). No era deriva de permisos:
`trg_quotes_reject_trashed_anchor` (`20260918140000`, etapa 5 de la papelera)
dispara por la sola presencia de `vehicle_id`/`catalog_vehicle_id`/
`office_vehicle_id` en el `SET` de un `UPDATE`, sin mirar si el valor cambió
— y la sonda genérica de `rbac-smoke.sql` elige justo `vehicle_id` como
columna de prueba para `quotes`, contra dos filas del seed cuyo vehículo ya
estaba en la papelera. Lo mismo exponía a `updateQuote()` en producto: editar
cualquier campo de una cotización viva anclada a un vehículo trashed fallaba
con el mismo `P0001` crudo. Fix en
`20261001110000_quotes_reject_trashed_anchor_noop_update.sql`: la función
sólo rechaza cuando el ancla cambia de verdad (`NEW.* IS DISTINCT FROM
OLD.*`), preservando el bloqueo real de "crear o re-anclar" a un vehículo en
la papelera. `rbac-smoke --check` quedó limpio sin tocar `docs/rbac/baseline.csv`.

## `dashboard` — intentos de duplicado de lead (`src/features/dashboard/README.md:384-402`)

Sección propia "Pendiente" en el README: el inicio de admin no muestra
intentos de registrar un lead duplicado. Falta en la base, no en la UI —
tres piezas concretas, cualquiera destraba el resto:

- Un `notification_type` dedicado (`notify_duplicate_lead_attempt()` hoy usa
  `type = 'general'`, discriminado solo por título literal).
- Una política SELECT para admin/owner sobre `notifications` (hoy solo
  `recipient_id = auth.uid()`).
- Histórico de intentos (`check_lead_phone()` no persiste nada hoy).

## `share` — guardar plantillas en BD · **cerrado**

**Cerrado (2026-09-04)**: existe la tabla `share_templates` con sus 4
policies, `share/editor/queries/templates.ts` +
`share/editor/actions/template-actions.ts`
(`createTemplate`/`renameTemplate`/`deleteTemplate`) y la pestaña
«Plantillas» del editor (`templates-panel.tsx`, con miniatura real). El
Copiar/Pegar JSON del panel Diseño sigue vivo, pero ya no es el único
camino.

## `agenda` — `updateEventRecipients` sin punto de UI · **cerrado**

**Cerrado (2026-09-02, commit `d2b2947`)**: el rediseño del drawer
(`event-quick-drawer/event-drawer-form.tsx`) agregó el checklist de
destinatarios a `EventFormFields`, reusado tanto en el alta como en la
edición — `updateEvent` llama a `updateEventRecipients` al guardar. Ya no
es un gap.

## `cotizaciones` (office) — copy provisional (`src/features/cotizaciones/office/lib/build-quote-office-export-data.ts:24`)

Bloque `COPY` marcado explícitamente `// ── COPY PROVISIONAL — pendiente de
texto definitivo`: los cinco textos fijos que ve el cliente en la
exportación de una venta de Oficina están centralizados a propósito para que
reemplazarlos sea tocar solo ese bloque.

## `cotizaciones` — pendientes que siguen a «China y Oficina tan completas como USA» (2026-10-30)

Ese cambio dejó `/cotizaciones` con foto de portada en la card y el drawer, y fotos
y ficha del vehículo de catálogo en Compartir (`src/features/cotizaciones/README.md`,
«El vehículo de una cotización China u Oficina»). Quedan dos cosas a propósito
afuera:

1. ~~**La pestaña Cotizaciones de `/vehiculos/china/[id]` y `/vehiculos/oficina/[id]`
   igual a la de USA.**~~ · **hecho 2026-10-30.** Las dos montan ahora el
   `CotizacionesTab` de USA (`vehiculos/components/vehicle-detail-sections/`),
   generalizado por columna (`QuoteLink`: `vehicle_id` / `catalog_vehicle_id` /
   `office_vehicle_id`) y compuesto desde las páginas; el `CatalogLinkQuotesTab` y su
   `catalog-link-quotes.client.ts` se borraron. China/Oficina leen con
   `QUOTE_DETAIL_SELECT` + `onlyCoverPhoto`; los índices sobre `catalog_vehicle_id` y
   `office_vehicle_id` ya existían. Detalle en `vehiculos/README.md` y
   `catalogo/README.md`; verificado en `e2e/vehiculo-cotizaciones-tab.spec.ts`.
2. **La cotización «Compra directa USA» sin vehículo** · **Parte A hecha
   2026-10-30 · Parte B hecha 2026-10-30**. Es un origen propio,
   `import_source = 'dealer'` (decisión y cálculo en [DECISIONES.md](DECISIONES.md),
   2026-10-30, dos entradas, y en el README de cotizaciones, «Compra directa USA»):
   migraciones `20261030120000` (el origen, su fórmula y su presentación) y
   `20261030130000` (su plantilla de tarjeta), motor con los dorados del Excel,
   cotizador, listado, drawer, mini-desglose, tarjeta, Compartir, tasación,
   Editar, «Cotizar de nuevo» y su fórmula en `/configuracion/cotizacion`;
   verificado en `e2e/cotizacion-compra-directa.spec.ts`. Las dos migraciones van
   **antes** que el código, en ese orden
   ([despliegue-repuestos.md](despliegue-repuestos.md), caja de la cabecera).

   Quedan dos cosas a propósito afuera de la B:

   1. **Grilla**: la vista «como la ve el cliente» (`FormulaClientPreview`) para
      dealer. Hoy no se monta para este origen.
   2. **El «Cotizar de nuevo» de la pestaña Cotizaciones del drawer de un lead**
      (`leads/components/lead-quick-drawer/cotizaciones-tab.tsx`) abre el cotizador
      de dealer sólo con el título y el cliente, sin los montos. Es lo que hace ese
      botón con China y Oficina (no tiene los montos a mano: lee un historial
      resumido); si se quiere con montos, hay que pedir la cotización completa.

   Del lado de producto, sin decidir: si conviene un atajo «crear el vehículo USA
   desde esta compra directa» cuando se compra; si el título que escribe el asesor
   debe salir en la tarjeta (hoy sólo sale el título del contenedor, como el
   Excel).

   Crear la de 20 Tn y la de 40 Tn a la vez es un plan propio:
   [dealer-pareja.md](dealer-pareja.md), sección de arriba.

**`verify:formulas` falla sobre el seed de producción, y no es de esto (anotado
2026-10-30).** `pnpm verify:formulas` contra la base reseteada con el seed normal
da rojo en USA y China por `quote_gasoline_dp_factor`: la v2 publicada de cada
fórmula trae **1** y `app_settings` trae **0,8** (de antes de que existiera la
Compra directa USA). La sección de dealer pasa. Sobre `pnpm verify:demo` (que
carga el seed viejo) los siete `verify:*` dan verde, así que el desvío es del
seed de producción: o `app_settings.quote_gasoline_dp_factor` o la fórmula
publicada tiene que moverse para que coincidan —y es una decisión de negocio,
porque cambia qué factor usa el cotizador USA/China hoy—. Mientras tanto,
`verify:formulas` sólo es una señal confiable dentro de `verify:demo`.
**Costo** S (una vez decidido qué valor manda).

**Bug existente, sin arreglar: `?vcot=` en una página que no es la 1.** El
`CotizacionesTab` (USA, China y Oficina) busca la cotización seleccionada
(`?vcot=<id>`) sólo entre los ítems de la página cargada, y la página es estado
local (arranca en 1). Con el detalle abierto de una cotización que está en la página
2, recargar vuelve a la página 1, no la encuentra y la pestaña muestra la lista
con `vcot` todavía en la URL. Arreglo posible: pedir esa cotización por id
(`fetchQuoteDetailById`) en vez de buscarla en la página, o guardar la página en la
URL. Anotado el 2026-10-30; el spec `vehiculo-cotizaciones-tab` lo esquiva abriendo el
detalle sin recargar.

Además, `use-share-text` del editor (`/compartir/[id]`) arma su texto con `vehicle`
solo: el texto de una cotización China u Oficina sale sin ficha ahí (en el modal
sí). `QuoteForShare` ya trae el vehículo de catálogo completo, falta pasarle un
`linkedVehicle`.

## Mantenimiento pendiente ya señalado en `CLAUDE.md`

`vehicle_documents` se borra **suave** y a propósito no toca Storage (un
objeto de archivo puede estar referenciado por N filas). Limpiar los
objetos huérfanos que deja ese borrado suave sigue siendo, según el propio
`CLAUDE.md` (sección "Imágenes subidas por el usuario"), una tarea de
mantenimiento pendiente — no tiene todavía el equivalente a
`avatar-gc` que sí existe para avatares.

## `pg_default_acl` sigue dejando `EXECUTE` a `anon` en los RPC nuevos, pese al `REVOKE ALL FROM PUBLIC` · **cerrado en lo que importa, 2026-10-02**

**Estado.** Lo que este hallazgo pedía —que un RPC nuevo no nazca abierto a `anon`— lo cierran dos redes: `test/sql-parity/anon-grants.test.ts` exige un `REVOKE ALL … FROM anon` estático y con firma completa en cada tabla y función nueva, y `pnpm verify:leaks` F10 mira el catálogo; la migración `20261002170000` cerró las 36 funciones `SECURITY DEFINER` que ya lo tenían abierto (ver [la entrada de DECISIONES](DECISIONES.md#2026-10-02--anon-cerrado-segunda-parte-36-funciones-security-definer-de-public-seguían-ejecutables-por-public)). **Queda** lo de la fila 8 de la deuda de arriba (funciones `SECURITY INVOKER` y triggers). El texto que sigue es el hallazgo original.

Encontrado escribiendo `convert_quote_to_sale`
(`supabase/migrations/20260829010000_convert_quote_to_sale.sql`). El patrón
del repo (`REVOKE ALL … FROM PUBLIC` + `GRANT … TO authenticated,
service_role`, sin mencionar `anon`) parte de que revocar de `PUBLIC` deja a
`anon` sin `EXECUTE`. No es así: un default-ACL (`pg_default_acl`) que ya
apunta a `anon` directamente —no vía `PUBLIC`— sigue entregándole `EXECUTE`
a toda función nueva del schema `public` en el momento de crearla, y ese
`REVOKE ALL FROM PUBLIC` no lo toca porque nunca pasó por `PUBLIC`. No es una
brecha real hoy: `assert_authenticated()` corta primero en toda función que
lo llama, así que `anon` sigue sin poder hacer nada. Se verificó el mismo
default-ACL en `set_quote_status`, `delete_quote` y
`delete_vehicle_document` — no es un caso aislado de esta función. Cerrarlo
de verdad no es una corrección por función: es un `REVOKE … FROM anon` a
nivel de `ALTER DEFAULT PRIVILEGES`, repo-wide.

## `configuracion` — `quote_exchange_mode = 'unified'` pasa la validación y muere en el CHECK — **cerrado**

**Cerrado en `supabase/migrations/20260905010000_quote_exchange_mode_unified_check.sql`**:
se agregó `'unified'` a `app_settings_exchange_mode_chk` y a
`quotes_exchange_mode_chk`. La decisión de producto que este hallazgo dejaba
abierta (¿el modo unified existe de verdad o es vestigial?) quedó resuelta:
**existe de verdad como 4º modo de display** ("un solo dólar, el paralelo",
elegible por cotización en USA/Oficina; en China es uno de sus dos únicos
modos válidos —`EXCHANGE_MODES_BY_SOURCE.china`, ver DECISIONES.md
2026-09-09— desde que el default dejó de ser un ajuste global compartido),
implementado de punta a punta en el cotizador. Lo vestigial es otra cosa —
tres columnas de una _futura_ tasa unificada separada
(`app_settings.quote_unified_dollar`, `quotes.unified_dollar`,
`quotes.computed_total_unified`), que el modo `unified` actual NO usa
(reutiliza `blue_dollar`/`computed_total_usd_blue`). Quedaron comentadas como
tales en la misma migración, sin dropear.

Contexto original del hallazgo, para referencia: `EXCHANGE_MODE_VALUES`
(`src/features/configuracion/lib/quote-settings.ts:54-59`) y el chequeo
interno de `update_quote_constants`
(`supabase/migrations/20260824040742_remote_schema.sql:4729-4732`) ya
aceptaban los cuatro valores `official | blue | unified | both`, pero el CHECK
de la tabla (línea 4841 del mismo archivo) no — guardar `unified` pasaba la
validación de TypeScript y la del RPC, y moría en el CHECK con un error de
Postgres crudo.

## `configuracion` — `PortsMap` quedó sin ningún punto de entrada en la UI · **cerrado 2026-09-09**

Encontrado auditando el rediseño del hub de `/configuracion` (commits
`986afb5`→`8a812a2`, 2026-09-02). `configuracion/components/ports-map.tsx`
(`PortsMap`) **no tiene ningún importador en todo `src/`** (verificado con
grep): no hay ruta `/configuracion/puertos`, ninguna tarjeta de `ConfigHub`
lo enlaza, y `src/lib/layout/nav.ts` no tiene ninguna entrada hacia él. El
propio README de `configuracion` lo describe en "Puntos de extensión" como
"sin ruta ni tarjeta propia todavía... sin implementación decidida", que
lee como una decisión diferida — pero no aclara que el componente quedó sin
ningún punto de entrada real hoy. No se puede determinar del diff si
perder el acceso fue deliberado (se dejó el componente vivo a propósito
para una tarjeta futura) o un efecto colateral del reemplazo de
`ConfiguracionPanel` por `ConfigHub` que nadie notó.

**Resuelto**: se dio de alta `/configuracion/puertos`
(`src/app/(dashboard)/configuracion/puertos/page.tsx`) con
`requireRole('admin','owner')`, `getPortsData()` nueva en
`queries/ports.ts`, y una tarjeta "Puertos" en el hub con conteo real. Dos
problemas que el componente no resolvía solo, arreglados de paso: `PortsMap`
ahora se monta siempre vía `components/ports-map-loader.tsx`
(`dynamic(..., { ssr: false })`, MapLibre toca `window` al importarse — sin
esto Next 16 rompía en el render de servidor) y `deletePort` cuenta
`shipments`/`vehicles` que referencian el puerto antes de borrar (las tres FK
son `ON DELETE SET NULL`, así que un borrado directo dejaba embarques
huérfanos en silencio); con referencias, el modal ofrece deshabilitar en su
lugar o forzar el borrado tras un checkbox explícito — nunca un solo clic.
Detalle completo en el README de `configuracion` (sección "Flujo de datos" y
"Puntos de extensión").

## `configuracion` — guías: CRUD de categorías y `web-publica.md` · **cerrado 2026-09-15**

`docs/DECISIONES.md` (2026-09-15, "Cuerpo de las guías: HTML sanitizado en
origen...") decidió el esquema completo. Lo que se implementó en tres
pasadas —la migración (`body_html`/`web_article_categories`) primero, el
editor visual después, las imágenes intercaladas el mismo día—:
`article-form-modal.tsx` se retiró; alta y edición viven en
`/configuracion/sitio-web/guias/nueva` y `.../[id]/editar`, cada una con
`components/guias/article-body-editor.tsx` (Tiptap: H2/H3, negrita, cita,
listas, tabla, enlaces, imágenes intercaladas — sin cursiva, subrayado,
tachado ni código, a propósito, y sin editor de código ni tabla anidada) y
`lib/web-articles-html.server.ts#sanitizeArticleHtml()` (allowlist propia,
separada de `@/lib/rich-text.server.ts`; devuelve `{ html, text,
imagePaths }` de un solo parseo — `computeReadingMinutes` y el chequeo de
cuerpo vacío (`web-articles-validation.ts`) operan sobre `text`, nunca sobre
HTML crudo; `imagePaths` alimenta el refcount de huérfanos).
Verificado en vivo (Playwright contra la base local, tanto en `pnpm dev`
como contra un build de producción, no solo tests unitarios): el
round-trip guardar→recargar preserva encabezados, negrita, listas, tabla,
enlaces e imágenes con su `alt`, y el sanitizador descarta `class`/`style`/
`colspan`/`rowspan`/el `<div class="tableWrapper">` que agrega Tiptap al
editar. Cambios sin guardar están guardados por un diálogo de confirmación
(`beforeunload` + los botones propios "Volver"/"Cancelar", ya que Next no
expone un bloqueo de router); una URL de edición con id inexistente da 404
real vía `notFound()`.

**Imágenes intercaladas en el cuerpo — cerrado (2026-09-15)**: botón en la
barra del editor, pegado de archivo/captura desde el portapapeles y pegado
de `data:` de Word (se suben, no se embeben); un `<img src>` remoto pegado
desde un documento se descarta con aviso en pantalla. Comparten el bucket
`web-articles` con la portada, comprimidas igual que ella, con commit
diferido (`blob:` local hasta guardar). `cleanupOrphanWebArticleObjects`
(renombrada desde `cleanupOrphanWebArticleCoverObjects`) cuenta referencias
contra `cover_url` **y** `body_html` juntas — el caso que rompía antes de
este cierre (un objeto portada de una guía y a la vez dentro del
`body_html` de otra) tiene test dedicado en
`actions/web-articles-actions.test.ts`. El `src` de un `<img>` se valida
contra el host real de `NEXT_PUBLIC_SUPABASE_URL`, no solo contra el path
del bucket (ese chequeo más débil alcanza para el refcount, que lee datos
propios de la base, pero no para decidir qué `<img>` sobrevive el
sanitizado, que lee HTML ajeno).

**CRUD del catálogo `web_article_categories` — cerrado (2026-09-15)**:
`/configuracion/sitio-web/guias/categorias` (`CategoriesScreen` en
`components/guias/`, sobre `getWebArticleCategoriesData` y las cuatro
actions de `web-article-categories-actions.ts`: crear, editar, jubilar/
reactivar, reordenar). Sin RPC — la compuerta de esta tabla es el rol
(RLS), no una clave de permiso, así que las actions escriben directo contra
la tabla, mismo patrón que `web_faqs`/`web_articles`. El slug se bloquea
apenas alguna guía referencia la categoría (antes de eso se edita libre);
jubilar avisa cuántas guías la usan (total y publicadas) pero no bloquea,
mismo criterio que `document_types`; un nombre duplicado (sin distinguir
mayúsculas) se rechaza en TypeScript, no con un `UNIQUE` nuevo. Detalle
completo y las opciones descartadas en `docs/DECISIONES.md` (2026-09-15,
"Pantalla de administración de `web_article_categories`…").

**`docs/web-publica.md` — cerrado (2026-09-15)**: sección nueva bajo
"Portada de guías…" con la tabla de columnas que cambiaron (`cuerpo` →
`cuerpo_html`, `categoria`/`categoria_etiqueta` nuevas), el punto 9 de "Lo
que hay que construir en el CRM" para la pantalla de categorías, y el punto
8 actualizado (ya no describe la vista previa con `micromark`, que se sacó
el 2026-09-15).

## `configuracion` — selector de «Autor» de una guía, vacío sin explicación · **cerrado 2026-09-15**

El selector de autor de `article-form.tsx` lee perfiles con
`is_public_profile = true` (`getWebArticleFormOptions`), pero esa columna
no tenía ningún punto de la UI para prenderla — solo un `UPDATE` manual
(`docs/web-publica.md`, "Publicar a los asesores"). El selector aparecía
vacío sin decir por qué.

Antes de agregar el toggle había que decidir si "puede firmar una guía" y
"aparece en `web.asesores`" tenían que ser el mismo permiso o dos —
`is_public_profile` es también la condición que exige esa vista. Se decidió
mantener un solo flag (ver `docs/DECISIONES.md`, 2026-09-15, "Firmar una
guía y aparecer como asesor: un solo permiso, no dos", con el porqué y lo
que NO decide para un caso futuro que sí los necesite separados).

Con eso resuelto: toggle en `PersonDrawer` (`/configuracion/equipo` → abrir
persona → «Perfil público del sitio»), sobre
`equipo-actions.ts#setPublicProfile()` (sin RPC, RLS de `profiles` ya
alcanza). El campo del formulario de guías pasó de "Autor" a "Firma
(autor)" con un hint que dice qué hace, y cuando no hay ningún perfil
público todavía, un aviso debajo del `<select>` explica por qué está vacío
y enlaza a Equipo — antes solo se veía "Sin autor" sin ninguna pista.

## `configuracion` — editor de guías a pantalla completa · **cerrado 2026-09-19**

`docs/rediseno/guias-plan.md` completo: sus diez commits (§8, cada uno con
su sha) más una corrección. Alta y edición se mudaron a
`src/app/(editor)/configuracion/sitio-web/guias/` (route group sin sidebar
ni topbar, mismo patrón que `/compartir/[quoteId]`); el listado y
Categorías se quedan en `(dashboard)`. El editor gana pestañas Escribir/
Sitio (el mismo documento de Tiptap con `setEditable(false, false)`, no un
segundo render), un botón primario que sigue `publicationStatus(article)`
en vez de un "Guardar" estático, y el panel de cinco secciones del mockup
(publicación, portada con arrastrar y soltar, dirección, SEO con vista del
resultado de búsqueda, y estado del archivo).

**Corrección tras el cierre**: el botón del alta decía «Publicar» pero
`createWebArticle` no publica nada — guardaba un borrador. Ahora dice
«Guardar borrador»; el hint que tapaba la discrepancia se cae con ella
(detalle en `docs/DECISIONES.md`, 2026-09-19).

**Los siete casos no felices de §6** quedaron cubiertos (sin portada, sin
autores públicos, autor que dejó de serlo, categoría jubilada — en uso y
todas jubiladas en el alta —, cuerpo vacío, fallo de subida de imagen), más
uno encontrado al probarlos: un corte de red exactamente al guardar dejaba
"Guardando…" trabado para siempre porque `createWebArticle`/
`updateWebArticle` no tenían `try/catch`. Mismo detalle en
`docs/DECISIONES.md`, 2026-09-19.

**Quedó anotado, no arreglado**: el `Modal` compartido no mueve el foco al
abrirse ni lo devuelve al cerrarse (a diferencia de `Drawer`, que sí lo
hace) — con un confirm de `useConfirm` abierto, un Enter le llega al botón
que lo disparó, no a un botón del modal. Es un problema de
`src/components/ui/modal.tsx`, no de esta pantalla — lo heredan los 44
consumidores de `useConfirm` y los 86 de `Modal` directo. Sin frente propio
todavía.

## `cotizaciones` — editor de plantillas de la tarjeta a pantalla completa · **cerrado 2026-09-19**

`docs/rediseno/plantillas-tarjeta-plan.md` completo: sus 14 commits (§14,
cada uno con su sha). Manipulación directa sobre la tarjeta —seleccionar,
escribir en el lugar, arrastrar, menú contextual— con un inspector
contextual por tipo de nodo, en `src/app/(editor)/configuracion/cotizacion/
plantillas/`, reemplaza los ocho paneles de formulario que vivían en
`(dashboard)`. El renderer y el esquema no se tocaron ni una línea. Mapa de
archivos y detalle de cada pieza en `src/features/cotizaciones/README.md`
("Editor de plantillas de la tarjeta"); el porqué de cada decisión, en
`docs/DECISIONES.md` (2026-09-19).

En el camino: cuántas cotizaciones protege publicar (dos `count` por
origen), el borrador ya no se pisa en silencio entre dos pestañas
(`draft-digest.ts` + `BroadcastChannel`), teléfono a 390 px con
`structure-outline.tsx` como única navegación por debajo de `lg`, y los
siete casos no felices que quedaban (§10 del plan) verificados a mano en
el navegador — uno de ellos, un bug real de scroll al ver una versión
archivada, encontrado recién ahí.

**Quedaron anotados con dirección, no implementados** (decisiones 11 y 12
del plan; detalle completo en `docs/DECISIONES.md`, 2026-09-19):

- **La v1 real no es la semilla TypeScript.** En diez roles, las semillas
  de `lib/card-templates/seed/*.ts` fijan `wrap: false` que el literal de
  la migración —lo que de verdad sembró las v1— no tiene; el golden fija
  el HTML de la semilla, no el de la v1 real. El comentario falso de
  `supabase/seed/01_base.sql` que lo tapaba ya se corrigió. Dirección: o se
  publica una v2 por origen con esos `wrap`, o se les sacan a las semillas
  TS y se regenera el golden — ninguna de las dos es parte de este cierre.
- **Volver a guardar una cotización re-clava su plantilla a la publicada
  vigente**, a diferencia de la fórmula. Es el diseño de la etapa 5 de
  `docs/plantillas-cotizacion.md`, no un descuido de este frente: se
  mantiene, y el editor ahora lo dice en el modal de publicar con los
  números reales. Si se decide cambiarlo, el frente es las seis actions de
  cotización (usa/china/office, alta y edición).

## Fugas de visibilidad abiertas

Del inventario que se hizo para diseñar el buscador global. **F1, F2, F3 y F5
se cerraron el 2026-08-28** (migraciones `20260828030000`, `20260828040000`,
`20260828050000`, `20260828060000`; el porqué de cada decisión está en
`docs/DECISIONES.md`). Quedan estas tres.

### F4 — `/cotizaciones?q=` filtra por nombre de lead sobre una tabla sin RLS · **baja, frágil**

`getQuotesList` trae hasta `QUOTES_SEARCH_CAP = 500` cotizaciones (`"quotes:
leer"` es `USING (true)`) y filtra en memoria contra `qt.lead?.full_name`
(`src/features/cotizaciones/queries/quotes-list.ts:281`). **La fuga no se
materializa hoy**: el embed es `lead:leads_safe(id, full_name)` y PostgREST sí
le aplica RLS al embebido, así que un lead ajeno llega `null` y no matchea.

Lo frágil es que no se evita por una decisión, se evita porque el embed
casualmente respeta RLS. Una línea que cambie `leads_safe` por otro join, o un
`!inner` mal puesto, la abre sin que nadie lo note. **Falta un test que fije el
comportamiento** — es lo que convierte una coincidencia en una garantía.

### F6 — campos internos protegidos sólo por la capa de consulta · **conocida y aceptada**

`office_vehicles.min_price_usd` y `.note` (el piso de negociación) y
`catalog_vehicles.purchase_price_china` (el costo de compra) viven en tablas
con `SELECT ... USING (true)`: cualquier autenticado los lee llamando a
PostgREST directo.

Ya está documentado y aceptado, con el razonamiento y el lugar donde se
arreglaría, en `src/features/catalogo/queries/office-vehicle-edit.client.ts`:
«ocultamiento en la APP, no un límite de seguridad […] Si algún día hay que
cerrarlo de verdad, el lugar es la RLS —una vista sin esas columnas para quien
no sea admin/owner—, no esta query». No cuenta como hallazgo nuevo; se lista
porque **un buscador es exactamente el tipo de superficie que erosiona esa
suposición**: hoy hay que _saber_ armar el request, y un buscador con
`select('*')` lo mostraría solo.

### `purchase_price_china` no tiene ni el gate de UI que sí tienen `min_price_usd` y `note` — asimetría a decidir

Aparte de F6, y no es una fuga sino una inconsistencia. Los dos campos de
Oficina tienen **dos** defensas de aplicación: la lista `PUBLIC_COLUMNS` de
`src/features/catalogo/queries/office-vehicles.ts` y el tipo
`OfficeVehiclePublic`, que **no compila** si alguien los lee
(`src/features/catalogo/types.ts:40`, `OfficeInternalField`).

El costo de compra en China no tiene ninguna de las dos: se renderiza **sin
ninguna condición de rol** en tres lugares —
`src/features/cotizaciones/china/components/quote/quote-catalog-card.tsx:51`,
`src/features/cotizaciones/china/components/quote/catalog-detail-body.tsx:88`
y `src/features/catalogo/components/china-quick-drawer/resumen-tab.tsx:72`
(este tercero no estaba en el inventario original).

Puede ser deliberado —el asesor necesita el costo para negociar— o puede ser
que nadie lo miró. Es **decisión de producto, no de código**: si es
deliberado, conviene dejarlo escrito al lado de `OfficeInternalField` para que
la próxima lectura no lo tome por olvido; si no lo es, es la más fácil de
cerrar de las seis.

### F7 — el gate de rutas se salta con una cabecera de prefetch · **informativa**

`src/proxy.ts` excluye del `config.matcher` toda petición con
`next-router-prefetch` o `purpose: prefetch`. Está **documentado y
compensado**: `src/app/(editor)/layout.tsx` hace `requireProfile()` por su
cuenta y el comentario lo dice.

Se anota porque el buscador global va a agregar destinos: **cada ruta nueva a
la que se pueda llegar desde el panel necesita su propio `requireProfile()`**,
no confiar en el proxy.

## Tres cosas que aparecieron cerrando F1–F5 y no son parte de esas fugas

- **`AcquireButton` no puede llegar nunca a una adquisición exitosa · cerrado.**
  Se renderizaba sólo si `!lead.phone_visible && !isAdmin`
  (`lead-contact-card.tsx:63`, con `hasAccess = lead.phone_visible || isAdmin`
  en `app/(dashboard)/leads/[id]/page.tsx:134`). Para un asesor, ver un lead
  sin fila activa en `lead_advisors` implica `created_by = auth.uid()` —que es
  justo el caso donde `acquire_inactive_lead()` levanta `'Eres el creador
original de este lead'`—, y para un admin `hasAccess` es siempre `true`. O
  sea: el botón sólo podía dar error, y la capacidad existía únicamente por
  PostgREST. Acá se ofrecían dos salidas: una pantalla de verdad (una lista de
  leads inactivos reclamables, que además le pondría un conjunto enumerable al
  RPC), o sacar el botón.
  **Cerrado (2026-09-09)**: ninguna de las dos — se le dio a la capacidad su
  punto de entrada real, que no necesitaba un conjunto enumerable porque el
  asesor ya tiene el número a mano al escribirlo. `check_lead_phone()` suma un
  booleano `reclaimable` en su rama fuera de alcance y el RPC nuevo
  `claim_lead_by_phone(p_phone)` reclama resolviendo el lead por teléfono del
  lado del servidor (nunca por un id que el cliente pase), delegando en
  `acquire_inactive_lead()` sin reimplementar su regla. El formulario de alta
  (`leads/lib/lead-form/contact-fields.tsx`) ofrece «Reclamar lead» apenas se
  escribe un teléfono ajeno inactivo. `AcquireButton`, su punto de montaje en
  `lead-contact-card.tsx` y la action `acquireInactiveLead` se sacaron: cero
  importadores. Ver `src/features/leads/README.md` ("Adquirir un lead
  dormido") y `docs/DECISIONES.md`, 2026-09-09.
- **Ninguna tabla con `deleted_at` en su policy de `SELECT` se puede borrar
  suave desde `authenticated`.** Postgres combina con `AND` la policy de
  `SELECT` de la tabla con la de `UPDATE` — incluso si esta última ya trae su
  propio `WITH CHECK` sin `deleted_at` — así que la de `SELECT` se sigue
  aplicando a la fila **nueva**: poner `deleted_at = now()` la deja fuera de
  su propia policy y falla con `42501 new row violates row-level security
policy`, para el autor y para un admin por igual (doc oficial de
  `CREATE POLICY`, sección de combinación de policies; verificado contra la
  base local con `ROLLBACK`, sin dejar rastro, contra `vehicle_documents` y
  `vehicle_expenses`). **No era sólo una observación**: `deleteVehicleDocument()`
  y `deleteVehicleExpense()` hacían exactamente ese `.update()` directo, así
  que "Eliminar" sobre un documento o un gasto de vehículo estaba roto para
  cualquier usuario real — con error visible (`toast.error` con el mensaje
  crudo de Postgres), no en silencio. Arreglado en `20260828070000`: ambos
  pasan por RPC `SECURITY DEFINER` nuevas (`delete_vehicle_document`,
  `delete_vehicle_expense`), mismo patrón que `delete_vehicle`/
  `delete_quote_comment`. **`events` se sumó a la lista de tablas cerradas
  (2026-09-02, commit `d2b2947`)**: `deleteEvent()` (`agenda/actions.ts`)
  pasa por la RPC nueva `delete_event` (migración `20260902040000`), mismo
  patrón. Las otras seis tablas con `deleted_at IS NULL` en
  su `SELECT` (`leads`, `follow_ups`, `opportunities`, `vehicle_follow_ups`,
  `vehicle_payments`, `sales`) no tienen hoy ninguna funcionalidad
  de borrado en la UI que las ejerza — quedan con la misma trampa latente,
  documentada acá para quien construya el próximo «eliminar» sobre alguna.
- **`docs/rbac/baseline.csv` se regeneró el 2026-09-18**, con la etapa 3b de
  la papelera, después de estar desactualizado desde el 2026-08-06. El diff
  se leyó por clase y está en el historial de `docs/rbac/README.md`: lo de la
  3b es una fila, y lo demás es deriva vieja con causa identificada.
  **Cerrado el 2026-10-01**: el `FAIL` que no era de permisos (`rbac-smoke.sql`
  transcribía a mano un `ROLE_GATE` que seguía diciendo «`canConfigStates`
  sólo owner», pero `20260912110000` le dio esa clave al admin a propósito) se
  corrigió actualizando la transcripción en las tres secciones que la
  repetían. Detalle completo en `docs/rbac/README.md`, entrada "2026-10-01 ·
  corrección de `scripts/rbac-smoke.sql`". Hoy `bash scripts/rbac-smoke.sh`
  sale con `FAIL=0 · ROLE_GATE MISMATCH=0`.

## Buscador global — lo que la v1 de la capa de datos dejó afuera

La capa de datos se construyó el 2026-08-28
(`20260828080000_search_global.sql` + `src/features/buscador/`). Esto es lo que
quedó pendiente **a propósito**, no por olvido.

- **La UI entera.** El header no está tocado, no hay página de resultados. Lo
  que falta está enumerado en `src/features/buscador/README.md` § Puntos de
  extensión, y lo que no es negociable ahí son tres cosas: la línea «Simulando
  Asesor» **incondicional** (condicionarla a «hubo recorte» la convierte en el
  contador de existencia que el §8.1 prohíbe), el descarte de respuestas viejas
  por id de petición (abortar del lado del cliente no cancela el trabajo del
  servidor, y sin descarte el resultado de «toy» pisa al de «toyota»), y que un
  resultado fuera de alcance **no se renderice tachado ni en gris** — no llega
  al cliente y punto.

- **El límite auditado por sesión**, que el diseño del buscador ya daba por
  opcional. Un contador en memoria por `user_id` que,
  al superar el orden de 60 búsquedas por minuto, **no bloquea sino que registra
  en `audit_logs`** que hubo un barrido — nunca qué se buscó. No entra en la v1
  porque cuesta un valor nuevo del enum `log_action`, y ahí aplica la lección de
  `20260827020000` / `20260827020001`: **`ALTER TYPE … ADD VALUE` va en su propia
  migración**, separada de la que lo consume. Son dos migraciones para una
  mitigación que el propio documento clasifica como «deja rastro», no «frena».

- **Cotizaciones como entidad buscable.** Fuera de la v1, con el razonamiento en
  `docs/DECISIONES.md`. El orden correcto es
  llevar primero a la base el recorte que hoy vive sólo en `getQuotesList`.

- **Los catálogos archivados** (`is_active = false`) no aparecen en el buscador
  para nadie, ni para un admin, aunque `/catalogo` sí se los muestra
  (`includeInactive: canManage`). Es el mínimo común y evita una perilla que un
  llamante por PostgREST pueda dar vuelta. Si se quiere paridad, el cambio es un
  parámetro derivado en el servidor — con el costo de convertir al buscador en
  otra puerta a algo que la UI esconde, que es la forma exacta del problema de
  F6.

- **Los cuatro índices del §9.1 que no se crearon**, con sus números en la
  cabecera de la migración. Los dos de catálogo tienen su `WHERE` ya escrito con
  la expresión concatenada que necesitan, así que crearlos es una migración de
  una línea y ningún cambio de consulta; el cruce medido está en las ~5.000
  filas (hoy hay 12 y 20).

## `vehicles-list.ts` arma un `.or()` de PostgREST con el término del usuario sin neutralizar

Hallazgo colateral del buscador, **no** de esta lista original y no introducido
por él. `src/features/vehiculos/queries/vehicles-list.ts:97-100`:

```ts
const nq = normalizeSearch(q)
query = query.or(`name.ilike.%${nq}%,lot.ilike.%${nq}%`)
```

`normalizeSearch` (`src/lib/utils.ts:22-27`) sólo quita diacríticos y baja a
minúsculas: **no toca `,` `(` `)` `*` `%` `_`**. Una coma en el término cierra
una condición y abre otra, así que el usuario puede alterar el predicado. Los
tres sitios equivalentes de catálogo sí lo hacen (`sanitizeTerm` en
`catalogo/queries/office-vehicles.ts:70`, en
`cotizaciones/china/queries/catalog-vehicles.client.ts:19` y en
`catalogo/queries/office-vehicles.client.ts:46`) — aunque los tres omiten `_`.

**No filtra datos**: `vehicles` es `USING (true)` y el listado ya muestra todo el
inventario no borrado, así que lo peor que se consigue es un filtro distinto del
que se pidió. Por eso queda anotado y no se toca acá: es la lista de vehículos,
no el buscador, y el buscador precisamente **no construye ningún `.or()` con el
término**. Hay tres formas conviviendo para el
mismo problema —escapar (1 sitio), neutralizar (3 sitios), nada (1 sitio)— y
unificarlas es una tarea propia.

## Rescatado de la poda de `ESTADO.md` (2026-09-08)

Hallazgos que vivían enterrados en las celdas de changelog de `ESTADO.md`
rotulados «bug encontrado, no arreglado», «hallazgo, no bug», «anotado sin
arreglar», «límite conocido» o «pendiente». Cada uno se verificó contra
`src/` antes de traerlo acá; los que ya estaban resueltos más abajo en su
propio párrafo no se copiaron.

- ~~**`dashboard` — `views/advisor-view.tsx` no tiene punto de entrada.**~~
  **Cerrado 2026-09-09.** Esta descripción ya estaba desactualizada cuando se
  la trajo de `ESTADO.md`: `dashboard/page.tsx` en ese momento **sí** montaba
  `AdvisorDashboard` para `role === 'advisor'` (no eran "cero importadores").
  El gap real era otro — el asesor no debía tener "Inicio" propio, su punto de
  entrada es `/leads` —, así que se resolvió sacando el item `{ href:
'/dashboard', roles: ['advisor'] }` de `src/lib/layout/nav.ts` y haciendo
  que `dashboard/page.tsx` redirija a `/leads` para cualquier perspectiva que
  no sea admin/owner (vía `getPerspective()`, no rol real). Con eso,
  `views/advisor-view.tsx`, `components/advisor-reminders.tsx` y
  `queries/advisor-reminders.ts` quedaron sin consumidor y se borraron;
  `lib/reminder-bucket.ts` sigue vivo porque lo usa `lib/admin-alert-display.ts`.
- **`agenda` — `"tasks: insertar"` no valida `assignee_id`.** Su `WITH
CHECK` es solo `created_by = auth.uid()` + no bloqueado, así que por
  PostgREST se puede crear una tarea a nombre de cualquiera y filtrarle el
  `title`. `create_chat_task` sí valida contra la membresía, pero un INSERT
  directo no pasa por ahí. No es cerrable sin cambiarle el comportamiento al
  chat: en el momento del INSERT toda tarea es todavía suelta.
- **`agenda` — dos eventos a la misma hora se pisan en la vista Semana.**
  `computeWeekEventLayout` (`src/features/agenda/lib/calendar-grid.ts`) le da
  a cada evento el ancho completo de su día; no hay reparto en columnas.
  Dejado sin resolver a propósito en el rediseño a calendario.
- **`agenda` — el checklist de destinatarios no muestra el rol del asesor.**
  `EventFormFields`
  (`src/features/agenda/components/agenda-parts/event-form-fields.tsx:119`)
  recibe `advisors: { id, full_name }[]`; el prototipo muestra además el rol.
  Es un cambio de query, no de render.
- **`--color-ink-faint` como color de texto no llega al piso de 4,5:1 en modo
  claro.** `#717c93` sobre blanco da 4,19:1 (`src/app/globals.css:84`); en
  oscuro no falla. Hay **823** usos de `text-(--color-ink-faint)` en `src/` —
  es el gris "mudo" por default de toda la UI, `components/ui` incluido.
  Medido y documentado en `docs/DECISIONES.md` (2026-09-05); subir el tono
  del token mueve todas las pantallas de un saque, así que auditarlo es una
  tarea propia.
- **`share` — el header del editor de artes desborda a 390px.** Medido en
  `scrollWidth` 576 vs `clientWidth` 390 con los botones que ya tenía
  (Deshacer/Rehacer/Copiar/Descargar/tema), antes de la serie de rediseño; el
  pill de zoom se ubicó fuera del header justo para no sumarle. Overflow
  preexistente, sin arreglar. _(sin verificar: la medición fue en navegador y
  no se repitió en este pase)_
- **`share` — el chrome del editor cerró sin pase de navegador.** La ronda de
  fidelidad visual (`canvas-overlays.tsx`, ojo/candado en `layers-panel.tsx`,
  grid X/Y/Ancho/Alto del inspector, badge `cardFailed`) quedó verificada solo
  con lint/typecheck/test/build. Falta el pase manual: desktop, 380px, 0
  nodos, muchos nodos, plantilla de otro formato y fallo simulado de tarjeta.
- **`catalogo` — `web.vehiculos_china` y `web.vehiculos_oficina` devuelven
  `combustible` y `condicion` como clave cruda del enum.** En la vista son
  `("c"."fuel_type")::text` y `"c"."condition"`, mientras `transmision` y
  `carroceria` sí pasan por `transmission_type_label`/
  `catalog_body_style_label`. El sitio público recibe `gasoline`/`used` en vez
  de texto en español.
- **Producción — el historial de migraciones del proyecto remoto está
  vacío.** Nada de lo construido desde agosto está aplicado allá, y ese
  historial hay que repararlo antes de cualquier `db push`. _(sin verificar:
  no se puede comprobar el remoto desde este pase)_
- **`contactos` — el conteo «Personas» por categoría está congelado en el
  seed.** `contact_person_categories` tiene filas sembradas y ningún escritor
  en la app: `queries/categorias.ts:28` solo la lee, y el formulario de
  persona no tiene selector de categorías. El número no se va a mover hasta
  que ese selector exista.
- **`chat` — la suscripción realtime solo escucha `chat_messages`.**
  `subscribeToChatMessages`
  (`src/features/chat/queries/chat-realtime.client.ts:43-49`): un grupo nuevo
  sin mensajes no aparece solo en otra pestaña con `/chat` ya abierto, y
  marcar hecha una ficha de evento/tarea no se refleja en otra sesión —
  `events`/`tasks` no están en la publicación de realtime. Cerrarlo pide una
  RPC nueva o sumar esas tablas a la publicación.
- **`chat` — no hay gestión de miembros de un grupo ya creado.** Ninguna UI ni
  action de agregar/quitar miembro (`chat/actions/conversation-actions.ts`
  solo crea y marca leído). «Equipo completo» además toma una foto de la
  nómina al crearse: un alta o baja de personal posterior no la actualiza.
- **`chat` — referenciar un vehículo solo alcanza a `public.vehicles` (USA).**
  `message-timeline/chat-reference-modal.tsx:41`; los catálogos China y
  Oficina quedan afuera, documentado como límite conocido.
- **`chat` — decisión sin tomar: el roster de `ChatCreateModal` muestra a los
  bloqueados como marcables.** Las dos opciones y la consecuencia de cada una
  están escritas en `docs/DECISIONES.md` (2026-09-04, «Pendiente de decidir»);
  mientras nadie decida, el default sigue siendo mostrarlos.
- **`chat` — las dos últimas rondas cerraron sin verificación en navegador.**
  Fichas de evento/tarea operables y «responder a un mensaje»
  (`reply_to_message_id`, `fetchChatMessagesAround`) se verificaron solo con
  lint/typecheck/test/build y los guardrails SQL.
- **`cotizaciones` — reabrir y volver a guardar una cotización vieja con
  cuenta especial le sube el total.** `updateQuote()` siempre recalculó con la
  fórmula vigente, y desde que la cuenta especial entra a la base de la
  comisión por giro (`usa/lib/build-quote-usa.ts#computeQuote`) el total queda
  `special_usa_account * transfer_percent` por encima del que el cliente ya
  recibió. Comportamiento preexistente del flujo de edición, no un efecto de
  ese cambio; las cotizaciones que no se reabren quedan intactas.
- **`perfil` — el README describe un prop que ya no existe.**
  `src/features/perfil/README.md:40` dice que la página pasa
  `profile`/`roles`/`siteUrl` a `ProfileHeader`; desde `096adce` ese
  componente recibe solo `profile`/`roles`.
- **`configuracion` — el warning de hidratación de `/configuracion` quedó
  clasificado «no reproducible», no cerrado.** 20 cargas en un Chromium limpio
  sobre 8 rutas no lo reprodujeron, y el síntoma sí se reproduce inyectando
  los atributos que mete un gestor de contraseñas; para cerrarlo hace falta el
  mensaje literal de la consola donde se vio. No se agregó
  `suppressHydrationWarning` al `<body>` de `app/layout.tsx` a propósito: si
  la causa es la extensión, sería tapar en todas las pantallas un canario que
  hoy no miente. _(sin verificar)_

## `notificaciones` — los dos service workers no coinciden en el destino de `vehicles` · **cerrada (2026-10-05)**

El service worker existe en dos fuentes: `public/sw.js` (desarrollo) y `src/app/api/sw/route.ts` (producción, por el rewrite de
`next.config.ts`). Al hacer clic en el aviso del navegador de un vehículo, el de producción abre `/vehiculos/usa/{id}` (que existe) y
el de desarrollo abre `/vehiculos/{id}`, una ruta que **no existe** (`src/app/(dashboard)/vehiculos/` sólo tiene `usa/[id]`, `china`,
`oficina` y `papelera`): en desarrollo ese clic da 404. La lista de notificaciones (`notificaciones/lib/notification-href.ts`) usa
`/vehiculos/usa/{id}`, como producción.

**Cerrada el 2026-10-05**: `public/sw.js` abre `/vehiculos/usa/{id}` como `route.ts` y `refHref`, y `service-workers.test.ts` fija el caso `vehicles` en las dos fuentes (con el destino de `refHref`). Lo de abajo es el relato de cómo estaba.

**Por qué quedó sin tocar.** Lo vio D1 al agregar el destino de la unidad China (`/china/unidades/[id]`) a las dos fuentes, y D1 prometió
que la alerta de USA no cambia. **Qué falta (S):** alinear la rama `vehicles` de `public/sw.js` con la de `route.ts` y ampliar
`src/app/api/sw/service-workers.test.ts` —que ya ejecuta las dos fuentes con un `self` falso y fija el destino de China, leads y agenda—
con el caso `vehicles`. Mejor aún (M): que las dos salgan de una sola función de destinos en vez de dos copias a mano.

## `e2e` — `networkidle` usado para esperar un refresh después de una acción

`waitForLoadState('networkidle')` aparece 22 veces en 7 specs de `e2e/`. Donde se usa para esperar el `router.refresh()` que dispara una
acción, no espera nada: después de la primera carga el estado ya cuenta como cumplido y vuelve en milisegundos, antes de que el refresh
llegue (fue la causa de `flujos-requisitos`, donde un segundo clic caía sobre la pantalla vieja). **Qué falta (M):** revisar los 22 usos y
cambiar los que siguen a una acción por una espera de lo que debe cambiar (una fila, un texto, la base); los que sólo esperan una carga
inicial pueden quedar. _(sin verificar uso por uso)_

## `vehiculos` — `setVehicleDocumentStatus` no detecta un UPDATE de 0 filas

`vehiculos/queries/vehicle-documents.client.ts` hace el `update` de `status` sin `.select()`: si la política de UPDATE no deja pasar la
fila, o el id ya no existe, PostgREST responde 204 sin error y el hook muestra «Documento aprobado» igual. No se vio ocurrir con los roles
de hoy. **Qué falta (S):** pedir la fila de vuelta y tratar «ninguna» como error, con el mismo criterio de desambiguación que ya
documenta `setVehicleDocumentClientVisible` (el `RETURNING` pasa por la política de SELECT).

## `vehiculos` — «Aprobar» sigue habilitado sobre un documento ya aprobado hasta que llega el refresh

En `useVehicleDocuments`, `handleReview` aplica el PATCH y deja que `router.refresh()` actualice la lista; mientras llega, la fila aprobada
sigue mostrando «Por revisar» y su botón «Aprobar» habilitado (`reviewingId` se limpia al volver el PATCH). Un clic rápido lo aprueba dos
veces: sin daño (el UPDATE es idempotente) salvo un toast doble. **Qué falta (S):** una actualización optimista del estado de la fila, o
mantener deshabilitado el botón hasta que el refresh traiga el estado nuevo.

## Seed de prod (2026-10-07) — tres cabos sueltos que dejó

El seed pasó a reflejar la configuración de producción sin datos operativos
([DECISIONES.md](DECISIONES.md#2026-10-07--el-seed-refleja-la-configuración-de-producción-y-nada-operativo)).
Tres cosas quedaron abiertas:

- **`e2e/repuestos-costos.spec.ts` es intermitente y no se diagnosticó.** Falló una vez en una corrida grupal al adaptar los
  specs de repuestos al seed de prod (`3fb059a9`) y no se reprodujo en tres corridas posteriores; esa vez 124 de 124 quedaron
  en verde. No se subió ningún tiempo de espera ni se lo marcó como _flaky_ (regla de la suite e2e). Para diagnosticarlo:
  correr el spec solo ×20 sobre la app compilada y un `supabase db reset` limpio, y mirar el _trace_ del primer fallo. Hay que
  distinguir dos candidatos: el _stash_ de configuración (`e2e_stash`) que restauran los fixtures, y el
  `revalidatePath` + `router.refresh()` de las compras (el antecedente de `56d231e5` fue una respuesta de action que no llegaba
  a la pantalla en la app compilada). **Costo** M.
- **El generador del seed desde prod no está versionado.** `supabase/seed/01_base.sql`…`03_flujos.sql` se armaron leyendo la base
  alojada (`b_ip`, sólo `SELECT`, más `supabase db dump --linked --data-only` excluyendo las tablas operativas) y se verificaron
  por hash de `id`, pero el procedimiento vivió en la sesión, no en el repo. Hoy «un cambio de configuración en prod se refleja
  volviendo a tomarlo» (`supabase/seed/README.md`) y nadie puede repetirlo igual. Falta un script en `scripts/` que regenere los
  cuatro archivos, aplique las reglas del README (columnas de usuario en `NULL` u `owner@`, sin `lead_tags` ni `share_templates`,
  `help_links` sin el personal) y compruebe los hash. **Costo** M.
- **Las pruebas del portal del cliente de `elimportador-web` (fase 4d) tienen que subir su propio PDF.** Se retiraron
  `pnpm seed:storage` y `supabase/seed/fixtures/titulo-de-propiedad-f150.pdf` porque colgaban de la F-150 demo (`IPV-PRUEB`).
  Los cinco Playwright que pide `../elimportador-web/.claude/rules/portal.md` necesitan que al menos una descarga real llegue
  hasta el archivo: cada prueba crea su vehículo, su documento y su objeto en `vehicle-files`, y limpia al terminar. Es trabajo
  del lado de `elimportador-web`; este repo sólo tiene que dejar de prometerlo (`docs/web-publica.md` ya lo marca como retirado).
  **Costo** S–M.

## `e2e` / auth — el candado de auth de supabase-js: arreglo A aplicado (`93ce351e`); B (supabase-js ≥2.107 + ssr 0.12) pendiente como parte aparte, y ya sin ningún fallo conocido que curar: es higiene de dependencias

**Hecho.** `createBrowserClient` pasa `auth: { lockAcquireTimeout: 5000 }` (`src/lib/supabase/client.ts`): supabase-js
2.106.1 reenviaba `undefined` y pisaba el default de auth-js, así que un candado retenido por otra pestaña dejaba la app
sin cargar para siempre. Ahora se roba a los 5 s. Prueba: `e2e/auth-candado.spec.ts` (`chromium` y `movil`), roja antes
(la lista no aparece en 8 s) y verde después (~5,8 s); unit test en `src/lib/supabase/client.test.ts`.

**Pendiente, aparte:**

- **B (M), higiene de dependencias:** supabase-js ≥2.107 (hoy 2.119) + `@supabase/ssr` 0.12. Desde auth-js 2.107 no hay
  `navigator.locks` por defecto, así que desaparece la clase entera de esperas entre pestañas. **Ya no es la cura de ningún
  fallo conocido:** los dos intermitentes que se le atribuían eran la espera de proxy de Chromium (abajo, arreglada). Costo: 13 minors, el salto de ssr, la suite
  completa y volver a medir P1 y S4. Al hacerlo se quitan la opción y su unit test; el e2e se queda.
- **El intermitente de `catalogo-dealer` «archivar» (`movil`, 5,3 s) y el de `cotizacion-dealer-pareja.spec.ts:915`
  (`chromium`, 2026-11-05) no eran el candado.** Son la misma causa, probada y reproducida en
  [`diagnostico-espera-5s.md`](diagnostico-espera-5s.md):
  - otro stack de Docker de la máquina (`supabase_network_importadora-a`) bajó y subió contenedores;
  - con el proxy de GNOME en «automático», Chromium frena todas las resoluciones de proxy hasta 2 s después del último
    cambio de direcciones IP;
  - una ráfaga de ~3 s más esos 2 s dan los ~5 s.
- En `:915` se frenaron 7 pedidos de dos hosts, y salieron juntos 2 s después del último cambio:
  - los tres a Supabase: `notifications` y `quote_card_template_versions`, creados 23 ms **antes** del clic en «Elegir
    destino», y `transport_routes`;
  - cuatro prefetch RSC al Next.
- Sin aviso de robo en la consola: un robo sí lo deja en la traza (medido).
- Reproducido 20/20 provocando un cambio de red y 0/20 sin provocarlo. El arreglo B no lo resuelve.

No se sube la espera de las pruebas. El último e2e completo es el del arreglo de la espera de proxy (2026-11-05): 542 verdes,
0 fallos, 38 omitidos, 22,7 min. El del bloqueo en el catálogo, que trajo el fallo de `:915`: 541 verdes, 1 fallo, 38
omitidos, 22,5 min.
Detalle, tablas y costos: [`diagnostico-candado-auth.md`](diagnostico-candado-auth.md).

## `e2e` — Chromium frena los pedidos ~2 s tras cada cambio de red del host (proxy automático) · **hecha 2026-11-05 (`951fac33`)**

En esta máquina el proxy del sistema está en «automático» (`gsettings get org.gnome.system.proxy mode` → `'auto'`), y el
Chromium de Playwright lo hereda como `auto_detect`.

- **Qué pasa:** cada vez que Docker baja o sube un contenedor de cualquier stack, cambia una IPv6 de enlace del host. Desde
  ese momento ningún pedido nuevo sale, a ningún host, hasta 2 s después del último cambio (`PAC_FILE_DECIDER_WAIT`). Un
  `expect` de 5 s que espera una lectura en ese momento falla.
- **Cuánto pasa:** en la suite del 2026-11-05 hubo 16 bajas de `veth` en dos ráfagas, y una de las dos hizo fallar un test.
- **Hecho (F1, `951fac33`):** `--proxy-server=direct://` en los `launchOptions.args` de `playwright.config.ts`, con un
  comentario de la causa. Lo heredan `chromium` y `movil`, y `test/playwright-config.test.ts` impide que se pierda.
  - Mismo spec, mismo cambio de red provocado, ×20: **antes 19/20 con espera** (tabla en 2.409 ms de mediana), **después
    0/20** (81 ms).
  - Suite completa sobre la base recién reseteada: 542 verdes, 0 fallos, 38 omitidos, 22,7 min. Ningún test dependía del
    proxy del sistema.
  - `--no-proxy-server` no sirve: el headless shell lo ignora para los contextos que crea Playwright.
  - Alternativas descartadas y detalle en [`diagnostico-espera-5s.md`](diagnostico-espera-5s.md).

## `cotizaciones` (USA y dealer) — una «USA → Chile» reabierta y pasada a otro tipo · **hecha 2026-11-05 (`79b0eb4e`, test en rojo `6f7cf243`, diagnóstico `10133096`)**

**Hecho (`79b0eb4e`).** El dueño respondió las dos preguntas: (1) al pasar una USA → Chile reabierta a otro tipo, los impuestos, el factor
DP y la póliza salen de la fórmula de ESA cotización al editar y de la publicada al recotizar, igual que dealer; (2) el valor tabla que
carga el asesor se guarda también en una USA → Chile, en el snapshot, en USA y dealer. Es el arreglo **(a) + (c)** de abajo, sin
migración. Pasada a Auto, USA da **43.980** (antes 26.204) y dealer **104.036 / 100.336** (antes 111.407 / 107.707); una USA → Chile sin
tocar mantiene **25.504**. Las guardadas antes de la clave reabren con valor tabla 0 y avisan al pasarlas a otro tipo. Detalle en
`docs/DECISIONES.md`, 2026-11-05, «La USA → Chile reabierta». Lo de abajo es el diagnóstico original; **lo que queda abierto** son las
dos entradas siguientes (las USA sin `vehicle_type` y con documentación, y los logs sin investigar), que no se tocaron.

Reportado por el dueño: en el cotizador USA, una «USA → Chile» reabierta muestra valor tabla, DP, GA/IVA/ICE y póliza en 0, y pasada a
«Auto» queda sin impuestos; dealer no lo tendría. **Reproducido** sobre la app compilada con un spec temporal (`chromium`, ya borrado),
con las fórmulas publicadas de la base local (USA v2 y dealer v1: GA 5 %, IVA 14,94 %, ICE 15 %, factor DP 1, póliza 780 en cinco
rubros, documentación 700) y los mismos números en todos los casos: subasta 20.000, transporte 1.500, valor tabla 45.000 (dealer:
precio 65.000, valor tabla 45.000). Las filas se leyeron enteras de `quotes` y se borraron al terminar.

**1. Los 0 al reabrir son correctos como montos.** No es fallo:

| USA → Chile (USA) | Al crearla, antes de guardar  | Fila guardada                     | Reabierta (Editar o «Cotizar de nuevo») |
| ----------------- | ----------------------------- | --------------------------------- | --------------------------------------- |
| Valor tabla       | 45.000 (celda deshabilitada)  | `fob_or_msrp` 0                   | 0                                       |
| Factor DP         | 1                             | snapshot 0                        | 0                                       |
| GA / IVA / ICE    | 5 / 14,94 / 15 %, cada uno $0 | snapshot 0, `computed_tax_*` 0    | 0 %                                     |
| Póliza            | $0                            | `policy_*` 0, `computed_policy` 0 | $0                                      |
| Total USD         | 25.504                        | 25.504                            | 25.504                                  |

25.504 = subasta 20.000 + fee 13 % (2.600) + transferencia 4 % (904) + transporte 1.500 + comisión 500. No lleva documentación,
impuestos ni póliza, como dice la tabla de DECISIONES 2026-11-04 para USA → Chile. Reabrirla no mueve el total. Lo único que cambia es
la pantalla. Al crearla muestra los % de la fórmula: el estado los conserva y `toQuoteInputs` los pone en 0 sólo a la salida
(`src/features/cotizaciones/usa/utils/index.ts:105-128`). Al reabrirla muestra 0, porque el prefill trae los 0 guardados.

**2. El fallo: pasada a otro tipo, hereda los 0.**

- **USA, sin tocar nada:** reabierta y pasada a «Auto Gasolina», vuelve sólo la documentación (700). El factor DP queda en 0, GA, IVA
  e ICE en 0 %, la póliza y el valor tabla en 0, y el total da **26.204**. Cargar a mano el valor tabla 45.000 no cambia nada (sigue
  en 26.204): con factor DP 0 la base es 0 y los % siguen en 0. Una Auto hecha desde cero con los mismos números da **43.980** (GA
  2.353, IVA 7.382, ICE 7.411, póliza 780). Por «Cotizar de nuevo» pasa lo mismo: la URL lleva
  `gasoline_dp_factor=0&ga_percent=0&…&policy_storage=0&vehicle_type=usa_chile`. No hay aviso. La única pista es la etiqueta
  «modificada» de «avanzado».
- **Causa en USA:**
  - `buildUsaPrefillParams` (`src/features/cotizaciones/list/lib/prefill-params.ts:66-87`) copia del snapshot `gasoline_dp_factor`,
    `ga/iva/ice_percent` y `policy_*` sin mirar el tipo, y `fob_or_msrp` sale de la columna (`:34`).
    `buildWizardPrefillFromParams` (`usa/utils/prefill.ts:40-102`) los pasa al estado, y el estado inicial
    `{ ...initState(formula), ...prefill.state }` (`usa/components/quote/index.tsx:197-200`) pisa con ellos los defaults de la
    fórmula. Lo usan Editar (`lib/quote-edit-prefill.ts:35-66`) y «Cotizar de nuevo».
  - `selectVehicleType` (`usa/components/quote/index.tsx:416-441`) sólo repone documentación y export desde la fórmula, y traslada
    el factor DP entre Moto y el resto. Al salir de USA → Chile no repone nada más.
- **Dealer también falla, de otra forma.** Reabierta, muestra valor tabla 0 pero los % de la fórmula y factor DP 1.
  `buildDealerPrefillParams` no emite lo que USA → Chile pone en 0 (`dealer/lib/dealer-prefill.ts:101-112` y `:165-177`), y
  `resolveDealerPairInputs` (`dealer/lib/build-quote-dealer.ts:246`) lo completa con `defaultDealerPairInputs` (`:207`). Pasada a
  Auto sí sale con impuestos, pero **calculados sobre el precio del dealer, no sobre el valor tabla**: **111.407 / 107.707** (20 / 40
  pies), contra **104.036 / 100.336** de una dealer Auto desde cero. Son +7.371 por vehículo. Lo avisa sólo la leyenda «Sin valor
  tabla, la póliza sale del precio del dealer.». Si se vuelve a cargar a mano el valor tabla 45.000, da exactamente 104.036 / 100.336.
- **El valor tabla se pierde al guardar, en los dos cotizadores.** USA → Chile guarda `fob_or_msrp = 0` (USA:
  `usa/utils/index.ts:105`; dealer: `effectiveDealerInputs`). El 45.000 no queda en ninguna columna ni en el snapshot: se buscó en la
  fila entera de las dos. Con valor tabla 0, el motor calcula sobre la subasta en USA (`usa/lib/build-quote-usa.ts:140`) o sobre el
  precio del dealer (`dealer/lib/build-quote-dealer.ts:297`). Por eso copiar a USA lo que hace dealer devuelve los impuestos, pero
  sobre otra base. Con el motor, USA con sólo el arreglo (a) daría **34.766** (GA 1.078, IVA 3.381 e ICE 3.395 sobre 20.000) contra
  43.980. El error va para arriba o para abajo según la subasta o el precio sean mayores o menores que el valor tabla.

**Lo que no falla:**

- **Al revés (Auto → USA → Chile → Auto):** una Auto reabierta (43.980, igual que al crearla) pasa a USA → Chile (25.504) y vuelve a
  Auto (43.980). El estado conserva los valores y sólo la salida va a 0.
- **Moto e Híbrido reabiertas:** mismos campos y mismo total que al crearlas (109.621 y 44.480). Pasadas a Auto, las dos dan 43.980:
  el factor DP se traslada (de 5 a 1) y el export se quita.

**Arreglos posibles.** Ninguno recalcula al reabrir. Mientras la cotización siga en USA → Chile, `toQuoteInputs` y
`effectiveDealerInputs` vuelven a poner los 0, así que el total de una existente no se mueve por abrirla.

- **(a) USA, S:** en `buildUsaPrefillParams`, no emitir con USA → Chile `gasoline_dp_factor`, `ga/iva/ice_percent` ni `policy_*` (lo
  mismo que `ZEROED_BY_USA_CHILE` de dealer, mejor si es una sola lista compartida). Así el estado los toma de `initState`: con la
  fórmula de la propia cotización al editar, y con la publicada al recotizar. Se cubre con un test de ida y vuelta, como
  `dealer-share-prefill.test.ts`. En las existentes: al reabrirlas se ven los % de la fórmula en vez de 0, con el mismo total.
  Pasadas a otro tipo salen con impuestos, pero sobre la subasta (34.766 en el ejemplo) hasta que se cargue el valor tabla.
- **(b) Descartado:** reponer en `selectVehicleType` los defaults al salir de USA → Chile. Pisa lo que el asesor escribió en la
  misma sesión (el caso al revés) y deja los 0 en pantalla al reabrir.
- **(c) USA y dealer, S–M:** guardar el valor tabla de entrada aunque la salida vaya en 0.
  - Dónde: en `constants_snapshot`, por ejemplo `table_value_input`, sin migración, como `vehicle_type`. En dealer el trigger de la
    pareja ya compara el snapshot entero, así que el dato viaja igual en las dos filas.
  - Quién lo escribe y lee: lo escriben `quoteInsertRow` y `dealerQuoteRow`. El prefill lo emite como `fob_or_msrp`/`table_value`
    con USA → Chile, y la celda deshabilitada lo muestra.
  - Se cubre con un test de ida y vuelta en los dos cotizadores.
  - En las existentes: no lo tienen. Pasadas a otro tipo quedan como con (a) sola, con la base en la subasta o el precio del dealer,
    hasta que se cargue el valor tabla a mano. Sólo las guardadas después del arreglo lo recuperan.
  - Va junto con (a), no en su lugar: (c) sola no devuelve los %.
- **Recomendado: (a) + (c),** y en el mismo cambio un aviso cuando una USA → Chile sin valor tabla guardado pasa a otro tipo (las
  existentes).

**Decisiones del dueño** (preguntas cerradas):

1. Al reabrir una USA → Chile y pasarla a otro tipo, ¿de dónde salen los impuestos, el factor DP y la póliza?
   - (1) De la fórmula de esa cotización, igual que dealer. **Recomendado.**
   - (2) De la fórmula publicada hoy.
   - (3) Quedan como hoy, en 0, con un aviso.
2. ¿Se guarda el valor tabla que cargó el asesor en una USA → Chile, para que al pasarla a otro tipo los impuestos salgan sobre él?
   - (1) Sí, en USA y dealer. Las ya guardadas no lo tienen: sacan los impuestos sobre la subasta o el precio del dealer, con un
     aviso, hasta que se cargue a mano. **Recomendado.**
   - (2) No. Al pasar a otro tipo se avisa que hay que cargar el valor tabla.

Ninguna opción cambia el total de una USA → Chile que no se toque.

## `cotizaciones` (USA) — una USA sin `vehicle_type` y con documentación cambia de total con sólo abrirla y guardarla · **diagnosticado 2026-11-05, no arreglado; falta contarlas en producción**

**Mecanismo.** El prefill sólo emite el tipo si el snapshot lo tiene (`list/lib/prefill-params.ts:88-91`). Si no lo tiene, el estado
arranca en `'auto'` (`initState`, `src/features/cotizaciones/usa/utils/index.ts:58`) y `toQuoteInputs` suma la documentación. Pero
`vehicleTypeRules(null)` (`lib/vehicle-type.ts`) dice que una USA sin tipo va **sin** documentación. Entonces, si una fila guardó
`documentation <> 0` con un total que no la sumaba, abrirla y guardarla sin tocar nada sube el total exactamente en esa documentación.

**Comprobado** con una fila armada a mano: una Auto a la que se le quitó el tipo del snapshot y se le guardó el total sin los 700. El
editor la abre como «Auto Gasolina» y muestra **43.980**, contra **43.280** guardados.

**Cuántas son:** en la base local, 0, porque el seed de producción no trae cotizaciones. El tipo se escribe en el snapshot desde el
primer commit del cotizador USA (`66d94e82`, 2026-07-14), así que sólo podría haber de antes o de una carga externa.

**Qué falta:** contarlas en producción, con una consulta de sólo lectura:

```sql
select id, documentation, computed_total_usd, computed_total_usd_blue, created_at
from quotes
where coalesce(import_source, 'usa') = 'usa'
  and not (constants_snapshot ? 'vehicle_type')
  and documentation <> 0
order by created_at;
```

Si da 0, se cierra la entrada. Si da más, el arreglo (S) es que una USA sin tipo abra con un tipo que conserve su total. Por ejemplo,
deducirlo como hace dealer (`deduceDealerVehicleType`), con un test de ida y vuelta: abrir y guardar sin tocar nada no mueve ningún
monto.

## Logs del servidor de la última suite completa (2026-11-05) · **observados, sin investigar**

- «No se pudieron leer las navieras: …»: lo emite `src/features/china/queries/china-units.ts:267`.
- «The destination stream closed early»: lo emite el runtime de React Server Components de Next, no el código del repo.
- El aviso de permisos de China de la misma suite es esperado y no entra acá.

**Qué falta:** ver qué spec y qué pedido los disparan, y si alguno esconde una lectura que falla de verdad.

## ~~`e2e` / scripts — `pnpm test:e2e -- <specs>` no filtra y corre la suite entera~~ — **resuelto el 2026-11-05** en [`491b604a`](https://github.com/AndresAlpiri/cli-ip/commit/491b604a7b93e4a8b623bf31d434f77782b93324)

Causa confirmada: pnpm agrega los argumentos al final de la línea del script, así que Playwright recibía `playwright test -- <specs>`. Con el `--` literal
ignora el filtro: `playwright test --list` contaba 596 tests; sin él, los dos specs de abajo dan 15. Arreglo: `scripts/test-e2e.mjs` compila en
`.next-e2e` y corre Playwright con `E2E_PROD=1`, quitando sólo un `--` inicial. `pnpm test:e2e <specs>` y `pnpm test:e2e -- <specs>` corren sólo esos;
sin argumentos corre la suite. Documentado en `CLAUDE.md`. **Pendiente aparte:** `pnpm test:e2e:dev` (`playwright test`) tiene el mismo problema con sus argumentos.

## `e2e` — el `next start` del 3210 se cayó a mitad de una corrida y no quedó traza · **captura hecha 2026-11-06; causa abierta hasta que vuelva a pasar**

El 2026-11-06 (`e2e-fallos/20261106-032109/`) una corrida de 20 specs perdió el servidor en el test 45: `ERR_CONNECTION_REFUSED` y 95 fallos. La repetición
limpia dio 139 verdes y 1 omitido, sin tocar nada. Playwright descarta la salida estándar de su `webServer`, así que no hay forma de decir si fue un crash
de Node, un kill o el OOM. **Hecho:** `scripts/e2e-server.mjs` lanza `next` y guarda su salida con hora en `test-results/<corrida>/servidor.log`; si el
servidor muere antes que la suite anota cuándo, con qué código o señal y el último test, y el reporter copia el log a `e2e-fallos/<corrida>/`. Probado
matando el `next-server` con SIGKILL en plena corrida. **Qué falta:** nada que hacer hasta que vuelva a caer; entonces se lee ese log. Si dice SIGKILL sin
mensaje, el candidato es el OOM (`journalctl -k`).

## `share` / `cotizaciones` — decisión abierta del dueño: ¿la imagen de Compartir lleva fotos del vehículo?

Hoy ninguna plantilla de tarjeta usa fotos, aunque D4 ya las lleva a la tarjeta del listado y al drawer (catálogo dealer). Hay que decidirlo:
**si la respuesta es sí, es diseño de plantilla nuevo, no un ajuste** (variables de foto en las plantillas, su editor y la imagen que genera
Compartir). Si es no, queda como está y se cierra esta entrada. **Qué falta:** la decisión del dueño; sin ella no hay tamaño que estimar.

## ~~`leads` / `vehiculos` — la prop `onClose` quedó opcional y sin uso en los cuerpos de los drawers rápidos~~ — **resuelto el 2026-11-05** en [`abb592c9`](https://github.com/AndresAlpiri/cli-ip/commit/abb592c9cf811a8bd14d54f3b543abdb341e3703)

Se quitó la prop de `LeadQuickDrawerBody` y `VehicleQuickDrawerBody` y de sus dos llamadas en los drawers rápidos. El `onClose` del drawer en sí y los de
`:137` y `:143` del cuerpo del vehículo no se tocaron. **Alcance mayor que el previsto:** los cuerpos tenían más llamadores que pasaban `onClose`
(cotizador de cliente y de vehículo, `LogisticsLeadView`, `VehicleRelationsTab`), y sin quitarlos no tipaba. Con ellos cayó también la cadena
`onCloseDrawer` de la sección Relaciones de logística (su NOOP en `vehicle-relations-section.tsx`) y la mención en `logistica/README.md`.

**Cobertura cerrada y un bug anterior arreglado (2026-11-06).** Las cinco vistas que quedaron sin e2e ya las recorre `e2e/drawers-rapidos-cierre.spec.ts`
(chromium y movil), en [`8ec64229`](https://github.com/AndresAlpiri/cli-ip/commit/8ec642291bed9f868548f91c60796d03b89f3ebe). Dio igual con el código de antes
de `abb592c9` y con el de después, salvo un bug que ya existía: cerrar el cajón Relaciones con una sub-vista abierta dejaba `?rel=` en la URL y al
reabrir caía en ella. Arreglado en [`179c5ab2`](https://github.com/AndresAlpiri/cli-ip/commit/179c5ab26bb1009c33ff54e9d125c7bf9042ba97): `rel` se suelta con `replace`
al pasar el cajón a cerrado.

## `filtros` — `useFilterMemory` restaura `estado=all` al entrar a `?dvid=` y encola el clic detrás de esa navegación

`useFilterMemory` (`src/components/ui/filters/use-filter-memory.ts`) restaura la última selección cuando la URL de entrada no trae filtros
propios. Entrar a `/vehiculos?origen=dealer&dvid=<id>` tras haber visitado `estado=all` dispara una navegación suave (`restore`, con
`shallow: false`) mientras el drawer ya está abierto; un clic en «Archivar»/«Desarchivar» en ese instante queda **encolado detrás** de la
navegación (`dispatchAction` en `next/dist/client/components/app-router-instance.js` encola todo lo que no es navegación) o es descartado
y refrescado después. Se leyó en el código y **no se verificó corriendo**; no causó el fallo de arriba (la línea 393 pasó). **Qué falta (S):**
medirlo y decidir si un enlace con `dvid` (u otro param no gobernado) cuenta como «filtro propio» para no restaurar.

## Fuera de esta lista

Se buscó `TODO`/`FIXME`/`XXX`/`HACK` como comentario real en todo
`src/features` (`grep -rnE "//\s*(TODO|FIXME|XXX|HACK)"`) y no hay ninguno.
Las apariciones de "pendiente"/"falta" fuera de las citadas arriba son en su
mayoría valores de dominio (estado `'pendiente'` de un enum) o comentarios
explicativos sin relación con trabajo inconcluso — se descartaron por
lectura directa, no se listan acá para no inflar este documento con ruido.

# Despliegue de repuestos y flujos — guía para el dueño

> Esta guía no se poda: se deja como está hasta que el despliegue termine. Los diseños y las entradas de `DECISIONES` que enlaza se
> leen en el tag `docs-hasta-2026-12` (`git show docs-hasta-2026-12:docs/repuestos-y-flujos.md`).

> Escrita para quien la ejecuta **a mano**: el dueño. Cada paso dice qué correr, qué resultado se espera y qué hacer si da otra
> cosa. **Si un resultado no es el esperado, no sigas:** la migración que viene después supone que ése lo era.
>
> Qué se despliega: todo lo que hay en `main` desde el commit `015e6cab` (`origin/main` al 2026-09-23): el plan de
> [`repuestos-y-flujos.md`](repuestos-y-flujos.md) completo (A1–A8, B1–B12) más el cierre del 2026-10-03, con **40 migraciones
> nuevas** y la aplicación. Qué es cada cosa: [`PLAN.md`](PLAN.md) y [`DECISIONES.md`](DECISIONES.md).
>
> Lo que **no** se comprobó al escribirla: producción. Todo lo que dice del código viejo se comprobó contra el código de
> `origin/main` (con `git grep origin/main -- src`, cada afirmación cita archivo y línea); lo que dice del esquema de producción
> parte de que tiene exactamente las migraciones de `origin/main` — el paso 1.3 lo verifica.
>
> **⚠ La tanda siguiente —los flujos por origen ([`flujos-por-origen.md`](flujos-por-origen.md))— vuelve a cambiar políticas de `storage.objects`
> que ya corren en producción**: su paso C5 (`20261004130000_china_documents.sql`) acota otra vez las tres de logística del bucket
> `vehicle-files` (ahora a «ni `parts/` ni `china/`»). Esta tanda ya las altera una vez (`20261002290000`); lo que C5 suma, su consulta previa de
> sólo lectura (**2.8**, tiene que dar `0`) y cómo se comprobó que un documento de USA sigue dando lo mismo (**3.8**) están acá porque es el documento
> de despliegue que existe; cuando la tanda de flujos tenga su propia guía en este formato (`flujos-por-origen.md` §10.2), pasan a ella.

> **⚠ Desde el aplastado local del 2026-10-07, `supabase/migrations/` ya no es la fuente de esta guía.** Tiene tres archivos que reconstruyen la base
> **desde cero** (sólo para `supabase db reset` en local) y que **no se aplican en producción**. Las migraciones de esta guía —byte a byte las mismas, con
> los mismos nombres— están en [`test/sql-parity/historial-migraciones/`](../test/sql-parity/historial-migraciones/): los pasos que copian o comparan
> migraciones (1.2, 2A.4, 4.2) leen de ahí. Un `supabase db push` desde la raíz del repositorio empujaría el aplastado. Detalle:
> [`DECISIONES.md`](DECISIONES.md), 2026-10-07.

> **⚠ Alta sólo por invitación (2026-11-06, parte 4a de `auth`): dos migraciones nuevas, ANTES del código y DESPUÉS de todas las demás; más una lista de pendientes tuyos en el panel de Supabase.**
> `20261106130000_log_action_invitaciones.sql` — cuatro `ADD VALUE IF NOT EXISTS` a `log_action`; va **sola y sin `BEGIN`** (un valor nuevo de un enum no se puede usar en la misma transacción que lo agrega). Se puede volver a correr.
> `20261106131000_alta_por_invitacion.sql` — la tabla `team_invitations` (RLS: sólo `rbac.user_role.write` la lee; sin políticas de escritura), las RPC `team_invitation_create` / `_resend` / `_mark_sent` / `_revoke`, las funciones internas
> `_accept_team_invitation` y `accept_team_invitation_on_confirm` y su trigger en `auth.users`, el cambio de `handle_new_user` (con invitación pendiente el perfil **nace al aceptar**, con el rol de la invitación) y la segunda pared: el cuerpo de
> `block_signup_when_closed()` pasa a exigir una invitación pendiente y la función se **renombra** a `auth_users_require_invitation()`. Además **borra** `get_registration_open()` y la columna `app_settings.registration_open`. Un solo
> `BEGIN … COMMIT`; **no se vuelve a correr**.
>
> **El trigger de `auth.users` no se borra ni se vuelve a crear**: `auth.users` es de `supabase_auth_admin` y `postgres` no es su dueño (`DROP TRIGGER` exige serlo). Por eso se cambia el cuerpo de la función y el trigger conserva su nombre viejo
> (`trg_block_signup_when_closed`). El trigger nuevo (`CREATE TRIGGER … ON auth.users`) sólo pide el privilegio `TRIGGER`: **comprobalo antes** (abajo). En el Supabase alojado `postgres` lo tiene (ya creó `trg_on_auth_user_created`), pero no está probado en este proyecto.
>
> **Dónde va.** Después de `20261106120000`. Ni el bloqueo (`20261105140000`) ni las lecturas (`20261105150000`) la leen: `team_invitations` nace con su candado RESTRICTIVE propio. **Migraciones y código viajan juntos, migraciones primero.** Código viejo contra la base
> nueva: el login funciona (la llamada a `get_registration_open` falla, el código la toma como «cerrado» y sigue), pero el interruptor del hub ya no guarda y no hay forma de invitar. Código nuevo contra la base vieja: «Invitar persona» falla (la RPC no existe).
>
> **Efecto inmediato de la migración.** Desde que corre, **nadie sin invitación consigue cuenta aunque el panel de Supabase siga con el alta abierta** (la segunda pared). Los usuarios que ya existen no cambian en nada.
>
> **Pre-vuelo (sólo lectura, ANTES):**
>
> ```sql
> select has_table_privilege('postgres', 'auth.users', 'TRIGGER') as postgres_puede_crear_triggers;
> -- esperado: t. Si da f, PARAR: el CREATE TRIGGER de la migración fallaría (y, al ser una sola transacción, no dejaría nada a medias).
> select to_regclass('public.team_invitations') as tabla, count(*) as valores_log_action
>   from pg_enum e join pg_type t on t.oid = e.enumtypid
>  where t.typname = 'log_action' and e.enumlabel like 'team_invitation_%';
> -- esperado: tabla = NULL y 0 valores
> select count(*) filter (where p.id is null) as usuarios_sin_perfil,
>        count(*) filter (where u.email_confirmed_at is null) as sin_confirmar
>   from auth.users u left join public.profiles p on p.id = u.id;
> -- esperado: 0 y 0. Un usuario de auth sin perfil que se confirme después NO podrá aceptar (no hay invitación): se resuelve invitándolo de nuevo.
> select registration_open from public.app_settings where id = 1;
> -- informativo: en producción está en false. La columna se borra.
> ```
>
> **Comprobación de sólo lectura, DESPUÉS de aplicarlas:**
>
> ```sql
> select count(*) as valores from pg_enum e join pg_type t on t.oid = e.enumtypid
>  where t.typname = 'log_action' and e.enumlabel like 'team_invitation_%';                         -- esperado: 4
> select to_regclass('public.team_invitations') is not null as tabla,
>        to_regprocedure('public.get_registration_open()') is null as funcion_borrada,
>        not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_settings'
>                      and column_name = 'registration_open') as columna_borrada;                   -- esperado: t, t, t
> select tgname, tgfoid::regproc from pg_trigger
>  where tgrelid = 'auth.users'::regclass and not tgisinternal order by 1;
> -- esperado: trg_accept_team_invitation_on_confirm → accept_team_invitation_on_confirm
> --           trg_block_signup_when_closed → auth_users_require_invitation   (el nombre viejo del trigger es a propósito)
> --           trg_on_auth_user_created → handle_new_user
> select p.oid::regprocedure as funcion, has_function_privilege('anon', p.oid, 'EXECUTE') as anon
>   from pg_proc p where p.pronamespace = 'public'::regnamespace
>    and p.proname in ('team_invitation_create', 'team_invitation_resend', 'team_invitation_mark_sent', 'team_invitation_revoke',
>                      '_accept_team_invitation', 'accept_team_invitation_on_confirm', 'auth_users_require_invitation');
> -- esperado: 7 filas, anon = f en todas
> select count(*) as funciones_definer_de_anon from pg_proc p join pg_namespace n on n.oid = p.pronamespace
>  where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')
>    and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
> -- esperado: 0 (era 1: get_registration_open). scripts/auditoria-anon-produccion.sql ya no debe mostrarla.
> ```
>
> **Rollback** (en una transacción; primero el código): `DROP TRIGGER trg_accept_team_invitation_on_confirm ON auth.users` (es el trigger que creó la migración: `postgres` puede borrarlo si tiene `TRIGGER`; si no, `ALTER FUNCTION public._accept_team_invitation(uuid, text, jsonb)` a un cuerpo
> que sólo haga `return`); `ALTER FUNCTION public.auth_users_require_invitation() RENAME TO block_signup_when_closed` y `CREATE OR REPLACE` con el cuerpo de `20261007120000` (el que mira `app_settings.registration_open`); `CREATE OR REPLACE public.handle_new_user()` con el
> cuerpo de `20261007120000`; `ALTER TABLE public.app_settings ADD COLUMN registration_open boolean DEFAULT true NOT NULL` (y `UPDATE … SET registration_open = false`); recrear `get_registration_open()` con su cuerpo, sus `REVOKE` y el `GRANT … TO anon, authenticated, service_role`;
> y por último `DROP FUNCTION` de las seis funciones nuevas y `DROP TABLE public.team_invitations`. Los cuatro valores de `log_action` se quedan (un valor de enum no se borra y no estorba).
>
> **Recuperar la contraseña (parte 4b de `auth`, 2026-11-06): sin migraciones.** Es sólo código y la plantilla `supabase/templates/recuperacion.html`; no hay nada que correr en la base. Lo que falta en producción son tres cosas del panel, abajo: la _Redirect URL_ nueva (punto 2), la plantilla
> «Reset password» (punto 9) y tener presente el tope de correos (punto 10). Sin la plantilla, «¿Olvidaste tu contraseña?» manda el correo por defecto de Supabase, **en inglés y con un enlace que no llega a la pantalla nueva**.
>
> **Pendientes tuyos en el panel de Supabase (producción) — el repo no los puede hacer ni verificar.** Sin ellos el código sigue sirviendo, pero **las invitaciones no llegan** o llegan con un enlace que no entra:
>
> 1. **Authentication › Sign In / Providers › «Allow new users to sign up» → apagado.** No toques el proveedor _Email_: sólo ese interruptor. Cierra el alta pública y la de Google (`signup_disabled`); la invitación sigue andando.
> 2. **Authentication › URL Configuration.** _Site URL_ = el dominio del panel (`https://<panel>`). _Redirect URLs_, **exactas y sin comodines**: `https://<panel>/auth/invitacion`, `https://<panel>/auth/restablecer` (la pantalla de contraseña nueva, parte 4b) y `https://<panel>/auth/callback`. Si falta la primera o la segunda, el correo llega con un enlace a la raíz (que la
>    app reenvía a `/auth/invitacion` o a `/auth/restablecer`, pero conviene tenerlas).
> 3. **SMTP propio** (Authentication › SMTP Settings). El correo por defecto de Supabase **sólo escribe a miembros del equipo del proyecto** y a 2 mensajes por hora: una invitación a un correo cualquiera falla con «Email address not authorized». Con SMTP propio, el límite
>    inicial es 30 por hora (Authentication › Rate Limits › emails sent per hour: súbelo si invitás en tandas). Remitente: el de la empresa.
> 4. **Authentication › Email Templates › «Invite user».** Asunto: `Te invitaron al panel de El Importador de Vehículos`. Cuerpo: el contenido de `supabase/templates/invitacion.html` (copiado tal cual: el enlace es `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite`, **no** `{{ .ConfirmationURL }}`).
> 5. **Authentication › Providers › Email › «Email OTP Expiration» = 3600** (1 hora; es el default: comprobá que nadie lo haya subido). El texto del correo y la pantalla dicen «1 hora».
> 6. **Contraseña: mínimo 8 y «Letters and digits»** (Authentication › Sign In / Providers › Password strength, o donde la versión del panel lo ponga). Tiene que coincidir con `features/auth/lib/password-rules.ts`.
> 7. **No invites ni crees usuarios desde el panel de Supabase** («Invite user» / «Add user»): la segunda pared los rechaza a propósito (`alta_solo_por_invitacion`) salvo que haya una invitación pendiente para ese correo. Para un dueño de emergencia: sembrá su invitación por SQL (`insert into public.team_invitations (email, role_id)
select 'x@y.com', id from public.roles where "key" = 'owner';`) y después creá el usuario **ya confirmado** (_Auto Confirm User_): el perfil nace en el acto.
> 8. **Google, a mano (no se automatiza).** Con una cuenta de Google que **nadie invitó**: «Continuar con Google» vuelve a `/auth/login` con «Ese correo no tiene acceso al panel…» y `select count(*) from auth.users where email = '<esa cuenta>'` da 0. Con una cuenta **invitada** (invitá tu
>    segunda cuenta): «Continuar con Google» entra con el rol elegido, sin pasar por el correo.
> 9. **Authentication › Email Templates › «Reset password»** (parte 4b). Asunto: `Restablece tu contraseña del panel de El Importador de Vehículos`. Cuerpo: el contenido de `supabase/templates/recuperacion.html` (copiado tal cual: el enlace es
>    `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`, **no** `{{ .ConfirmationURL }}`: así el GET sólo muestra el formulario y un escáner de correo no gasta el enlace, y se puede abrir desde otro dispositivo).
> 10. **El tope de correos por hora es uno solo**: «¿Olvidaste tu contraseña?» lo comparte con las invitaciones (punto 3). La pantalla pública **no muestra** los errores de límite —sería una forma de averiguar qué correos tienen cuenta— y dice lo mismo para cualquier correo: si alguien cuenta que
>     «no me llegó», mirá _Authentication › Logs_ y _Rate Limits_ antes de dudar del código. La pantalla ya espera 60 s entre pedidos.
> 11. **Recuperar, a mano (el SMTP real no se automatiza).** Pedí «¿Olvidaste tu contraseña?» con (a) tu correo, (b) uno que no existe: la **misma** respuesta y sólo (a) recibe el correo, en español. Abrí el enlace **desde otro dispositivo**, elegí una contraseña nueva y entrá; el enlace de nuevo
>     dice «ya no sirve» y ofrece «Pedir otro enlace». Cambiala también desde _Perfil › Contraseña_ y comprobá que una sesión abierta en otro navegador queda cerrada.
>
> Detalle: [`DECISIONES.md`](DECISIONES.md), 2026-11-06 · [`features/auth/README.md`](../src/features/auth/README.md) · [`features/perfil/README.md`](../src/features/perfil/README.md).

> **⚠ La pareja 20/40 Tn de Compra dealer USA (2026-11-04): una migración nueva, ANTES del código y DESPUÉS de las de Compra dealer USA.**
> `20261104120000_dealer_pareja.sql` — `quotes.dealer_pair_id` y `quotes.dealer_destination` con sus dos CHECK, el índice único
> `(dealer_pair_id, dealer_container)`, `quotes_check_dealer_pair()` con sus tres `CONSTRAINT TRIGGER` diferidos al commit, `update_dealer_quote_pair`
> (`PT409`), y las ramas de pareja de `delete_quote` y `set_quote_status`. Usa `dealer_container`, así que va después de
> `20261030120000_compra_directa_usa.sql`. Un solo `BEGIN … COMMIT` que **no se vuelve a correr** (el `ADD COLUMN` falla la segunda vez).
> El código que la usa exige la migración antes: el listado de P2 ordena por `dealer_pair_id`, y desde **P4** el cotizador crea la pareja con
> un solo `insert` (que escribe `dealer_pair_id` y `dealer_destination`) y la edita con `update_dealer_quote_pair`. P4 no agrega migración: la
> caja es la de siempre. Código viejo contra la base nueva: no lee las columnas nuevas y sus dealer sueltas cumplen todos los CHECK.
>
> **Un efecto visible para las cuatro rutas, a propósito:** `quotes_set_updated_at` ya no mueve `updated_at` cuando el `UPDATE` sólo tocó
> contadores o moderación (favorito, reporte, vistas), porque `updated_at` es ahora el token de versión de la edición. Hoy nadie lo lee
> (ni una pantalla, ni una query, ni una función o vista de SQL: se buscó en `src/`, `supabase/functions/` y el catálogo), así que la pantalla no cambia.
>
> Comprobación de sólo lectura, después de aplicarla:
>
> ```sql
> select count(*) from pg_trigger
>  where tgrelid = 'public.quotes'::regclass and tgname like 'trg_quotes_dealer_pair_%' and tgdeferrable and tginitdeferred;
> -- esperado: 3
> select has_function_privilege('anon', 'public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb)', 'execute') as anon,
>        has_function_privilege('authenticated', 'public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb)', 'execute') as authenticated;
> -- esperado: anon = f, authenticated = t
> ```
>
> Rollback: al pie de la cabecera de la migración. Detalle: [`DECISIONES.md`](DECISIONES.md), 2026-11-04 · diseño: [`dealer-pareja.md`](dealer-pareja.md).

> **⚠ El listado de la pareja (2026-11-04, P2): una segunda migración, también ANTES del código.**
> `20261104130000_dealer_pareja_listado.sql` — el índice parcial `quotes_list_order_idx` (`created_at desc, dealer_pair_id desc nulls last,
dealer_container, id desc where deleted_at is null`) que sostiene el orden de `/cotizaciones`, y el `REVOKE … quotes_check_dealer_pair() FROM
authenticated`. Va después de `20261104120000_dealer_pareja.sql` (usa `dealer_pair_id`). Un `BEGIN … COMMIT` con un `CREATE INDEX` que no es
> `CONCURRENTLY` (no puede): toma un bloqueo de escritura sobre `quotes` mientras se construye, que con las cotizaciones de hoy son milisegundos.
> Código viejo contra la base nueva: no usa el índice ni la función.
>
> Comprobación de sólo lectura, después de aplicarla:
>
> ```sql
> select indexdef from pg_indexes where indexname = 'quotes_list_order_idx';
> -- esperado: ... (created_at DESC, dealer_pair_id DESC NULLS LAST, dealer_container, id DESC) WHERE (deleted_at IS NULL)
> select has_function_privilege('authenticated', 'public.quotes_check_dealer_pair()', 'execute') as authenticated,
>        has_function_privilege('anon', 'public.quotes_check_dealer_pair()', 'execute') as anon;
> -- esperado: authenticated = f, anon = f
> ```
>
> Rollback: `DROP INDEX public.quotes_list_order_idx;` y `GRANT EXECUTE ON FUNCTION public.quotes_check_dealer_pair() TO authenticated;`.
> Detalle y medición: [`DECISIONES.md`](DECISIONES.md), 2026-11-04.

> **⚠ El catálogo de vehículos dealer, parte D1 (2026-11-04): una migración nueva, ANTES del código y DESPUÉS de las de la pareja.**
> `20261105120000_catalogo_dealer.sql` — las tablas `dealer_vehicles` y `dealer_vehicle_images` (RLS: leer, todo autenticado; escribir, **sólo dueño y
> admin y sin bloqueo**, el mecanismo de `catalog_vehicles`; **no hay clave de permiso nueva**), el bucket público `dealer` con tres políticas
> `TO authenticated`, una rama `'dealer'` en `storage_object_refcount`, `quotes.dealer_vehicle_id` (FK `RESTRICT`, CHECK «sólo dealer», índice parcial),
> `quotes_check_dealer_pair()` y `update_dealer_quote_pair` redefinidas con esa columna como compartida de la pareja, y `search_dealer_vehicles`. Va
> después de `20261104120000`, `20261104130000` y `20261104140000`. Un solo `BEGIN … COMMIT` que **no se vuelve a correr** (el `CREATE TABLE` falla la
> segunda vez). **Migración y código viajan juntos:** `update_dealer_quote_pair` exige claves exactas (`22023`) y el código viejo no manda
> `dealer_vehicle_id`, así que **no puede guardar la edición de ninguna pareja** contra la base nueva; el código nuevo contra la base vieja escribe una
> columna que no existe. D1 no cambia ninguna pantalla.
>
> Comprobación **previa**, de sólo lectura (tiene que dar `0` y `f`, es decir, nada de esto existe todavía):
>
> ```sql
> select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'dealer_vehicles';
> -- esperado: 0
> select exists (select 1 from information_schema.columns
>                 where table_schema = 'public' and table_name = 'quotes' and column_name = 'dealer_vehicle_id') as ya_existe;
> -- esperado: f
> ```
>
> Comprobación de sólo lectura, **después** de aplicarla:
>
> ```sql
> select has_function_privilege('anon', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer)', 'execute') as anon,
>        has_function_privilege('authenticated', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer)', 'execute') as authenticated;
> -- esperado: anon = f, authenticated = t
> -- (esta firma de CINCO argumentos es la de esta migración sola. Con la de abajo ya aplicada, `20261105135000`, deja de existir: ahí la comprobación es la de seis, en su caja)
> select public from storage.buckets where id = 'dealer';
> -- esperado: t
> select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'dealer\_%' and 'public' = any (roles);
> -- esperado: 0   (ninguna política TO public para dealer)
> select count(*) from pg_indexes where schemaname = 'public'
>  and indexname in ('idx_dealer_vehicles_active_order', 'idx_dealer_vehicles_archived_order',
>                    'idx_dealer_vehicles_search_active', 'idx_dealer_vehicles_search_archived');
> -- esperado: 4
> select count(*) from pg_policies where schemaname = 'public' and tablename in ('dealer_vehicles', 'dealer_vehicle_images');
> -- esperado: 8
> ```
>
> Rollback: al pie de la cabecera de la migración (soltar el índice, el CHECK, la FK y la columna de `quotes`, las dos tablas, las tres funciones y las
> políticas de storage; borrar el bucket **por la API**, no por SQL; las dos funciones de la pareja vuelven al cuerpo de `20261104120000` y el refcount al
> de `20261004130000`). Detalle y medición: [`DECISIONES.md`](DECISIONES.md), 2026-11-04 · diseño: [`catalogo-dealer.md`](catalogo-dealer.md).

> **⚠ El filtro por tipo del catálogo dealer (2026-11-06): una migración nueva, ENTRE `20261105130000` y `20261105140000`; no toca ninguna tabla ni política.**
> `20261105135000_catalogo_dealer_tipo.sql` — `search_dealer_vehicles` gana un sexto argumento, `p_type text DEFAULT NULL` (moto, auto, usa_chile o hybrid; NULL o en blanco = sin filtro, el
> resultado y el plan de antes; otro valor, `22023`) y `dealer_vehicles` gana dos índices parciales, `idx_dealer_vehicles_type_active_order` e `idx_dealer_vehicles_type_archived_order`
> `(vehicle_type, created_at DESC, id DESC) WHERE is_active / NOT is_active`. Cambia la firma, así que es `DROP FUNCTION` de la de cinco + `CREATE` de la de seis (con un `CREATE OR REPLACE`
> quedarían dos sobrecargas y PostgREST no sabría cuál llamar), con `REVOKE ALL … FROM PUBLIC` y `FROM anon` con la firma completa y `GRANT EXECUTE … TO authenticated`: una función recién creada nace
> con EXECUTE para PUBLIC. Se conservan `SECURITY INVOKER`, `STABLE`, `search_path`, `plan_cache_mode = force_custom_plan`, las guardas y el tope. Un solo `BEGIN … COMMIT`; **no se vuelve a correr**
> (el `CREATE INDEX` falla la segunda vez; el `DROP FUNCTION` también).
>
> **Dónde va y por qué no después de `20261105150000`.** Va **antes** de `20261105140000`, en el orden de su nombre: esta guía aplica toda la tanda en una sola ventana por orden de versión (§3.7), y
> `20261105140000` y `20261105150000` siguen siendo **las dos últimas** (la del bloqueo depende de 41 tablas que sólo existen al final de la tanda; la de las lecturas, de `caller_is_blocked()`). La nueva
> depende **sólo** de `20261105120000` (la tabla y la función); ni el bloqueo ni las lecturas DEFINER la leen. Producción no tiene nada de la tanda aplicado, así que una versión intermedia no obliga a
> `db push --include-all`; en una base local que ya aplicó `20261105150000` sí (o `supabase db reset`).
>
> **Migración y código viajan juntos.** Código viejo contra la base nueva: anda (llamadores de cinco argumentos, el sexto tiene DEFAULT). Código nuevo contra la base vieja: la lista sin filtro anda
> (el pedido no lleva `p_type`); con `?tipo=` la RPC responde `PGRST202` y la pantalla muestra «No se pudieron cargar las fichas dealer».
>
> **Pre-vuelo (sólo lectura, ANTES; tiene que dar la firma vieja sola y ningún índice de tipo):**
>
> ```sql
> select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname = 'search_dealer_vehicles';
> -- esperado: UNA fila, search_dealer_vehicles(text,text,timestamp with time zone,uuid,integer)
> select count(*) from pg_indexes where schemaname = 'public' and indexname like 'idx\_dealer\_vehicles\_type%';
> -- esperado: 0
> select count(*) from public.dealer_vehicles;
> -- informativo: con cuántas fichas se crean los dos índices (a 50.000 tardan fracciones de segundo; bloquean escrituras de la tabla mientras dura)
> ```
>
> **Comprobación de sólo lectura, DESPUÉS de aplicarla:**
>
> ```sql
> select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname = 'search_dealer_vehicles';
> -- esperado: UNA fila, search_dealer_vehicles(text,text,timestamp with time zone,uuid,integer,text)
> select has_function_privilege('anon', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)', 'execute') as anon,
>        has_function_privilege('public', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)', 'execute') as public,
>        has_function_privilege('authenticated', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)', 'execute') as authenticated;
> -- esperado: anon = f, public = f, authenticated = t
> select count(*) from pg_indexes where schemaname = 'public'
>  and indexname in ('idx_dealer_vehicles_type_active_order', 'idx_dealer_vehicles_type_archived_order');
> -- esperado: 2
> ```
>
> **Rollback** (en una transacción; **el código nuevo deja de filtrar por tipo**, así que primero el código o el `?tipo=` de la gente da error):
>
> ```sql
> BEGIN;
> DROP INDEX public.idx_dealer_vehicles_type_active_order, public.idx_dealer_vehicles_type_archived_order;
> DROP FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text);
> -- y volver a crear la de cinco argumentos con el cuerpo de 20261105120000 (su CREATE OR REPLACE, el COMMENT, los dos REVOKE y el GRANT)
> COMMIT;
> ```
>
> Detalle y medición: [`DECISIONES.md`](DECISIONES.md), 2026-11-06 · diseño: [`catalogo-dealer.md`](catalogo-dealer.md) §6.1 y §8.

> **⚠ Precio nuevo y usado en la ficha dealer (2026-11-06, D5): una migración nueva, aditiva, ENTRE `20261105135000` y `20261105140000`; no crea tablas ni toca políticas.**
> `20261105136000_dealer_precio_nuevo_usado.sql` — `dealer_vehicles` gana `dealer_price_new_usd` y `dealer_price_used_usd` (`numeric(14,2)`, cada una con su CHECK `NULL` o `> 0`) y el
> `dealer_price_usd` de hoy se copia a `dealer_price_new_usd` (en producción son **0 filas**: dealer no está desplegado). `dealer_vehicles_price_at_chk` pasa a «hay fecha si y sólo si hay algún precio»,
> `dealer_vehicles_price_date()` y su trigger miran los dos precios, y `search_dealer_vehicles` se recrea con **la misma firma de seis argumentos** (`DROP` + `CREATE`: cambia el `RETURNS TABLE`, que
> devuelve los dos precios donde devolvía uno) con sus `REVOKE … FROM PUBLIC` / `FROM anon` y el `GRANT` a `authenticated`. `dealer_price_usd` **se queda en esta migración** (obsoleta, sin lector) y la borra la que sigue, `20261105137000` (el bloque de abajo). Un solo `BEGIN … COMMIT`; **no se vuelve a correr** (los `ADD COLUMN` / `ADD CONSTRAINT` fallan la segunda vez).
>
> **Dónde va.** En el orden de su nombre, después de `20261105135000` (la RPC con `p_type`, que recrea) y **antes** de `20261105140000`: como la del tipo, deja a `20261105140000` y
> `20261105150000` como **las dos últimas** de la tanda. Ni el bloqueo ni las lecturas DEFINER la leen: `dealer_vehicles` no tiene candado RESTRICTIVE (su RPC perdería los GIN) y la RPC es INVOKER.
> Producción no tiene nada de la tanda aplicado, así que una versión intermedia no obliga a `db push --include-all`; en una base local que ya aplicó `20261105150000` sí (o `supabase db reset`).
>
> **Migración y código viajan juntos.** Código viejo contra la base nueva: la ficha guarda el precio en la columna vieja y queda sin fecha, y la lista no ve precios (la RPC ya no devuelve
> `dealer_price_usd`). Código nuevo contra la base vieja: la ficha no se puede guardar (columnas que no existen) y la lista no ve precios.
>
> **Pre-vuelo (sólo lectura, ANTES):**
>
> ```sql
> select count(*) as columnas_nuevas from information_schema.columns
>  where table_schema = 'public' and table_name = 'dealer_vehicles' and column_name in ('dealer_price_new_usd', 'dealer_price_used_usd');
> -- esperado: 0
> select count(*) as fichas, count(dealer_price_usd) as con_precio from public.dealer_vehicles;
> -- informativo: cuántas copia el relleno (a 50.000 fichas con 34.890 precios tardó 3,7 s con un lock de la tabla: scripts/medicion-relleno-precio-dealer.sql)
> ```
>
> **Comprobación de sólo lectura, DESPUÉS de aplicarla** (sólo si se corre **entre** esta y `20261105137000`; con la tanda entera aplicada la columna ya no existe: usá la comprobación del bloque siguiente):
>
> ```sql
> select count(*) filter (where dealer_price_usd is not null and dealer_price_new_usd is distinct from dealer_price_usd) as mal_copiadas
>   from public.dealer_vehicles;
> -- esperado: 0
> select conname from pg_constraint where conrelid = 'public.dealer_vehicles'::regclass and conname like 'dealer_vehicles_price%' order by 1;
> -- esperado: dealer_vehicles_price_at_chk, dealer_vehicles_price_chk, dealer_vehicles_price_new_chk, dealer_vehicles_price_used_chk
> select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname = 'search_dealer_vehicles';
> -- esperado: UNA fila, search_dealer_vehicles(text,text,timestamp with time zone,uuid,integer,text)
> select pg_get_function_result('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)'::regprocedure) like '%dealer_price_used_usd%' as rpc_nueva,
>        has_function_privilege('anon', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)', 'execute') as anon,
>        has_function_privilege('authenticated', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)', 'execute') as authenticated;
> -- esperado: rpc_nueva = t, anon = f, authenticated = t
> ```
>
> **Rollback** (en una transacción; primero el código, que sin las columnas no guarda una ficha): el pie de la cabecera de la migración (la RPC con el cuerpo de `20261105135000`, el trigger con el de
> `20261105120000`, el CHECK de la fecha otra vez sobre `dealer_price_usd` —antes, copiar `dealer_price_new_usd` donde falte y poner en NULL la fecha de las fichas que queden sin precio—, y soltar los dos
> CHECK y las dos columnas).
>
> Detalle y medición: [`DECISIONES.md`](DECISIONES.md), 2026-11-06 · diseño: [`catalogo-dealer.md`](catalogo-dealer.md) §11, D5.

> **⚠ Borrar `dealer_price_usd` (2026-11-06): una migración nueva, ENTRE `20261105136000` y `20261105140000`; no crea tablas, funciones ni políticas.**
> `20261105137000_dealer_quita_precio_viejo.sql` — borra `dealer_vehicles.dealer_price_usd` y su CHECK `dealer_vehicles_price_chk`, la columna que `20261105136000` dejó obsoleta (sin lector ni escritor:
> ninguna función, vista, índice, trigger ni política la nombra, y el código TypeScript tampoco). **Aborta** (`RAISE EXCEPTION`) si alguna ficha tiene `dealer_price_usd` y no `dealer_price_new_usd`: el
> relleno de la anterior no la cubrió. En producción son **0 filas**. Un solo `BEGIN … COMMIT`; **no se vuelve a correr** (el `DROP CONSTRAINT` falla la segunda vez).
>
> **Dónde va.** En el orden de su nombre, después de `20261105136000` y **antes** de `20261105140000`: el bloqueo y las lecturas **siguen siendo las dos últimas** de la tanda. Con la tanda aplicada en una
> sola ventana por orden de versión, la comprobación posterior de `20261105136000` sobre `dealer_price_usd` ya no corre: la de abajo la reemplaza. Producción no tiene nada de la tanda aplicado (una versión
> intermedia no obliga a `db push --include-all`; en una base local que ya aplicó `20261105150000` sí, o `supabase db reset`). **Migración y código viajan juntos:** el código de antes de D5 que escriba
> `dealer_price_usd` falla contra la base nueva (ninguno lo hace desde `324564eb` / `b0e49ab7`).
>
> **Pre-vuelo (sólo lectura, ANTES):** `select count(*) from public.dealer_vehicles where dealer_price_usd is not null and dealer_price_new_usd is null;` — esperado **0** (si no, la migración aborta).
>
> **Comprobación de sólo lectura, DESPUÉS:**
>
> ```sql
> select count(*) as columna_vieja from information_schema.columns
>  where table_schema = 'public' and table_name = 'dealer_vehicles' and column_name = 'dealer_price_usd';
> -- esperado: 0
> select conname from pg_constraint where conrelid = 'public.dealer_vehicles'::regclass and conname like 'dealer_vehicles_price%' order by 1;
> -- esperado: dealer_vehicles_price_at_chk, dealer_vehicles_price_new_chk, dealer_vehicles_price_used_chk
> ```
>
> **Rollback:** `ALTER TABLE public.dealer_vehicles ADD COLUMN dealer_price_usd numeric(14,2), ADD CONSTRAINT dealer_vehicles_price_chk CHECK (dealer_price_usd IS NULL OR dealer_price_usd > 0);` — vuelve vacía; los
> precios viven en `dealer_price_new_usd`.

> **⚠ Los filtros de ficha del catálogo dealer (2026-11-06, D6): una migración nueva, ENTRE `20261105137000` y `20261105140000`; no toca ninguna tabla ni política.**
> `20261105138000_dealer_filtros_ficha.sql` — `search_dealer_vehicles` pasa de seis a **dieciocho** argumentos: los doce nuevos, al final y `DEFAULT NULL`, filtran por marca, modelo, dealer,
> ubicación y color (`text[]`), año y millas (`integer`), precio (`numeric`) y «con precio nuevo / usado» (`p_price_condition`, `new | used`); un rango invertido, millas o precio negativos, una
> condición inválida o un valor vacío dan `22023`. Con todo `NULL` el resultado y el plan son los de antes. Cambia la firma: `DROP FUNCTION` de la de seis + `CREATE`, con `REVOKE ALL … FROM PUBLIC` y
> `FROM anon` con la firma completa y `GRANT EXECUTE … TO authenticated`. Crea `dealer_filter_facets()` (INVOKER, las opciones de los filtros de texto; mismos `REVOKE` y `GRANT`) y **16 índices** sobre
> `dealer_vehicles` (pares parciales por columna y dos de expresión para el precio). Termina con un `ANALYZE public.dealer_vehicles`. Un solo `BEGIN … COMMIT`; **no se vuelve a correr** (el
> `CREATE INDEX` y el `DROP FUNCTION` fallan la segunda vez).
>
> **Dónde va.** En el orden de su nombre, después de `20261105137000` y **antes** de `20261105140000`: el bloqueo y las lecturas **siguen siendo las dos últimas** de la tanda (ninguna lee esta RPC ni las
> facetas; `dealer_vehicles` no tiene candado RESTRICTIVE). Producción no tiene nada de la tanda aplicado (una versión intermedia no obliga a `db push --include-all`; en una base local que ya aplicó
> `20261105150000` sí, o `supabase db reset`). **Migración y código viajan juntos:** el código viejo contra la base nueva anda (seis argumentos); el nuevo contra la base vieja anda sin filtros, y con un
> filtro de ficha la RPC responde `PGRST202` («No se pudieron cargar las fichas dealer») y el panel sale sin marca, modelo, dealer, ubicación ni color (las facetas fallan y la consola lo dice).
>
> **Pre-vuelo (sólo lectura, ANTES):**
>
> ```sql
> select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('search_dealer_vehicles', 'dealer_filter_facets');
> -- esperado: UNA fila, search_dealer_vehicles(text,text,timestamp with time zone,uuid,integer,text)
> select count(*) from public.dealer_vehicles;
> -- informativo: con cuántas fichas se crean los 16 índices (a 50.000, menos de un segundo; bloquean escrituras de la tabla mientras dura)
> ```
>
> **Comprobación de sólo lectura, DESPUÉS de aplicarla:**
>
> ```sql
> select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('search_dealer_vehicles', 'dealer_filter_facets') order by 1;
> -- esperado: DOS filas, dealer_filter_facets() y search_dealer_vehicles(text,text,timestamp with time zone,uuid,integer,text,text[],text[],integer,integer,integer,integer,numeric,numeric,text,text[],text[],text[])
> select has_function_privilege('anon', 'public.dealer_filter_facets()', 'execute') as anon_facetas,
>        has_function_privilege('public', 'public.dealer_filter_facets()', 'execute') as public_facetas,
>        has_function_privilege('anon', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, integer, integer, numeric, numeric, text, text[], text[], text[])', 'execute') as anon_lista,
>        has_function_privilege('authenticated', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, integer, integer, numeric, numeric, text, text[], text[], text[])', 'execute') as authenticated_lista;
> -- esperado: f, f, f, t
> select count(*) from pg_indexes where schemaname = 'public' and tablename = 'dealer_vehicles'
>  and indexname ~ '^idx_dealer_vehicles_(brand|model|dealer_name|dealer_location|color|year|mileage|price_new|price_used)(_|$)';
> -- esperado: 16
> ```
>
> **Rollback** (en una transacción; **primero el código**, o los filtros de la gente dan error): `DROP FUNCTION public.dealer_filter_facets();`, `DROP FUNCTION` de la de dieciocho, volver a crear la de
> seis con el cuerpo de `20261105136000` (su `CREATE`, el `COMMENT`, los dos `REVOKE` y el `GRANT`) y `DROP INDEX` de los 16 (los nombres están en el pie de la cabecera de la migración).
>
> Detalle y medición: [`DECISIONES.md`](DECISIONES.md), 2026-11-06 · diseño: [`catalogo-dealer.md`](catalogo-dealer.md) §11, D6.

> **⚠ El bloqueo en toda la API (2026-11-05): una migración nueva, que toca 125 tablas y va AL FINAL de toda la tanda; el arreglo de `update-failure.ts` va ANTES, pero no es obligatorio.**
> `20261105140000_bloqueo_api.sql` — un usuario con `profiles.is_blocked` deja de escribir y de leer por PostgREST y por Storage, salvo su propia fila de
> `profiles` y el catálogo de venta (China, Oficina, dealer: ocho tablas y los buckets `catalog`, `catalog-files` y `office`). Crea `public.caller_is_blocked()`,
> **170 políticas RESTRICTIVE** `TO authenticated` (166 en 124 tablas de `public` y 4 en `storage.objects`) y redefine **10 RPC** `SECURITY DEFINER`
> (`CREATE OR REPLACE`, con `PERFORM public.assert_not_blocked();` como primera sentencia): `grant_lead_portal_access`, `revoke_lead_portal_access`,
> `confirm_web_contact`, `link_web_contact_to_lead`, `next_invoice_number`, `web_purge_old_events`, `web_anonymize_stale_contact_requests`,
> `web_expire_stale_requests`, `trash_purge_due` y `trash_storage_gc_dispatch`. **No toca `get_my_role()`, ni reescribe ninguna política existente.** Un dueño,
> admin o asesor activo y `anon` no cambian en nada (medido celda por celda).
>
> **Orden y dependencias (B2): va AL FINAL de toda la tanda, después de `20261008100000_vehicle_notes.sql` y `20261008120000_chaperia.sql`.** Lleva candado en 124 tablas de
> `public`, y **41 de ellas no existen en producción** hasta aplicar la tanda (producción está en `20260922120000`): todas las `part_*`, `china_*` y `flow_*`, `vehicle_transport`,
> `vehicle_state_allowed_roles`, `vehicle_state_transition_allowed_roles`, y tres que salen de las dos migraciones de `20261008…` que **esta guía no lista** (están en
> [`diseno-chaperia-llegadas-vencimientos.md`](diseno-chaperia-llegadas-vencimientos.md)): `vehicle_notes`, `vehicle_note_documents` y `vehicle_bodywork`. Aplicada antes de tiempo
> falla con `42P01` y **se revierte entera** (es un solo `BEGIN … COMMIT`): no daña nada, pero hay que repetirla. Tampoco depende de código: con el código viejo funciona igual
> (ninguna pantalla deja entrar a un bloqueado). **Conviene** que el código con el arreglo de `src/features/vehiculos/lib/update-failure.ts` (`diagnoseZeroRows` mira el bloqueo
> antes de decir «papelera») vaya antes o junto: sin él, a un bloqueado que intenta guardar un vehículo se le diría «está en la papelera» en vez de «tu cuenta está bloqueada».
> No cambia nada para un activo.
>
> **Pre-vuelo de las tablas (sólo lectura, ANTES; tiene que dar CERO filas).** Una fila es una tabla que la migración bloquea y que producción todavía no tiene: si sale alguna, falta
> aplicar algo de la tanda y **no se sigue**:
>
> ```sql
> select t as tabla_que_falta from unnest(array[
>     'app_settings', 'audit_logs', 'chat_conversation_members', 'chat_conversations',
>     'chat_messages', 'china_commission_rates', 'china_document_types', 'china_quote_units',
>     'china_unit_documents', 'china_unit_state_allowed_roles', 'china_unit_state_history', 'china_unit_state_requirements',
>     'china_unit_state_transitions', 'china_unit_states', 'china_unit_transport', 'china_units',
>     'contact_categories', 'contact_companies', 'contact_company_categories', 'contact_people',
>     'contact_person_categories', 'customs_declaration_vehicles', 'customs_declarations', 'document_types',
>     'event_recipients', 'events', 'expense_categories', 'flow_settings',
>     'flow_transport_carriers', 'flow_transport_ports', 'follow_ups', 'help_link_hidden',
>     'help_links', 'lead_advisors', 'lead_favorites', 'lead_origins',
>     'lead_phones', 'lead_portal_access', 'lead_strikethroughs', 'lead_tag_assignments',
>     'lead_tags', 'leads', 'notifications', 'opportunities',
>     'opportunity_state_history', 'part_box_sizes', 'part_conditions', 'part_document_types',
>     'part_item_documents', 'part_item_notes', 'part_item_state_history', 'part_items',
>     'part_logistics_brackets', 'part_origin_countries', 'part_project_payments', 'part_projects',
>     'part_purchases', 'part_quote_lines', 'part_quote_settings', 'part_quotes',
>     'part_state_allowed_roles', 'part_state_requirements', 'part_state_transitions', 'part_states',
>     'part_transport_modes', 'part_type_box_rates', 'part_types', 'permissions',
>     'pipeline_stages', 'pipeline_transitions', 'pipelines', 'ports',
>     'profiles', 'push_subscriptions', 'quote_attachments', 'quote_card_template_versions',
>     'quote_comments', 'quote_depreciation_factors', 'quote_favorites', 'quote_formula_versions',
>     'quote_invoices', 'quote_reports', 'quote_revisions', 'quotes',
>     'role_permissions', 'roles', 'sales', 'share_templates',
>     'shipment_vehicles', 'shipments', 'tasks', 'tax_ice_brackets',
>     'tax_vehicle_types', 'transport_rates', 'transport_routes', 'trash_batches',
>     'user_roles', 'vehicle_bodywork', 'vehicle_documents', 'vehicle_expenses',
>     'vehicle_follow_ups', 'vehicle_interests', 'vehicle_leads', 'vehicle_note_documents',
>     'vehicle_notes', 'vehicle_payments', 'vehicle_reservations', 'vehicle_state_allowed_roles',
>     'vehicle_state_history', 'vehicle_state_requirements', 'vehicle_state_transition_allowed_roles', 'vehicle_state_transitions',
>     'vehicle_states', 'vehicle_transport', 'vehicles', 'visited_items',
>     'web_advisor_queue', 'web_article_categories', 'web_articles', 'web_contact_requests',
>     'web_events', 'web_faqs', 'web_settings', 'web_testimonials'
> ]) as t where to_regclass('public.' || t) is null;
> -- esperado: 0 filas
> ```
>
> **Cómo se aplica.** Un solo `BEGIN … COMMIT` con `SET LOCAL lock_timeout = '5s'`, **idempotente** (`DROP POLICY IF EXISTS` + `CREATE POLICY`, y
> `CREATE OR REPLACE FUNCTION`: se puede volver a correr). `CREATE POLICY` toma **ACCESS EXCLUSIVE** sobre cada tabla hasta el `COMMIT` (125 tablas): aplicarla en un
> momento tranquilo. Si una transacción larga tiene una tabla, salta el `lock_timeout` y **la migración se revierte entera**; se reintenta.
>
> **El `lock_timeout` de 5 s acota CADA espera, no el total (I4).** La migración toma los locks de a uno y los retiene hasta el `COMMIT`, y `storage.objects` va **al final**,
> cuando ya tiene las 124 tablas: cada espera de casi 5 s ocurre con todas las anteriores cerradas para todos (medido: `CREATE POLICY` toma `AccessExclusiveLock`, y
> `DROP POLICY IF EXISTS` también), y los pedidos nuevos a la tabla esperada se encolan detrás del lock pendiente. Lo normal es que tarde milisegundos. Para que lo peor tenga tope:
>
> ```sql
> -- 1. JUSTO ANTES (sólo lectura): ninguna transacción de más de 2 s abierta. Si sale alguna, esperá o resolvela; no apliques encima.
> select pid, now() - xact_start as abierta_hace, state, left(query, 80) as consulta
>   from pg_stat_activity
>  where datname = current_database() and pid <> pg_backend_pid() and xact_start < now() - interval '2 s'
>  order by xact_start;
> -- esperado: 0 filas
> show server_version_num;
> -- 2. Si dice 170000 o más (PG17), en la MISMA sesión y ANTES de correr el archivo, un tope para toda la transacción (`transaction_timeout`
> --    existe sólo desde PG17; en una versión anterior el comando falla y no se pone):
> set transaction_timeout = '30s';
> ```
>
> Si salta el `transaction_timeout`, la transacción se revierte entera, igual que con el `lock_timeout`; se reintenta en otro momento.
>
> **Pre-vuelo (sólo lectura, ANTES).** Las diez RPC tienen que tener el cuerpo que la migración copia (si no coincide, producción tiene otro cuerpo: no sigas, la
> migración lo pisaría). Los `md5` de `prosrc` de la base local son:
>
> ```sql
> select proname, md5(prosrc) from pg_proc
>  where pronamespace = 'public'::regnamespace
>    and proname in ('grant_lead_portal_access', 'revoke_lead_portal_access', 'confirm_web_contact', 'link_web_contact_to_lead', 'next_invoice_number',
>                    'web_purge_old_events', 'web_anonymize_stale_contact_requests', 'web_expire_stale_requests', 'trash_purge_due', 'trash_storage_gc_dispatch')
>  order by proname;
> -- esperado ANTES (los de la base local):
> --   confirm_web_contact                   0fc6a5431fc2210cc526086209dcedd6
> --   grant_lead_portal_access              9b1fe3521875ff55e19b00b51c9b5718
> --   link_web_contact_to_lead              ee09ffeb844fdf9e6e6809707dca0ae3
> --   next_invoice_number                   498f7b8366ac7a89ebb357710caa0a0f
> --   revoke_lead_portal_access             04cb2f122d65727d0779dfd0fca1a505
> --   trash_purge_due                       5e6570196dace199fd0b0f7a3e747ede
> --   trash_storage_gc_dispatch             29d49be4c20c41818f1323ab9c16ba3c
> --   web_anonymize_stale_contact_requests  20eea08baeb5edd603a9ea4de71ae008
> --   web_expire_stale_requests             9d440d5f7410d95a8f01d5181641f3d2
> --   web_purge_old_events                  34a3a7bbe7bae74189ee7a0115a48a1c
> select role, count(*) filter (where is_blocked) as bloqueados, count(*) as total from public.profiles group by role order by role;
> -- informativo: cuántos bloqueados hay hoy por rol (a ésos se les cierra la API)
> select count(*) as usuarios_de_auth_sin_perfil from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id);
> -- esperado: 0 (m4). La RLS cuenta como BLOQUEADO a quien no tiene fila en `profiles`: un usuario de Auth sin perfil perdería TODO lo que lee. En local hay 0 y el
> -- trigger `handle_new_user` crea la fila; en producción no está comprobado. Si sale alguno, creale el perfil ANTES o ese usuario queda sin acceso.
> ```
>
> **Comprobación de sólo lectura, antes y después** (la misma consulta):
>
> ```sql
> -- 1. los candados
> select count(*) from pg_policies
>  where policyname like '%: no bloqueado%' or policyname like 'no\_bloqueado\_%';
> -- esperado ANTES: 0   ·   DESPUÉS: 170
> -- 2. las RPC con la guarda como PRIMERA sentencia
> select count(*) from pg_proc
>  where pronamespace = 'public'::regnamespace
>    and proname in ('grant_lead_portal_access', 'revoke_lead_portal_access', 'confirm_web_contact', 'link_web_contact_to_lead', 'next_invoice_number',
>                    'web_purge_old_events', 'web_anonymize_stale_contact_requests', 'web_expire_stale_requests', 'trash_purge_due', 'trash_storage_gc_dispatch')
>    and regexp_replace(prosrc, '^.*?\mbegin\M', '', 'i') ~* '^\s*perform\s+public\.assert_not_blocked\(\)\s*;';
> -- esperado ANTES: 0   ·   DESPUÉS: 10
> -- 3. puertas abiertas sin candado (una política permisiva para authenticated, por comando, sin una RESTRICTIVE que mire caller_is_blocked), sin el catálogo de venta
> select count(*) from (
>   select distinct p.schemaname || '.' || p.tablename || ':' || c as d
>     from pg_policies p
>    cross join lateral unnest(case when p.cmd = 'ALL' then array['SELECT','INSERT','UPDATE','DELETE'] else array[p.cmd] end) c
>    where p.schemaname in ('public', 'storage') and p.permissive = 'PERMISSIVE'
>      and (p.roles && array['authenticated', 'public']::name[])
>      and btrim(coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) not in ('false', 'false false')
>      and p.tablename not in ('catalog_vehicles', 'catalog_vehicle_images', 'catalog_vehicle_files', 'catalog_categories',
>                              'office_vehicles', 'office_vehicle_images', 'dealer_vehicles', 'dealer_vehicle_images')
>      and not exists (
>        select 1 from pg_policies r
>         where r.schemaname = p.schemaname and r.tablename = p.tablename and r.permissive = 'RESTRICTIVE'
>           and (r.cmd = c or r.cmd = 'ALL') and (r.roles && array['authenticated', 'public']::name[])
>           and (coalesce(r.qual, '') || ' ' || coalesce(r.with_check, '')) like '%caller_is_blocked%')
> ) x;
> -- esperado ANTES: 392 (la base local; si da otro número, producción tiene otras políticas: no es un error de la migración, pero revisalo)   ·   DESPUÉS: 0
> ```
>
> **Qué mirar después de aplicarla.** Con una sesión de un usuario activo, la cadena de Logística, `/vehiculos`, `/leads` y `/cotizaciones` responden como antes
> (la migración está medida a 50.000 vehículos: mismos planes, buffers +2 a +40; `scripts/medicion-bloqueo-api.sql`). Con una sesión de un bloqueado, la API da
> listas vacías y 42501 al escribir; `/bloqueado` se muestra (lee su fila de `profiles`). **Si una consulta de un activo se vuelve lenta o da `500` a los 8 s**, es el
> candado: la forma `(SELECT caller_is_blocked())::integer <> 1` es la medida, no la cambies por un `NOT …` (ver `DECISIONES.md`).
>
> **Rollback (I5): dentro de una transacción con `lock_timeout`, y con `20261105150000` revertida ANTES.** Un `DROP POLICY` que espera detrás de una transacción larga encola sin
> tope a todo lo que pida esa tabla, así que el rollback también va en `BEGIN … COMMIT` con `SET LOCAL lock_timeout`. Si ya se aplicó `20261105150000` (abajo), **se revierte primero**:
> sus funciones llaman a `caller_is_blocked()`, y soltarlo antes las rompería en la primera llamada. Las diez RPC pueden quedarse (para un no bloqueado la línea de la guarda es
> transparente) o volver al cuerpo de antes: **nueve vuelven EXACTAS** con el mismo `CREATE OR REPLACE` sin la línea `PERFORM public.assert_not_blocked();` (los `md5` de arriba);
> **`trash_storage_gc_dispatch` NO**: la migración le sumó un bloque `BEGIN … EXCEPTION` interno para que el guardia quedara antes del handler, y quitar la línea deja ESE cuerpo (`md5`
> `b85d4515af8063d415677b6eba73c214`, no el original `29d49be4c20c41818f1323ab9c16ba3c`). Para volver al byte exacto, este es su cuerpo de antes, el de
> `supabase/migrations/20261007120000_esquema.sql:24196-24232` (la 24233 es un blanco):
>
> ```sql
> CREATE OR REPLACE FUNCTION public.trash_storage_gc_dispatch() RETURNS void
>     LANGUAGE plpgsql SECURITY DEFINER
>     SET search_path TO 'public'
>     AS $$
> declare
>   v_url     text;
>   v_secret  text;
>   v_pending integer;
> begin
>   select count(*) into v_pending from public.storage_gc_queue;
>   if v_pending = 0 then
>     return;
>   end if;
>
>   select decrypted_secret into v_url
>     from vault.decrypted_secrets where name = 'trash_storage_gc_url';
>   select decrypted_secret into v_secret
>     from vault.decrypted_secrets where name = 'trash_storage_gc_secret';
>
>   if v_url is null or v_secret is null then
>     raise warning 'trash_storage_gc_dispatch: faltan los secretos de vault (trash_storage_gc_url / trash_storage_gc_secret). % objeto(s) esperando en storage_gc_queue.', v_pending;
>     return;
>   end if;
>
>   perform net.http_post(
>     v_url,
>     '{}'::jsonb,
>     '{}'::jsonb,
>     jsonb_build_object('Content-type', 'application/json',
>                        'Authorization', 'Bearer ' || v_secret),
>     10000
>   );
> exception
>   when others then
>     raise warning 'trash_storage_gc_dispatch: %', sqlerrm;
> end;
> $$;
> ```
>
> ```sql
> BEGIN;
> SET LOCAL lock_timeout = '5s';
> -- 1. los candados: correr lo que devuelve este SELECT (copiar las filas y pegarlas acá, dentro de la transacción):
> select format('DROP POLICY %I ON %I.%I;', policyname, schemaname, tablename) from pg_policies
>  where policyname like '%: no bloqueado%' or policyname like 'no\_bloqueado\_%';
> -- 2. (opcional) el CREATE OR REPLACE de arriba, con el cuerpo original de trash_storage_gc_dispatch
> -- 3. el ayudante, AL FINAL (las políticas lo nombran):
> DROP FUNCTION public.caller_is_blocked();
> COMMIT;
> -- verificar: el conteo de candados de «Comprobación de sólo lectura» da 0.
> ```
>
> Detalle, la comparación de las tres formas y la medición: [`DECISIONES.md`](DECISIONES.md), 2026-11-05.

> **⚠ Las lecturas DEFINER de un bloqueado y el cierre de sesiones (2026-11-05): una migración nueva, DESPUÉS de `20261105140000`, que no bloquea ninguna tabla.**
> `20261105150000_bloqueo_api_lecturas.sql` — redefine **14 funciones** `SECURITY DEFINER`; las **trece de lectura** con `CREATE OR REPLACE` (mismo cuerpo, firma, `search_path`, volatilidad y ACL; `diff` de
> `pg_get_functiondef`: sólo las líneas de la guarda): las **trece de lectura** (`get_lead_phone`, `get_lead_phones`, `get_vehicle_margin`, `get_vehicle_estimate`,
> `vehicle_reservation_summary`, `vehicle_waits`, `vehicle_wait_status`, `china_unit_waits`, `china_unit_wait_status`, `_vehicle_customs_fact`, `_vehicle_parts_wait`,
> `_vehicle_bodywork_fact`, `storage_object_refcount`) devuelven NULL, `false` o cero filas a un bloqueado (nunca levantan: `leads_safe` llama a `get_lead_phone` por fila) y lo de
> siempre a un activo; y **`set_user_blocked(…, true)` borra las `auth.sessions` del usuario** (el refresh token cae por CASCADE) **sin que el bloqueo dependa de eso**: la marca de `is_blocked` se aplica siempre y el
> borrado va en su propio bloque; si falla (falta de permiso de `postgres` sobre `auth.sessions`, u otro error de `auth`), la persona queda bloqueada igual, la función **devuelve `false`** y la pantalla de Equipo le avisa al
> dueño que las sesiones siguen abiertas. Por eso `set_user_blocked` pasa de `void` a `boolean`: `DROP FUNCTION IF EXISTS` + `CREATE FUNCTION` (con `REVOKE … FROM PUBLIC` y `FROM anon`: una función NUEVA nace con EXECUTE para PUBLIC). No hay ban en
> Auth: el bloqueado vuelve a entrar y ve `/bloqueado`; desbloquear no toca sesiones; el JWT que ya tenga vale hasta su vencimiento (3600 s), con la API cerrada por los candados. Un solo `BEGIN … COMMIT`, **idempotente**, sin
> `lock_timeout` (no toma locks de tabla). Una dependencia dura: **llama a `caller_is_blocked()`**, así que va después de `20261105140000`.
>
> **Pre-vuelo (sólo lectura, ANTES; el primero es INFORMATIVO: dice qué caso es, no impide aplicar).**
>
> ```sql
> -- 1. INFORMATIVO: ¿puede el dueño de set_user_blocked borrar sesiones? (no se pudo comprobar en Supabase alojado: en local es true/true/true/postgres)
> select has_table_privilege('postgres', 'auth.sessions', 'DELETE') as borra_sesiones,
>        has_table_privilege('postgres', 'auth.refresh_tokens', 'DELETE') as borra_refresh_tokens,
>        (select rolbypassrls from pg_roles where rolname = 'postgres') as postgres_salta_rls,
>        (select pg_get_userbyid(proowner) from pg_proc where oid = 'public.set_user_blocked(uuid, boolean, text)'::regprocedure) as dueño_de_la_funcion;
> -- Qué pasa en cada caso (la migración se aplica en los dos; el BLOQUEO no depende de esto):
> --   true | true | true | postgres  → bloquear bloquea y cierra las sesiones: `set_user_blocked` devuelve true. Es lo medido en local.
> --   borra_sesiones = false (o `postgres_salta_rls` = false, o el dueño no es postgres) → bloquear BLOQUEA IGUAL (la API queda cerrada por los
> --     candados), pero NO cierra las sesiones: la función devuelve false, anota `sessions_closed: false` en `audit_logs` y la pantalla de Equipo
> --     avisa al dueño que las sesiones siguen abiertas y pueden renovarse (el JWT vence en 1 hora, pero el refresh token sigue
> --     sirviendo para sacar JWT nuevos, que los candados dejan sin datos). No hay endpoint admin de GoTrue que las cierre por id sin banear: el
> --     camino es ese aviso. Si querés cerrarlas igual: darle el permiso desde el panel (`grant delete on auth.sessions to postgres;` como
> --     `supabase_admin`) y volver a bloquear, o banear a mano desde el panel de Auth (pierde la pantalla `/bloqueado`).
> -- 2. las catorce con el cuerpo que la migración copia (si no coincide, producción tiene otro cuerpo: no sigas, la migración lo pisaría):
> select proname, md5(prosrc) from pg_proc
>  where pronamespace = 'public'::regnamespace and proname in ('get_lead_phone', 'get_lead_phones', 'get_vehicle_margin', 'get_vehicle_estimate', 'vehicle_reservation_summary', 'vehicle_waits', 'vehicle_wait_status', 'china_unit_waits', 'china_unit_wait_status', '_vehicle_customs_fact', '_vehicle_parts_wait', '_vehicle_bodywork_fact', 'storage_object_refcount', 'set_user_blocked')
>  order by proname;
> -- esperado ANTES (los de la base local):
> --   _vehicle_bodywork_fact         7fd030ef7bf3c68ab3b22b0b7d24a606
> --   _vehicle_customs_fact          13f5122cdf55fdecceb06feea0c54a98
> --   _vehicle_parts_wait            001d235c93aab4a94b8d31ee5841cf62
> --   china_unit_wait_status         a6d709c14379e3e0d513b9604ccafceb
> --   china_unit_waits               ab55ae2624e6a9b44d8ce70f32895031
> --   get_lead_phone                 ebbfe1a23ee504a201810702ac8123a2
> --   get_lead_phones                bfc0e38bdf7b4415f9eda545cf4bb03f
> --   get_vehicle_estimate           5993d981eae773b751214a7b0ffe7db6
> --   get_vehicle_margin             8957fcded57914f9126174de2c65871b
> --   set_user_blocked               f8f07a56bacf36cf10b4045e96a32cb3
> --   storage_object_refcount        3b72ba57d99939c15f226bd148752237
> --   vehicle_reservation_summary    83e85f3429f51b6c9fbe7dc9aaad6423
> --   vehicle_wait_status            f0ecfa6015b71d9d3b9d9551685cd58c
> --   vehicle_waits                  4b43301fb3bca2992d4628780ccb02cd
> -- 3. que 20261105140000 esté aplicada: tiene que devolver una fila
> select proname from pg_proc where pronamespace = 'public'::regnamespace and proname = 'caller_is_blocked';
> ```
>
> **Comprobación de sólo lectura, DESPUÉS** (la misma consulta del punto 2, y un conteo):
>
> ```sql
> -- los md5 de DESPUÉS:
> --   _vehicle_bodywork_fact         c432389e4bb5f325a357859ecfc8eee2
> --   _vehicle_customs_fact          25c6b365470fe6fcf0aadfaea8589942
> --   _vehicle_parts_wait            5429000438d9aee668090eaa44932165
> --   china_unit_wait_status         dc9670305e8e0e277202c30929bc6598
> --   china_unit_waits               3ed2454894de190e89e3613133db6c54
> --   get_lead_phone                 4f8bc013aa97eb03ab828c86f5eecb16
> --   get_lead_phones                eebf796d52c20523df248b9c77a9e794
> --   get_vehicle_estimate           3ffa2bfe4b6a2197a8ab6c8b6739bb9f
> --   get_vehicle_margin             b85c0b7c854986368d21185f4bceee83
> --   set_user_blocked               c97ba0c9eac31725aeee8c4e0bca82dd
> --   storage_object_refcount        198b3b913a6dc56fd86cc0f157fac935
> --   vehicle_reservation_summary    a47eaa6d7f56f11decd2342baa15da15
> --   vehicle_wait_status            07903a6def8582fc121c7077b8c34cd0
> --   vehicle_waits                  51289f2c244361925a34646e0f7c4698
> select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ 'caller_is_blocked' and proname <> 'caller_is_blocked';
> -- esperado ANTES: 0   ·   DESPUÉS: 13
> -- anon NO ejecuta ninguna (las guardas dejan pasar sin auth.uid(), y anon no tiene): incluye set_user_blocked, que nace NUEVA con EXECUTE para PUBLIC
> -- y la migración se lo quita.
> select p.proname from pg_proc p
>  where p.pronamespace = 'public'::regnamespace
>    and p.proname in ('get_lead_phone', 'get_lead_phones', 'get_vehicle_margin', 'get_vehicle_estimate', 'vehicle_reservation_summary', 'vehicle_waits', 'vehicle_wait_status', 'china_unit_waits', 'china_unit_wait_status', '_vehicle_customs_fact', '_vehicle_parts_wait', '_vehicle_bodywork_fact', 'storage_object_refcount', 'set_user_blocked', 'caller_is_blocked')
>    and has_function_privilege('anon', p.oid, 'EXECUTE');
> -- esperado ANTES y DESPUÉS: 0 filas
> select proacl from pg_proc where oid = 'public.set_user_blocked(uuid, boolean, text)'::regprocedure;
> -- esperado DESPUÉS: {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} (sin «=X/postgres», que es PUBLIC)
> ```
>
> **Qué mirar después.** Con una sesión de un activo, la lista de leads y la ficha (`/leads`, `/leads/<id>`, el teléfono completo en los suyos), la cadena de Logística y la ficha de un
> vehículo responden como antes; **medido a 50.000 leads y 50.000 vehículos** (`scripts/medicion-bloqueo-lecturas.sql`), la lista y el contador de `leads_safe`, la cadena y el panel de
> operaciones quedan igual (×0,9 a ×1,07), y proyectar el teléfono de TODO el ámbito cuesta ~17 µs por fila más (1,75 → 2,62 s a 50.000), algo que ninguna pantalla hace. Con una sesión de
> un bloqueado, `get_lead_phone` da `null` y las listas dan vacío; **al bloquear a alguien (en producción, con un usuario de prueba, y desbloquearlo)** `select count(*) from auth.sessions
where user_id = '<id>'` pasa de ≥ 1 a 0, y el usuario puede volver a iniciar sesión y ve `/bloqueado`.
>
> **Rollback.** Los 14 `CREATE OR REPLACE` sin la guarda (cada función está entera en la migración: quitar la línea `IF auth.uid() IS NOT NULL AND public.caller_is_blocked() …` o el
> `AND (auth.uid() IS NULL OR …)`; `vehicle_reservation_summary` vuelve a su `select jsonb_build_object(…) from … where …`; `set_user_blocked` vuelve a `void` con `DROP FUNCTION public.set_user_blocked(uuid, boolean, text)` y su `CREATE FUNCTION` de antes —sin el `if p_blocked then begin delete from auth.sessions … end if;`—, más `REVOKE ALL … FROM PUBLIC` y `FROM anon`; la acción `setUserBlocked` del código nuevo lee un `boolean`, con `void` el aviso simplemente no aparece).
> Los `md5` de ANTES de arriba son los de ese estado. Para un activo la guarda es transparente: se puede dejar. **Va ANTES del rollback de `20261105140000`**, no después.
>
> Detalle, la medición y qué no se cerró: [`DECISIONES.md`](DECISIONES.md), 2026-11-05 («Bloquear cierra las sesiones…»); `PLAN.md`.

> **⚠ El bloqueo en el catálogo China y Oficina (2026-11-05): una migración nueva, que NO depende de código ni de ninguna otra de esta guía.**
> `20261105130000_catalogo_bloqueo.sql` — 18 `ALTER POLICY` que suman la condición de dealer,
> `AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true)`,
> a las políticas de escritura del catálogo China (`catalog_vehicles`, `catalog_vehicle_images`, `catalog_vehicle_files`,
> `catalog_categories`, y los buckets `catalog` —sus **seis**, los dos juegos repetidos— y `catalog-files`) y de Oficina (`office_vehicles`,
> `office_vehicle_images` y el bucket `office`). Desde ahí un admin o dueño bloqueado no escribe por la API; la lectura, la vitrina y el asesor quedan
> igual. **Toca políticas que ya corren en producción** (las 18 existen desde antes del aplastado). En el orden va **después de `20261105120000`**
> por fecha, pero no la necesita: se puede aplicar sola, antes o después del código, porque ninguna pantalla deja entrar a un bloqueado. Un solo
> `BEGIN … COMMIT` que **se puede volver a correr** (`ALTER POLICY` fija la expresión: dos pasadas dejan lo mismo).
>
> Comprobación de sólo lectura (la misma consulta antes y después):
>
> ```sql
> select count(*) from pg_policies
>  where cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
>    and ((schemaname = 'public' and tablename in ('catalog_vehicles', 'catalog_vehicle_images', 'catalog_vehicle_files',
>                                                   'catalog_categories', 'office_vehicles', 'office_vehicle_images'))
>      or (schemaname = 'storage' and tablename = 'objects'
>          and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ 'bucket_id = ''(catalog|catalog-files|office)''::text'))
>    and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) not like '%is_blocked%';
> -- esperado ANTES de aplicarla: 18   ·   DESPUÉS: 0
> select count(*) from pg_policies
>  where cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
>    and ((schemaname = 'public' and tablename in ('catalog_vehicles', 'catalog_vehicle_images', 'catalog_vehicle_files',
>                                                   'catalog_categories', 'office_vehicles', 'office_vehicle_images'))
>      or (schemaname = 'storage' and tablename = 'objects'
>          and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ 'bucket_id = ''(catalog|catalog-files|office)''::text'));
> -- esperado: 18 antes y después (si antes da otro número, producción no tiene las políticas que la migración altera: no sigas)
> ```
>
> Rollback: el mismo `ALTER POLICY` con la expresión de antes (al pie de la cabecera de la migración). Detalle: [`DECISIONES.md`](DECISIONES.md),
> 2026-11-05.

> **⚠ P4 «Sacar de la papelera y reintentar» (2026-10-31): una migración nueva, ANTES del código.**
> `20261031120000_papelera_en_el_cotizador.sql` — dos índices parciales sobre las filas de la papelera, `vehicle_trash_lookup`
> (DEFINER de sólo lectura, sin `EXECUTE` para `anon`) y `trash_restore_preview` redefinida (bloquea el listado repetido y dice qué
> vuelve). Un solo `BEGIN … COMMIT`, re-ejecutable (`IF NOT EXISTS`, `CREATE OR REPLACE`). Con el código antes que la migración, el
> cotizador dice «No se pudo comprobar si el lote ya está en la base» en cada lote que no está vivo, hasta aplicarla. Comprobación de
> sólo lectura, después: `select has_function_privilege('anon', 'public.vehicle_trash_lookup(text, public.auction_platform, text)', 'execute');`
> tiene que dar `f`. Rollback: al pie de la cabecera de la migración.

> **⚠ Compra dealer USA (2026-10-30): dos migraciones nuevas, y cada una va ANTES del código que la usa.**
> Son posteriores al aplastado y se aplican como las demás de esta guía, **en este orden**:
>
> 1. `20261030120000_compra_directa_usa.sql` — el origen `dealer` en `quotes` y en `quote_formula_versions`, la columna
>    `dealer_container`, los CHECK que la dejan sólo preventa y sin vehículo, la v1 de su fórmula (23 claves) y los seis ajustes de
>    presentación de `app_settings`.
> 2. `20261030130000_tarjeta_compra_directa_usa.sql` — `dealer` en `qctv_import_source_chk`, el validador y `quote_card_template_save_draft`,
>    y la v1 de su plantilla de tarjeta.
> 3. `20261030140000_tarjeta_compra_directa_usa_v2.sql` — la v2 de la plantilla de tarjeta (contenedor arriba, título en el banner); archiva la v1.
>    Idempotente. Las cotizaciones ya guardadas siguen en la v1 hasta que se editen y guarden.
> 4. Recién entonces, el código.
>
> Cada una es un solo `BEGIN … COMMIT` y **no se vuelve a correr** (el `ADD COLUMN` y los `ADD CONSTRAINT` fallan la segunda vez; las dos
> filas v1 sí llevan `WHERE NOT EXISTS`). Comprobación de sólo lectura, después de aplicarlas: una fila publicada por serie.
>
> ```sql
> select 'formula' as tabla, version, status from quote_formula_versions where import_source = 'dealer'
> union all
> select 'tarjeta', version, status from quote_card_template_versions where import_source = 'dealer';
> -- esperado: dos filas, versión 1, status published
> ```
>
> Si el código llega **antes** que la 1: la opción «Compra dealer USA» del cotizador queda deshabilitada («Falta publicar la fórmula…») y
> USA, China y Oficina siguen igual; la fórmula de dealer es opcional en `getPublishedFormulaVersions` justamente para eso. Si llega antes que la
> 2: una compra dealer se guarda con `card_template_version_id` en `NULL` y su tarjeta muestra «no disponible» hasta aplicarla (se resuelve
> sola al aplicarla: una tarjeta con `NULL` lee la v1 del origen). Detalle: [`DECISIONES.md`](DECISIONES.md), 2026-10-30.

> **⚠ Clave de origen de los vehículos USA (2026-10-30): una migración nueva, ANTES del código, y una consulta de sólo lectura ANTES de la migración.**
> `20261030150000_clave_origen_vehiculos.sql` agrega `vehicles.source_key` (la deriva un trigger de `source_url`), su índice y rellena las filas que
> ya existen. Es posterior al aplastado y se aplica como las demás de esta guía. En este orden:
>
> 1. **Pre-vuelo, en el SQL Editor de producción (sólo SELECT):** `scripts/auditoria-vehiculos-origen.sql`, **un bloque por vez**. Dice cuántas filas IAAI
>    tienen `lot` = itemID de su URL, cuántos listados están guardados dos veces, cuántas filas quedarán sin clave y cuántas filas hay por host (la búsqueda
>    vieja perdía vehículos desde las 1000). **No bloquea la migración** (el índice no es único); sirve para saber cuánto hay que limpiar a mano después.
> 2. **La migración, en un momento tranquilo.** Toma ACCESS EXCLUSIVE sobre `vehicles` hasta el `COMMIT`: `ADD COLUMN`, el relleno y el índice. El relleno va por
>    lotes de 5.000 pero comparten la transacción (como toda migración de acá), así que ordenan el trabajo y no acortan el bloqueo. Con 50.000 filas en el
>    ensayo local tardó ~17 s (la mayor parte, el relleno); producción tiene bastantes menos. Con los triggers de usuario apagados: **no escribe en `audit_logs`
>    ni mueve `updated_at`**. Es un solo `BEGIN … COMMIT` y se puede volver a correr (`IF NOT EXISTS`, relleno idempotente).
> 3. **Leer los `NOTICE` que imprime**: vehículos con clave de Copart / de IAAI, sin `source_url`, con una URL que no identifica un listado (quedan en `NULL`),
>    IAAI con `lot` = itemID y **listados repetidos entre las filas vivas**. No fusiona ni borra nada: decidir cuál es la fila buena es de una persona (el bloque 2
>    de la auditoría las lista con ids, lotes y fechas).
> 4. **Comprobación de sólo lectura, después:**
>
> ```sql
> select count(*) filter (where source_url is not null and source_key is null) as url_sin_clave,
>        count(*) filter (where source_key is not null)                         as con_clave
>   from vehicles;
> -- url_sin_clave = «URL que no identifica un listado» del NOTICE; con_clave = copart + iaai
> select indexdef from pg_indexes where indexname = 'idx_vehicles_source_key';
> -- esperado: btree (source_key) WHERE deleted_at IS NULL AND source_key IS NOT NULL — sin UNIQUE
> ```
>
> 5. Recién entonces, el código.
>
> Si el código llega **antes**: el lookup falla con «column vehicles.source_key does not exist», que el panel muestra como «No se pudo comprobar si el lote ya está
> en la base» con «Comprobar de nuevo» y, como salida secundaria, «Crear manualmente»; **no ofrece importar**, así que no gasta scrapes ni crea duplicados por su
> cuenta. Se arregla aplicando la migración. Si el código viejo sigue andando después de la migración: ignora la columna y el trigger igual la mantiene.
> **Rollback** (no se pierde ningún dato propio): `DROP TRIGGER trg_vehicles_source_key ON vehicles; DROP FUNCTION vehicles_set_source_key();
DROP INDEX idx_vehicles_source_key; ALTER TABLE vehicles DROP COLUMN source_key; DROP FUNCTION vehicle_source_key(text);`. Detalle: [`DECISIONES.md`](DECISIONES.md), 2026-10-30.

> **⚠ Escala de dos lecturas de `vehicles` (2026-10-30): dos migraciones nuevas, ANTES del código, sin consulta previa.**
> Son posteriores al aplastado y se aplican como las demás de esta guía, después de `20261030150000`, en este orden:
>
> 1. `20261030160000_precio_publico_por_lotes.sql` — `apply_vehicle_public_prices(text, jsonb)` (la versión por lote de `apply_vehicle_public_price`, misma
>    clave `vehicles.showcase.write`) y tres índices parciales `(id) WHERE deleted_at IS NULL` en `vehicles`, `catalog_vehicles` y `office_vehicles`. No toca datos.
> 2. `20261030170000_facetas_filtro_vehiculos.sql` — `vehicle_filter_facets()` (INVOKER) y tres índices parciales de `vehicles` sobre `fuel_type`, `drivetrain` y
>    `title_code`. No toca datos.
> 3. Recién entonces, el código.
>
> Cada una es un solo `BEGIN … COMMIT` y se puede volver a correr (`CREATE OR REPLACE`, `IF NOT EXISTS`). Los `CREATE INDEX` toman un bloqueo de escritura corto
> sobre cada tabla (producción tiene pocos miles de filas; con 50.000 en el ensayo local fueron segundos). Comprobación de sólo lectura, después:
>
> ```sql
> select proname, prosecdef from pg_proc where proname in ('apply_vehicle_public_prices', 'vehicle_filter_facets');
> -- esperado: dos filas; apply_vehicle_public_prices con prosecdef = true, vehicle_filter_facets con false
> select indexname from pg_indexes where indexname like 'idx_%_live_%' order by 1;
> -- esperado: idx_catalog_vehicles_live_id, idx_office_vehicles_live_id, idx_vehicles_live_drivetrain,
> --           idx_vehicles_live_fuel_type, idx_vehicles_live_id, idx_vehicles_live_title_code
> select * from vehicle_filter_facets();
> -- esperado: una fila con los valores distintos de las tres columnas entre los vehículos vivos
> ```
>
> Si el código llega **antes** que la 1: guardar `/configuracion/sitio-web`, publicar una fórmula o mover el dólar devuelve «USA: ninguna de las N filas se
> repreció; el primer lote no se pudo escribir (function … does not exist)» y, si se estaba prendiendo el interruptor de rangos, lo deja apagado; ningún precio
> queda a medias (el primer lote ya falla). Si llega antes que la 2: `/vehiculos` carga igual, sin los grupos Combustible / Tracción / Título del panel de filtros,
> y la consola del servidor dice por qué. El código viejo contra el esquema nuevo no usa ninguna de las dos funciones.
> **Rollback** (no se pierde ningún dato): `DROP FUNCTION apply_vehicle_public_prices(text, jsonb); DROP FUNCTION vehicle_filter_facets(); DROP INDEX` de los seis
> índices de arriba. Detalle: [`DECISIONES.md`](DECISIONES.md), 2026-10-30 («repreciar todo y las opciones del filtro»).

## Índice

1. [Antes de tocar nada](#1-antes-de-tocar-nada) — traer lo último y ver el diff real.
2. [Consultas de sólo lectura en producción](#2-consultas-de-sólo-lectura-en-producción) — en orden, con su resultado esperado.
   - [2.8 C5 — objetos con prefijo `china/`](#28-c5--objetos-de-vehicle-files-con-prefijo-china-tiene-que-dar-0-tanda-de-flujos) (tanda de flujos).
   - [2A. Ensayo con datos reales](#2a-ensayo-con-datos-reales-en-tu-máquina-antes-de-tocar-producción) — un volcado de producción, restaurado en una base local aparte, con las 40 migraciones encima.
3. [Las ventanas que rompen](#3-las-ventanas-que-rompen-y-el-orden) — qué falla, cuánto dura y el orden que sale de ahí (y [3.8](#38-la-tanda-siguiente-c5-vuelve-a-tocar-las-políticas-de-storage-que-ya-corren-en-producción): lo que C5 le hace a `storage`).
4. [Aplicar](#4-aplicar)
5. [Después: lo que se carga desde la pantalla](#5-después-lo-que-se-carga-desde-la-pantalla)
6. [Prueba de humo](#6-prueba-de-humo-15-minutos)
7. [Si algo sale mal](#7-si-algo-sale-mal)

---

## 1. Antes de tocar nada

### 1.1 Traer lo último, con credenciales

El repositorio es `https://github.com/AndresAlpiri/cli-ip.git` (HTTPS): `git fetch` pide usuario y **token** de acceso personal
(no la contraseña de la cuenta). Hacelo en una terminal tuya, donde estén guardadas tus credenciales:

```bash
cd /home/andres-alpiri/Andres/business-without-name/proyectos/elimportadordevehiculos/ip
git fetch origin
git status -sb
```

Este documento se escribió **sin poder hacer el `fetch`** (la sesión no tenía credenciales), así que su `origin/main` es el último
que había bajado: `015e6cab` (2026-09-23, «ocultar embarques y declaraciones de la interfaz»). Si el `fetch` trae algo más, **lo que
sigue puede estar desactualizado**:

```bash
git log --oneline HEAD..origin/main        # tiene que salir VACÍO
```

Si no sale vacío, alguien subió algo a `origin/main` que este documento no vio: hay que rehacer el diff (1.2) antes de seguir.

### 1.2 El diff real contra `origin/main`, commit por commit

```bash
git log --reverse --format='%h %ad %s' --date=short origin/main..HEAD
git diff --stat origin/main..HEAD | tail -1
# las migraciones que tiene el historial y no tenía origin/main
comm -13 <(git ls-tree --name-only origin/main supabase/migrations/ | xargs -n1 basename | sort) \
         <(ls test/sql-parity/historial-migraciones/ | sort)
```

Tienen que ser **49 commits** y **40 migraciones nuevas**: los 48 de la tabla (46 del trabajo de repuestos y flujos y 2 del cierre) más el que
agrega este documento. Si salen otros, parar y rehacer el análisis de la sección 3.

| Commit     | Fecha | Asunto                                                                                                                                                 | Migraciones que trae                           |
| ---------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `f7f0cbcf` | 01-10 | chore(vscode): color de barra de estado inactiva                                                                                                       | —                                              |
| `a2db9939` | 01-10 | docs(repuestos): diseño de repuestos y flujos configurables                                                                                            | —                                              |
| `c652e5ce` | 01-10 | feat(configuracion): módulo Flujos en la matriz de roles (A1 repuestos)                                                                                | 20261001100000                                 |
| `a39afc36` | 01-10 | fix(cotizaciones): quotes_reject_trashed_anchor no rechaza un touch sin cambio                                                                         | 20261001110000                                 |
| `5f76c28c` | 01-10 | chore(supabase): dejar de versionar el estado local del CLI                                                                                            | —                                              |
| `f8bebb60` | 01-10 | feat(contactos): «Se usa como» en categorías + helper de selector por propósito                                                                        | 20261001120000                                 |
| `92b73192` | 01-10 | feat(logistica): A3 de repuestos-y-flujos — tabla vehicle_transport                                                                                    | 20261001130000                                 |
| `265e05e6` | 01-10 | feat(logistica): A4 de repuestos-y-flujos — tarjeta «Transporte»                                                                                       | 20261001140000                                 |
| `b3b6086d` | 01-10 | feat(logistica): A5a de repuestos-y-flujos — vehicle_state_requirements admite requisitos de dato                                                      | 20261001150000                                 |
| `8f64a93b` | 01-10 | feat(logistica): A5b de repuestos-y-flujos — change_vehicle_state evalúa cantidad, formato y dato                                                      | 20261001160000                                 |
| `177850dd` | 01-10 | fix(logistica): cierra el oráculo de _vehicle_field_is_set y el hueco de anon en pg_default_acl                                                        | 20261001170000                                 |
| `0d4bbfda` | 01-10 | fix(hooks): bloquea git clean y git reset --hard, deja AGENTS.md al día para Codex                                                                     | —                                              |
| `e16184dd` | 01-10 | fix(rbac): rbac-smoke.sql tenía el ROLE_GATE de canConfigStates viejo — admin ya administra flujos desde 20260912110000                                | —                                              |
| `5c53ec0b` | 02-10 | feat(configuracion,vehiculos): A6 de repuestos-y-flujos — UI de requisitos de documento y de dato                                                      | 20261001180000                                 |
| `2ccefdf9` | 02-10 | fix(docs): corrige la entrada de A6 — el FAIL de WEB en verify:leaks no reproduce                                                                      | —                                              |
| `c74e0ef8` | 02-10 | feat(vehiculos,rbac): A7 de repuestos-y-flujos — roles adicionales en el flujo de vehículos (base y espejo)                                            | 20261002100000, 20261002110000                 |
| `a79acd3b` | 02-10 | feat(configuracion): A7b de repuestos-y-flujos — el inspector muestra y edita la regla de roles por transición                                         | —                                              |
| `872733e1` | 02-10 | refactor(cotizaciones): A8 de repuestos-y-flujos — XCell pasa a un núcleo en ui/ y cotizaciones conserva su envoltorio                                 | —                                              |
| `4767ef80` | 02-10 | feat(repuestos): B1 de repuestos-y-flujos — sección por clave, cinco catálogos propios y /repuestos con su guía                                        | 20261002120000, 20261002130000                 |
| `5c6c205d` | 02-10 | fix(entorno): causa probada del FAIL de WEB y del ruido de rbac-smoke — la CLI que hace el db reset; guarda de entorno                                 | —                                              |
| `c1ae5b5b` | 02-10 | feat(repuestos,rbac): B2a de repuestos-y-flujos — base del flujo de repuestos: cuatro tablas, once RPC gemelas y flows.parts.write                     | 20261002140000                                 |
| `02fe1312` | 02-10 | feat(repuestos,configuracion): B2b de repuestos-y-flujos — pestaña Repuestos en /configuracion/flujos (selector, gate por clave, capacidades) y cas…   | 20261002150000                                 |
| `d6603fd1` | 02-10 | feat(db): anon cerrado — red estática sobre migraciones, cierre de 27 RPC y auditoría de producción                                                    | 20261002160000                                 |
| `b6002a0e` | 02-10 | fix(db): cerrar a anon las 36 funciones SECURITY DEFINER de public que ejecutaba por PUBLIC                                                            | 20261002170000                                 |
| `f0ea864e` | 02-10 | test(e2e): repuestos-flujo mide la diferencia en audit_logs, no el total                                                                               | —                                              |
| `f264a38b` | 02-10 | fix(auth): un fallo de la RPC de permisos o roles ya no se lee como «sin permisos»                                                                     | —                                              |
| `4b020506` | 02-10 | feat(repuestos): B3a — proyectos, ítems, historial y notas (la parte de datos de B3)                                                                   | 20261002180000, 20261002190000                 |
| `6f9198f9` | 02-10 | feat(repuestos): B3b — cambio de fase de ítems (change_part_item_state(s)), evaluador de datos y catálogo de campos                                    | 20261002200000, 20261002210000                 |
| `4ec46715` | 02-10 | fix(db): el conflicto de edición concurrente sale por PT409, no 40001                                                                                  | 20261002220000                                 |
| `7dc06c41` | 02-10 | test(e2e): la suite levanta su propio next dev en un puerto propio                                                                                     | —                                              |
| `6afcbe0f` | 02-10 | docs(claude): el e2e levanta su propio servidor, no reaprovecha el del 3000                                                                            | —                                              |
| `36920ad7` | 02-10 | feat(repuestos): B4a — hoja de pedidos, alta de proyecto, lead visible y conteos por fase                                                              | 20261002230000, 20261002240000                 |
| `6339a71e` | 02-10 | feat(repuestos): B4b — detalle de proyecto, hoja editable, drawer con línea de tiempo y borrar repuesto                                                | 20261002250000, 20261002260000                 |
| `680baf72` | 02-10 | feat(repuestos): B5 — llegada del vehículo (marca en vehicle_states, regla de la fecha, dato project.vehicle_arrived y política aditiva de vehicle_…   | 20261002270000                                 |
| `5a936175` | 02-10 | fix(repuestos): un vehículo que terminó en una final sin pasar por la fase de llegada no llegó (B5)                                                    | 20261002280000                                 |
| `4fe48baa` | 02-10 | feat(repuestos): B6 — documentos de los repuestos (part_item_documents, storage por prefijo parts/, refcount y la cuenta real de documentos)           | 20261002290000                                 |
| `953fb774` | 03-10 | feat(repuestos): B7 — compras, pagos del cliente y margen por moneda (part_purchases, part_project_payments, parts.cost.* sólo owner, project.clien…   | 20261002300000                                 |
| `86bc6292` | 03-10 | feat(repuestos): B8 — contenedores y stock (part_projects.kind, mark_part_item_surplus, move_part_item_to_project, part_container_groups, proveedor…   | 20261002310000, 20261002320000                 |
| `2b64fd6f` | 03-10 | test(e2e): abrir y cerrar el drawer de un repuesto se espera por un estado observable (helpers + data-item-state / data-saving)                        | —                                              |
| `00dc96e5` | 03-10 | feat(repuestos): B9 — configuración del cotizador (part_quote_settings, part_logistics_brackets, part_type_box_rates, parts.quote_config.write, sec…   | 20261002330000                                 |
| `1b3efe51` | 03-10 | fix(repuestos): el drawer de un repuesto no se pierde al abrirse entre la action de una celda y su refresh; borrar el repuesto abierto quita su ?item= | —                                              |
| `cc4c1aca` | 03-10 | feat(repuestos): B10 (base) — part_quotes, part_quote_lines, motor puro del cotizador y accept_part_quote (parts.quote.write, config_snapshot, redo…   | 20261002340000, 20261002350000, 20261002360000 |
| `356dcedc` | 03-10 | feat(repuestos): B10b — pantalla del cotizador (/cotizaciones-repuestos/nuevo y /[id]) como la planilla, aceptar con vista previa, sección «Cotizac…   | 20261002370000                                 |
| `30b4b51e` | 03-10 | feat(repuestos): B12 — tarjeta «Repuestos» en la ficha del vehículo (USA y logística), con estado derivado, llegada, cerrado y alta con el vehículo…   | —                                              |
| `5a1aab3e` | 03-10 | docs(repuestos): respuestas del dueño a #3 y #8 de §14; B13 descartado (los proyectos se cargan a mano)                                                | —                                              |
| `fda77f71` | 03-10 | feat(repuestos): B11 — aviso «repuestos en curso» en la papelera: el asesor no puede y el mensaje nombra los repuestos, owner/admin confirman, el l…   | 20261002380000                                 |
| `d64c3f62` | 03-10 | feat(repuestos): cierre del plan — bodega de origen en la cotización, bloqueo de rol en la vista previa de la papelera y e2e del desborde de la ficha  | 20261003100000, 20261003110000                 |
| `43cb602d` | 03-10 | docs(plan): el plan de repuestos y flujos, terminado — pasos con su entrada de DECISIONES y la deuda que dejó                                          | —                                              |

### 1.3 ¿Qué tiene producción hoy?

Dos comprobaciones, las dos de lectura:

1. **La aplicación.** En Vercel (proyecto del panel, `cli-el-importador-de-vehiculos`), el deployment de Production debe venir del
   commit `015e6cab`. Si viene de otro, todo el análisis de la sección 3 hay que rehacerlo contra ese commit.
2. **La base.** Con la CLI instalada (`supabase`, nunca `pnpm dlx supabase`) y el proyecto vinculado:

   ```bash
   supabase link --project-ref baursalbatwztsaevlef
   supabase migration list
   ```

   (El `project-ref` es el que tenía `supabase/.temp/project-ref` en `origin/main`; confirmalo en el panel de Supabase, Settings ›
   General.) La **última** migración aplicada tiene que ser `20260922120000_document_type_reference_counts`, y la columna «Local»
   tiene que mostrar las 40 nuevas sin su par «Remote». Si producción tiene una migración que el repositorio no tiene, o le
   falta una de las anteriores a `20260922120000`: **parar**.

---

## 2. Consultas de sólo lectura en producción

**Dónde:** panel de Supabase del proyecto de producción › SQL Editor. Son todas `SELECT`: no escriben nada, no hace falta
transacción. **Cuándo:** todas **antes** de aplicar ninguna migración. **En este orden** (el de las migraciones, con la auditoría de
`anon` primero porque es la única que deja de servir una vez aplicada `20261002160000`).

Las consultas 2.1 a 2.6 se corrieron contra la base local (con las migraciones de `origin/main` más las nuevas): parsean y dan lo que
dice cada una (A3: 27 filas de backfill, 0 vehículos con dos embarques, 0 sin naviera ni puertos, roles `admin` y `owner`; A5a: 0; A5b: 0 y 0; A7a: 14
filas; B6: 0; la auditoría de `anon` devuelve filas de urgencia 2, 4, 5, 6, 7 y 8). Las dos de 2.7 no se pueden correr: ver ahí.

### 2.1 Auditoría de `anon` — `scripts/auditoria-anon-produccion.sql`

Abrí el archivo, copiá **todo** su contenido (una sola sentencia `SELECT`) y corrélo. Devuelve una fila por hallazgo con las
columnas `urgencia, seccion, objeto, detalle`, de 0 (lo peor) a 8.

- **Por qué antes de aplicar:** las filas de urgencia **0** son las 36 funciones `SECURITY DEFINER` que la migración `20261002170000`
  cierra. Hoy, en un proyecto alojado, `anon` las recibe por `ALTER DEFAULT PRIVILEGES`; después de aplicar salen «cerradas» y
  ya no se sabe si estuvieron abiertas. Guardá el resultado.
- **Esperado:** filas de urgencia 0 (con `via` = `anon`, `public` o `anon+public` si estaban abiertas), las cuatro «PEDIDA 20261001150000»
  (abiertas o cerradas), y —según el propio script— filas informativas de urgencia 3, 4, 5, 6 y 7 (privilegios de `anon` frenados por RLS,
  funciones invoker y de trigger ejecutables por `anon` —unas 11 y 5, es la deuda 8 de [`PLAN.md`](PLAN.md)—, políticas `TO public`, `pg_default_acl`).
  `get_registration_open` era la única función `SECURITY DEFINER` legítima de `anon` (el login la llamaba): puede salir como urgencia 2 hasta que se aplique `20261106131000`, que la borra.
  **Una fila «no existe en esta base»** para una de las 36 de urgencia 0 es una señal de parar: la `20261002170000` fallaría con 42883 porque
  a producción le falta una migración de `origin/main`.
- **Si da otra cosa:** una fila de **urgencia 1** (tabla o vista donde `anon` tiene privilegio y nada se lo frena) o una función
  `SECURITY DEFINER` de urgencia 2 que no sea `get_registration_open` (mientras exista) es un **hallazgo de seguridad previo a esta tanda**, no algo que
  la tanda cause ni arregle del todo. No es motivo para frenar el despliegue por sí solo, pero hay que corregirlo (un `REVOKE ALL ON <objeto> FROM anon`)
  y decidirlo con quien mantiene el código.

### 2.2 Medición de A3 (`vehicle_transport`) — `scripts/medicion-a3-vehicle-transport.sql`

Copiá el archivo entero (cuatro `SELECT`; el editor puede mostrar sólo el resultado de la última, así que **corrélos de a uno**).
Es la medición de la migración `20261001130000`, que crea `vehicle_transport` y le hace un backfill desde los embarques activos.

| #   | Qué mide                                                         | Esperado                                                                                                                                      | Si da otra cosa                                                                                                                                    |
| --- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `backfill_filas_esperadas`: cuántas filas va a crear el backfill | Un número. **Anotalo:** después de aplicar, `select count(*) from vehicle_transport` tiene que dar **ese mismo número**                       | —                                                                                                                                                  |
| 2   | Vehículos con más de un embarque activo a la vez                 | **0 filas** (un índice único parcial lo garantiza)                                                                                            | Si salen filas, el backfill se queda con el embarque **más reciente** de cada uno y descarta el otro: revisá esos vehículos a mano antes de seguir |
| 3   | Embarques activos sin naviera ni puertos                         | Informativo                                                                                                                                   | Esas filas nacen casi vacías (sólo reserva/fechas si las hay); no bloquea nada                                                                     |
| 4   | Roles que reciben `logistics.transport.write`                    | Los roles que **hoy** tienen `logistics.shipment.write` (en el seed, `admin` y `owner`; en producción pueden estar también roles adicionales) | Es exactamente lo que va a conceder la migración: si falta o sobra un rol, ajustalo después en `/configuracion/roles`; no bloquea                  |

### 2.3 A5a — requisitos con `document_type_id` nulo

```sql
select count(*) from public.vehicle_state_requirements
 where document_type_id is null;
```

- **Esperado: `0`.** Hoy `document_type_id` es `NOT NULL`, así que ninguna fila puede ser nula. La migración `20261001150000` le quita
  el `NOT NULL` y agrega un CHECK `(kind = 'document') = (document_type_id is not null)`: con `0` filas nulas, todas las existentes
  quedan `kind = 'document'` y lo cumplen.
- **Si da más de 0:** **parar.** Hay filas que el CHECK nuevo rechazaría y esa migración fallaría (el bloque se deshace solo, pero las
  anteriores de la tanda ya estarían aplicadas); no se aplica hasta entender qué son.

### 2.4 A5b — documentos aprobados sin `mime_type` (dimensiona una decisión, no bloquea)

```sql
select
  count(*) filter (where mime_type is null)    as aprobados_sin_mime_type,
  count(*) filter (where storage_path is null) as aprobados_sin_archivo
from vehicle_documents
where status = 'approved' and deleted_at is null;
```

- **Esperado:** cualquier número. La migración `20261001160000` decide que un documento aprobado **sin** `mime_type` cuenta como válido
  para cualquier requisito de formato (para que un vehículo que hoy avanza no quede frenado por documentos viejos), y esta consulta
  dice a cuántos alcanza esa decisión. `aprobados_sin_archivo` no participa en el conteo, ni antes ni ahora.
- **Si da otra cosa:** no hay «otra cosa»; sirve para saber cuántos avances dependen de esa decisión. Si el número es grande y no te
  gusta que cuenten, hay que decidirlo antes de crear un requisito de formato (A6), no antes de desplegar.
- **La otra consulta de esa cabecera** (`select count(*) from vehicle_state_requirements where allowed_mime_types = '{}'`, tiene que
  dar 0) **no se puede correr antes**: la columna `allowed_mime_types` nace en `20261001150000`. Es 0 por construcción mientras las
  dos se apliquen en orden (`20261001160000` es la primera en poder cargarla distinta de `NULL`).

### 2.5 A7a — qué pares (transición × rol) cambian de visibilidad en «Cambiar estado»

La cabecera de `20261002110000` (A7a). La base **no cambia lo que decide**: cambia el espejo de TypeScript de la pantalla, que
pasa a la regla real. Esta consulta lista qué pares cambian, y corre igual antes o después de aplicar:

```sql
with sistema(rol) as (
  select unnest(array['owner', 'admin', 'advisor']::user_role[])
),
aristas as (
  select fs.name as origen, ts.name as destino, ts.is_active,
         ts.allowed_roles                           as lista_fase,
         coalesce(t.allowed_roles, ts.allowed_roles) as lista_efectiva
    from vehicle_state_transitions t
    join vehicle_states fs on fs.id = t.from_state_id
    join vehicle_states ts on ts.id = t.to_state_id
  union all
  select '(inicial)', s.name, s.is_active, s.allowed_roles, s.allowed_roles
    from vehicle_states s
   where s.is_initial
)
select a.origen, a.destino, r.rol,
       case when x.ui_nueva then 'empieza a verlo' else 'deja de verlo' end as cambio,
       a.lista_fase, a.lista_efectiva
  from aristas a
 cross join sistema r
 cross join lateral (
   select a.is_active and (cardinality(a.lista_fase) = 0 or r.rol = any(a.lista_fase))
            as ui_vieja,
          a.is_active and (r.rol in ('owner', 'admin') or r.rol = any(a.lista_efectiva))
            as ui_nueva
 ) x
 where x.ui_vieja <> x.ui_nueva
 order by r.rol, a.origen, a.destino;
```

- **Esperado:** filas `deja de verlo` de `advisor` (destinos que el asesor **ya no ve** porque la base ya se los rechazaba:
  fase destino con `allowed_roles = '{}'`, o una transición con su propia lista `{owner,admin}`) y, a lo sumo, filas
  `empieza a verlo` de `admin` (destinos que la base ya le aceptaba por ser owner/admin exentos). Contra el seed local da **14**:
  13 de `advisor` y 1 de `admin` («En proceso de entrega → Entregado»).
- **Si da otra cosa:** cualquier número es válido, porque depende de cómo estén cargadas las fases en producción. Lo que tenés que
  mirar es **si alguna fila `deja de verlo` es algo que un asesor hace hoy de verdad**: la base ya se lo rechazaba, así que hoy
  le aparece el botón y falla al apretarlo; con el código nuevo ya no le aparece. Si un asesor _debería_ poder, no es un problema
  de esta tanda: se arregla cargando el rol en la transición (A7b, en `/configuracion/flujos`).

### 2.6 B6 — objetos de `vehicle-files` con prefijo `parts/` (tiene que dar 0)

La cabecera de `20261002290000`. Esa migración le quita a `logistics.document.write` el prefijo `parts/` del bucket `vehicle-files`
(para dárselo a `parts.document.write`); si hoy hubiera un objeto con ese prefijo, logística dejaría de poder tocarlo.

```sql
select count(*) as objetos_con_prefijo_parts
  from storage.objects
 where bucket_id = 'vehicle-files'
   and starts_with(name, 'parts/');
```

- **Esperado: `0`.** Los nombres de `vehicle-files` salen de `${vehicleId}/${Date.now()}-${archivo}` y empiezan con un uuid.
- **Si da más de 0:** **NO se despliega.** Hay que mirar qué son esos objetos antes de decidir nada.

### 2.7 B7 y B8 — dos consultas que sus cabeceras piden y que **no se pueden correr antes**

Las cabeceras de `20261002300000` (B7) y `20261002320000` (B8) piden, «antes de desplegar», que estas dos den `0`:

```sql
select count(*) as precios_ya_cargados from public.part_items where price is not null;

select count(*) as sobrantes_sin_nota
  from public.part_items
 where surplus_at is not null
   and btrim(coalesce(surplus_note, '')) = '';
```

**Las dos leen `part_items`, y esa tabla la crea `20261002190000` (B3a), que es de esta misma tanda:** en producción, antes de
aplicar nada, da `relation "public.part_items" does not exist`. No hay nada que medir: la tabla nace vacía y las dos cuentas son
`0` por construcción. Sólo tienen sentido si el despliegue se hiciera **por tandas** (la sección 3 explica por qué no se propone):
en ese caso se correrían después de aplicar `20261002190000` y antes de `20261002300000` y `20261002320000`, y darían `0` mientras nadie cargue
repuestos entre una tanda y otra.

### 2.8 C5 — objetos de `vehicle-files` con prefijo `china/` (tiene que dar 0) — tanda de flujos

**No es de esta tanda: es de la que viene después** ([`flujos-por-origen.md`](flujos-por-origen.md), paso C5, migración
`20261004130000_china_documents.sql`). Se deja acá porque cambia políticas de `storage.objects` **que ya corren en producción**, y es de sólo
lectura: se puede correr hoy y de nuevo justo antes de aplicar esa migración. La cabecera de la migración la pide igual que la de B6 (2.6).

C5 le quita a `logistics.document.write` el prefijo `china/` del bucket `vehicle-files` (se lo da a `china.document.write`); si hoy hubiera un objeto
con ese prefijo, logística dejaría de poder modificarlo o borrarlo.

```sql
select count(*) as objetos_con_prefijo_china
  from storage.objects
 where bucket_id = 'vehicle-files'
   and starts_with(name, 'china/');
```

- **Esperado: `0`.** Los nombres de `vehicle-files` salen de `${vehicleId}/${Date.now()}-${archivo}` y empiezan con un uuid.
- **Si da más de 0:** **NO se aplica C5.** Hay que mirar qué son esos objetos antes de decidir nada.

---

## 2A. Ensayo con datos reales (en tu máquina, antes de tocar producción)

**Para qué.** Las secciones 3 y 4 se escribieron contra el esquema que _debería_ tener producción. Este ensayo lo prueba contra **sus datos de
verdad**: se baja un volcado, se restaura en una base local aparte, se aplican encima las 40 migraciones y un script de sólo lectura
([`scripts/ensayo-despliegue.sql`](../scripts/ensayo-despliegue.sql)) comprueba que quedó bien. Lo que falle acá habría fallado en producción, y acá
se repite las veces que haga falta. Son unos 20–30 minutos. **No toca ni producción ni la base del proyecto ni la de `coramo`.**

**Qué necesitás**

- Docker andando y la CLI instalada (`supabase --version`; nunca `pnpm dlx supabase`), con el proyecto vinculado (1.3).
- La contraseña de la base de producción (panel › Settings › Database); la CLI la pide al volcar, o la toma de `SUPABASE_DB_PASSWORD`.
- La versión mayor de Postgres de producción (`select version();` en el SQL Editor). La config del ensayo asume **17**; si es otra, cambiá `major_version`
  en [`scripts/ensayo-despliegue/config.toml`](../scripts/ensayo-despliegue/config.toml) antes de copiarla (2A.2).
- Unos 2 GB libres, y estar parado, en la raíz del repositorio, en el **commit exacto que vas a desplegar** (el paso 2A.4 copia sus migraciones).

**Aislamiento.** La base de ensayo es un stack de Supabase con **nombre y puertos propios**: proyecto `ip-ensayo`, contenedor
`supabase_db_ip-ensayo`, base en el puerto **55342** (API 55341). El de `ip` usa 543xx y el de `coramo` otros; no se pisan. Todo lo del ensayo vive en
una carpeta **fuera del repositorio**:

```bash
export ENSAYO=$HOME/ensayo-ip
mkdir -p $ENSAYO/volcado $ENSAYO/trabajo/supabase
```

> **Los comandos de `psql` y de `db push` de abajo van siempre con `--workdir "$ENSAYO/trabajo"` y/o `docker exec supabase_db_ip-ensayo`.** Un
> `supabase db push` suelto, en la raíz del repositorio, con el proyecto vinculado, apunta a **producción**. Nunca lo escribas sin `--workdir` y `--db-url`.

### 2A.1 Bajar el volcado de producción

Desde la raíz del repositorio, con el proyecto vinculado. Son seis comandos: la CLI no vuelca en una pasada todo lo que hace falta.

```bash
supabase db dump --linked -f $ENSAYO/volcado/esquema.sql                                   # public y web
supabase db dump --linked -s storage -f $ENSAYO/volcado/storage.sql                        # (sólo para sacar las políticas, abajo)
awk '/^CREATE POLICY/{p=1} p{print} p&&/;$/{p=0}' $ENSAYO/volcado/storage.sql > $ENSAYO/volcado/politicas-storage.sql
supabase db dump --linked --data-only --use-copy -f $ENSAYO/volcado/datos.sql             # filas de public, auth y storage
supabase db dump --linked -s supabase_migrations -f $ENSAYO/volcado/historial-esquema.sql  # el historial de migraciones
supabase db dump --linked --data-only --use-copy -s supabase_migrations -f $ENSAYO/volcado/historial-datos.sql
```

Por qué así, y no con un solo `db dump`:

- **El volcado de esquema no trae las políticas de `storage.objects`** (viven en el esquema `storage`, que la CLI deja afuera). Sin ellas la migración
  `20261002290000` (que hace `ALTER POLICY` sobre tres de ellas) falla con `policy "vehicle_files_insert_logistics" … does not exist`: se probó. El `awk` saca
  sólo las sentencias `CREATE POLICY` del volcado de `storage`; restaurar ese volcado entero choca con lo que el stack ya trae (`type "buckettype" already exists`).
- **El historial de migraciones** (`supabase_migrations`) tampoco viaja en el volcado normal; sin él, `db push` creería que no hay nada aplicado.
- Los avisos `pg_dump: warning: there are circular foreign-key constraints …` del volcado de datos son esperables y inocuos: el archivo abre con
  `SET session_replication_role = replica` y la restauración no dispara FK ni triggers.

Comprobá:

```bash
ls -la $ENSAYO/volcado                                          # seis archivos, ninguno vacío
grep -c '^CREATE POLICY' $ENSAYO/volcado/politicas-storage.sql  # más de 0
grep -c 'vehicle_files_insert_logistics' $ENSAYO/volcado/politicas-storage.sql   # 1
```

### 2A.2 Levantar la base de ensayo (vacía)

```bash
cp scripts/ensayo-despliegue/config.toml $ENSAYO/trabajo/supabase/config.toml
supabase start --workdir $ENSAYO/trabajo
docker ps --format '{{.Names}} {{.Ports}}' | grep ip-ensayo     # supabase_db_ip-ensayo … 0.0.0.0:55342->5432/tcp
```

La carpeta de trabajo **no tiene migraciones ni semilla**: la base arranca vacía (con los esquemas `auth`, `storage`, `realtime`… que pone la plataforma) y se llena con
el volcado.

### 2A.3 Restaurar

```bash
SQL_POSTGRES="docker exec -i supabase_db_ip-ensayo psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q"
SQL_ADMIN="docker exec -i supabase_db_ip-ensayo psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -1 -q"

for f in historial-esquema esquema politicas-storage; do $SQL_POSTGRES < $ENSAYO/volcado/$f.sql || break; echo "restaurado: $f"; done
for f in datos historial-datos; do $SQL_ADMIN < $ENSAYO/volcado/$f.sql || break; echo "restaurado: $f"; done
```

Cada archivo va en **una transacción** (`-1`) y se corta en el primer error (`ON_ERROR_STOP`). Los cinco tienen que decir «restaurado». **Con qué rol, importa**
(las dos cosas se midieron):

- **El esquema, como `postgres`**: las funciones nacen con el dueño y los privilegios por defecto que tienen en producción. Restaurado como `supabase_admin`,
  heredan los del _otro_ rol (que le da `EXECUTE` a `anon` a todo) y la comprobación de `anon` del script da un FALLA que en producción no existe.
- **Los datos, como `supabase_admin`**: `postgres` no puede escribir las tablas internas de `storage` (`permission denied for table buckets_vectors`).

Si algo falla y hay que repetir: `supabase stop --no-backup --workdir $ENSAYO/trabajo`, `supabase start --workdir $ENSAYO/trabajo` y otra vez 2A.3 (el
`--no-backup` borra los volúmenes: vuelve vacía). Si dice `extension "…" does not exist`, creala (`create extension if not exists <x> with schema extensions;`
como `supabase_admin`) y repetí; no se encontró en la prueba local, así que esta línea es una previsión, no algo medido.

Contá las filas **antes** de aplicar nada:

```bash
docker exec -i supabase_db_ip-ensayo psql -U postgres -At -F'|' < scripts/ensayo-despliegue/conteos.sql > $ENSAYO/conteos-antes.txt
wc -l $ENSAYO/conteos-antes.txt          # una línea por tabla de public
```

Para saber que la restauración fue fiel, comparalas con las de producción (la misma consulta en el SQL Editor, en una sola pasada, o al menos `vehicles`, `quotes` y
`shipments`): tienen que coincidir salvo lo que se haya escrito entre el volcado y ahora.

### 2A.4 Aplicar las 40 migraciones encima

Se copian las migraciones del historial **a la carpeta de trabajo** (recién ahora: con ellas ahí, un `supabase start` o un `db reset` las aplicaría antes del
volcado) y se empuja a la base de ensayo, indicando carpeta y base. Del historial, no de `supabase/migrations/` (ver el aviso de arriba):

```bash
mkdir -p $ENSAYO/trabajo/supabase/migrations
cp test/sql-parity/historial-migraciones/*.sql $ENSAYO/trabajo/supabase/migrations/
URL='postgresql://postgres:postgres@127.0.0.1:55342/postgres'

supabase db push --workdir $ENSAYO/trabajo --db-url "$URL" --dry-run     # lista las pendientes
supabase db push --workdir $ENSAYO/trabajo --db-url "$URL"
```

- El `--dry-run` tiene que listar **exactamente las 40** (`20261001100000` … `20261003110000`), en orden, y ninguna más. Es la comprobación de 4.2, hecha contra un
  historial que viene de producción.
- El `--workdir` del ensayo es lo que hace que la CLI trate la base como local (su `config.toml` declara el puerto 55342). Desde la raíz del repositorio y sólo con
  `--db-url`, la CLI intenta TLS y falla (`server refused TLS connection`).
- Tiene que terminar en `Finished supabase db push.` Si una migración falla, el error dice cuál; cada una se aplica entera o no se aplica (3.4), así que se corrige y
  se repite desde 2A.3. **Ése es el hallazgo del ensayo: anotalo y no despliegues hasta resolverlo.**

### 2A.5 Comprobar con `scripts/ensayo-despliegue.sql`

```bash
docker exec -i supabase_db_ip-ensayo psql -U postgres -d postgres -v ON_ERROR_STOP=1 < scripts/ensayo-despliegue.sql
echo "salida: $?"         # 0 = ningún FALLA
```

Es de **sólo lectura** (corre en `begin read only … rollback`). Imprime una línea por comprobación, `ENSAYO|OK|…`, `ENSAYO|AVISO|…` o `ENSAYO|FALLA|…`, y al final el resumen.
**Esperado: `0 FALLA`** y el código de salida 0. Con un FALLA, el script termina con error (código 3).

| Clave       | Qué comprueba                                                                                                                                                                                                   | Si da FALLA                                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E01         | Las 40 migraciones registradas, la última es `20261003110000` y no hay ninguna posterior                                                                                                                        | Se aplicó otra cosa, o faltó una: repetí 2A.4                                                                                                                  |
| E02         | El guardián de roles está en `O` (habilitado) y **ningún** trigger de `public` está deshabilitado                                                                                                               | Parar: es la comprobación de 4.3, pero para todos los triggers                                                                                                 |
| E03–E07     | Las consultas que piden las cabeceras (A5a, A5b, B6, B7, B8), en su versión «después»                                                                                                                           | Parar y mirar qué filas son                                                                                                                                    |
| E08         | `vehicle_transport` tiene una fila por vehículo con embarque activo, con la naviera, los puertos y la reserva de ese embarque; y los roles de `logistics.shipment.write` recibieron `logistics.transport.write` | El backfill no cuadra con la medición 2.2: parar                                                                                                               |
| E09 (AVISO) | Cuántos pares (transición × rol) cambian de visibilidad                                                                                                                                                         | Es informativo: tiene que dar **el mismo número** que la consulta 2.5 corrida en producción                                                                    |
| E10         | `anon` no ejecuta ninguna `SECURITY DEFINER` de `public` fuera de `get_registration_open`, y no alcanza ninguna tabla o vista de `public` sin freno (sin RLS, vista sin `security_invoker`, política abierta)   | Cruzalo con la auditoría 2.1: si el objeto ya salía ahí con urgencia 0–2, es lo que `20261002170000` debía cerrar y **no cerró** en tus datos: no se despliega |
| E11 (AVISO) | Tablas de `public` sin RLS                                                                                                                                                                                      | Informativo                                                                                                                                                    |

Luego, que **ninguna tabla que ya existía** cambió de número de filas, salvo lo que la tanda toca a propósito:

```bash
docker exec -i supabase_db_ip-ensayo psql -U postgres -At -F'|' < scripts/ensayo-despliegue/conteos.sql > $ENSAYO/conteos-despues.txt

# tablas que existían y cambiaron
awk -F'|' 'NR==FNR{a[$1]=$2;next} ($1 in a)&&a[$1]!=$2{print $1": "a[$1]" -> "$2}' $ENSAYO/conteos-antes.txt $ENSAYO/conteos-despues.txt
# tablas nuevas con filas
awk -F'|' 'NR==FNR{a[$1]=1;next} !($1 in a)&&$2>0{print "nueva: "$1"="$2}' $ENSAYO/conteos-antes.txt $ENSAYO/conteos-despues.txt
```

**Esperado:** de las que existían sólo cambian `permissions` (suma las **11** claves nuevas) y `role_permissions` (se concede cada clave nueva a los roles que
corresponden); y la única tabla nueva con filas es `vehicle_transport`, con tantas como la medición 2.2 #1. Cualquier otra tabla que cambie de número: parar.

### 2A.6 Al terminar: el volcado se borra

El volcado y la base de ensayo tienen **datos de clientes** (nombres, teléfonos, documentos, y los hashes de contraseña de `auth.users`). No se commitean (`/ensayo-ip/` y
`/volcado/` están en `.gitignore`, por si la carpeta cae dentro del repositorio), no se suben a ningún chat, Drive ni correo, y se borran en cuanto el ensayo cerró:

```bash
supabase stop --no-backup --workdir $ENSAYO/trabajo     # baja los contenedores y borra sus volúmenes
rm -rf "${ENSAYO:?}"                                     # borra el volcado y los conteos
docker volume ls | grep ip-ensayo                        # no tiene que devolver nada
ls $HOME/ensayo-ip 2>&1                                  # «No existe el archivo o directorio»
```

Si vas a repetirlo otro día, volcá de nuevo: un volcado viejo ya no es producción.

### 2A.7 Lo que el ensayo no cubre

No prueba carga ni concurrencia (nadie escribe mientras se aplica), ni la aplicación nueva (sólo la base), ni los **archivos** de Storage (se restauran las filas de
`storage.objects`, no los objetos), ni nada que viva fuera de `public`, `web`, `auth` y `storage` (extensiones, `pg_cron`, la configuración de Auth, las edge functions).

### 2A.8 Constancia de la prueba local (2026-10-03)

Se corrió de punta a punta con una **«producción» local**: el esquema de `origin/main` (70 migraciones) más la semilla de ese commit, en un stack aparte
(`ip-ensayo`, 553xx), de donde se bajó el volcado con los comandos de 2A.1 cambiando `--linked` por `--db-url`. Los comandos exactos:

```bash
# «producción» local (stack aparte, puertos 553xx); el directorio es un temporal fuera del repositorio
git archive origin/main supabase/migrations supabase/seed supabase/config.toml | tar -x -C "$TMP/ensayo"
#   (a su config.toml: project_id = "ip-ensayo", y +1000 a cada puerto)
supabase start --workdir "$TMP/ensayo" -x analytics,edge-runtime,imgproxy,inbucket,studio,vector      # 70 migraciones + semilla

# volcado: los seis comandos de 2A.1 con  --db-url postgresql://postgres:postgres@127.0.0.1:55342/postgres  en lugar de  --linked
# se baja esa «producción» y se levanta la base de ensayo en los mismos puertos (de a una)
supabase stop --no-backup --workdir "$TMP/ensayo"
export ENSAYO="$TMP/ensayo-ip"; mkdir -p $ENSAYO/trabajo/supabase
cp scripts/ensayo-despliegue/config.toml $ENSAYO/trabajo/supabase/config.toml
supabase start --workdir $ENSAYO/trabajo
# 2A.3 (restaurar), 2A.4 (aplicar) y 2A.5 (comprobar), tal cual
```

Resultado:

| Paso                                                | Resultado                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Volcado                                             | `esquema.sql` 1,0 MB, `datos.sql` 1,3 MB, `historial-datos.sql` 1,7 MB, 42 políticas de `storage.objects`; 2 s cada comando                                                                                                                                                                                                                                                              |
| Restauración                                        | Los cinco archivos sin error. Conteos de las **91** tablas de `public` idénticos a los de la «producción»                                                                                                                                                                                                                                                                                |
| `db push --dry-run`                                 | 40 migraciones, de `20261001100000` a `20261003110000`                                                                                                                                                                                                                                                                                                                                   |
| `db push`                                           | 40 aplicadas, `Finished supabase db push.`, 1,8 s (volumen de la semilla: 70 vehículos; en producción habrá más). Historial: 110 versiones, la última `20261003110000`                                                                                                                                                                                                                   |
| `scripts/ensayo-despliegue.sql`                     | **16 OK · 1 AVISO · 0 FALLA**, salida 0. E08: 27 filas = 27 vehículos con embarque activo. E09: 14 pares (igual que la consulta 2.5 contra el seed)                                                                                                                                                                                                                                      |
| Conteos antes / después                             | Sólo cambian `permissions` (11 → 22) y `role_permissions` (20 → 40); 25 tablas nuevas, y la única con filas es `vehicle_transport` (27)                                                                                                                                                                                                                                                  |
| El script detecta lo que debe (pruebas en negativo) | Con el guardián deshabilitado: 2 FALLA en E02. Con `EXECUTE` de `anon` sobre `assert_authenticated()`: FALLA en E10. Con una tabla sin RLS y `SELECT` para `anon`: FALLA en E10. Con una fila menos en `vehicle_transport`: FALLA en E08. Una escritura dentro de `begin read only`: `cannot execute CREATE TABLE in a read-only transaction`. Cada una se revirtió en la base de ensayo |

Cuatro cosas que la prueba encontró y que cambiaron el procedimiento (están ya incorporadas arriba): (1) las políticas de `storage.objects` no vienen en el volcado
de esquema y `20261002290000` falla sin ellas; (2) restaurar el esquema como `supabase_admin` produce un FALLA falso de `anon` en E10; (3) los datos sólo se
restauran como `supabase_admin`; (4) `db push` desde la raíz del repositorio pide TLS y hay que usar el `--workdir` del ensayo.

Esto se hizo con una «producción» local, no con la de verdad: el primer ensayo real con el volcado de producción puede encontrar lo que ésta no tenía (extensiones, datos
raros, un privilegio de `anon` heredado). Para eso es.

---

## 3. Las ventanas que rompen, y el orden

**La pregunta.** Las migraciones se aplican a mano en producción y la aplicación nueva se despliega aparte. Entre una cosa y la otra hay
una **ventana** en la que corre una combinación que nadie probó junta: o el código _viejo_ (`origin/main`) contra el esquema _nuevo_, o el
código _nuevo_ contra el esquema _viejo_. Esta sección dice qué falla en cada una, cuánto dura y cómo se evita, y de ahí sale el orden.

**Cómo se contestó.** Se leyeron las 40 migraciones enteras (cuerpos de funciones incluidos). Para cada objeto que ya existía en
`origin/main` se comparó el cuerpo viejo con el nuevo (`diff`), y todo lo que se afirma del código viejo se buscó **en `origin/main`**, no
en el árbol de trabajo (`git grep -n <patrón> origin/main -- src`; abajo, cada afirmación cita archivo y línea de `origin/main`). Tres
auditorías en paralelo, una por grupo de migraciones; después se volvieron a comprobar a mano las afirmaciones que sostienen las
conclusiones (el `add_state_requirement`, las políticas de `storage`, el borrado de empresas, el login, el etiquetado de `/actividad`, que
el sitio público no llama ninguna de las 63 funciones que se cierran a `anon`). Lo que **no** se pudo comprobar está al final, en
«Lo que no se comprobó».

### 3.1 El resultado

> **Con las migraciones aplicadas en el orden de su nombre, ninguna rompe al código de `origin/main`.** Lo **degradan** una etiqueta en la
> matriz de roles (filas 1 y 2 de 3.3) y los datos de transporte, que se desfasan si se edita un embarque durante la ventana (fila 3); y hay
> **bloqueos breves** mientras se aplican tres archivos (filas 4 y 5). Los dos **riesgos de aplicación** que tenía la tanda (archivos con varios `BEGIN … COMMIT`
> o sin transacción) quedaron cerrados en las migraciones mismas (3.4), y hay varias **dependencias de orden** que sólo rompen si se aplican salteadas (filas 6 a 10). En el sentido
> inverso —la aplicación nueva antes que las migraciones— **sí rompe, y en silencio** (3.5).

### 3.2 Qué toca esta tanda de lo que ya existía

Todo lo demás son tablas, funciones y claves **nuevas** que el código viejo no conoce (`git grep` de `part_`, `vehicle_transport`,
`logistics.transport.write`, `purpose_key` en `origin/main -- src` no devuelve nada).

| Objeto que ya existía en `origin/main`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Qué le hace la tanda                                                                                                                                                                                                                                                                                                                                                          | Migración(es)                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **16 funciones** de `public`, `CREATE OR REPLACE` con la misma firma: `change_vehicle_state`, `logistics_chain_summary`, `logistics_document_coverage`, `logistics_inbox_facts`, `quotes_reject_trashed_anchor`, `rbac_delete_role`, `rbac_guard_permission_admin_exists`, `rbac_set_role_permissions`, `remove_state_requirement`, `set_state_requirement_blocking`, `reorder_vehicle_states`, `update_vehicle_state`, `storage_object_refcount`, `_trash_preview`, `trash_preview`, `trash_vehicles` | Se comparó cada cuerpo con el de `origin/main`: mismas firmas, mismos mensajes y SQLSTATE donde el código viejo los usa; lo nuevo sólo entra con filas que el código viejo no crea (requisitos de dato, concesiones de rol, ítems de repuestos)                                                                                                                               | `20261001100000`, `20261001110000`, `20261001150000`, `20261001160000` (A1–A5b); `20261002110000`, `20261002140000`, `20261002220000`, `20261002270000`, `20261002290000`, `20261002380000`; `20261003110000` |
| **`add_state_requirement`**, `DROP FUNCTION` + `CREATE` con otra firma                                                                                                                                                                                                                                                                                                                                                                                                                                 | La firma nueva tiene 9 parámetros y **sólo `p_state_id` es obligatorio**; el código viejo llama con `p_state_id`, `p_document_type_id`, `p_is_blocking` (`origin/main:src/features/configuracion/actions/state-requirement-actions.ts:68-72`), así que la llamada por nombre **resuelve** (los demás parámetros caen en su `DEFAULT`, `p_kind = 'document'`)                  | 20261001180000                                                                                                                                                                                                |
| Tabla `vehicle_state_requirements`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 5 columnas nuevas con `DEFAULT`, `document_type_id` pierde el `NOT NULL`, 5 CHECK, un `UNIQUE`, un trigger. Las filas de hoy los cumplen (consulta 2.3); el código viejo sólo crea filas de documento                                                                                                                                                                         | `20261001150000`, `20261001160000`                                                                                                                                                                            |
| Tabla `contact_categories`                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Columna `purpose_key` (nula) con CHECK y `UNIQUE`; el código viejo la lee con `select('*')` (`origin/main:src/features/contactos/queries/categorias.ts:23`) y escribe sin ella                                                                                                                                                                                                | `20261001120000`                                                                                                                                                                                              |
| Tabla `vehicle_states`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Columna `counts_as_parts_arrival boolean DEFAULT false` (sin reescritura de la tabla) e índice único parcial. `create_vehicle_state` inserta con lista explícita de columnas                                                                                                                                                                                                  | `20261002270000`                                                                                                                                                                                              |
| Tabla `contact_companies`                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Trigger `BEFORE DELETE` que impide borrar una empresa proveedor de compras; hoy no hay compras. El único borrado de empresas del código viejo es `deleteEmpresa` (`origin/main:src/features/contactos/actions/empresa-actions.ts:223-233`), que devuelve `error.message`                                                                                                      | `20261002320000`                                                                                                                                                                                              |
| Tablas `permissions` y `role_permissions`                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 11 claves nuevas (`logistics.transport.write`, `flows.parts.write`, 9 `parts.*`) y sus concesiones (owner/admin por `roles.key`; `parts.cost.*` sólo owner; `logistics.transport.write` a quien tiene `logistics.shipment.write`); un `UPDATE` de metadatos de `logistics.state_config.write`. 8 archivos hacen `DISABLE`/`ENABLE TRIGGER` del guardián de `role_permissions` | `20261001130000` y `20261002130000`, `20261002140000`, `20261002190000`, `20261002290000`, `20261002300000`, `20261002330000`, `20261002360000`                                                               |
| Políticas de **`storage.objects`** del bucket `vehicle-files`                                                                                                                                                                                                                                                                                                                                                                                                                                          | 3 `ALTER POLICY` de logística (`vehicle_files_{insert,update,delete}_logistics`, `origin/main:supabase/migrations/20260907123007_remote_schema.sql:18589-18622`) que suman `AND NOT COALESCE(starts_with(name,'parts/'), false)`, y 3 `CREATE POLICY` nuevas para `parts/`. La lectura (`vehicle_files_select_auth`) no se toca                                               | `20261002290000`                                                                                                                                                                                              |
| Enum **`log_action`**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 10 valores nuevos (`ADD VALUE`, en 7 archivos propios)                                                                                                                                                                                                                                                                                                                        | `20261002100000`, `20261002120000`, `20261002180000`, `20261002200000`, `20261002250000`, `20261002310000`, `20261002340000`                                                                                  |
| **Ejecución de `anon`** sobre 63 funciones de `public` (27 + 36)                                                                                                                                                                                                                                                                                                                                                                                                                                       | `REVOKE … FROM PUBLIC` y `FROM anon`                                                                                                                                                                                                                                                                                                                                          | `20261002160000`, `20261002170000`                                                                                                                                                                            |
| FK de tablas nuevas hacia `vehicles`, `leads`, `profiles`, `contact_companies` y `ports`                                                                                                                                                                                                                                                                                                                                                                                                               | Todas `ON DELETE SET NULL` salvo una (`part_purchases.supplier_company_id` pasa a `RESTRICT`); ningún borrado del código viejo se frena (3.6)                                                                                                                                                                                                                                 | `20261002190000`, `20261002290000`, `20261002300000`, `20261002320000`, `20261002330000`, `20261002350000`, `20261002360000`; `20261003100000`                                                                |

### 3.3 Código viejo contra esquema nuevo: lo que degrada o rompe

Cada fila dice **qué falla**, **con qué código de `origin/main`**, **durante cuánto** y **cómo evitarlo**.

| #   | Migración                                                                                                                    | Qué falla                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Código de `origin/main`                                                                                                                                                                                                               | Durante                                                                                         | Cómo evitarlo                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `20261001100000`                                                                                                             | **Degrada, cosmético.** En `/configuracion/roles` la clave `logistics.state_config.write` sale del grupo «Logística» y aparece en un grupo titulado «flows» (el valor crudo), ordenado antes de «logistics»; su descripción nombra `flows.parts.write`, que todavía no existe. La lógica no cambia: el gate sigue siendo la misma clave                                                                                                                                 | `src/features/configuracion/lib/roles-ui.ts:8-14` (`MODULE_LABEL` sólo conoce `logistics` y `rbac`; `moduleLabel` cae al valor crudo); agrupa `permission-matrix.tsx:47,63,73`                                                        | Hasta desplegar la app nueva (su `roles-ui.ts` ya traduce `flows` y `parts`)                    | Desplegar la app enseguida                                                                                                                                                                                                    |
| 2   | `20261002130000`, `20261002140000`, `20261002190000`, `20261002290000`, `20261002300000`, `20261002330000`, `20261002360000` | **Degrada, cosmético**, igual que 1: los módulos `parts` y `flows` salen con su nombre crudo en la matriz de roles y las claves nuevas aparecen sin traducir. `getEffectivePermissions` ignora las claves que no conoce (`new Set(data)`)                                                                                                                                                                                                                               | `src/features/auth/lib/permissions.ts:61-65`; `roles-ui.ts:8-15`                                                                                                                                                                      | Hasta desplegar la app nueva                                                                    | Ídem                                                                                                                                                                                                                          |
| 3   | `20261001130000`                                                                                                             | **Degrada, datos.** Se crea `vehicle_transport` y se la llena **una vez** desde los embarques activos. El código viejo sigue pudiendo editar embarques (las rutas están ocultas pero accesibles por URL) y esos cambios **no llegan** a `vehicle_transport`; un vehículo agregado a un embarque después del backfill queda sin fila. Re-correr el `INSERT … ON CONFLICT DO NOTHING` cubre vehículos sin fila, **no** las ediciones de filas ya copiadas                 | `src/features/logistica/actions/shipments-actions.ts:91,116,206,258,386` (alta, edición, agregar y quitar vehículo, marcar arribo); `src/features/logistica/README.md:18-33,188-191` («mantenimiento directo; sin enlaces entrantes») | Desde el backfill hasta desplegar la app nueva (en la app nueva el embarque ya no es la fuente) | **Ventana corta** y avisar que no se editen embarques; la medición 2.2 #1 da el número que `vehicle_transport` debe tener                                                                                                     |
| 4   | `20261001130000`                                                                                                             | **Locks de escritura breves** sobre `vehicles`, `profiles`, `contact_companies`, `ports` y `role_permissions` mientras corre el archivo (las 5 FK toman `SHARE ROW EXCLUSIVE` sobre la tabla referenciada; el `DISABLE TRIGGER` sobre `role_permissions`). _Según la documentación de PostgreSQL; no se midió._                                                                                                                                                         | —                                                                                                                                                                                                                                     | Sólo mientras se aplica el archivo                                                              | Horario tranquilo                                                                                                                                                                                                             |
| 5   | `20261001150000`, `20261001160000`                                                                                           | **Bloqueo de las lecturas** de `vehicle_state_requirements` (que casi toda la logística lee) si hay una transacción larga abierta sobre ella: los `ALTER TABLE` piden `ACCESS EXCLUSIVE` y las lecturas nuevas esperan detrás. La tabla es chica (`origin/main:src/features/logistica/queries/logistics-vehicles-list.ts:280-281`: «es un catálogo chico (no escala con la cantidad de vehículos, se trae completo)»), así que sin nadie sosteniéndola son milisegundos | —                                                                                                                                                                                                                                     | Sólo mientras se aplica                                                                         | Horario tranquilo                                                                                                                                                                                                             |
| 6   | **Orden:** `20261002110000`                                                                                                  | **Rompe** `change_vehicle_state` —el cambio de estado de **todos** los usuarios, con la app vieja o la nueva— si se aplica antes que `20261001150000` y `20261001160000`: la función se crea (plpgsql no valida al crear) y falla al llamarla («column / function does not exist»)                                                                                                                                                                                      | `src/features/logistica/actions/actions.ts:33`, `customs-actions.ts:590`, `shipments-actions.ts:454`, `src/features/vehiculos/actions/actions.ts:71`                                                                                  | Hasta aplicar esas dos                                                                          | `supabase db push` aplica en orden de nombre. Si se aplicara a mano: respetar el orden. Comprobación: `select proname from pg_proc where proname in ('_vehicle_state_requirement_fields','_vehicle_field_is_set')` da 2 filas |
| 7   | **Orden:** `20261002140000`                                                                                                  | **Rompe** `rbac_delete_role` (borrar un rol, `origin/main:src/features/configuracion/actions/role-actions.ts:113`) si se aplica sin `20261002110000` (lee sus tablas puente)                                                                                                                                                                                                                                                                                            | ídem                                                                                                                                                                                                                                  | Hasta aplicar `20261002110000`                                                                  | Orden                                                                                                                                                                                                                         |
| 8   | **Orden:** `20261002380000`                                                                                                  | **Rompe** `trash_preview`, `trash_vehicles` y `trash_bulk_candidates` para vehículos de USA (42P01) si se aplica sin `20261002140000` y `20261002190000` (el aviso «repuestos en curso» lee `part_projects`, `part_items` y `part_states`)                                                                                                                                                                                                                              | `src/features/vehiculos/actions/trash-actions.ts:59,78`; `20260918170000_papelera_bulk_candidates.sql` (`_trash_preview` desde `trash_bulk_candidates`)                                                                               | Hasta aplicar esas                                                                              | Orden                                                                                                                                                                                                                         |
| 9   | **Orden:** `20261002270000`                                                                                                  | Falla toda la transacción (`CREATE POLICY` sobre `vehicle_transport`) si falta `20261001130000`                                                                                                                                                                                                                                                                                                                                                                         | —                                                                                                                                                                                                                                     | —                                                                                               | Orden                                                                                                                                                                                                                         |
| 10  | **Orden:** `20261002160000`                                                                                                  | Falla (42883) si falta alguna de las funciones que revoca (las de `20261002130000`, `20261002140000`, `20261001150000` y `20261001160000`); sin `BEGIN … COMMIT`, lo anterior queda aplicado                                                                                                                                                                                                                                                                            | —                                                                                                                                                                                                                                     | —                                                                                               | Orden                                                                                                                                                                                                                         |
| 11  | `20261002290000`                                                                                                             | **Rompe sólo si** la consulta 2.6 da más de 0: logística dejaría de poder modificar o borrar un objeto `parts/…`. Los nombres de objeto que el código viejo sube a `vehicle-files` empiezan con un uuid (`vehiculos/queries/vehicle-documents.client.ts:49`), `customs/` (`logistica/queries/customs-documents.client.ts:27,53`) o `shipments/` (`logistica/queries/shipment-documents.client.ts:26`); `git grep` de `parts/` en `origin/main -- src` no da resultados  | las del paréntesis                                                                                                                                                                                                                    | Permanente si la consulta da > 0                                                                | **No desplegar** si la consulta 2.6 da > 0                                                                                                                                                                                    |

**Lo que se comprobó y _no_ rompe** (cada una con su cita), porque es lo que más se temía:

- **`add_state_requirement`** (el `DROP` + `CREATE` con otra firma): la llamada vieja resuelve, ver 3.2. (Razonado por la semántica de los
  parámetros con `DEFAULT` de PostgREST; no se ejecutó contra PostgREST.)
- **El cierre de `anon`** (63 funciones, `20261002160000` y `20261002170000`): **ninguna la llama el código viejo como `anon`**. `get_registration_open`
  —que el login llama sin sesión, `origin/main:src/app/(auth)/auth/login/page.tsx:40`— **no está en la lista** y sigue abierta. El código viejo
  llama las que sí están (`change_vehicle_state`, `delete_event`, `reassign_task`, `create_vehicle_state`…) **con sesión**, como `authenticated`,
  que conserva su `GRANT` explícito (verificado en las migraciones de `origin/main`). El sitio público (`elimportador-web`) usa el esquema `web` (vistas
  y `registrar_evento`, `solicitar_asesor`) con la anon key y los `portal_*` con service role; **ningún archivo de su `src` ni de su `supabase/`
  nombra una de las 63 funciones**. Las edge functions de `origin/main` (`avatar-gc`, `trash-storage-gc`) y el webhook de push usan service role.
  Las 11 funciones de trigger que se cierran no necesitan `EXECUTE` para dispararse (PostgreSQL lo exige a quien crea el trigger, no a quien
  escribe); además la suite e2e y `rbac-smoke` corren con las dos migraciones aplicadas y esos triggers disparan. Un detalle: una llamada a una
  de las 14 mutadoras **sin sesión** cambia de «No autenticado.» a «permission denied for function …» (ambos 42501); nada de `origin/main` compara
  ese texto. Si **sí** hubiera un llamador `anon` fuera de los dos repos (jobs, integraciones), el síntoma es que ese llamador recibe 42501.
- **`trash_vehicles` y `trash_preview`** (`20261002380000` y `20261003110000`): los cuerpos nuevos son los de `origin/main` más líneas agregadas; con 0 repuestos
  el resultado es **byte a byte** el de hoy, salvo la clave `excluded` en el de `trash_vehicles`. El modal viejo dibuja una advertencia o un
  bloqueo desconocido con su mensaje (`use-trash-confirm.tsx:95-130`, `key={w.code}`) y oculta «Mandar a la papelera» si hay un bloqueo; ignora `excluded`
  y `summary`.
- **El cambio de SQLSTATE `40001` → `PT409`** (`20261002220000`, `update_vehicle_state` y `reorder_vehicle_states`): el código viejo no mira ni `40001` ni
  `PT409` ni el 409; devuelve `error.message`, y la pantalla detecta el conflicto por el texto («cambió en otra pestaña»,
  `src/features/configuracion/components/flujos/flujos-screen.tsx:242,263,474`), que no cambia. Para el código viejo es una mejora: el conflicto
  responde al instante en vez de colgarse 60 s.
- **Escrituras viejas contra los constraints nuevos**: `add_state_requirement` viejo, `createCategoria` y el alta de vehículos/estados llenan
  los `DEFAULT` y pasan los CHECK; el trigger de `20261001150000`/160000 no actúa sobre `kind = 'document'`.
- **Valores nuevos de `log_action`**: durante la ventana nadie los escribe (los escriben RPC nuevas que el código viejo no llama). Si se
  hiciera un **rollback de la app con filas ya escritas**, `/actividad` dibuja una **píldora vacía** para esas filas, sin excepción
  (`ACTION_LABEL`/`ACTION_TONE` son `Record<LogAction,…>` indexados con `[row.action]`: `src/features/actividad/components/actividad/audit-row.tsx:25,36,40`,
  `audit-detail-drawer.tsx:43,54,58`), y el filtro por acción no ofrece el valor.
- **Borrado de un vehículo, una empresa, un puerto, un lead, un perfil, un tipo de documento o una fase** por el código viejo: ver 3.6.

### 3.4 Cada migración se aplica entera o no se aplica

Antes del 2026-10-03 había dos riesgos de aplicación; se cerraron **reescribiendo las migraciones** (ninguna posterior a `015e6cab` había llegado a
producción, así que no se violó la regla de no editar las aplicadas). Lo que queda, y cómo se vigila:

- **Cada archivo es un solo bloque `BEGIN; … COMMIT;`**, de la primera a la última sentencia. Antes, `20261001150000` (2 bloques) y `20261001160000`
  (3 bloques) traían varios: la CLI confirma en cada `COMMIT`, así que si fallaba un bloque tardío los anteriores quedaban aplicados y la migración
  sin registrar (medido contra una base real: queda el primer bloque, y volver a empujar da «column … already exists»). Ahora un fallo deja la base como
  estaba.
- **El guardián de roles se deshabilita y se rehabilita dentro de la misma transacción.** `20261001130000` y `20261002130000` no traían
  `BEGIN`/`COMMIT`; ahora sí. Si algo falla entre el `DISABLE TRIGGER` y el `ENABLE TRIGGER`, la transacción se deshace y el guardián **no puede quedar
  deshabilitado**, ya se aplique con la CLI o se pegue el archivo en `psql`. (Los otros seis archivos que tocan ese guardián — `20261002140000`,
  `20261002190000`, `20261002290000`, `20261002300000`, `20261002330000`, `20261002360000` — ya eran un solo bloque.) La comprobación de 4.3 (tiene que dar
  `O`) se mantiene como confirmación.
- **También se envolvieron** los otros siete archivos que no tenían bloque y no son idempotentes (`20261001100000`, `…110000`, `…120000`, `…140000`,
  `20261002160000`, `…170000`, `…220000`): bajo la CLI ya eran atómicos (el lote es una transacción implícita), pero pegados sentencia por sentencia
  no lo eran.
- **Lo que no va en una transacción explícita: los 7 archivos `ALTER TYPE "public"."log_action" ADD VALUE`** (`20261002100000`, `…120000`, `…180000`,
  `…200000`, `…250000`, `…310000`, `…340000`). Un valor de enum agregado no se puede _usar_ en la misma transacción (por eso van cada uno solo en su
  archivo, y ninguno lo usa), y quitarlo exige recrear el tipo. Cómo quedan protegidos: todas las sentencias son `ADD VALUE IF NOT EXISTS`, así que
  repetirlas es inocuo; bajo la CLI el archivo es un lote atómico; y si fallara a la mitad basta volver a empujar. Ninguno trae otra
  sentencia.
- **Una excepción menuda.** Con la CLI, el registro de la migración en `supabase_migrations.schema_migrations` se escribe **después** del `COMMIT`
  de un archivo con bloque. Si la conexión se cortara justo en ese instante, la migración quedaría aplicada y sin registrar (la CLI volvería a
  intentarla y fallaría con «already exists»): se resuelve con `supabase migration repair --status applied <versión>` (7.1, punto 3). Es la
  situación de 26 de las 70 migraciones de `origin/main`, que ya eran un bloque explícito. (Medido con un disparador que hace fallar el registro: un
  archivo sin bloque se deshace entero; uno con bloque deja lo aplicado y sin registrar.)
- **Red:** `test/sql-parity/migration-atomicity.test.ts` falla si una migración desde `20261001100000` tiene más de un `BEGIN`/`COMMIT`, no empieza con
  `BEGIN;`, no termina con `COMMIT;`, o no es sólo `ADD VALUE IF NOT EXISTS`.

### 3.5 Código nuevo contra esquema viejo: por qué las migraciones van primero

Si la aplicación nueva se desplegara **antes** que las migraciones, esto es lo que pasa (todo comprobado en el código de `HEAD`; la mayoría **sin ningún error visible**):

| Falta aplicar    | Qué se rompe en la app nueva                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261001150000` | Los requisitos de documento **desaparecen en silencio** de siete pantallas (tablero de logística, ficha del vehículo, dashboard de admin, modal de lote, explicador del flujo…): sus lectores filtran por `.eq('kind', …)` y destructuran `{ data }` sin mirar el error, así que la lista queda **vacía**. Mientras tanto `change_vehicle_state` viejo **sigue exigiendo** los documentos: la pantalla ofrece «Avanzar» habilitado y el servidor lo rechaza |
| `20261001130000` | La tarjeta «Transporte» sale vacía y de sólo lectura (nadie tiene `logistics.transport.write`); `deletePort` y «Dónde aparece» cuentan 0 en silencio                                                                                                                                                                                                                                                                                                        |
| `20261001180000` | **No se puede agregar ningún requisito** (ni de documento) desde `/configuracion/flujos`: la app nueva manda siempre `p_kind` y `p_min_files`, que la firma vieja no tiene (PGRST202)                                                                                                                                                                                                                                                                       |
| `20261001120000` | Guardar «Se usa como» en una categoría falla (columna inexistente)                                                                                                                                                                                                                                                                                                                                                                                          |
| `20261002100000` | El historial de flujos (vehículos y repuestos) sale **vacío** sin error: `getFlujosAudit` pide un valor de enum que no existe y devuelve `[]`                                                                                                                                                                                                                                                                                                               |
| `20261002110000` | Guardar roles por fase o por transición da PGRST202                                                                                                                                                                                                                                                                                                                                                                                                         |
| `20261002130000` | `/repuestos` da 404 para todos (`notFound()` del layout sin `parts.project.read`); la ficha del vehículo simplemente omite la tarjeta                                                                                                                                                                                                                                                                                                                       |
| `20261002140000` | La pestaña Repuestos de `/configuracion/flujos` queda vacía y sus acciones fallan                                                                                                                                                                                                                                                                                                                                                                           |
| `20261002190000` | Con la clave ya concedida (`20261002130000`) y sin la tabla, las fichas de vehículo (USA y logística) **fallan con el error boundary** para owner y admin                                                                                                                                                                                                                                                                                                   |
| `20261002220000` | Los conflictos de edición de fases de vehículos no muestran «Recargar» y reaparece el cuelgue de 60 s                                                                                                                                                                                                                                                                                                                                                       |
| `20261002270000` | El inspector de fases da 22023 al guardar `counts_as_parts_arrival`; la llegada del vehículo falla                                                                                                                                                                                                                                                                                                                                                          |
| `20261002290000` | Las políticas de `storage` viejas sólo dejan subir a `parts/…` con `logistics.document.write`                                                                                                                                                                                                                                                                                                                                                               |
| `20261003100000` | El encabezado del cotizador no puede guardar la bodega; «Dónde aparece» cuenta 0 en silencio                                                                                                                                                                                                                                                                                                                                                                |

### 3.6 Borrados: ninguno del código viejo se frena

Las FK de tablas nuevas hacia tablas que ya existían son todas `ON DELETE SET NULL` salvo `part_purchases.supplier_company_id` (`RESTRICT`
desde `20261002320000`, con un trigger que da un mensaje legible). Comprobado contra `origin/main`:

| Borrado del código viejo | Qué pasa                                                                                                                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vehículo                 | El único borrado duro es la purga de la papelera (`delete from public.vehicles where trash_batch_id = …`, `20260918160000_papelera_purga.sql:482-485`); `part_projects.vehicle_id` es `SET NULL` y no la frena. El resto es borrado suave |
| Empresa de Contactos     | `deleteEmpresa` (`empresa-actions.ts:223-233`): no se frena **salvo** que sea proveedor de una compra de repuestos (23503 con mensaje legible, que el código viejo muestra tal cual). En la ventana no hay compras                        |
| Puerto                   | `deletePort` no se frena: `part_items.origin_port_id`/`destination_port_id` son `SET NULL`                                                                                                                                                |
| Lead, perfil             | `origin/main` no los borra (`git grep` de `.delete()` / `auth.admin` sin resultados)                                                                                                                                                      |
| Fase, tipo de documento  | Las FK nuevas son hacia tablas nuevas, no hacia `vehicle_states` ni `document_types`                                                                                                                                                      |

### 3.7 El orden que sale de esto

**Una sola ventana, corta: primero las migraciones y enseguida la aplicación.**

1. **Migraciones primero**, porque el código **viejo tolera** el esquema nuevo (3.3: ninguna rompe en orden) y el código **nuevo no tolera** el
   esquema viejo, y la mayoría de las veces **sin avisar** (3.5). Desplegar la aplicación antes es, por mucho, el peor orden.
2. **La aplicación inmediatamente después**, porque lo único que el código viejo sufre durante la ventana —la etiqueta cruda en la matriz de roles
   y el desfase de `vehicle_transport` si alguien edita un embarque— dura sólo hasta ese momento. Por eso el paso 4.1 pide avisar que no se editen
   embarques.
3. **No en dos tandas.** Una tanda intermedia obligaría a desplegar la aplicación a medio camino: no hay un commit intermedio que se haya desplegado ni
   probado contra producción (cada paso se probó en su momento, en la base local), y cada tanda repetiría la ventana con sus dos riesgos. Las
   migraciones no se dividen por riesgo sino por dependencia, y esa dependencia (3.3, filas 6 a 10) la resuelve aplicarlas todas en orden. Dato de
   magnitud, **local y sin carga**: `supabase db reset` completo (70 migraciones previas, las 40 nuevas y el seed, más reiniciar los contenedores) tarda
   30 s; en producción no se midió.
4. **Se separa en dos tandas sólo si una consulta previa da otra cosa** (2.3 o 2.6 distinto de 0): en ese caso no se aplica nada hasta entenderlo.

### 3.8 La tanda siguiente: C5 vuelve a tocar las políticas de `storage` que ya corren en producción

**Lo que dice esta sección no es de las 40 migraciones de esta tanda: es de la que viene después** (`20261004130000_china_documents.sql`, paso C5 de
[`flujos-por-origen.md`](flujos-por-origen.md)). Está acá porque **es el único cambio de esa tanda sobre algo que ya corre en producción y que la gente usa
todos los días** (subir, bajar y borrar documentos de un vehículo), y porque ya hubo uno igual en esta (`20261002290000`, B6).

**Qué le hace a `storage.objects` (bucket `vehicle-files`).** Tres `ALTER POLICY` de logística y tres `CREATE POLICY` nuevas. Las seis, a lo largo de las
dos tandas:

| Política (`TO authenticated`)                    | Hoy en producción                                          | Después de esta tanda (B6)                              | Después de la tanda de flujos (C5)                                                                          |
| ------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `vehicle_files_{insert,update,delete}_logistics` | `bucket_id = 'vehicle-files'` y `logistics.document.write` | `… AND NOT COALESCE(starts_with(name,'parts/'), false)` | `… AND NOT COALESCE(starts_with(name,'parts/'), false) AND NOT COALESCE(starts_with(name,'china/'), false)` |
| `vehicle_files_{insert,update,delete}_parts`     | no existen                                                 | `starts_with(name,'parts/')` y `parts.document.write`   | igual                                                                                                       |
| `vehicle_files_{insert,update,delete}_china`     | no existen                                                 | no existen                                              | `starts_with(name,'china/')` y `china.document.write`                                                       |
| `vehicle_files_select_auth` (leer)               | por bucket                                                 | igual                                                   | igual: **no se toca**                                                                                       |

**Es un `ALTER POLICY` y no `DROP` + `CREATE`**: una sola sentencia, sin un instante sin política ni un nombre que cambie. A cada expresión **se le inserta una
condición**; nada de lo que decía se reescribe (`china-documents-bodies.test.ts` lo fija carácter por carácter: quitando la condición queda la expresión de B6).

**Lo que se prometió y cómo se comprobó.** «Subir, bajar y borrar un documento de USA da exactamente lo mismo que antes, con cada rol» — el dueño, un admin,
un asesor sin claves y un rol adicional con sólo `logistics.document.write`. **Se midió contra la base, no leyendo la política**, dos veces:

1. **Una sonda contra `storage.objects`** (`test/sql-parity/china-storage-probe.ts`): cada operación (leer, subir, modificar, borrar y mover hacia y desde cada prefijo)
   con cada actor real, sobre 12 formas de nombre (incluido el de USA con su forma real, uno nulo y los que se parecen a un prefijo sin serlo). **342 celdas medidas antes
   de C5 (estado C4) y 330 idénticas después**; las únicas 12 que cambian son las del actor «sólo logística» con `china/` de origen o de destino, que es lo que se quiere.
2. **La API real de Storage**, con el JWT de cada rol: subir, bajar (URL firmada + descarga), mover y borrar un objeto `{vehicleId}/{ts}-{archivo}`. La salida es
   **idéntica byte a byte** antes y después. `e2e/china-documentos.spec.ts` la deja como prueba permanente.

**Qué hacer en producción** (cuando se despliegue esa tanda):

1. Correr la consulta **2.8** (tiene que dar `0`).
2. Aplicar la migración (con el resto de la tanda, en el orden de su nombre).
3. **Prueba de humo de 2 minutos**, con un asesor que tenga `logistics.document.write` y no sea dueño ni admin: subir un documento a un vehículo, abrirlo (URL firmada), y
   borrarlo. Tiene que salir como siempre. Si no sale, la reversión es **sólo las políticas**, en una sentencia por política:

```sql
-- Vuelve las tres de logística a la expresión de B6 y saca las de China. No toca datos ni objetos.
ALTER POLICY "vehicle_files_insert_logistics" ON "storage"."objects"
  WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));
ALTER POLICY "vehicle_files_update_logistics" ON "storage"."objects"
  USING ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")))
  WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));
ALTER POLICY "vehicle_files_delete_logistics" ON "storage"."objects"
  USING ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));
DROP POLICY "vehicle_files_insert_china" ON "storage"."objects";
DROP POLICY "vehicle_files_update_china" ON "storage"."objects";
DROP POLICY "vehicle_files_delete_china" ON "storage"."objects";
```

**Lo que no se comprobó**, igual que en B6: los permisos con que se aplican las migraciones a mano sobre `storage.objects` (ver «Lo que no se comprobó», más abajo) y el
`ALTER POLICY` en el proyecto alojado. Si la migración se aplica con otro rol y falla, **no deja nada a medias** (corre en una transacción); no se sigue hasta entender por qué.

### Lo que no se comprobó

- **Producción.** El ensayo 2A prueba las migraciones contra un volcado de sus datos, pero no la carga ni lo que vive fuera de `public`, `web`, `auth` y `storage` (2A.7). Ni el volumen de `shipment_vehicles`, `vehicles`, `profiles` o `contact_companies`, ni los roles adicionales, ni los `pg_default_acl`, ni la versión de PostgreSQL
  (se asume ≥ 11: un `ADD COLUMN` con `DEFAULT` constante no reescribe la tabla). Lo que se dice del esquema vigente es la suma de las migraciones de `origin/main`; si producción tiene
  algo aplicado a mano fuera del repositorio, no se vio. Las consultas de la sección 2 y el paso 1.3 son la forma de verlo.
- **Que el código desplegado sea `origin/main`** (paso 1.3), y que `origin/main` local sea el de GitHub (paso 1.1: el `fetch` no se pudo hacer).
- **PostgREST.** Los códigos exactos de error del sentido inverso (PGRST202, 22P02…) y la recarga de su caché de esquema tras el DDL (en Supabase alojado
  la dispara el propio DDL; si una RPC nueva diera 404 un instante, recargar el esquema desde Settings › API).
- **Los permisos con que se aplican las migraciones a mano** sobre `storage.objects` (`ALTER POLICY`, `CREATE POLICY`): hay precedente en `origin/main`
  (`20260911190000_web_testimonios_alcance_y_bucket.sql` crea políticas sobre esa tabla), pero un `ALTER POLICY` sobre las existentes no se probó fuera de la base local.
- **Llamadores `anon` fuera de los dos repositorios** (jobs de `pg_cron`, integraciones, edge functions desplegadas a mano): se ve en los logs de la API de
  Supabase (llamadas `anon` a `/rest/v1/rpc/<nombre>` de las 63 funciones).
- **El costo de ejecución** de `change_vehicle_state` y `logistics_chain_summary` nuevos (sumaron joins y un conteo por requisito).

---

## 4. Aplicar

Con el orden de la sección 3 (migraciones primero, la aplicación enseguida) y habiendo pasado las consultas de la sección 2:

**4.1 Antes de apretar nada**

- El ensayo de 2A corrido de punta a punta con un volcado **reciente** de producción: `0 FALLA` en `scripts/ensayo-despliegue.sql`, las 40 aplicadas, y el volcado ya borrado.
- `pnpm build`, `pnpm typecheck` y `pnpm test` en verde sobre el commit exacto que vas a desplegar (los tres tienen que dar 0 errores).
  La suite e2e es contra la base local y **no** se corre contra producción.
- Avisá al equipo que durante unos minutos no se editen **embarques** (las rutas ocultas `/logistica/embarques`): lo que se edite entre
  el paso 4.2 y el 4.4 no llega a `vehicle_transport` (sección 3.3, fila 3).
- Elegí un momento tranquilo (poca escritura sobre `vehicles`, `profiles`, `contact_companies` y `ports`): `20261001130000` toma locks
  breves de escritura sobre esas tablas.

**4.2 Las migraciones**

> ⚠ Sin rehacer este paso contra el historial no se sigue: desde el aplastado del 2026-10-07, la raíz del repositorio empujaría los tres archivos de
> `supabase/migrations/`, no las migraciones de esta guía (ver el aviso de arriba). Se empuja desde una carpeta cuyo `supabase/migrations/` sea una copia
> de `test/sql-parity/historial-migraciones/`, como el `--workdir` del ensayo (2A.4).

```bash
supabase link --project-ref baursalbatwztsaevlef   # si no está vinculado
supabase db push --dry-run                          # lista lo que va a aplicar
```

El `--dry-run` tiene que listar **exactamente las 40 migraciones nuevas, en orden, y ninguna más** (`20261001100000` … `20261003110000`).
Si lista otra, o le falta una: parar. Después:

```bash
supabase db push
supabase migration list     # las 40 con su par «Remote»
```

Las migraciones se aplican de a una, en orden, y **cada una entera o ninguna** (3.4): si una falla, la base queda como estaba antes de ella y se
puede corregir y volver a empujar. Ver la sección 7.

**4.3 Comprobar, de sólo lectura**

```sql
-- el backfill de A3 cuadra con la medición 2.2 #1
select count(*) from public.vehicle_transport;

-- el guardián de roles quedó habilitado (tiene que dar 'O')
select tgenabled from pg_trigger
 where tgrelid = 'public.role_permissions'::regclass
   and tgname = 'rbac_guard_permission_admin_role_permissions';

-- el cierre de anon: volvé a correr scripts/auditoria-anon-produccion.sql
--   · las filas de urgencia 0 salen ahora con urgencia 8 («cerrada»), igual que las cuatro PEDIDA
--   · get_registration_open sigue abierta (urgencia 2)
--   · en la base local, que no concede nada a anon por defecto, el resultado es: 1 fila de urgencia 2
--     (get_registration_open), 21 de 4, 5 de 5, 15 de 6, 31 de 7 y 40 de 8 (las 36 + las 4 PEDIDA)
```

**4.3b El catálogo dealer** — con las migraciones ya aplicadas, el script que carga las 66 fichas del Excel de precios: [sección 5, punto 8](#5-después-lo-que-se-carga-desde-la-pantalla). Puede correrse antes o después de la aplicación; sólo necesita las migraciones.

**4.4 La aplicación**

Recién ahora. Cómo se despliega depende de cómo tengas conectado Vercel: si `main` dispara el deploy (lo habitual), basta subir los commits;
si no, un deployment manual del commit elegido desde Vercel.

```bash
git push origin main     # pide las mismas credenciales que el fetch
```

Esperá a que el deployment de Production diga **Ready** y hacé la prueba de humo
(sección 6) enseguida: es el momento de menor margen.

---

## 5. Después: lo que se carga desde la pantalla

Las migraciones **no traen ningún valor de negocio** (ninguna inserta catálogos, fases, tramos ni propósitos): todo esto se carga
desde la pantalla, con el usuario dueño, y recién entonces las secciones nuevas sirven. En este orden:

Entrá como dueño. Cada punto dice dónde y qué.

1. **Propósito de las categorías de Contactos** — `/configuracion/contactos` › pestaña **Categorías** › columna **Se usa como**.
   Marcá qué categoría es cada cosa: **Naviera**, **Taller**, **Proveedor de repuestos**, **Bodega EEUU** y **Courier**. Una
   categoría por propósito (no se puede repetir; el mensaje lo dice). Después, que las empresas estén en esas categorías y sean
   **Compartidas** (las **Privadas** no aparecen en ningún selector). Sin esto los selectores siguen funcionando, pero caen a _todas_ las
   empresas compartidas y avisan «Marcá qué categoría son las navieras en Contactos».

2. **Catálogos de repuestos** — `/repuestos/catalogos` (pide `parts.catalog.write`, que tienen dueño y admin). Son cinco y nacen
   **vacíos**: _Condiciones del repuesto_, _Vías de transporte_ (aéreo, marítimo, compra en Arica…), _Tipos de pieza_ (los del tamaño de
   caja), _Países de origen_ y _Tipos de documento de repuestos_. Los tipos de pieza hacen falta antes de configurar las cajas del cotizador (punto 6).

3. **Las 12 fases del flujo de repuestos** — `/configuracion/flujos?flujo=repuestos` (pide `flows.parts.write`). Nace **sin ninguna fase**:
   hasta que cargues al menos una **inicial** no se puede crear un repuesto. La suite e2e arma estas doce, con los nombres y el orden del
   desplegable «Estado» del Excel; si las tuyas difieren, mandan las tuyas:
   `COMPRANDO` (inicial) → `EN TRANSITO` → `RUTA MARITIMA` → `BODEGA DON JUAN` → `RUTA AEREA` → `PUERTO ARICA` → `SANTA CRUZ` →
   `RUTA TALLER` → `RUTA CAMIONERO` → `ENTREGADO TALLER` → `ENTREGADO CLIENTE` (final), y `PERDIDO` (final, alcanzable desde
   cualquier fase anterior a la entrega). Son 20 transiciones: 10 del camino y 10 de salida a `PERDIDO`. Marcá como **final** `ENTREGADO CLIENTE` y
   `PERDIDO`. Los requisitos (documento o dato) por fase se cargan en el mismo inspector.

4. **La fase de llegada del vehículo** — `/configuracion/flujos` (flujo de **vehículos**) › elegí la fase › casilla
   **«Cuenta como llegada del vehículo para repuestos»**. Se marca **una sola** (marcar otra desmarca la anterior). **Tiene que ser una fase por la que
   pasen todos los vehículos que llegan:** la fecha de llegada es la primera vez que el vehículo **entró a esa fase exacta** (no «esa o
   cualquiera posterior»). Si un vehículo la salteó y está más adelante, la pantalla dice «pasó, sin fecha registrada»; si terminó en una
   fase final (Subasta perdida, Cancelado) sin pasar por ella, dice «no llegó» y no cumple el requisito `project.vehicle_arrived`. Sin
   ninguna fase marcada, el proyecto dice «Sin fase de llegada marcada» y dónde se marca. (Las fases con `allowed_roles = '{}'` o con una
   lista propia en la transición: ver 2.5.)

5. **Las claves de los roles** — `/configuracion/roles`. Por migración:

   | Clave                          | Qué da                                                                       | La reciben                                                            |
   | ------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
   | `logistics.state_config.write` | Configurar el flujo de **vehículos** (ahora bajo el módulo «Flujos»)         | admin, owner (como antes)                                             |
   | `flows.parts.write`            | Configurar el flujo de **repuestos**                                         | admin, owner                                                          |
   | `logistics.transport.write`    | Editar el transporte del vehículo (naviera, puertos, contenedor)             | los roles que hoy tienen `logistics.shipment.write` (consulta 2.2 #4) |
   | `parts.project.read`           | Ver la sección Repuestos                                                     | admin, owner                                                          |
   | `parts.project.write`          | Crear y editar proyectos y repuestos                                         | admin, owner                                                          |
   | `parts.item.advance`           | Mover repuestos de fase                                                      | admin, owner                                                          |
   | `parts.document.write`         | Documentos de repuestos                                                      | admin, owner                                                          |
   | `parts.catalog.write`          | Editar los catálogos                                                         | admin, owner                                                          |
   | `parts.quote.write`            | Cotizar y aceptar cotizaciones (quien cotiza ve los costos de lo que cotiza) | admin, owner                                                          |
   | `parts.quote_config.write`     | Configurar el cotizador                                                      | admin, owner                                                          |
   | `parts.cost.read`              | Ver compras, pagos del cliente y margen                                      | **sólo owner**                                                        |
   | `parts.cost.write`             | Registrar compras y pagos                                                    | **sólo owner**                                                        |

   **El asesor no recibe ninguna.** Para que alguien que no es admin trabaje en repuestos, creá un rol adicional (p. ej. «Encargado de
   repuestos») con las claves que necesite y asignáselo a la persona. Si el admin tiene que ver costos, dale `parts.cost.read` /
   `parts.cost.write` desde acá: **no se le dan solos** (decisión del dueño, 2026-10-02). Para aceptar una cotización hacen falta **las dos**:
   `parts.quote.write` y `parts.project.write`.

6. **El cotizador** — `/configuracion/cotizacion` › sección **Repuestos** (pide `parts.quote_config.write`). Nace **sin nada**: hasta
   que haya una versión de factores, el cotizador dice «Falta configurar el cotizador de repuestos». Cargá, **en USD**:
   - el **factor de importados** (×1,15), el **recargo de locales** (+4 %) y el **redondeo de locales** (entero; la planilla redondea 280,8 → 281);
   - los **tramos de logística** por costo: 0–100 → 30 · 101–300 → 40 · 301–500 → 70 · 501–700 → 80 · 701–1000 → 100 · 1001–2000 → 200 ·
     2001–3000 → 300 · 3001–4000 → 400 · 4001–5000 → 500 · 5001–6000 → 600 (el límite superior pertenece al tramo; por encima del
     último tramo la logística queda vacía y el cotizador **pide el monto**);
   - las **cajas por tipo de pieza** (monto por tipo; los tipos salen del catálogo del punto 2) y los **tamaños de caja estándar**
     (en la planilla: 20, 40, 50, 60, 100, 150, 200).

   **BOB, sólo si lo usás.** Una cotización tiene **una** moneda y usa los tramos, cajas y tamaños **de esa moneda** (nunca convierte). El
   factor y el recargo son los mismos para las dos. Si cargás nada en BOB y alguien elige BOB, el cotizador dice «Falta configurar en
   BOB» y no deja cotizar; si no vas a cotizar en bolivianos, no hace falta cargar nada.

7. **(Opcional) Requisitos de dato o de documento en las fases de vehículos** — `/configuracion/flujos` (flujo de vehículos) ›
   la fase › Requisitos. Ahora una fase puede pedir, además de un documento, un **dato** del vehículo (naviera, puerto, contenedor…).
   Nada de lo que ya existe cambia hasta que cargues uno.

8. **El catálogo dealer: cargar los precios del Excel** — con un script, **después de las migraciones** (necesita las columnas de
   `20261105136000_dealer_precio_nuevo_usado.sql`; sin ellas falla al leer) y mejor con la aplicación ya en **Ready**, para ver las fichas en
   `/vehiculos?origen=dealer`. Crea las **66 fichas** de [`scripts/datos/precios-dealer-usa.csv`](../scripts/datos/precios-dealer-usa.csv) (16 con los dos
   precios, 45 sólo con el nuevo y 5 sólo con el usado). Es **idempotente**: si se corre dos veces, la segunda no cambia nada, y si una ficha ya existe
   sólo corrige sus precios (nunca fotos, notas, tipo ni título). Se corre desde tu máquina, en la raíz del repositorio, con las credenciales de
   **producción** en el entorno (el entorno le gana al `.env` local; no las escribas en un archivo ni en el comando):

   ```bash
   read -rs SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY   # la service role de producción; no se ve al pegarla
   export NEXT_PUBLIC_SUPABASE_URL=https://baursalbatwztsaevlef.supabase.co

   # 1. El plan, sin escribir. Tiene que decir «Base: https://baursalbatwztsaevlef.supabase.co (REMOTA)», «Fichas ya en la base: 0»
   #    y «Totales: 66 fichas · crear 66 · actualizar 0 · sin cambios 0». Si dice otra cosa, no sigas.
   pnpm importar:precios-dealer --dry-run

   # 2. Cargar. --autor es el correo (o el uuid) de un dueño o admin activo: queda como autor de las fichas.
   pnpm importar:precios-dealer --autor <correo-del-dueño> --confirmar-base baursalbatwztsaevlef.supabase.co
   # esperado al final: «Escrito: 66 fichas creadas, 0 actualizadas.» y «Verificación (releyendo la base): crear 0 · actualizar 0 · sin cambios 66»

   # 3. La segunda pasada, la prueba de que es idempotente. Esperado: «Nada que escribir: 0 cambios.»
   pnpm importar:precios-dealer --autor <correo-del-dueño> --confirmar-base baursalbatwztsaevlef.supabase.co

   unset SUPABASE_SERVICE_ROLE_KEY NEXT_PUBLIC_SUPABASE_URL
   ```

   Sin `--confirmar-base` (con el host exacto que imprime) el script se niega a escribir en una base que no es local. `--fecha AAAA-MM-DD` cambia la
   fecha de los precios (por defecto, la del día de la carga). Comprobación de sólo lectura:

   ```sql
   select count(*) as fichas,
          count(*) filter (where dealer_price_new_usd is not null and dealer_price_used_usd is not null) as ambos,
          count(*) filter (where dealer_price_new_usd is not null and dealer_price_used_usd is null) as solo_nuevo,
          count(*) filter (where dealer_price_new_usd is null and dealer_price_used_usd is not null) as solo_usado
     from public.dealer_vehicles;
   -- esperado en una base que no tenía fichas dealer: 66, 16, 45, 5
   ```

   Rollback, si hiciera falta: las fichas se archivan o se borran desde la pantalla (`/vehiculos?origen=dealer`); una ficha con cotizaciones sólo se archiva.
   El script no toca nada más que `dealer_vehicles`.

---

## 6. Prueba de humo (15 minutos)

Después de aplicar **y** de desplegar la aplicación. Con un vehículo y un cliente **de prueba** (nada de datos reales). Cada paso dice qué
tiene que verse; si algo no se ve así, es lo primero que hay que mirar de la sección 7.

1. **Entrá como dueño.** En la barra aparece **Repuestos**; `/repuestos` abre (la hoja de pedidos, vacía, con su guía).
2. **Las pantallas de configuración abren sin error:** `/repuestos/catalogos`, `/configuracion/flujos?flujo=repuestos`,
   `/configuracion/cotizacion` (sección **Repuestos**), `/configuracion/roles` (los módulos **Flujos** y **Repuestos** aparecen en la
   matriz) y `/configuracion/contactos` › **Categorías** (columna **Se usa como**). Si todavía no hiciste la sección 5, se ven vacías o
   con su aviso «Falta configurar…»: es lo esperado.
3. **Lo que ya existía sigue igual.** Abrí un vehículo de USA (`/vehiculos/usa/<id>`): las tarjetas **Logística**, **Transporte** y
   **Repuestos** están, y **Cambiar estado** ofrece destinos. Hacé **un** cambio de estado de ese vehículo de prueba (y, si el flujo
   lo permite, devolvelo). Es la prueba de que `change_vehicle_state` —que dos migraciones redefinen— sigue andando.
4. **Un proyecto de repuestos de prueba** (sólo si ya cargaste la fase inicial, sección 5.3): **Pedidos › Nuevo proyecto**, cliente
   «PRUEBA — borrar», con el vehículo de prueba. Dentro, agregá un repuesto «PRUEBA». **No lo muevas de fase:** un repuesto con
   historial no se puede borrar. Borrá el repuesto. **Cotizar repuestos** → una línea importada (costo 100, con un tipo de pieza) →
   Guardar (volvés al proyecto) → abrí la cotización → elegí la bodega de origen → **no la aceptes** → borrá el borrador. Por último
   **Cerrar proyecto** (no hay botón de borrar un proyecto: queda archivado y la hoja lo oculta por defecto).
5. **Un asesor.** Entrá como asesor (o simulá la perspectiva): no ve **Repuestos** en la barra y `/repuestos` da 404. Abrí un
   vehículo suyo con **Eliminar**: si no tiene nada en curso, el modal ofrece **Mandar a la papelera** (cancelalo); un vehículo con
   repuestos en curso muestra un **bloqueo** que nombra los repuestos y **no** ofrece confirmar.
6. **`/actividad` abre.** Las filas nuevas (cambios de fase de repuestos, cotizaciones aceptadas…) tienen su etiqueta.
7. **El sitio público y el login** (no son de esta tanda, pero comparten la base y esta tanda cierra permisos de `anon`):
   `/auth/login` carga, muestra el acceso, el enlace «¿Olvidaste tu contraseña?» (abre `/auth/recuperar`, que dice «Si el correo está registrado…»
   para cualquier correo) y la nota «El acceso al panel es sólo por invitación» (ya no hay registro, ni interruptor de
   «registro abierto», ni `get_registration_open`), y el sitio público (`elimportador-web`) muestra su catálogo. **No** envíes el formulario de
   contacto real.
8. **Cuánto tarda en abrir un proyecto de repuestos.** Desde esta tanda, `/repuestos/proyectos/<id>` espera sus cotizaciones y sus
   costos antes de responder (antes llegaban después, por streaming; ver `docs/DECISIONES.md`, 2026-10-05). Abrí el proyecto de prueba
   del paso 4 —o uno real con compras y cotizaciones— con las herramientas del navegador abiertas (F12 › **Red**), recargá y mirá la
   fila del documento: **«Esperando respuesta del servidor»** (TTFB). Hacelo tres veces y anotá los tres números en la entrada de
   DECISIONES. En local la mediana es 97 ms (p90 133 ms) y la espera nueva sumó 8 ms; en producción la base está lejos y el número
   será mayor. **No bloquea el despliegue:** es la referencia para decidir si vale la pena volver a cargar esas secciones por otro
   camino.

---

## 7. Si algo sale mal

La regla general: **la aplicación se puede revertir siempre y sin riesgo; las migraciones, no todas, y revertirlas pierde lo que la
aplicación nueva ya haya cargado.** Ante la duda, volvé primero la aplicación y dejá el esquema como está: el código viejo lo tolera (3.3).

### 7.1 Si `supabase db push` falla

1. **No sigas empujando ni desplegues la aplicación.** El error dice qué migración fue (`supabase migration list` muestra cuál fue la última
   aplicada). Las anteriores quedan aplicadas y la aplicación vieja sigue andando con ellas (3.3).
2. **Cada migración es una sola transacción** (3.4): la que falló se deshizo entera y se puede corregir y volver a empujar.
3. **Sólo queda un caso a medias:** que la conexión se corte entre el `COMMIT` de una migración y el registro de su versión (3.4). `db push` volvería a
   intentarla y fallaría con «already exists»; comprobá en el editor SQL que lo que crea la migración existe y registrala sin re-ejecutarla:
   `supabase migration repair --status applied <versión>`; después seguí con `db push`. Si no estás seguro, parar y pedir ayuda: no hay apuro, la
   aplicación vieja anda con lo aplicado.
4. **Nunca se edita una migración ya aplicada**: si hay que corregir algo, se escribe otra migración posterior.
5. Aun así, si falló una que deshabilita el guardián de roles (`20261001130000`, `20261002130000`…), comprobá que quedó habilitado (la consulta de 4.3 da `O`).

### 7.2 Si la aplicación nueva falla en producción

Volvé al deployment anterior desde Vercel (el de `015e6cab`: Deployments › ese deployment › promoverlo a Production / Instant Rollback). Es seguro con
**todas** las migraciones aplicadas: el código viejo las tolera (3.3). Lo que se ve distinto con el código viejo sobre el esquema nuevo:
la matriz de roles con nombres crudos de módulo, y —si ya se cargaron cosas con la app nueva— una **píldora vacía** en `/actividad` para las acciones nuevas y
un mensaje de error legible al borrar una empresa que es proveedor de una compra. El desfase de `vehicle_transport` (3.3, fila 3) no se arregla volviendo atrás.

### 7.3 Qué migraciones se pueden revertir y cuáles no

| Tipo                                                                                                                                                                   | Migraciones                                                                                                                                                                                                                                                                                    | ¿Se revierte?                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`ALTER TYPE log_action ADD VALUE`** (10 valores)                                                                                                                     | `20261002100000`, `20261002120000`, `20261002180000`, `20261002200000`, `20261002250000`, `20261002310000`, `20261002340000`                                                                                                                                                                   | **No.** Un valor de enum no se quita sin recrear el tipo. Dejarlos es inocuo (si no se usan, no hacen nada)                                                                                                                                                                                                    |
| **Sólo crean** tablas, funciones o claves **nuevas** (las de repuestos, más `20261001140000`; varias redefinen además una función o una política: ver las otras filas) | `20261001140000`, `20261002130000`, `20261002140000`, `20261002190000`, `20261002210000`, `20261002230000`, `20261002240000`, `20261002260000`, `20261002280000`, `20261002290000`, `20261002300000`, `20261002320000`, `20261002330000`, `20261002350000`, `20261002360000`, `20261002370000` | **Sí, con `DROP`** (y `DELETE` de las claves), en **orden inverso** al de aplicación. **Se pierde todo lo que la app nueva haya cargado** en esas tablas (proyectos, repuestos, compras y pagos, cotizaciones, configuración del cotizador…). Las compras y los pagos son datos financieros: exportarlos antes |
| **Redefinen funciones** que existían                                                                                                                                   | las 17 de la tabla de abajo                                                                                                                                                                                                                                                                    | **Sí:** se vuelve a aplicar el cuerpo anterior (de `origin/main`)                                                                                                                                                                                                                                              |
| **Cambian columnas o constraints** de tablas existentes                                                                                                                | `20261001120000` (`purpose_key`), `20261001150000`/`20261001160000` (`vehicle_state_requirements`), `20261002270000` (`vehicle_states.counts_as_parts_arrival`)                                                                                                                                | **Parcial.** Se puede `DROP` de columnas y constraints, pero pierde lo cargado desde la UI nueva (propósitos marcados, requisitos de dato, la fase de llegada). **`SET NOT NULL` de `document_type_id` falla si hay requisitos de dato**: borrarlos antes                                                      |
| **Backfill**                                                                                                                                                           | `20261001130000` (`vehicle_transport`)                                                                                                                                                                                                                                                         | `DROP TABLE` y borrar la clave `logistics.transport.write`; pierde lo que la tarjeta «Transporte» haya guardado (no está en `shipments`). Volver a llenar desde `shipments` recupera sólo el estado previo                                                                                                     |
| **Políticas de `storage.objects`**                                                                                                                                     | `20261002290000`                                                                                                                                                                                                                                                                               | Las 3 de logística vuelven con `ALTER POLICY` a su expresión anterior (`origin/main:supabase/migrations/20260907123007_remote_schema.sql:18589-18622`) y las 3 de `parts/` se borran. `DROP TABLE part_item_documents` deja los objetos `parts/…` **huérfanos** en el bucket                                   |
| **Cierre de `anon`**                                                                                                                                                   | `20261002160000`, `20261002170000`                                                                                                                                                                                                                                                             | Técnicamente sí (`GRANT`), **no hay motivo**: reabriría 63 funciones. Si un llamador `anon` legítimo se rompiera, se le da `EXECUTE` a **esa** función, no a todas                                                                                                                                             |
| **Triggers nuevos sobre tablas existentes**                                                                                                                            | `20261002320000` (`contact_companies`), `20261003100000` (`part_quotes`)                                                                                                                                                                                                                       | Sí (`DROP TRIGGER` + `DROP FUNCTION`); pierden la protección (un proveedor de compras vuelve a borrarse en silencio / se acepta una bodega privada)                                                                                                                                                            |

**Órdenes que importan al revertir** (si se invierten, falla una función o un tramo del código viejo):

- `20261002270000` (llegada del vehículo): restaurar el cuerpo de `update_vehicle_state` de `20261002220000` **antes** de `DROP COLUMN counts_as_parts_arrival`; si no,
  «editar fase» falla con 42703 también para el código viejo. Y borrar antes los requisitos que pidan `project.vehicle_arrived`.
- `20261002290000` (documentos): restaurar `storage_object_refcount` (cuerpo de `20260918160000`) **antes** de `DROP TABLE part_item_documents`; si no, la rama `vehicle-files`
  del refcount da 42P01 y el barrido de la papelera reintenta sin borrar.
- `20261002110000` (roles por fase): restaurar `change_vehicle_state` y `rbac_delete_role` **antes** de borrar las dos tablas puente.
- `20261002140000` (flujo de repuestos): restaurar el guardián de roles, **luego** borrar las concesiones de `flows.parts.write`, **luego** la fila de `permissions`
  (con el guardián nuevo, borrar la última concesión de esa clave da 23514).
- `20261002140000` ↔ `20261002130000`: `part_state_requirements` apunta a `part_document_types`: revertir 140000 antes que 130000.

**Funciones que las migraciones nuevas reemplazan** (existían en `origin/main`). Revertir una es volver a aplicar su cuerpo anterior, que
está en la migración de `origin/main` de la columna derecha (`git show origin/main:supabase/migrations/<archivo>`); `CREATE OR REPLACE`
conserva las ACL, pero **repetí el `REVOKE … FROM anon`** si la función no es de las 36 que cerró `20261002170000`:

| Función                                                                             | Cuerpo anterior en                                                      |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `add_state_requirement` (firma distinta: `DROP` de la nueva + `CREATE` de la vieja) | `20260907150000_config_state_requirement_rpcs.sql`                      |
| `change_vehicle_state`                                                              | `20260907123007_remote_schema.sql`                                      |
| `logistics_chain_summary`, `logistics_document_coverage`                            | `20260907170000_chain_summary.sql`                                      |
| `logistics_inbox_facts`                                                             | `20260908120000_inbox_customs_paid.sql`                                 |
| `quotes_reject_trashed_anchor`                                                      | `20260918140000_papelera_escritores.sql`                                |
| `rbac_delete_role`                                                                  | `20260907123007_remote_schema.sql`                                      |
| `rbac_guard_permission_admin_exists`                                                | `20260912120000_fix_state_config_guard_order.sql`                       |
| `rbac_set_role_permissions`                                                         | `20260912110000_admin_vehicle_state_config_write.sql`                   |
| `remove_state_requirement`, `set_state_requirement_blocking`                        | `20260907150000_config_state_requirement_rpcs.sql`                      |
| `reorder_vehicle_states`                                                            | `20260915140000_reorder_vehicle_states.sql`                             |
| `update_vehicle_state`                                                              | `20260922110000_customize_vehicle_states_and_delete_document_types.sql` |
| `storage_object_refcount`                                                           | `20260918160000_papelera_purga.sql`                                     |
| `_trash_preview`, `trash_preview`, `trash_vehicles`                                 | `20260918140000_papelera_escritores.sql`                                |

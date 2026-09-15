# Estado del proyecto

Foto tomada el **2026-09-09** sobre `HEAD` en `58b91de`. Es una **foto**, no
un log: qué es cada feature hoy y qué conviene saber antes de tocarla. El
historial vive en `git log`; los pendientes abiertos, en
[PLAN.md](PLAN.md); el porqué de las decisiones que todavía restringen el
código, en [DECISIONES.md](DECISIONES.md).

Este documento se desactualiza. Antes de confiar en una fila vieja, corré de
nuevo los comandos de la sección [Método](#método) — son baratos y son la
única fuente de verdad real.

## Entorno local

- **Stack instalado**: Next 16.2.6, React 19.2.4, pnpm 11.2.2 (obligatorio).
- Supabase local corre **en paralelo** con el proyecto vecino "coramo" en la
  misma máquina, cada uno en su rango de puertos (`ip` con offset **+20**
  sobre los defaults: api 54341, db 54342, studio 54343), sostenido por
  `project_id = "ip"` en `supabase/config.toml`. Detalle en
  [DECISIONES.md](DECISIONES.md#2026-08-26--separación-de-puertos-de-supabase-entre-ip-y-coramo).
- `[api] schemas` expone `public`, `graphql_public` y **`web`** (las vistas de
  vitrina que consume el sitio público). `supabase db reset` **no** regenera
  esa config: hace falta `supabase stop && supabase start`.
- **Las migraciones se aplastaron el 2026-09-07** en
  `20260907123007_remote_schema.sql`. Cualquier referencia a un archivo de
  migración anterior a esa fecha ya no existe en disco — el catálogo vigente
  se lee de ese dump y de las migraciones posteriores.
- El gate no es solo `typecheck`/`lint`/`test`/`build`: hay ocho scripts
  `verify:*` en `package.json` (`leaks`, `chat-visibility`,
  `appraisal-report`, `formulas`, `chain-scale`, `inbox`, `customs-tax`,
  `document-tasks`), varios de los cuales necesitan Supabase local levantado.

## Deuda abierta: `anon` tiene EXECUTE sobre casi todo `public`

**Actualización 2026-09-14 (tarde): `pnpm verify:leaks` vuelve a estar en
verde (86 OK · 0 FAIL).** El resto de esta sección es el diagnóstico
original, investigado el **2026-09-14** contra el catálogo de la base local
(no contra el texto de las migraciones) y dejado tal cual porque sigue
siendo la referencia — lo que cambió está resumido en
["Cerrado el 2026-09-14"](#cerrado-el-2026-09-14) más abajo. En el momento en
que se escribió lo de acá abajo, `pnpm verify:leaks` fallaba con **85 OK · 1
FAIL**:

```
LEAK|FAIL|BG|anon tiene EXECUTE sobre: {search_leads_scoped,search_office_vehicles,search_vehicles_global}
```

El assert estaba bien y la base estaba mal.

**Causa raíz: `REVOKE ALL … FROM PUBLIC` no le quita nada a `anon`.** `anon`
no recibe el EXECUTE por PUBLIC sino como entrada propia en la ACL, puesta
por los privilegios por defecto en el momento del `CREATE FUNCTION`. La base
viva tiene `pg_default_acl` (grantor `postgres`, schema `public`) con
`anon=X` para FUNCTIONS —y `anon=arwdDxtm` para TABLES y `anon=rwU` para
SEQUENCES—, así que toda función nace con `anon=X/postgres` y el `REVOKE …
FROM PUBLIC` que sigue solo borra la entrada anónima `=X/postgres`.
Comprobado dentro de un `begin; … rollback;`:

```sql
create function public.zz_probe() returns int language sql as 'select 1';
-- nace:                    {=X/postgres,postgres=X,anon=X,authenticated=X,service_role=X}
revoke all on function public.zz_probe() from public;
-- tras REVOKE FROM PUBLIC: {postgres=X,anon=X,authenticated=X,service_role=X}  ← anon sobrevive
revoke all on function public.zz_probe() from anon;
-- tras REVOKE FROM anon:   {postgres=X,authenticated=X,service_role=X}
```

Los otros caminos quedan descartados con el catálogo: `aclexplode(proacl)` no
muestra ninguna entrada PUBLIC en las tres funciones (sí `anon EXECUTE`,
grantor `postgres`), y `pg_auth_members` dice que `anon` no es miembro de
ningún rol. `search_catalog_vehicles` es la única de las cuatro que está sana,
y es porque
[`20260914100000_search_catalog_vehicles_include_inactive.sql`](../supabase/migrations/20260914100000_search_catalog_vehicles_include_inactive.sql)
es la única migración del repo que emite `REVOKE ALL … FROM "anon"` explícito.
Ese archivo ya tiene la forma correcta del arreglo.

**El dump no refleja la base, y eso pesa más que las tres funciones.**
`20260907123007_remote_schema.sql` emite las `ALTER DEFAULT PRIVILEGES` para
`postgres`, `authenticated` y `service_role` sobre SEQUENCES (17711-17713),
FUNCTIONS (17720-17722) y TABLES (17729-17731), y **falta `anon` en los tres
grupos**. Como `ALTER DEFAULT PRIVILEGES … GRANT` es aditivo, esas líneas se
suman a la entrada de `anon` en vez de corregirla. Efecto medido a nivel de
GRANT: `leads`, `vehicles` y `quotes` tienen hoy `anon=arwdm`; `leads_safe`,
`anon=arwdDxtm`. Lo que las salva es la RLS, no el permiso de tabla. El dump
sí emite 7 `GRANT … ON FUNCTION … TO "anon"` deliberados, así que sabe
emitirlos cuando existen: que no emita ninguno para tablas ni para las otras
~190 funciones apunta a que el remoto al 2026-09-07 no tenía la entrada, y a
que la local la pone el bootstrap de la CLI antes de las migraciones (no está
en ningún `.sql` del repo ni del contenedor). **Sin verificar:** si el remoto
también la tiene, todo lo de abajo es un agujero de producción; si no, es solo
divergencia local. Comprobarlo exige salir de localhost, que es justo lo que
`leak-guardrails-smoke.sh` aborta a propósito.

**El barrido: 193 de las 194 rutinas de `public` son ejecutables por `anon`.**
La única que no, `search_catalog_vehicles`. Quitando las funciones de trigger
(que `anon` no puede invocar de forma útil):

| Categoría            | Total | No-trigger | Trigger |
| -------------------- | ----- | ---------- | ------- |
| **SECURITY DEFINER** | 148   | **115**    | 33      |
| **SECURITY INVOKER** | 45    | **37**     | 8       |

Las 37 INVOKER son defensa en profundidad: corren con los permisos del
llamador, y la RLS `TO authenticated` las deja sin filas — lo confirma el
assert 11b del propio smoke, que pasa. Las 115 DEFINER son el problema, y la
mayoría igual se defiende sola porque cortan en `assert_authenticated()`
(probado como `anon`: `acquire_inactive_lead`, `set_user_blocked`,
`rbac_create_role`, `share_lead`, `claim_lead_by_phone`,
`update_quote_constants`, `get_analytics`, `check_lead_phone`…). Para
regenerar las listas:

```sql
select p.proname, p.prosecdef
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prokind in ('f','p')
   and pg_get_function_result(p.oid) <> 'trigger'
   and has_function_privilege('anon', p.oid, 'EXECUTE')
 order by 2 desc, 1;
```

Los agujeros **confirmados** ejecutándose como `anon` (DEFINER, sin guarda).
Columna "Cerrada" agregada el 2026-09-14 (tarde) — ver
["Cerrado el 2026-09-14"](#cerrado-el-2026-09-14):

| Función                                  | Qué hace como `anon`                                                                   | Gravedad                                                                                             | Cerrada                                                                     |
| ---------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `get_vehicle_estimate(uuid)`             | Devuelve `quote_id`, `total_usd`, `total_usd_blue`, `total_bob`, `total_unified`       | **Alta** — es «anon leyendo precios sin autenticarse», la fuga que el bloque BG existe para prevenir | Sí — `REVOKE` en 20260914110000                                             |
| `next_invoice_number(text)`              | **Escribe**: `INSERT … ON CONFLICT DO UPDATE last_number + 1` sobre `invoice_counters` | **Alta** — anon puede quemar números de factura sin límite                                           | Sí — `REVOKE` en 20260914110000                                             |
| `web_purge_old_events()`                 | **Escribe**: purga eventos viejos. Devolvió 0 porque no había vencidos, pero corrió    | **Alta** — purga disparable sin autenticar                                                           | Sí — `REVOKE` en 20260914110000                                             |
| `web_anonymize_stale_contact_requests()` | **Escribe**: anonimiza solicitudes. Corrió                                             | **Alta**                                                                                             | Sí — `REVOKE` en 20260914110000                                             |
| `web_expire_stale_requests(int)`         | **Escribe**: vence solicitudes. Corrió                                                 | **Alta**                                                                                             | Sí — `REVOKE` en 20260914110000                                             |
| `process_ended_auctions()`               | **Escribe**: avanza estado de subastas. Corrió                                         | Media-alta                                                                                           | Sí — `REVOKE` en 20260914110000                                             |
| `seed_default_pipeline(uuid)`            | **Escribe**: creó un pipeline. Devolvió un uuid nuevo                                  | Media                                                                                                | Sí — `REVOKE` en 20260914110000                                             |
| `my_role_context()`                      | Devolvió el catálogo de roles (`advisor/Asesor`, `admin/…`, `owner/…`)                 | Baja                                                                                                 | Sí — `REVOKE` en 20260914110000                                             |
| `get_owner_id()`                         | Devolvió el uuid del dueño                                                             | Baja                                                                                                 | Sí — `REVOKE` en 20260914110000                                             |
| `rbac_permission_admin_count()`          | Devolvió `1`                                                                           | Baja                                                                                                 | **No** — quedó fuera de las 9 que se cerraron; sigue abierta, ver más abajo |

Las `web_*` y `process_ended_auctions` están pensadas para cron o
`service_role`: no tienen guarda porque nadie esperaba que `anon` llegara.

**Qué no cubre el guardrail (estado original, antes del 2026-09-14 tarde).**
El assert 11a de `scripts/leak-guardrails-smoke.sql` usa
`has_function_privilege('anon', …)`, que resuelve privilegio efectivo (grant
directo, PUBLIC y herencia): mide exactamente lo correcto y no hay nada que
arreglarle. Lo que le faltaba es alcance — 4 funciones de 194 —, ningún
assert sobre `pg_default_acl` (la causa raíz, que reintroduce el problema en
cada migración nueva), y ninguna separación DEFINER/INVOKER: el razonamiento
de su comentario («anon tampoco obtendría filas») vale solo porque esas 4 son
INVOKER. Y 11b, que sí llama de verdad como `anon`, no tiene equivalente para
las DEFINER sin guarda — de haberlo tenido, la fuga de `get_vehicle_estimate`
se habría visto hace tiempo. **Actualización**: 11a ahora cubre 13 funciones
(las 4 de siempre + las 9 de ESTADO.md), no 4 — sigue siendo una fracción de
194, y sigue sin `pg_default_acl` ni separación DEFINER/INVOKER; eso es
exactamente lo que la opción D de abajo dejaría resuelto para siempre y
todavía no se hizo.

**Opciones, de menos a más alcance** (estado original; ver
["Cerrado el 2026-09-14"](#cerrado-el-2026-09-14) para qué se aplicó):

| Opción                                                                                                                                          | Costo                 | Qué deja abierto                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A.** Tres `REVOKE … FROM "anon"` sobre los RPC del FAIL                                                                                       | ~15 min, riesgo nulo  | Todo lo demás. Pone el smoke en verde sin cerrar nada — es apagar la alarma, como editar `schema-snapshot.json` a mano                                                                                                                                                                                                                                                                                     |
| **B.** Tapar los agujeros confirmados: guarda en las cuatro de lectura, y las mutadoras a `service_role`                                        | ~2-3 h, riesgo medio  | La causa raíz. Hay que verificar quién llama a cada una (`next_invoice_number` la usa el cierre de venta; las `web_*`, cron con `service_role`)                                                                                                                                                                                                                                                            |
| **C.** Cortar la raíz: `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE ON FUNCTIONS FROM anon` + barrido del schema + allowlist                      | ~3-4 h + QA del sitio | **Riesgo concreto ya medido**: `web.vehiculos_china` depende de `catalog_body_style_label`, `catalog_drivetrain_label` y `transmission_type_label` de `public`, que `anon` ejecuta al hacer `SELECT` sobre la vista (`pg_depend` sobre `pg_rewrite`). Un revoke a ciegas rompe la vitrina China del sitio público. Allowlist mínima: esas 3 + `get_registration_open` + la familia `unaccent`/`f_unaccent` |
| **D.** Reescribir 11a para barrer todo `public` con allowlist, partido en DEFINER (FAIL duro) / INVOKER (aviso) + assert sobre `pg_default_acl` | ~1-2 h                | Nada por sí sola, pero sin D cualquier migración futura reintroduce el problema en silencio                                                                                                                                                                                                                                                                                                                |

Orden sugerido originalmente: **D + B** primero, **C** después de resolver la
pregunta del remoto. Lo que de verdad se aplicó el 2026-09-14 fue un **A**
angosto y explícito (por firma, no un barrido) sobre las 9 confirmadas de
arriba más las 3 hermanas de `search_catalog_vehicles` que el propio FAIL ya
señalaba — no el "A sola" que este documento desaconsejaba (que era revocar
solo las 3 del FAIL y llamarlo terminado): acá se cerraron también las 9 de
mayor gravedad. **D y C siguen sin hacerse.**

### Cerrado el 2026-09-14

`supabase/migrations/20260914110000_revoke_anon_execute_rpc_holes.sql` hace
`REVOKE ALL ON FUNCTION … FROM "anon"` explícito, uno por firma (el molde de
`20260914100000`), sobre 12 funciones:

- Las **9 confirmadas** de la tabla de arriba (todas menos
  `rbac_permission_admin_count`).
- Las **3 hermanas** de `search_catalog_vehicles` que se habían quedado sin
  su REVOKE porque no necesitaban el DROP+CREATE que a esa la tocó:
  `search_leads_scoped`, `search_office_vehicles`, `search_vehicles_global`.
  Son SECURITY INVOKER con RLS `TO authenticated` como defensa ya existente
  (assert 11b en verde: 0 filas como `anon` antes y después), así que el
  REVOKE es config-only ahí — cierra la superficie, no cambia comportamiento
  observable.

Antes de revocar cada una de las 9 se comprobó, contra el catálogo (no contra
texto de migraciones), que `anon` no la alcanza por un camino legítimo:
`pg_depend` sobre `pg_rewrite` no encontró ninguna vista de `web.*`
(`ajustes`, `asesores`, `faqs`, `guias`, `testimonios`, `vehiculos`,
`vehiculos_china`, `vehiculos_oficina`, `vehiculos_usa`) que dependa de
ninguna de las 9, y un grep del texto de esas 9 vistas tampoco encontró sus
nombres. Los call sites que sí existen en `src/` para algunas de ellas
(`get_vehicle_estimate`, `next_invoice_number`, `my_role_context`) corren
todos con el cliente de servidor autenticado, nunca desde una ruta pública
sin sesión.

`scripts/leak-guardrails-smoke.sql`, assert 11a, pasó de mirar 4 funciones a
mirar las 13 (las 4 de siempre + las 9 de ESTADO.md) — la misma forma
`has_function_privilege('anon', p.oid, 'EXECUTE')`, sin cambiar de técnica.
`pnpm verify:leaks` quedó en **86 OK · 0 FAIL**.

**Lo que sigue abierto, sin tocar:**

- `rbac_permission_admin_count()` — quedó fuera de las 9 nombradas para este
  trabajo; sigue devolviendo `1` a `anon` sin guarda. Gravedad baja (un
  conteo, no una fila), pero es la misma forma de agujero que las demás.
- **Opción C** (causa raíz — `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE ON
FUNCTIONS FROM anon` + allowlist) y **opción D** (reescribir 11a para
  barrer las ~181 rutinas de `public` que siguen sin REVOKE explícito,
  partido en DEFINER/INVOKER + assert sobre `pg_default_acl`) — ninguna de
  las dos se tocó, tal cual pedido: son las que requieren decidir primero la
  pregunta del remoto (¿tiene el mismo `pg_default_acl` a favor de `anon`
  que local?). Consulta read-only para correr en el SQL editor de producción
  y contestarla:

  ```sql
  select defaclrole::regrole as grantor,
         defaclnamespace::regnamespace as schema,
         defaclobjtype as tipo_objeto, -- 'f' = functions, 'r' = tables, 'S' = sequences
         defaclacl
    from pg_default_acl
   where defaclnamespace = 'public'::regnamespace
   order by defaclobjtype;
  ```

  Si esa consulta muestra una entrada `anon=X` para `defaclobjtype = 'f'`
  (o `anon=arwdDxtm`/similar para `'r'`, `anon=rwU` para `'S'`), el remoto
  tiene el mismo problema estructural que local y las opciones C/D pasan de
  "conviene" a "hay que resolverlo antes de que se abra otro agujero con la
  próxima función nueva".

- `catalog_body_style_label`, `catalog_drivetrain_label` y
  `transmission_type_label` — deliberadamente NO revocadas: `anon` las
  necesita para que `web.vehiculos_china` resuelva (evaluación como
  invocante). Entran en la allowlist de la opción C cuando se haga.

## Método

```bash
git log --oneline -30
git status --short
git diff --stat
for d in src/features/*/; do [ -f "$d/README.md" ] && echo "$d: OK" || echo "$d: sin README"; done
```

Las **18** features de `src/features/` tienen las 18 su propio `README.md` —
ninguna está "sin empezar" por ese criterio, así que ninguna fila de abajo
lleva la etiqueta "sin verificar". Si en el futuro se agrega una feature sin
README o sin historial claro, esa sí debe marcarse así en vez de asumida.
Las columnas de fecha y commits salen de `git log -- src/features/<nombre>/`
y se recalculan con esos mismos comandos, no se copian de una foto anterior.

## Por feature

Las 16 features del índice de [CLAUDE.md](../CLAUDE.md#índice-de-features),
más `logistica` y `chat`, que existen en `src/features/` pero todavía no
figuran en ese índice.

| Feature          | Último commit | Commits | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cotizaciones`   | 2026-09-09    | 174     | Cotizador con tres orígenes (importación USA, importación China, venta en plaza «Oficina»), un motor por origen en `<origen>/lib/build-quote-*.ts`. Las 28 constantes de cálculo se versionan en `quote_formula_versions`, no en `app_settings`: leer `docs/formulas-versionadas.md` antes de tocar una fórmula. El modo de cambio / mostrar-Bs con los que arranca una cotización nueva es **por origen** (`app_settings.quote_exchange_mode_{usa,china,office}` + `quote_show_bob_{usa,china,office}`, ver DECISIONES.md 2026-09-09): China sólo ofrece `blue`/`unified`, nunca `official`/`both`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `vehiculos`      | 2026-09-08    | 102     | Inventario USA + importador de lotes Copart/IAAI vía apibara.tech (`lib/vehicle-auction/`). Los duplicados se detectan en dos capas (URL antes de scrapear, VIN después) sobre el índice único `(platform, lot)`; el único camino de alta es `actions/vehicle-crud.ts#createVehicleFromForm`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `leads`          | 2026-09-08    | 80      | CRM de clientes potenciales. **La escritura no la da el rol**: `can_write_lead()` en SQL y `canWriteLead()` (`queries/lead-scope.ts`) son las dos mitades del mismo permiso —creador, o asesor con acceso vigente—, fijadas por `lead-write-scope.sql-parity.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `configuracion`  | 2026-09-15    | 62+     | Hub `/configuracion` con cinco sub-rutas (cotización, flujos, roles, equipo, contactos), todas bajo `requireRole('admin','owner')`. Absorbió la feature `usuarios`: `/usuarios` redirige 308 a `/configuracion/equipo`. `/configuracion/cotizacion` es donde se editan los tres defaults de modo de cambio/Bs juntos (`QuoteDisplayDefaultsCard`); el ⚙ del wizard sólo edita el del origen abierto. **Guías (`web_articles`) tiene editor visual propio desde el 2026-09-15**: `body_html` se edita con un Tiptap dedicado (`components/guias/article-body-editor.tsx` — H2/H3, negrita, cita, listas, tabla, enlaces; sin imagen ni cursiva/subrayado/tachado/código, a propósito) en dos páginas nuevas (`/configuracion/sitio-web/guias/nueva` y `.../[id]/editar`), que reemplazaron al modal (`article-form-modal.tsx`, retirado). El sanitizador vive en `lib/web-articles-html.server.ts` (`sanitizeArticleHtml`), separado de `@/lib/rich-text.server.ts` (allowlist de `follow_ups`, sin tocar) — devuelve `{ html, text }` de un solo parseo; `computeReadingMinutes` y el chequeo de cuerpo vacío pasaron a operar sobre `text`, nunca HTML. La superficie editable lleva la clase `.cuerpo-guia` (nueva en `globals.css`): es la única "vista previa" que hay, sin pasada de render aparte. Guardar con cambios sin confirmar dispara un diálogo de confirmación (`beforeunload` + los botones "Volver"/"Cancelar" propios); una URL de edición con id inexistente da 404 real. Verificado en vivo con Playwright contra la base local: el round-trip guardar→recargar preserva encabezados/negrita/listas/tabla/enlaces y el sanitizador descarta `class`/`style`/`colspan`/`rowspan`/el `<div class="tableWrapper">` de Tiptap. Imágenes intercaladas y el CRUD del catálogo de categorías siguen pendientes, ver [PLAN.md](PLAN.md). |
| `share`          | 2026-09-08    | 45      | Compartir cotización/vehículo: texto base, tarjeta exportable, informe de avalúo en PDF y editor Konva con plantillas (`share_templates`). El lienzo es un `<canvas>`, no DOM: zoom y pan van por props del `Stage`, y `renderPng` lo resetea a identidad antes de rasterizar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `logistica`      | 2026-09-08    | 39      | Seguimiento de embarque, aduana, gastos y documentos por vehículo. Es la feature que **expone** helpers a `vehiculos` (`lib/stepper-status`, `lib/document-progress`), nunca al revés; sus «pendientes conocidos» están en [PLAN.md](PLAN.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `agenda`         | 2026-09-08    | 36      | Calendario Mes/Semana/Día con eventos y tareas mezclados por estilo, no en carriles aparte. Sus formularios usan puentes de `<input type="text">` controlados a propósito: React 19 resetea los campos no controlados de un `<form action>` al terminar la action, haya error o no.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `dashboard`      | 2026-09-09    | 36      | Inicio por rol. Solo admin y dueño tienen vista propia: `dashboard/page.tsx` redirige a `/leads` a cualquier otra perspectiva (por `getPerspective()`, no por rol real). El asesor arranca en `/leads`, sin "Inicio" en el nav; la vista de asesor (`views/advisor-view.tsx` y sus `AdvisorReminders`/`getAdvisorReminders`) se borró del repo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `catalogo`       | 2026-09-14    | 25      | Orígenes china/oficina de `/vehiculos` y las vistas de vitrina `web.*` que consume el sitio público. Los labels de enum viven duplicados en TS y en funciones SQL a propósito; `catalog-vehicle-options.sql-parity.test.ts` impide que se separen. Admin/owner ven también los inactivos en ambos orígenes (`includeInactive`/`canManage`, badge "Sin publicar"/"Inactivo"); el picker del cotizador y `search_catalog_vehicles` siguen fijos en solo activos. Admin/owner ahora también pueden **eliminar** un vehículo de China (ficha y drawer), con el mismo tipo de gate que Oficina contra `quotes_final_requires_vehicle` — pero distinto: para `import_source='china'` ese CHECK se satisface con `catalog_vehicle_id` **o** `office_vehicle_id`, así que una final con `office_vehicle_id` vinculado no bloquea (`chinaCatalogVehicleDeleteGate`, en `cotizaciones` porque ahí vive la action de borrado).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `oportunidades`  | 2026-09-06    | 22      | Embudo kanban sobre `opportunities`. No tiene permisos propios: gatea con `canWriteLead()` de `leads`, y el board resuelve ese permiso por oportunidad para no ofrecer un arrastre que va a fallar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `live`           | 2026-09-04    | 17      | Infraestructura del «modo presentación» (transversal): ventana de cámara flotante + tarjeta «Ruta de importación», ambas arrastrables y escalables sobre `src/hooks/use-pointer-gesture.ts`. Todo el chrome decorativo es `pointer-events: none`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `chat`           | 2026-09-09    | 19      | Chat interno (`/chat` + widget flotante) con fichas operables de evento/tarea, referencias a vehículo/lead/cotización, y editar/eliminar mensaje de texto (autor, o admin/owner para eliminar cualquier `kind`). **Una ficha concede acceso**: toda columna de referencia nueva necesita su gate en el `WITH CHECK` de «chat_messages: insertar». **El borrado suave no se propaga por realtime**: quien borra se lo saca de su propia sesión, las demás lo ven al reconectar/recargar. Cubierto por `verify:leaks` y `verify:chat-visibility`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `auth`           | 2026-09-05    | 12      | Gate de autenticación y roles, base de todo. RBAC fases 0–3 hechas; las 4–7 están diferidas, y por eso ~20 páginas todavía comparan rol de perspectiva en vez de clave de permiso ([PLAN.md](PLAN.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `perfil`         | 2026-09-03    | 8       | Perfil propio, redes, etiquetas y «limpiar mis vistos». Estable y sin gaps de código; su README tiene una línea desactualizada ([PLAN.md](PLAN.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `buscador`       | 2026-09-08    | 7       | Buscador global del header (Cmd/Ctrl+K). El recorte por rol vive en SQL (`search_global`), no en el cliente: un resultado fuera de alcance **no se tacha ni se pinta gris**, directamente no llega.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `notificaciones` | 2026-08-31    | 7       | Campanita + listado + realtime + push. La feature más quieta del repo; sin gaps documentados en su README.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `contactos`      | 2026-09-04    | 6       | Directorio de empresas y personas de logística (navieras, despachantes, talleres…), administrado en `/configuracion/contactos`. La integración con `logistica`/`vehiculos` ya existía: lo que aportó la feature es la pantalla de administración.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `actividad`      | 2026-09-07    | 4       | Bitácora de auditoría (`/actividad`, owner/admin) sobre `audit_logs`. Solo lectura: nada escribe desde acá.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Una nota que no entra en una celda: el mapeo carrocería/combustible → tipo
fiscal y tarifa de transporte que alimenta al cotizador China se edita desde
`/configuracion` y **vive en las filas de la base, no en código** — el porqué,
en
[DECISIONES.md](DECISIONES.md#2026-08-31--mapeo-carroceríacombustible--tipo-fiscal-y-transporte-por-qué-vive-en-las-filas-y-por-qué-el-combustible-manda).

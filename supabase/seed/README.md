# Seeds

El seed local **refleja la configuración de producción y nada operativo**: no hay
vehículos, unidades de China, repuestos, leads, cotizaciones, chat, agenda,
tareas, notificaciones, documentos, gastos, declaraciones, transportes ni
papelera. Las fases de los tres flujos están vacías.

**No corre en producción**: `supabase db reset` lo aplica sólo contra la base
local, después de las migraciones.

```bash
supabase db reset   # migraciones + los 4 seeds, en orden
```

Para desarrollar la web pública (`../elimportador-web`) con asesores y lotes
publicados: `pnpm db:reset:demo`. Para volver a este seed: `supabase db reset`.

Usuarios (de prueba, ninguno viene de prod): `owner@`, `admin@`, `admin2@`,
`asesor1@` … `asesor5@` y `bloqueado@`, todos `@importadora.bo` con contraseña
**`password123`**. `asesor5@` está inactivo y `bloqueado@` bloqueado, a propósito.

> **Los datos demo viven aparte.** El seed anterior (vehículos, leads,
> cotizaciones, chat…) está en `supabase/seed-demo/` y sólo lo carga
> `pnpm verify:demo`, para los siete `verify:*` que lo necesitan. Este seed no lo
> toca.

## El número del archivo ES el orden

`supabase/config.toml` los lista en orden numérico y cada uno sólo depende de los
anteriores. No reordenar sin revisar las dependencias de FK.

| Archivo            | Qué siembra                                                                                                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01_base.sql`      | El **único que trunca**. Roles y permisos por rol, ajustes (`app_settings`, fórmulas y plantillas del cotizador, `web_settings`, categorías y FAQ de la web) y los 9 usuarios de prueba con sus perfiles                                                  |
| `02_catalogos.sql` | Tipos de documento, categorías de gasto, orígenes de lead, puertos, contactos de logística (empresas y categorías), impuestos, rutas y tarifas de transporte, categorías del catálogo China, enlaces de ayuda, factores de depreciación, comisiones China |
| `03_flujos.sql`    | Fases, transiciones, requisitos y permisos por rol de USA y de Repuestos; catálogos y ajustes del cotizador de repuestos; `flow_settings` y la oferta de transporte (navieras y puertos)                                                                  |
| `04_sondas.sql`    | El **único dato sintético**: un lead rotulado «SINTÉTICO · sondas sql-parity», el mínimo que exige `trash-children-probe.ts`                                                                                                                              |

## Reglas con las que se armó

- **Mismos UUID que prod.** Se verificó tabla por tabla (hash de los `id`) contra
  la base alojada: 39 tablas con `id` coinciden, y las que no tienen `id`
  (`role_permissions`, `permissions`, puentes y `flow_*`) coinciden por clave o
  por conteo.
- **Ningún usuario de prod.** Toda columna que apuntaba a un usuario
  (`created_by`, `updated_by`, `owner_id`, `granted_by`, `published_by`…) va en
  `NULL` si admite `NULL`, y en `owner@` (`00000000-…-0001`) si es `NOT NULL`:
  `catalog_categories.created_by`, `ports.created_by`,
  `vehicle_states.created_by`, `vehicle_state_transitions.created_by` y
  `contact_companies.owner_id`.
- **Contactos**: nombres de empresa tal cual. Las 25 empresas de prod no tienen
  teléfono, correo, dirección, notas ni ciudad, y `contact_people` está vacía; si
  algún día los tuvieran, teléfonos, correos y documentos de personas se
  anonimizan.
- **`help_links`**: sólo los 9 compartidos. El décimo es personal de un usuario de
  prod (`owner_id`).
- **`app_settings` y `web_settings`** van tal cual, salvo `updated_by`. En prod
  `importer_profile_id` es `NULL` y acá también.
- **`registration_open`** entra en `true` porque `block_signup_when_closed` aborta
  todo `INSERT` en `auth.users` con el registro cerrado; `01_base.sql` lo deja en
  `false` al final, como prod.
- **China no tiene fases.** `china_unit_states`, `_transitions`, `_requirements`,
  `_allowed_roles` y `china_document_types` tienen 0 filas en prod (el flujo existe
  en el código pero no está configurado), así que acá tampoco hay ninguna. Un
  test que necesite fases de China las crea en su fixture.
- **No se siembra** lo operativo ni lo personal: `lead_tags` (son etiquetas de
  usuarios de prod), `share_templates`, `web_articles` (era un artículo de prueba),
  `pipelines`/`pipeline_stages` (los crea `trg_seed_pipeline_on_profile` para cada
  usuario de prueba) ni `web_advisor_queue` (cola por asesor, la arma el trigger
  de perfil).

## Qué se trunca y por qué

`01_base.sql` arranca con `TRUNCATE … CASCADE`, que arrastra a toda tabla con FK
hacia las listadas sin mirar el `ON DELETE`. Lista explícitamente las que el seed
repone **y las que las migraciones ya siembran** (`roles`, `role_permissions`,
`document_types`, `lead_origins`, `quote_depreciation_factors`,
`quote_card_template_versions`, `web_article_categories`, `web_faqs` y
`china_commission_rates`): prod las tiene con otros UUID y otras filas, y el seed
tiene que dejar lo de prod, no mezclarlo con lo de la migración. Es la única razón
por la que el seed duplica datos de migraciones.

No trunca `public.permissions`: es idéntica a la de prod (30 claves) y sin ella el
primer `INSERT INTO auth.users` aborta, porque `rbac_sync_user_primary_role()`
busca el rol por `key`. Los roles sí se reinsertan antes de los usuarios.

**Si cambiás esas filas en una migración, el seed ya no las espeja**: manda lo de
prod. Un cambio de configuración en prod se refleja volviendo a tomarlo.

## Triggers

La regla es una sola: se desactiva el que resuelve el actor con `auth.uid()`, que
desde el seed es `NULL`. Sólo `04_sondas.sql` desactiva uno (`trg_log_leads`) y lo
reactiva en el mismo archivo.

Los que **sí** corren, y de los que dependen los seeds: `handle_new_user` (crea el
perfil), `rbac_sync_user_primary_role` (asigna el rol primario),
`trg_seed_pipeline_on_profile` (crea el embudo con sus 5 etapas),
`trg_create_lead_owner_advisor` y `trg_create_lead_opportunity` (resuelven todo
con `new.created_by`, así que funcionan sin `auth.uid()`).

## Después del reset: qué hay y qué no

Quedan con filas: toda la configuración de arriba, y por los 9 usuarios de prueba
`profiles`, `user_roles`, `pipelines`, `pipeline_stages` y `web_advisor_queue`; por
`04_sondas.sql`, un lead con su `lead_advisors` y su `opportunities`.
`audit_logs` queda en 0.

## Qué hacer cuando un test necesita datos

**Que los cree su fixture. No se vuelven a meter datos demo en el seed.**

- e2e: `e2e/fixtures/db.ts` siembra y limpia sus propios datos por `psql`.
- Sondas de `test/sql-parity/`: corren dentro de un `BEGIN … ROLLBACK`, así que
  fabrican sus vehículos, puertos, fases y lo que necesiten y no dejan nada. Dos
  reglas de la configuración real que hay que respetar al fabricar un vehículo:
  la fase inicial de USA («En subasta») **no** deja asignar contenedor ni armar
  una declaración de aduana (`allows_container_assignment`,
  `allows_customs_declaration`); hay que elegir una fase que lo permita o abrirle
  la ventana dentro de la sonda.
- `test/sql-parity/fixtures/grafo-fases-demo.sql` guarda el grafo de 24 fases del
  demo anterior. **No es seed**: lo cargan, dentro de su `ROLLBACK`, la sonda de la
  matriz de transiciones (la foto congelada `state-transition-matrix.pre-a7.json`
  se tomó sobre ese grafo) y la de reglas de flujo (que nombra «En patio»,
  «En aduana», «Reservado»).
- Lo mínimo que exige una sonda y no puede fabricar ella (hoy sólo el lead de
  `trash-children-probe.ts`) va en `04_sondas.sql`, rotulado como sintético, y
  diciendo qué sonda lo pide.

## Cómo se tomó de prod, por si hay que volver a hacerlo

Sólo lectura, y sólo las tablas de configuración (la CLI excluye el resto, así que
ningún dato personal baja al disco):

```bash
supabase db dump --linked --data-only --use-copy -s public \
  -x "public.<cada tabla operativa>,…" -f /tmp/prod_config.sql
```

El `COPY` se convierte a `INSERT` aplicando las reglas de arriba, con las tablas
ordenadas por sus FK (dentro de cada archivo) y las autorreferidas con el padre
primero. `part_quote_settings.id` es una identidad `ALWAYS`, así que lleva
`OVERRIDING SYSTEM VALUE`; `china_commission_rates.total` es una columna generada
y no se inserta. Después se compara cada tabla contra prod (conteo y hash de los
`id`): tienen que coincidir, o la diferencia explicarse (hoy sólo `help_links`).

## Imágenes y archivos de Storage

Ya no hay filas con `storage_path` ni fotos de ejemplo: nada de lo operativo se
siembra. Un `INSERT` no pone bytes en `storage.objects`, así que cualquier test que
necesite un archivo real lo sube desde su fixture. (`pnpm seed:storage`, que subía
un PDF al vehículo demo `IPV-PRUEB`, se retiró junto con ese vehículo.)

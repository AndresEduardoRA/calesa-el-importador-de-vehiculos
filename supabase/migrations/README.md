# Migraciones

Convención establecida con el módulo de logística (julio 2026). Antes de eso el
proyecto no tenía migraciones versionadas: el estado de la BD vivía en un
`remote_schema.sql` suelto en la raíz del repo + `supabase/seed/`.

## Modelo actual: baseline dentro de migrations/ + incrementales

- **`20260731090000_remote_schema.sql`** es la **línea base**: un dump
  declarativo del schema `public` remoto (lo que era el `remote_schema.sql` de
  la raíz, movido acá). **No se edita a mano** — si hace falta regenerarlo, se
  vuelve a dumpear con `supabase db dump` y se reemplaza el archivo completo,
  nunca se parchea a mano.
- **El resto de `supabase/migrations/`** contiene todo cambio de schema
  **posterior** a esa línea base, en orden.

**`supabase db reset` sí reconstruye la BD completa desde cero** (baseline +
incrementales + seeds) — no hace falta el bootstrap manual en dos pasos que
documentaba esta sección antes. Eso fue posible recién a partir de las
migraciones `20260731110000`–`20260731110002` (ver más abajo): hasta entonces
el baseline, al ser un dump de `supabase db dump --schema public`, no incluía
triggers sobre `auth.users` ni buckets/políticas de Storage — objetos de los
que la app depende pero que viven fuera de `public`. Sin ellos, `db reset`
fallaba en el seed (`profiles` vacío porque no corría `handle_new_user()`).

## Completado del baseline (`20260731110000`–`20260731110002`)

El dump de línea base solo captura el schema `public`. Estas tres migraciones
versionan lo que el dump no puede ver:

| Migración        | Qué reconstruye                                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `20260731110000` | Triggers `trg_block_signup_when_closed` y `trg_on_auth_user_created` sobre `auth.users`.                                                 |
| `20260731110001` | Buckets `quote-files`, `avatars`, `catalog` + políticas de `storage.objects` (`vehicle-files` ya estaba versionado en `20260731100003`). |
| `20260731110002` | Secreto del webhook de `my_notifications` movido a Supabase Vault (antes estaba en texto plano en el dump — ver cabecera del archivo).   |

Si en el futuro aparece un objeto nuevo fuera de `public` del que la app
dependa (otro trigger en `auth`/`storage`, un job de `pg_cron`, otra extensión),
versionarlo con el mismo criterio: migración propia, cabecera explicando qué
reconstruye y por qué el dump no lo capturó.

**Estado de `pg_cron` (sin versionar todavía):** `cron.job` está vacío tanto en
la BD local reconstruida como — hasta donde se pudo verificar sin tocar
remoto — no hay evidencia de jobs agendados en ningún entorno. Hay funciones
que solo tienen sentido si algo las llama periódicamente
(`process_ended_auctions()`, `notify_auctions_ending_soon()`), pero la
frecuencia/horario es una decisión de negocio que no se puede derivar del
código. Pendiente de decisión antes de versionar un `cron.schedule(...)`.

## Deuda SQL del módulo de logística (`20260801120001`–`20260801120003`)

| Migración        | Qué cambia                                                                                                                                                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260801120001` | Soft-delete de `vehicle_documents` (`deleted_at`/`deleted_by`) + `change_vehicle_state()` deja de aceptar documentos borrados como evidencia de un requisito bloqueante. **El objeto de Storage ya nunca se borra.** |
| `20260801120002` | `vehicle_states.is_logistics_phase` + backfill. Reemplaza la heurística `sort_order BETWEEN 30 AND 85` que derivaba las columnas del tablero de operaciones.                                                         |
| `20260801120003` | Nacionalización: `customs_declarations` + `customs_declaration_vehicles` (N:M) y la clave `logistics.customs.write` en `has_permission()`.                                                                           |

Tres cosas que estas migraciones dejaron aprendidas y conviene no repetir:

1. **Una función `SECURITY DEFINER` no ve la RLS.** Agregar `deleted_at` a una
   tabla y filtrarlo en la política de lectura **no** alcanza si alguna función
   `SECURITY DEFINER` consulta esa tabla: adentro la RLS no se aplica.
   `change_vehicle_state()` habría seguido aceptando documentos borrados como
   evidencia, sin error visible y con la UI ya sin mostrarlos.
2. **Un backfill en una migración se pierde si el seed trunca la tabla.**
   `01_base.sql` hace `TRUNCATE` de `vehicle_states` y las reinserta, así que el
   backfill de `20260801120002` —que corre antes— quedaba en el default. Todo
   backfill sobre una tabla que algún seed trunca necesita su espejo en
   `supabase/seed/` (acá, el bloque 6 de `03_logistica.sql`).
3. **`has_permission()` niega en silencio las claves que no están en su `CASE`.**
   Una política nueva que use una clave inexistente deniega a todos, incluido
   `owner`, sin error. Al agregar una superficie con permiso propio hay que
   agregar la clave al `CASE` (`20260801120003`) **y** a `ROLE_GATE` en
   `src/features/logistica/queries/logistics-permissions.ts`, que espeja ese
   `CASE` para poder intersectarlo con la perspectiva.

## Reglas

1. **Nombre**: `<YYYYMMDDHHmmss>_<nombre_en_snake_case>.sql`, formato del
   Supabase CLI. Generar con `supabase migration new <nombre>`.
2. **Una migración por unidad lógica**, no un archivo gigante. Una tabla o un
   grupo cohesivo de tablas + su RLS + sus índices por archivo.
3. **Idempotente donde se pueda**: `create table if not exists` (con las
   restricciones _inline_, para que la re-ejecución sea un no-op limpio),
   `create or replace function`, `create index if not exists`,
   `add column if not exists`, `drop policy if exists` + `create policy`
   (Postgres no tiene `create policy if not exists`).
4. **Cabecera obligatoria**: qué hace, qué asume, y qué deja explícitamente
   fuera de alcance.
5. **Nunca modificar políticas RLS existentes.** Solo agregar. Migrar las
   políticas viejas al modelo de permisos es una fase aparte.
6. **Comentarios en español** y `COMMENT ON TABLE/COLUMN/FUNCTION` en toda
   tabla, columna no obvia y función nueva, igual que el resto del schema.
7. **`has_permission()` en RLS siempre envuelta en subquery escalar**:
   `USING ((SELECT public.has_permission('...')))`. `STABLE` **no** memoiza la
   llamada; la subquery es lo que fuerza un InitPlan de evaluación única por
   sentencia en vez de una llamada por fila. Las funciones cuyo argumento
   depende de la fila (`can_access_vehicle_logistics(vehicle_id)`) no pueden
   envolverse: van directas.
8. **Toda función `SECURITY DEFINER` valida permisos adentro.** PostgREST
   expone cada función del schema `public` como RPC directamente al navegador;
   confiar en que la capa `queries/`/`actions/` ya validó no es una defensa.
9. **Datos que deben llegar a producción van en una migración**, no en
   `supabase/seed/`. Los seeds solo corren en local.

## Seeds

`supabase/seed/` — **el orden de ejecución (`supabase/config.toml`) no sigue la
numeración de los archivos**:

| Orden | Archivo            | Contenido                                                                                                                                                                 |
| ----- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `01_base.sql`      | Catálogo base + usuarios. **Trunca** buena parte del schema al inicio.                                                                                                    |
| 2     | `03_logistica.sql` | Espejo de `20260731090007_logistics_seed.sql` + `20260731100001_logistics_reinstate_prep_state.sql` + el backfill de `is_logistics_phase` de `20260801120002` (bloque 6). |
| 3     | `02_test_data.sql` | Datos de prueba (leads, vehículos, cotizaciones).                                                                                                                         |

`03_logistica.sql` va segundo porque siembra los estados logísticos granulares y
los datos de prueba ya apuntan a dos de ellos (`vehicles.current_state_id` tiene
FK a `vehicle_states`). No depende de `02_test_data.sql`, así que adelantarlo es
seguro.

`03_logistica.sql` duplica a propósito el contenido de la migración de seed:
`supabase db reset` aplica migraciones **antes** que seeds, y el
`TRUNCATE ... CASCADE` de `01_base.sql` arrasa con lo que la migración sembró
(TRUNCATE CASCADE ignora el `ON DELETE` de las FK). **Los dos archivos se
mantienen sincronizados a mano.**

# Migraciones

Convención establecida con el módulo de logística (julio 2026). Antes de eso el
proyecto no tenía migraciones versionadas: el estado de la BD vivía (y sigue
viviendo, como línea base) en `remote_schema.sql` + `supabase/seed/`.

## Modelo mixto: baseline declarativa + migraciones incrementales

- **`remote_schema.sql`** (raíz del repo) es la **línea base**: un dump
  declarativo del schema `public` remoto. **No se edita a mano** — se regenera
  con `supabase db dump` después de aplicar migraciones al remoto. Editarlo a
  mano lo desincroniza de la BD real, que es lo único que el dump documenta.
- **`supabase/migrations/`** contiene todo cambio de schema **posterior** a esa
  línea base, en orden.

Consecuencia práctica: `supabase db reset` a secas **no** reconstruye la BD,
porque la línea base no está en `migrations/`. El bootstrap local es:

```bash
supabase start
psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')" -f remote_schema.sql
supabase migration up          # aplica supabase/migrations/ en orden
# los seeds de supabase/config.toml se corren aparte o con `supabase db reset`
```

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

| Orden | Archivo            | Contenido                                                                                            |
| ----- | ------------------ | ---------------------------------------------------------------------------------------------------- |
| 1     | `01_base.sql`      | Catálogo base + usuarios. **Trunca** buena parte del schema al inicio.                               |
| 2     | `03_logistica.sql` | Espejo de `20260731090007_logistics_seed.sql` + `20260731100001_logistics_reinstate_prep_state.sql`. |
| 3     | `02_test_data.sql` | Datos de prueba (leads, vehículos, cotizaciones).                                                    |

`03_logistica.sql` va segundo porque siembra los estados logísticos granulares y
los datos de prueba ya apuntan a dos de ellos (`vehicles.current_state_id` tiene
FK a `vehicle_states`). No depende de `02_test_data.sql`, así que adelantarlo es
seguro.

`03_logistica.sql` duplica a propósito el contenido de la migración de seed:
`supabase db reset` aplica migraciones **antes** que seeds, y el
`TRUNCATE ... CASCADE` de `01_base.sql` arrasa con lo que la migración sembró
(TRUNCATE CASCADE ignora el `ON DELETE` de las FK). **Los dos archivos se
mantienen sincronizados a mano.**

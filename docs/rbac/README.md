# RBAC — red de seguridad y cómo usarla

Este directorio contiene el plan de migración a roles y permisos dinámicos y
la **medición** que lo vuelve reversible.

| Archivo                                                        | Qué es                                                                                              |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [`00-diseno-rbac.md`](00-diseno-rbac.md)                       | El plan. Inventario del acoplamiento actual, modelo propuesto, fases.                               |
| [`02-verificacion-objetivo.md`](02-verificacion-objetivo.md)   | **Guion de la verificación en caliente** del flujo objetivo, paso a paso por la interfaz.           |
| [`baseline.csv`](baseline.csv)                                 | La foto del comportamiento de permisos actual. **Commiteado.** Se regenera; no se edita.            |
| [`baseline-policies.sql`](baseline-policies.sql)               | Las 185 políticas RLS tal como Postgres las tiene compiladas. Fuente para revertir. **Commiteado.** |
| [`../../scripts/rbac-smoke.sql`](../../scripts/rbac-smoke.sql) | La medición. Solo lectura: corre entera dentro de una transacción que termina en `ROLLBACK`.        |
| [`../../scripts/rbac-smoke.sh`](../../scripts/rbac-smoke.sh)   | El envoltorio. Un comando, sin pasos manuales.                                                      |

---

## Alcance acotado del plan ⚠ leer antes que el plan

`00-diseno-rbac.md` describe **9 fases**. El alcance decidido es
**Fases 0 → 1 → 2 → 3 + la UI**. Las **Fases 4 a 7 quedan diferidas** hasta que
aparezca un caso de negocio que las pida.

> **Estado: Fases 0, 1, 2 y 3 ✅ hechas** (`20260804190000`, `20260804200000`
> y `20260805210000`), **más las RPC de otorgamiento de §4.5 y el invariante
> anti-bloqueo de §9.1** (`20260806220000` + `20260806220001`). La fachada
> resuelve contra `user_roles ⋈ role_permissions`; las 24 políticas de
> logística no se tocaron; y el frontend resuelve permisos por una sola puerta
> (`getEffectivePermissions()`), alimentada por `my_effective_permissions()`,
> que hace la intersección con la perspectiva **en SQL**. `ROLE_GATE` y el
> retículo `ALLOWED` se borraron. **La UI de administración (§8) también está
> hecha** (sin migración: `/configuracion/roles` + la asignación en `usuarios`),
> y destapó un arreglo en la resolución de permisos que era invisible sin roles
> aditivos — ver [la entrada de la UI](#2026-08-06--la-ui-de-administración-8--sin-migración).
> Sumar capacidades a alguien ya no requiere una migración: se crea un rol
> aditivo con `rbac_create_role()`, se le asignan claves con
> `rbac_set_role_permissions()` y se le da a la persona con `rbac_grant_role()`.
> Las cuatro tablas **siguen sin política ni `GRANT` de escritura**: esas seis
> RPC son la única puerta.
>
> **Desde el 2026-08-06 (`20260806270000` … `20260806300000`)**:
> `rbac_grant_role()` exige dominancia **en las dos direcciones** —sobre el rol
> que otorga y sobre el que el destinatario ya tiene—, `set_user_role()` **se
> retiró** (no quedaba ni un llamante), las **10** funciones internas sin
> llamante propio dejaron de ser ejecutables por `authenticated`, y
> `profiles: owner editar` tiene `WITH CHECK` propio: **un owner ya no se
> escribe `role`, `is_blocked` ni `is_active` en su propia fila.**

El motivo está en las respuestas a §11:

- **P1 — el caso de uso es puramente aditivo.** Se quiere poder **sumar**
  capacidades a los tres roles actuales, nunca restar. El caso concreto es un
  asesor con alias _"Asesor de logística"_ que además cargue documentos y gastos
  logísticos. **No se busca un "admin recortado".** Agregar permisos de logística
  funciona apenas se hace el swap de la fachada (Fase 2); lo que exigía migrar
  las ~90 políticas viejas (Fases 4–7) era poder **quitar** capacidades.
- **P3 — multi-rol: sí, y es el mecanismo.** Cada persona conserva su rol base
  (`advisor`/`admin`/`owner`) como primario; las capacidades extra llegan como
  roles secundarios y la unión los combina. Mientras `profiles.role` siga siendo
  el enum, **un rol nuevo no puede ser primario**.
- **El alias sale del nombre del rol aditivo.** No hay campo aparte: un rol
  llamado "Asesor de logística" que contiene las claves de logística _es_ el
  alias. La insignia muestra el rol aditivo de mayor `sort_order`, y cae al rol
  base si no hay ninguno.
- **P6 — `rbac.user_role.write` se siembra en `owner` y en `admin`**, para que el
  admin conserve exactamente la capacidad que hoy tiene (opción (a) de §11 P6).

**Qué NO significa esto.** El baseline mide **todo**, no solo lo que las fases
previstas van a tocar: es la red de regresión del proyecto entero y sirve igual
si mañana se retoman las fases diferidas.

---

## Cómo se corre

```bash
./scripts/rbac-smoke.sh          # regenera baseline.csv y baseline-policies.sql
./scripts/rbac-smoke.sh --check  # mide de nuevo y compara. Sale 1 si algo cambió.
```

Requiere la base **local** corriendo (`pnpm dlx supabase start`). El script se
niega a correr si `DATABASE_URL` apunta fuera de `localhost`. Usa `psql` si está
en el PATH; si no, cae a `docker exec` sobre el contenedor `supabase_db_*`.

No hace falta `psql` instalado: con el contenedor de Supabase arriba, alcanza.

### Qué garantiza el script por sí mismo

1. **Cero residuo de filas.** Cuenta las filas de las 67 tablas con RLS antes y
   después, **fuera** de la transacción de medición, y falla si difieren.
2. **Termina sin error** o sale con código ≠ 0 (`ON_ERROR_STOP`).
3. **Salida ordenada de forma estable**: cada bucle tiene su `ORDER BY`, así que
   dos corridas producen bytes idénticos.

### El único rastro que sí deja: las secuencias

`nextval()` **no es transaccional**: no se revierte con el `ROLLBACK`. Las sondas
que llegan a insertar de verdad —`audit_logs` dentro de `change_vehicle_state()`,
y `supabase_functions.hooks` por el trigger de webhook de `notifications`—
consumen valores de secuencia y dejan **huecos de id**.

Verificado con un `pg_dump` completo antes y después: **ni una fila ni un objeto
de schema cambian**; lo único que difiere son dos `setval` (`audit_logs_id_seq`,
`supabase_functions.hooks_id_seq`). El script informa cuáles avanzaron al
terminar.

Es inofensivo (son `bigint`) pero conviene saberlo antes de correr el smoke
contra una base con datos reales.

> **`net.http_request_queue` queda en 0.** El trigger de webhook usa
> `net.http_post()`, que **encola en una tabla** en vez de hacer la llamada en
> caliente; el `ROLLBACK` la borra. **Ningún webhook sale a internet** durante la
> medición.

---

## Cómo se compara contra el baseline

Al terminar cada fase de la migración:

```bash
./scripts/rbac-smoke.sh --check
```

- **Sale 0 y dice "idéntico al baseline"** → la fase no cambió comportamiento
  observable. Es lo que hay que ver en las Fases 1, 2 y 3.
- **Sale 1 y muestra un diff** → algo cambió. Hay exactamente dos posibilidades:

  1. **El cambio es el que la fase declaró.** Ejemplo legítimo: la Fase 2 agrega
     la clave `logistics.read.all`, así que las filas
     `has_permission,<rol>,logistics.read.all` pasan de `false` a `true` para
     owner y admin. En ese caso, se regenera el baseline
     (`./scripts/rbac-smoke.sh`), **se commitea el nuevo `baseline.csv` en el
     mismo commit que la migración**, y el mensaje del commit explica el diff
     línea por línea.
  2. **El cambio no estaba previsto.** Es una regresión. Se revierte la fase
     antes de seguir. `baseline-policies.sql` tiene el texto exacto de la
     política vieja para reponerla una por una.

**La regla es esa: un diff sin explicación en el commit es una regresión.**
Nunca se regenera el baseline "para que pase".

### Qué mirar primero cuando hay diff

| Sección del CSV                 | Un diff acá significa                                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assert`                        | Se rompió (o se arregló) un invariante nombrado. **Mirar esto antes que nada.**                                                                                                                         |
| `lead_phone`                    | 🔴 Cambió quién ve teléfonos de clientes. Ver la advertencia de abajo.                                                                                                                                  |
| `anon_rpc`                      | 🔴 Cambió lo que consigue alguien **sin autenticarse**. Cualquier `executed` es un agujero abierto (desde el 2026-11-06 no hay lista blanca: `get_registration_open` se borró con el registro abierto). |
| `internal_rpc`                  | 🔴 Cambió qué ayudantes internos puede invocar un **autenticado**. Un `granted` nuevo es superficie que se abrió. Ver abajo.                                                                            |
| `has_permission`                | Cambió la fachada. Es el objeto de la Fase 2.                                                                                                                                                           |
| `role_gate_drift`               | El `ROLE_GATE` de TypeScript y el SQL se desincronizaron.                                                                                                                                               |
| `perspective`                   | Cambió lo que la UI habilita por perspectiva. **Las 42 filas no se movieron en la Fase 3, y ese es el assert de la fase.**                                                                              |
| `rls_sweep` / `storage_objects` | Cambió una política RLS.                                                                                                                                                                                |
| `state_transition`              | Cambió `change_vehicle_state()` o `allowed_roles`.                                                                                                                                                      |
| `self_write`                    | Cambió lo que un usuario puede escribirse a sí mismo en `profiles`.                                                                                                                                     |
| `meta` / `coverage` / `residue` | Cambió el **schema** (tablas o políticas nuevas), no el comportamiento.                                                                                                                                 |
| `actors`                        | Cambiaron los datos semilla. Todo el resto del diff es ruido: re-seedeá y volvé a medir.                                                                                                                |

---

## Qué mide, exactamente

`baseline.csv` tiene 9 columnas fijas:
`section,actor,object,op,outcome,value,total,sqlstate,note`.

**Actores** (resueltos por rol, menor `id`, determinístico): `owner`, `admin`,
`advisor`, `advisor_blocked` (un advisor con `is_blocked = true`) y `anon`.

| Sección            | Filas | Qué mide                                                                               |
| ------------------ | ----: | -------------------------------------------------------------------------------------- |
| `meta`             |     5 | Conteos estructurales (políticas, tablas con RLS).                                     |
| `actors`           |     5 | Con qué uuid se midió cada rol.                                                        |
| `rls_sweep`        |  1260 | 5 actores × 63 tablas con RLS × {select, insert, update, delete}.                      |
| `storage_objects`  |    80 | 5 actores × 4 buckets × 4 operaciones, con una fila de sonda sembrada.                 |
| `state_transition` |   184 | 4 actores × (45 transiciones + 1 estado inicial) de `change_vehicle_state()`.          |
| `lead_phone`       |    80 | 4 actores × 10 leads × {`get_lead_phone`, `get_lead_phones`}.                          |
| `residue`          |    64 | Conteo por tabla después de todas las sondas.                                          |
| `has_permission`   |    60 | 5 actores × (8 claves de la fachada + 3 claves `rbac.*` + 1 de control).               |
| `anon_rpc`         |    28 | 28 RPC invocadas como `anon`. Ver la advertencia de abajo.                             |
| `internal_rpc`     |    11 | 10 ayudantes internos × `EXECUTE` de `authenticated`, + 1 invocación real.             |
| `perspective`      |    42 | 6 combinaciones (rol real × perspectiva) × 7 booleanos de `getLogisticsPermissions()`. |
| `coverage`         |    45 | Lo que quedó fuera del barrido y por qué.                                              |
| `self_write`       |    24 | 4 actores × 6 columnas de su propia fila de `profiles`.                                |
| `role_gate_drift`  |    21 | `ROLE_GATE` (TypeScript) vs el `CASE` de SQL.                                          |
| `assert`           |     3 | Invariantes nombrados, con veredicto PASS/FAIL.                                        |

### Cómo funcionan las sondas del barrido

- `select` → `select count(*)` ⇒ **filas visibles** bajo el `USING`.
- `update` → `update … set <col> = <col>` (sin `WHERE`) ⇒ **filas que pasan**
  `USING ∧ WITH CHECK`.
- `delete` → `delete from …` (sin `WHERE`) ⇒ filas que pasan el `USING`.
- `insert` → se rellenan las **columnas de propiedad** (`created_by`,
  `author_id`, `advisor_id`, …) con `auth.uid()` y el resto queda en `DEFAULT`.
  El `INSERT` casi siempre termina en violación de `NOT NULL`/FK — y **eso es la
  señal de que RLS dejó pasar la fila**, porque Postgres evalúa el `WITH CHECK`
  de RLS **antes** que las constraints de la tabla. La columna `note` lo traduce
  a `rls=allow` / `rls=deny`.

Cada sonda corre en su propia subtransacción, que se aborta a propósito con el
error sintético `RB000`. Sin eso, un `delete from vehicles` exitoso como owner
dejaría la tabla vacía para las sondas siguientes.

### Vocabulario de `outcome`

| Valor             | Significa                                                                      |
| ----------------- | ------------------------------------------------------------------------------ |
| `ok`              | La sentencia se ejecutó. `value` dice cuántas filas.                           |
| `rls_deny`        | `42501` + _"row-level security"_ → **la política dijo que no**.                |
| `no_grant`        | `42501` + _"permission denied"_ → falta el `GRANT` de tabla; RLS ni se evaluó. |
| `blocked_trigger` | `42501` desde un trigger (p. ej. `storage.protect_delete`). RLS no se evaluó.  |
| `blocked_other`   | Otro `SQLSTATE`. Si empieza en `23` (constraint), **RLS sí dejó pasar**.       |

---

## 🔴 Sobre `lead_phone`: la sección que hay que mirar con lupa

`get_lead_phone()` y `get_lead_phones()` **no consultan el rol en absoluto**.
Dan el número completo si y solo si el llamante está en `lead_advisors` con
`revoked_at IS NULL`. **Un owner que no está, ve el número enmascarado.** Está
comentado en el SQL como deliberado.

Los dos asserts `phone_masking_without_lead_advisors` verifican exactamente eso
sobre las 35 combinaciones (actor, lead) sin fila activa en `lead_advisors`.

> **Si esos asserts pasan de PASS a FAIL, parar todo.** Nadie _pierde_ acceso
> cuando esto se rompe: alguien _gana_ visibilidad sobre datos personales de
> clientes, y por eso ninguna otra prueba lo detecta.

**Forma real del enmascarado**: `mask_phone()` reemplaza solo los **dígitos** por
`*` y conserva los separadores, así que el resultado es del estilo
`+*** ********12`, no `****12` como dice el documento de diseño. El assert no
compara contra un patrón: compara contra `mask_phone(primary_phone)`, así que es
inmune a cambios de formato.

---

## Historial del baseline

Cada regeneración de `baseline.csv` se anota acá con su causa. **Un diff contra
el baseline que no esté explicado en esta tabla es una regresión.**

| Fecha      | Migración / causa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |                                                                                                                                         Líneas | Qué cambió                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-08-03 | Fase 0 — primera medición                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                                                                                              — | Baseline inicial.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-08-03 | [`20260803140000`](../../supabase/migrations/20260803140000_profiles_rls_privilege_escalation_fix.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                              9 | Cierre de la escalada de privilegios en `profiles`. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-08-03 | `supabase db reset` (re-semilla)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |                                                                                                                                            130 | Solo conteos de datos, ningún permiso. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-08-03 | [`20260803150000`](../../supabase/migrations/20260803150000_profiles_anon_surface_lockdown.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |                                                                                                                                              9 | Cierre de los dos vectores de `anon` sobre `profiles`. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-08-03 | [`20260803160000`](../../supabase/migrations/20260803160000_vehicles_anon_surface_lockdown.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |                                                                                                                                             12 | Escombros de `anon` sobre `vehicles` y los dos catálogos de estados.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-08-03 | [`20260803170000`](../../supabase/migrations/20260803170000_assert_not_blocked_guard.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                                                                                             46 | `assert_not_blocked()` en 28 funciones `SECURITY DEFINER`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-08-04 | [`20260803180000`](../../supabase/migrations/20260803180000_anon_execute_lockdown.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                            239 | Cierre del `EXECUTE` de `anon` + `assert_authenticated()`. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-08-04 | [`20260804190000`](../../supabase/migrations/20260804190000_rbac_shadow_tables.sql) + [`20260804200000`](../../supabase/migrations/20260804200000_rbac_facade_swap.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                                            110 | **Fases 1 y 2**: tablas en sombra + swap de la fachada. 101 filas nuevas, 9 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-08-05 | [`20260805210000`](../../supabase/migrations/20260805210000_rbac_effective_permissions.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |                                                                                                                                              3 | **Fase 3**: el frontend converge a una sola puerta. **3 filas nuevas, 0 modificadas, 0 eliminadas.** Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-08-06 | [`20260806220000`](../../supabase/migrations/20260806220000_rbac_audit_log_actions.sql) + [`20260806220001`](../../supabase/migrations/20260806220001_rbac_grant_rpcs.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                  |                                                                                                                                             10 | **RPC de otorgamiento (§4.5) + invariante anti-bloqueo (§9.1)**. **10 filas nuevas, 0 modificadas, 0 eliminadas.** Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-08-06 | [`20260806230000`](../../supabase/migrations/20260806230000_drop_lead_portal.sql)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |                                                                                                                                              1 | **Eliminación del portal de clientes.** **0 filas nuevas, 0 modificadas, 1 eliminada.** Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-08-06 | `20260806240000` + `20260806250000` + `20260806260000`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                             11 | **Higiene final.** 11 filas nuevas (sección `internal_rpc`), 0 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-08-06 | `20260806270000` + `20260806280000` + `20260806290000` + `20260806300000`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                                                                                             27 | **Dominancia sobre el rol actual + 3 endurecimientos.** 0 nuevas, 13 modificadas, 1 eliminada. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-09-18 | [`20260918130000`](../../supabase/migrations/20260918130000_papelera_lectores_hijos.sql) (papelera, etapa 3b) + deriva acumulada desde el 2026-08-06                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                                                           2361 | **3b: 1 fila modificada** (`policies_public` 238 → 248). **Deriva vieja**: 1080 nuevas, 1240 modificadas, 40 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-10-01 | [`20261001130000`](../../supabase/migrations/20261001130000_vehicle_transport.sql) (A3 de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                                             21 | **Tabla + permiso nuevos.** 21 líneas nuevas, 0 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-10-01 | [`20261001140000`](../../supabase/migrations/20261001140000_vehicle_transport_contact_rpcs.sql) (A4 de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                                                              7 | **Dos RPC nuevas.** 7 líneas nuevas, 0 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-10-02 | [`20261002110000`](../../supabase/migrations/20261002110000_vehicle_state_role_grants.sql) (A7 de `docs/repuestos-y-flujos.md`) + sección `state_catalog` del smoke                                                                                                                                                                                                                                                                                                                                                                                                                                         |                                                                                                                                            120 | **Tablas puente + 2 RPC; `state_transition` idéntica.** 117 líneas nuevas, 3 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-10-02 | [`20261002130000`](../../supabase/migrations/20261002130000_parts_catalogs.sql) (B1 de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                                                            156 | **5 catálogos + 2 claves + 6 RPC.** 118 líneas nuevas, 46 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-10-02 | [`20261002140000`](../../supabase/migrations/20261002140000_part_flow_config.sql) (B2a de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                                            147 | **4 tablas + 1 clave + 11 RPC; `state_transition` y `state_catalog` idénticas.** 101 líneas nuevas, 46 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-10-02 | [`20261002190000`](../../supabase/migrations/20261002190000_part_projects_items.sql) (B3a de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                                                                                                                                            138 | **4 tablas + 2 claves + 3 RPC; `state_transition` y `state_catalog` idénticas.** 92 líneas nuevas, 46 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-10-02 | [`20261002210000`](../../supabase/migrations/20261002210000_part_item_state_change.sql) (B3b de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |                                                                                                                                              4 | **3 funciones, 0 tablas, 0 claves nuevas; `state_transition` y `state_catalog` idénticas.** 4 líneas nuevas, 0 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-10-02 | [`20261002260000`](../../supabase/migrations/20261002260000_part_item_delete_note_author.sql) (B4b de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |                                                                                                                                              1 | **1 RPC + 1 trigger, 0 tablas, 0 claves nuevas; `state_transition` y `state_catalog` idénticas.** 1 línea nueva, 0 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-10-02 | [`20261002290000`](../../supabase/migrations/20261002290000_part_item_documents.sql) (B6 de `docs/repuestos-y-flujos.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                                                                                             70 | **1 tabla + 1 clave + 1 RPC + 3 políticas de storage nuevas y 3 de logística acotadas a «no `parts/`»; `state_transition` y `state_catalog` idénticas.** 23 líneas nuevas, 47 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-10-02 | [`20261002300000`](../../supabase/migrations/20261002300000_part_costs.sql) (B7 de `docs/repuestos-y-flujos.md`) + sonda 91 de `rbac-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |                                                                                                                                             91 | **2 tablas + 2 claves (sólo owner) + 1 RPC; `state_transition` y `state_catalog` idénticas.** 45 líneas nuevas, 46 modificadas, 0 eliminadas. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-10-03 | [`20261002320000`](../../supabase/migrations/20261002320000_part_stock.sql) (B8 de `docs/repuestos-y-flujos.md`) + sondas 92–95 de `rbac-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                                                         |                                                                                                                                             95 | **4 RPC + 2 guardas; sin tablas ni claves nuevas; `state_transition` y `state_catalog` idénticas.** 6 líneas nuevas, 0 modificadas, 0 eliminadas; 1 línea modificada en `baseline-policies.sql`. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-10-03 | [`20261002330000`](../../supabase/migrations/20261002330000_part_quote_config.sql) (B9 de `docs/repuestos-y-flujos.md`) + sección F18 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                                                             95 | **3 tablas + 1 clave + 2 guardas de trigger; 1 política modificada (`part_types: leer`); `state_transition` y `state_catalog` idénticas.** 68 líneas nuevas, 46 modificadas (contadores), 0 eliminadas; 66 líneas nuevas y 1 modificada en `baseline-policies.sql`. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-10-03 | [`20261002350000`](../../supabase/migrations/20261002350000_part_quote_config_rounding_sizes.sql) + [`20261002360000`](../../supabase/migrations/20261002360000_part_quotes.sql) (B10, base, de `docs/repuestos-y-flujos.md`) + sección F19 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                  |                                                                                                                                             66 | **3 tablas + 1 clave + 2 RPC; 5 políticas de lectura modificadas (`part_quote_settings`, `part_logistics_brackets`, `part_type_box_rates`, `part_box_sizes` —nueva—, `part_types`); `state_transition` y `state_catalog` idénticas.** 66 líneas nuevas, 46 modificadas (contadores), 0 eliminadas en `baseline.csv`; 91 líneas nuevas y 4 modificadas en `baseline-policies.sql`. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-10-03 | [`20261003120000`](../../supabase/migrations/20261003120000_vehicle_showcase_permission.sql) (la vitrina de un vehículo, por clave) + sección F20 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                            |                                                                                                                                             95 | **2 RPC + 1 clave (owner, admin y advisor); sin tablas ni políticas nuevas; `state_transition` y `state_catalog` idénticas.** 0 líneas nuevas, 43 modificadas (contadores), 0 eliminadas en `baseline.csv`; `baseline-policies.sql` idéntico. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-10-03 | [`20261003140000`](../../supabase/migrations/20261003140000_flow_rules.sql) (F1 de `docs/flujos-por-origen.md`: las reglas de un flujo) + sección F21 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                                                             95 | **1 tabla (`flow_settings`, lectura abierta y sin política de escritura) + 1 RPC (`set_flow_rule`) + 1 trigger en `vehicle_states`; sin claves nuevas; `state_transition` y `state_catalog` idénticas.** 22 líneas nuevas, 3 modificadas (contadores), 0 eliminadas en `baseline.csv` (las 22 son el barrido de `flow_settings`: `select` permitido, `insert`/`update`/`delete` sin `GRANT`); 1 política y 1 `ENABLE ROW LEVEL SECURITY` nuevos en `baseline-policies.sql`.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-10-03 | [`20261003150000`](../../supabase/migrations/20261003150000_flow_transport_log_action.sql) + [`20261003160000`](../../supabase/migrations/20261003160000_flow_transport_offer.sql) (T1 de `docs/flujos-por-origen.md`: la oferta de transporte de un flujo) + sección F22 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                    |                                                                                                                                             47 | **2 tablas (`flow_transport_ports` y `flow_transport_carriers`, lectura abierta y sin política de escritura) + 3 RPC (`flow_transport_options`, `flow_transport_carrier_candidates`, `set_flow_transport_offer`) + 1 trigger en `flow_settings`; sin claves nuevas; `state_transition` y `state_catalog` idénticas.** 44 líneas nuevas, 3 modificadas (contadores), 0 eliminadas en `baseline.csv` (las 44 son el barrido de las dos tablas: `select` permitido, `insert`/`update`/`delete` sin `GRANT`, 2 × 22); 2 políticas y 2 `ENABLE ROW LEVEL SECURITY` nuevos en `baseline-policies.sql`.                                                                                                                                                                                                                                                                                                                              |
| 2026-10-03 | [`20261003180000`](../../supabase/migrations/20261003180000_vehicle_state_transition_any.sql) (R2 de `docs/flujos-por-origen.md`: `logistics.state.transition.any`) + sección F24 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                            |                                                                                                                                             43 | **1 clave nueva (`logistics.state.transition.any`, sembrada sólo en `owner` y `admin`) + una rama en `change_vehicle_state`; ninguna tabla, política ni RPC nueva; `state_transition` y `state_catalog` idénticas.** 0 líneas nuevas, 43 modificadas, 0 eliminadas en `baseline.csv`: los conteos de `permissions` y `role_permissions` en `rls_sweep` y `residue`; `baseline-policies.sql` idéntico.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-10-04 | [`20261003210000`](../../supabase/migrations/20261003210000_china_flow_config.sql) (C1 de `docs/flujos-por-origen.md`: el flujo China) + sección F27 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                         |                                                                                                                                             90 | **4 tablas (`china_unit_states`, `…_transitions`, `…_requirements` y `…_allowed_roles`) + 12 RPC + 1 clave (`flows.china.write`, sólo en `owner` y `admin`) + 1 trigger + 2 helpers; `state_transition` y `state_catalog` idénticas.** 90 líneas nuevas, 46 modificadas (contadores y barrido de `permissions` / `role_permissions`), 0 eliminadas en `baseline.csv` (las 80 del barrido de las cuatro tablas nuevas, 4 de `coverage`, 4 de `residue` y 2 de `internal_rpc`); 90 líneas nuevas en `baseline-policies.sql` (12 políticas y 4 `ENABLE ROW LEVEL SECURITY`).                                                                                                                                                                                                                                                                                                                                                     |
| 2026-10-04 | [`20261003230000`](../../supabase/migrations/20261003230000_china_units.sql) (C2 de `docs/flujos-por-origen.md`: las unidades China) + sección F28 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                           |                                                                                                                                             94 | **4 tablas (`china_units`, `china_unit_transport`, `china_unit_state_history` y `china_quote_units`) + 5 RPC + 1 lector (`china_unit_waits`) + 3 triggers + 3 helpers + 3 claves (`china.unit.read`, `.write` y `.advance`, sólo en `owner` y `admin`); `quotes` sin tocar; `state_transition` y `state_catalog` idénticas.** 94 líneas nuevas, 46 modificadas, 0 eliminadas en `baseline.csv` (80 del barrido de las cuatro tablas nuevas, 4 de `coverage`, 4 de `residue` y 6 de `internal_rpc`); 7 políticas nuevas en `baseline-policies.sql`.                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-10-04 | [`20261004130000`](../../supabase/migrations/20261004130000_china_documents.sql) (C5 de `docs/flujos-por-origen.md`: los documentos de la unidad China) + sección F31 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                                                             48 | **2 tablas (`china_document_types` y `china_unit_documents`) + 8 RPC (las seis del catálogo, el borrado suave de un archivo y la rama de documento de las de requisitos y de mover) + 1 trigger + 2 claves (`china.document.write` y `china.catalog.write`, sólo en `owner` y `admin`) + 3 políticas NUEVAS de `storage.objects` (`vehicle_files_{insert,update,delete}_china`) + las 3 de logística ACOTADAS (ALTER, en producción: se les inserta «ni `china/`»); `state_transition` y `state_catalog` idénticas.** 48 líneas nuevas, 47 modificadas, 0 eliminadas en `baseline.csv` (40 del barrido de las dos tablas nuevas, 3 de `anon_rpc`, 2 de `coverage`, 2 de `residue` y 1 de `internal_rpc`; las 47 modificadas son contadores de `meta`, `residue` y el barrido de `permissions` / `role_permissions`); 7 políticas de `public` + 3 de `storage` nuevas y 3 de `storage` modificadas en `baseline-policies.sql`. |
| 2026-10-04 | [`20261004140000`](../../supabase/migrations/20261004140000_china_parts.sql) (C6 de `docs/flujos-por-origen.md`: China y Repuestos) + sección F32 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                                            |                                                                                                                                              1 | **0 tablas nuevas + 3 políticas ADITIVAS de lectura (`china_units`, `china_unit_transport`, `china_unit_state_history`: «leer desde repuestos») + columnas nuevas en 3 tablas (`part_projects.china_unit_id`, `part_state_requirements.wait_china_state_id`, `china_unit_states.counts_as_parts_arrival`) + 3 funciones nuevas y ~13 redefinidas (todas con un `REVOKE` estático); sin claves de permiso nuevas (sólo cambia el texto de `enforced_at` de `parts.project.read`); `state_transition` y `state_catalog` idénticas.** 1 línea modificada en `baseline.csv` (`policies_public` 359 → 362), 0 nuevas, 0 eliminadas; 3 políticas de `public` nuevas en `baseline-policies.sql`.                                                                                                                                                                                                                                     |
| 2026-10-04 | [`20261004170000`](../../supabase/migrations/20261004170000_vehicles_phase_only_by_rpc.sql) (H1 de `docs/auditoria-coherencia.md`: la fase de un vehículo USA sólo cambia por `change_vehicle_state`) + sección F34 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                          |                                                                                                                                              0 | **`baseline.csv` idéntico (`state_transition` sin una línea); `baseline-policies.sql`: 1 línea modificada** (la política `vehicles: insertar`). Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-10-04 | [`20261004180000`](../../supabase/migrations/20261004180000_phase_requirements_permanence.sql) (H2 de `docs/auditoria-coherencia.md`: lo que la fase actual pide de forma bloqueante no se vacía) + sección F35 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                              |                                                                                                                                              0 | **`baseline-policies.sql` idéntico; `baseline.csv`: 2 líneas modificadas** (`rls_sweep` · `vehicle_documents` · `delete` · dueño y admin: de `ok` a `blocked_other 23514`); `state_transition` sin una línea de diferencia. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-10-05 | [`20261005100000`](../../supabase/migrations/20261005100000_phase_out_of_rule.sql) (H3 de `docs/auditoria-coherencia.md`: quiénes están «fuera de regla») + sección F36 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                              0 | **`baseline.csv` y `baseline-policies.sql` idénticos** (sin política, tabla ni clave nuevas; `state_transition` y `state_catalog` sin una línea de diferencia): 16 funciones nuevas —seis lectores `SECURITY DEFINER` con su gate por tabla (`can_access_vehicle_logistics` por vehículo, `china.unit.read`, `parts.project.read`) y diez internas sin `EXECUTE` para `authenticated`—, todas con un `REVOKE` estático.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-10-05 | [`20261005120000`](../../supabase/migrations/20261005120000_container_window_by_phase.sql) (H9 de `docs/auditoria-coherencia.md`: en qué fases se puede asignar un contenedor) + sección F38 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                                                 |                                                                                                                                              0 | **`baseline.csv` y `baseline-policies.sql` idénticos** (sin política ni clave nuevas; `state_transition` y `state_catalog` sin una línea de diferencia): una columna con `DEFAULT true` en las tres tablas de fases, tres triggers `BEFORE` sin `EXECUTE` para nadie, una RPC con gate por flujo (`set_phase_container_window`) y una inserción en `set_china_container_transport`, todas con un `REVOKE` estático a `anon`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-10-05 | [`20261005140000`](../../supabase/migrations/20261005140000_shipment_groups_over_transport.sql) (paso de Embarques, H4–H7 de `docs/auditoria-coherencia.md`: `shipments` y `shipment_vehicles` congeladas) + sección F39 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                                             25 | **24 líneas modificadas en `baseline.csv` + `policies_public` 362 → 356; 6 políticas menos en `baseline-policies.sql`** (las de escritura de las dos tablas). `state_transition` y `state_catalog` sin una línea de diferencia. Detalle abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-10-05 | [`20261005180000`](../../supabase/migrations/20261005180000_flow_waits_lifted_from_other_flow.sql) (H10 de `docs/auditoria-coherencia.md`: una espera que se apaga desde el otro flujo; antes, `20261005170000`: el valor `flow_wait_lifted`) + sección F41 de `leak-guardrails-smoke.sql`                                                                                                                                                                                                                                                                                                                  |                                                                                                                                              0 | **`baseline.csv` y `baseline-policies.sql` idénticos** (sin política, tabla, columna ni clave nuevas; `state_transition` y `state_catalog` sin una línea de diferencia): diez funciones nuevas —cuatro lectores `SECURITY DEFINER` con su gate, tres internas y tres triggers `BEFORE UPDATE OF` sin `EXECUTE` para `authenticated`—, todas con un `REVOKE` estático a `anon`. Ninguna función existente se redefine: las tres RPC de cambio de fase quedan idénticas.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-10-05 | [`20261005190000`](../../supabase/migrations/20261005190000_logistics_revoke_hiding_policy.sql) (revocación de la política del 2026-09-23)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1 línea menos en `baseline.csv`: `internal_rpc,authenticated,notify_shipment_eta_due` (la función se borró). `baseline-policies.sql` idéntico. |
| 2026-10-07 | El seed pasa a reflejar la configuración de producción y nada operativo ([`DECISIONES.md`](../DECISIONES.md#2026-10-07--el-seed-refleja-la-configuración-de-producción-y-nada-operativo)): 11 fases de USA en vez de las 24 del demo, sin vehículos, leads ni cotizaciones. Cambian los conteos y los cruces de la sección `state_catalog`/`state_transition`; **no cambia ningún permiso** (`baseline-policies.sql` idéntico, asserts en FAIL=0, ROLE_GATE MISMATCH=0). `rbac-smoke.sql` fabrica su propio vehículo para `state_transition` (corre en `BEGIN … ROLLBACK`).                                 |
| 2026-10-30 | Compra directa USA ([`20261030120000`](../../supabase/migrations/20261030120000_compra_directa_usa.sql), [`20261030130000`](../../supabase/migrations/20261030130000_tarjeta_compra_directa_usa.sql), [`20261030140000`](../../supabase/migrations/20261030140000_tarjeta_compra_directa_usa_v2.sql)): la v1 de la fórmula `dealer` y las v1/v2 de su plantilla de tarjeta. Sólo cambian los conteos de `quote_formula_versions` (5 → 6) y `quote_card_template_versions` (3 → 5); **no cambia ningún permiso** (`baseline-policies.sql` idéntico, asserts en FAIL=0, ROLE_GATE MISMATCH=0). Detalle abajo. |

### 2026-08-03 · `20260803140000` — cierre de la escalada en `profiles`

**9 líneas, todas en `self_write` + el assert.** Ninguna otra sección se movió.

| Línea                                      | Antes → después        | Por qué                                                                                                |
| ------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `advisor,profiles.role=admin`              | `allowed` → `rls_deny` | **El agujero.** Un advisor ya no se asciende.                                                          |
| `advisor_blocked,profiles.role=admin`      | `allowed` → `rls_deny` | Ídem para un advisor bloqueado.                                                                        |
| `admin,profiles.role=advisor`              | `allowed` → `rls_deny` | Un admin ya no se auto-degrada por RLS; el cambio de rol es de `set_user_role()`.                      |
| `advisor,profiles.is_blocked=true`         | `allowed` → `rls_deny` | Alinea RLS con la regla que `set_user_blocked()` ya tenía escrita ("No puedes bloquearte a ti mismo"). |
| `admin,profiles.is_blocked=true`           | `allowed` → `rls_deny` | Ídem.                                                                                                  |
| `advisor,profiles.is_active=false`         | `allowed` → `rls_deny` | `is_active` se suma al candado de `editar propio`.                                                     |
| `admin,profiles.is_active=false`           | `allowed` → `rls_deny` | Ídem.                                                                                                  |
| `advisor_blocked,profiles.is_active=false` | `allowed` → `rls_deny` | Ídem.                                                                                                  |
| `assert,no_self_role_escalation`           | `FAIL,2` → `PASS,0`    | La consecuencia buscada.                                                                               |

**Lo que deliberadamente NO cambió, y hay que mirar para descartar regresión:**

- `rls_sweep,admin,public.profiles,update` sigue en **5 de 6 filas** y
  `advisor` en **1**: un admin conserva la capacidad de editar filas ajenas y
  cada quien la suya. El `WITH CHECK` nuevo repite las tres condiciones del
  `USING`, así que el caso legítimo pasa igual.
- `self_write,<cualquiera>,profiles.full_name` sigue en `allowed`: la
  auto-edición de datos de perfil —lo único que la app hace por esta vía— no se
  tocó.
- `self_write,owner,*` sigue todo en `allowed`: `profiles: owner editar` no se
  modificó (ver la nota de alcance de la migración).
- `self_write,*,profiles.role=owner` seguía y sigue en `rls_deny`.
- `self_write,advisor,profiles.role=advisor` sigue en `allowed`: escribir el
  mismo valor que ya se tiene no es un cambio.

**Verificado por HTTP** contra PostgREST con JWT firmado, no solo por SQL: los
7 casos de ataque dan `403` (o `200` con 0 filas cuando el `USING` filtra), y
los 5 casos legítimos siguen en `200`. Con la política vieja repuesta, el mismo
script devuelve la fila del advisor como
`{"role":"admin","is_blocked":true,"is_active":false}` — o sea que lo que cerró
el agujero fue esta migración y no otra cosa.

### 2026-08-03 · `20260803150000` — cierre de los vectores de `anon` en `profiles`

**9 líneas: 1 en `meta` + 8 en `rls_sweep`.** Ninguna otra sección se movió, y
las 1775 líneas del CSV siguen siendo 1775. Regenerado **inmediatamente después
de un `supabase db reset`**, así que no hay ni una línea de ruido de datos: el
diff post-reset salió byte a byte igual al diff pre-reset.

| Línea                                       | Antes → después                                       | Por qué                                                                                                                                                     |
| ------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                      | `167` → `165`                                         | Se eliminaron las dos políticas: `profiles: insert trigger` y `profiles: anon leer (página /asesores)`.                                                     |
| `rls_sweep,owner,profiles,insert`           | `blocked_other,23502,rls=allow` → `rls_deny,42501`    | **Vector A.** Ya no queda ninguna política de `INSERT` sobre `profiles`. El `23502` (violación de `NOT NULL`) era la señal de que RLS dejaba pasar la fila. |
| `rls_sweep,admin,profiles,insert`           | ídem                                                  | Ídem. El único `INSERT` legítimo es el de `handle_new_user()`, que corre como `postgres` (`rolbypassrls`) y no evalúa RLS.                                  |
| `rls_sweep,advisor,profiles,insert`         | ídem                                                  | Ídem.                                                                                                                                                       |
| `rls_sweep,advisor_blocked,profiles,insert` | ídem                                                  | Ídem.                                                                                                                                                       |
| `rls_sweep,anon,profiles,select`            | `ok,6,6,rls=allow` → `no_grant,42501,rls=not_reached` | **Vector B.** `anon` veía las 6 filas con sus 23 columnas, incluida `blocked_reason`. Ahora ni llega a RLS: no tiene el `GRANT`.                            |
| `rls_sweep,anon,profiles,insert`            | `blocked_other,23502` → `no_grant,42501`              | **Vector A por HTTP.** Pasa de "RLS lo dejó pasar y falló la constraint" a "el rol no tiene el privilegio".                                                 |
| `rls_sweep,anon,profiles,update`            | `ok,0,6,rls=deny_all_rows` → `no_grant,42501`         | El `REVOKE` mueve el candado de RLS al `GRANT`. `anon` nunca pudo hacer `UPDATE`; ahora tampoco tiene el privilegio.                                        |
| `rls_sweep,anon,profiles,delete`            | `ok,0,6,rls=deny_all_rows` → `no_grant,42501`         | Ídem.                                                                                                                                                       |

**Lo que deliberadamente NO cambió, y hay que mirar para descartar regresión:**

- `rls_sweep,{owner,admin,advisor,advisor_blocked},public.profiles,select` sigue
  en **6 de 6**: `profiles: leer todos autenticado` no se tocó. Login,
  `requireProfile()`, la lista de usuarios, la agenda y los joins
  `creator:profiles!…` de cotizaciones y vehículos siguen intactos.
- `rls_sweep,*,profiles,update` sigue en 6 / 5 / 1 / 1, y `delete` igual: las
  cuatro políticas de escritura quedaron como las dejó `20260803140000`.
- Las 24 líneas de `self_write` no se movieron ni una: el `INSERT` y el `SELECT`
  de `anon` no participaban de esa sección.
- `assert,no_self_role_escalation` sigue en **PASS**, y los dos de
  `phone_masking_without_lead_advisors` también.
- El resto de las 59 tablas del barrido: **cero líneas movidas**. El `REVOKE` es
  solo sobre `profiles`.

**Verificado por HTTP** contra PostgREST y GoTrue reales, con la clave anon
pública y sin `service_role` en ningún request de ataque — **28 comprobaciones,
28 en verde**:

- **Alta de usuarios (la prueba que más importa)**: `POST /auth/v1/signup` sigue
  creando el perfil por `handle_new_user()` con `advisor` / `is_active = true` /
  `is_blocked = false`, dispara `seed_pipeline_on_profile()` y el usuario nuevo
  puede loguearse. Sin política de `INSERT`, porque la función es
  `SECURITY DEFINER` de `postgres`.
- **Vector A**: se reprodujo el huérfano real (alta → borrado del perfil → la
  fila de `auth.users` sobrevive), y el `POST /rest/v1/profiles` de `anon` con
  `role = 'owner'` sobre ese uuid devuelve **401 / `42501` permission denied**,
  con 0 filas creadas.
- **Vector B**: `GET /rest/v1/profiles?select=*` → **401**;
  `?select=blocked_reason` → **401**; y tampoco se llega por _embedding_ desde
  `vehicles` (la única tabla con filas que `anon` sí puede leer y que referencia
  `profiles`) → **401**.
- **No regresión autenticada**: login de owner / admin / advisor, cada uno lee su
  propia fila y ve los 6 perfiles; el `PATCH` de auto-edición de
  `features/perfil` sigue en **204**. Un `authenticated` tampoco puede insertar,
  pero por RLS (`new row violates row-level security policy`), no por `GRANT`.
- **Control**: con las dos políticas viejas repuestas, el mismo script **sí**
  crea el perfil `owner` y **sí** lee
  `blocked_reason = 'Incumplimiento de políticas internas de la empresa.'`. O sea
  que lo que cerró los dos vectores fue esta migración y no otra cosa.

#### Sobre los `GRANT` de `anon` (lo que se encontró)

`20260731090000_remote_schema.sql:7539` hace
`GRANT ALL ON TABLE "public"."profiles" TO "anon"` — el patrón por defecto de
Supabase sobre **las 59 tablas** de `public`: se concede todo y RLS queda como
único candado. Sobre `profiles` eso significaba que `anon` tenía `SELECT`,
`INSERT`, `UPDATE`, `DELETE`, `REFERENCES`, `TRIGGER` y **`TRUNCATE`**.

Correspondía revocarlo, y se revocó entero (`revoke all … from anon`), no solo el
`INSERT`:

- El privilegio concedido sin razón es lo que convierte un descuido futuro en un
  agujero: bastaría **una** política nueva `TO public` —exactamente el error que
  tenían las dos que se borraron— para reabrirlo.
- **`TRUNCATE` no está sujeto a RLS en absoluto.** Ahí el `GRANT` era el único
  control que existía. PostgREST no emite `TRUNCATE`, así que no era explotable
  por HTTP, pero el privilegio no tenía por qué estar.
- `profiles` es la tabla de privilegios del sistema; la excepción al patrón por
  defecto se justifica acá. **No se generalizó al resto de las 58 tablas**, que
  siguen con `GRANT ALL` a `anon` — es un barrido aparte.

`authenticated` conserva sus `GRANT`: los necesita para `SELECT`, `UPDATE` y
`DELETE`. Su `INSERT` quedó sin política y por lo tanto denegado por RLS; el
`GRANT` se dejó para no apartarse del patrón del proyecto.

#### Sobre el borrado directo de perfiles (reportado, no cambiado)

`profiles: owner eliminar` es lo que **crea la condición explotable** del vector
A: el `ON DELETE CASCADE` de `profiles_id_fkey` va de `auth.users` **hacia**
`profiles`, así que borrar el perfil deja viva la fila de autenticación, y ese
uuid queda disponible para que cualquiera le cree un perfil nuevo con el rol que
quiera. Con el `INSERT` cerrado el huérfano ya no es explotable, pero sigue
siendo un usuario que puede autenticarse y al que la app le va a fallar en
`requireProfile()`.

**El proyecto ya tiene la forma correcta de dar de baja a alguien:
`set_user_blocked()`.** Es `SECURITY DEFINER`, valida el rol del llamante, impide
bloquearse a uno mismo, impide que un admin bloquee al owner, escribe
`is_blocked` / `blocked_at` / `blocked_by` / `blocked_reason` y **deja registro en
`audit_logs`**. El borrado directo, en cambio, no tiene UI, no lo llama ningún
`.ts`/`.tsx`, no deja rastro en `audit_logs` y en la práctica falla casi siempre
por las ~90 FK que apuntan a `profiles` (`rls_sweep,owner,profiles,delete` da
`23503`): solo prospera sobre un perfil recién creado y sin actividad —
justamente el caso que abre el agujero.

**Lectura**: `profiles: owner eliminar` no debería existir, o debería exigir que
`auth.users` se borre en la misma operación. No se tocó en esta sesión porque
cambiarlo es una decisión de producto y merece su propia migración con su propia
verificación.

#### Qué queda abierto después de esta migración

De los tres puntos que dejó pendientes la nota de alcance de `20260803140000`,
**dos se cerraron acá** (`profiles: insert trigger` y `profiles: anon leer`).
Sigue abierto, cada uno con su propia sesión y su propia corrida de smoke:

- ~~**`assert_not_blocked()` para las funciones `SECURITY DEFINER`.**~~ ✅
  Cerrado por [`20260803170000`](../../supabase/migrations/20260803170000_assert_not_blocked_guard.sql).
- ~~**`change_vehicle_state()` no mira `is_blocked`.**~~ ✅ Ídem.
- ~~**Otras superficies de `anon`** (`vehicles`, `vehicle_states`,
  `vehicle_state_transitions`).~~ ✅ Cerrado por
  [`20260803160000`](../../supabase/migrations/20260803160000_vehicles_anon_surface_lockdown.sql).
- **`profiles: owner editar` sigue sin `WITH CHECK` propio** — un owner puede
  desactivarse o degradarse a sí mismo. Toca el invariante anti-bloqueo de §9.1.
- **`profiles: owner eliminar`** — ver la lectura de arriba.
- ~~**`GRANT ALL … TO anon` en las 56 tablas restantes de `public`.**~~ ✅
  Cerrado por [`20260803180000`](../../supabase/migrations/20260803180000_anon_execute_lockdown.sql).
  **Dimensionado el 2026-08-03**: de las 57 tablas de `public`, **53 tenían
  `GRANT` a `anon` sin ninguna política que los respaldara**, y las 3 que sí
  tenían política eran justo las de `20260803160000`. Hoy `anon` tiene **cero**
  `GRANT` sobre `public`, y las default privileges ya no se los conceden a las
  tablas nuevas.
- ~~🔴 **`anon` ejecuta las RPC `SECURITY DEFINER` sin autenticarse.**~~ ✅ Ídem.
  Era lo más grave que encontró el baseline.

### 2026-08-03 · `20260803160000` — escombros de `anon` sobre `vehicles`

**12 líneas, todas en `rls_sweep` y todas del actor `anon`.** Ninguna otra
sección, ningún otro actor, y **`meta` no se movió**: se eliminaron 3 políticas
y se crearon 3, neto cero.

`anon` leía sin autenticarse `vehicles` (8 de 8 filas, con lote, VIN,
`buy_now_price` y `estimated_retail_value`), `vehicle_states` (24) y
`vehicle_state_transitions` (45) — el inventario y el flujo de estados enteros,
con la clave anon que viaja en el bundle público. Eran las políticas de la página
`/inventario`, borrada en `c74af7b` junto con `/asesores` y el grupo `(public)/`.

| Línea                                            | Antes → después                                | Por qué                                       |
| ------------------------------------------------ | ---------------------------------------------- | --------------------------------------------- |
| `rls_sweep,anon,vehicles,{select,…}` (4)         | `select ok,8,8,rls=allow` → `no_grant,42501`   | El resto ya denegaba por RLS; ahora ni llega. |
| `rls_sweep,anon,vehicle_states,{select,…}` (4)   | `select ok,24,24,rls=allow` → `no_grant,42501` | Ídem.                                         |
| `rls_sweep,anon,vehicle_state_transitions,…` (4) | `select ok,45,45,rls=allow` → `no_grant,42501` | Ídem.                                         |

**Se reapuntaron, no se eliminaron — y la diferencia con `20260803150000` es lo
que hay que entender antes de tocar esto.** En `profiles` había **dos** políticas
de `SELECT`, una `TO authenticated` y otra `TO public`; borrar la segunda no le
quitaba nada a nadie. Acá las tres `TO public` eran las **únicas** de `SELECT` de
sus tablas (las de `owner CRUD` son `FOR ALL TO authenticated` y solo alcanzan al
owner). Borrarlas habría dejado a advisor y admin sin leer el inventario: la
aplicación entera caída. Se recrean con la misma expresión y `TO authenticated`.

`vehicles: lectura pública` se renombró a **`vehicles: leer todos autenticado`**:
el nombre viejo describía justamente lo que la migración elimina. Las otras dos
se llaman `leer todos`, que sigue siendo cierto, y se dejaron igual.

**Lo que NO cambió**: las 12 líneas de `rls_sweep` de los 4 actores autenticados
sobre esas tablas siguen idénticas (`owner,vehicles,select,ok,8,8` incluido), y
`vehicles: insertar` / `vehicles: editar` —que ya llevan `NOT is_blocked`
inline— no se tocaron.

**Verificado por HTTP**: `GET /rest/v1/vehicles`, `/vehicle_states` y
`/vehicle_state_transitions` como `anon` dan `permission denied for table …`,
también pidiendo `select=lot,vin,buy_now_price,estimated_retail_value`; y un
advisor autenticado sigue viendo 8 / 24 / 45 filas.

### 2026-08-03 · `20260803170000` — `assert_not_blocked()`

**46 líneas, todas en `state_transition` y todas del actor `advisor_blocked`.**
Ninguna otra sección se movió: ni `rls_sweep`, ni `self_write`, ni `lead_phone`,
ni `has_permission`, ni los asserts.

| Antes                       | Después              | Cuántas | Por qué                                                                        |
| --------------------------- | -------------------- | ------: | ------------------------------------------------------------------------------ |
| `role_denied`               | `blocked_denied`     |      39 | Antes lo frenaba el gate de rol; ahora lo frena el guardia, que corre primero. |
| `unreachable:inactive_dest` | `blocked_denied`     |       4 | Ídem: el guardia se evalúa antes que la validación del estado destino.         |
| **`allowed`**               | **`blocked_denied`** |   **3** | **El agujero.** Un advisor bloqueado ejecutaba 3 transiciones reales.          |

Las tres que un asesor **bloqueado** podía ejecutar de verdad, medidas antes del
arreglo: `En patio → Reservado`, `Reservado → En patio` y
`(inicial) → En subasta` — las tres con `allowed_roles={owner;admin;advisor}`.
Esto confirma con número lo que la tabla de diferencias ya anotaba (#8): a
`change_vehicle_state()` el bloqueo le daba exactamente igual.

La columna vecina pasa de `role_gate_reached` a `role_gate_not_reached` en las 39
filas que antes llegaban al gate, que es literalmente lo que ocurre.

> **Cambio en el instrumento, declarado**: `scripts/rbac-smoke.sql` recibió una
> línea nueva en las dos ramas del clasificador de `state_transition`
> (`when v_msg like 'Tu cuenta está bloqueada%' then 'blocked_denied'`), para que
> el estado nuevo no cayera en el cajón `unreachable:other`. **Se verificó que el
> cambio es inerte antes de aplicar la migración**: con el clasificador nuevo y
> sin el guardia, el smoke seguía dando idéntico al baseline. Sin esa
> comprobación el diff no sería atribuible.

#### Las 28 funciones con guardia

Criterio: la función **muta estado o revela datos privilegiados en nombre de un
llamante identificable**.

| Dominio              | Funciones                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Usuarios y permisos  | `set_user_role`, `set_user_blocked`                                                                                                 |
| Vehículos            | `change_vehicle_state`, `delete_vehicle`, `link_vehicle_to_lead`, `unlink_vehicle_from_lead`                                        |
| Reservas y pagos     | `create_reservation`, `confirm_reservation`, `release_reservation`, `notify_reservation_win`, `set_payment_refund`                  |
| Leads                | `share_lead`, `unshare_lead`, `transfer_lead_ownership`, `acquire_inactive_lead`, `reassign_advisor`, `rotate_lead_portal_password` |
| Cotizaciones         | `delete_quote`, `set_quote_status`, `delete_quote_comment`, `report_quote`, `toggle_quote_favorite`, `update_quote_constants`       |
| Oportunidades        | `create_opportunity`, `change_opportunity_stage`                                                                                    |
| Notificaciones       | `mark_notification_read`, `mark_all_notifications_read`                                                                             |
| Lectura privilegiada | `get_analytics`                                                                                                                     |

Los cuerpos se regeneraron desde `pg_get_functiondef()` y solo se les insertó
`perform public.assert_not_blocked();` después del `begin`. Todo lo demás quedó
byte a byte igual.

> Hoy son **27**: `rotate_lead_portal_password` se eliminó con el resto del
> portal de clientes en
> [`20260806230000`](../../supabase/migrations/20260806230000_drop_lead_portal.sql).
> La tabla de arriba se deja como está porque es el registro de lo que hizo
> `20260803170000` en su momento.

**Punto de partida medido**: de **76** funciones `SECURITY DEFINER` en `public`,
exactamente **3** verificaban el bloqueo del llamante (`create_lead`,
`check_lead_phone`, `update_lead_phone`). Las otras 13 que mencionan `is_blocked`
lo hacen sobre los **destinatarios** de una notificación
(`where role in ('admin','owner') and is_active and not is_blocked`) o sobre el
asesor **destino** (`transfer_lead_ownership`), nunca sobre quien llama.

#### Las exclusiones, y por qué

- **Los 18 triggers** (`log_*`, `prepare_lead`, `set_comment_author`,
  `handle_new_user`, `tg_*`, `notify_push_webhook`,
  `seed_pipeline_on_profile`, …). No los invoca un usuario: corren dentro de una
  sentencia que ya pasó por RLS o por una función con guardia, y corren **sin
  usuario** en semillas y migraciones. Verificado que ninguno llama a ninguna de
  las 28.
- **Los 9 predicados que usan las propias políticas RLS** (`get_my_role`,
  `can_access_lead`, `can_access_contact_company`, `can_access_contact_person`,
  `can_access_vehicle_logistics`, `is_event_creator`, `is_event_recipient`,
  `is_lead_owner`, `owns_pipeline`). Las políticas los evalúan **por fila**: si
  lanzaran, un `SELECT` devolvería error en vez de cero filas y la app pasaría de
  degradar a tirar 500. El bloqueo tiene que denegar filas, no reventar
  consultas. Y `get_my_role()` lee `profiles`, que es lo que el guardia mismo
  lee: meterlo ahí es una recursión.
- **Los trabajos y fan-outs sin llamante** (`process_ended_auctions`,
  `notify_auctions_ending_soon`, `notify_customs_tax_due`,
  `notify_shipment_eta_due`, `notify_stalled_logistics_vehicles`,
  `notify_auction_ended`, `notify_vehicle_state_change`,
  `notify_duplicate_lead_attempt`, `get_owner_id`, `seed_default_pipeline`). No
  hay llamante que bloquear.
- **Lecturas de catálogo o cálculo puro**, que no dependen de quién llama:
  `get_registration_open`, `get_vehicle_estimate`, `get_vehicle_margin`,
  `vehicle_reservation_summary`.
- **`get_lead_phone` / `get_lead_phones`.** Se invocan **desde dentro de la vista
  `leads_safe`** (`get_lead_phone(id) AS primary_phone`), la fuente de todos los
  listados de clientes. Un `raise` ahí convierte un enmascarado por columna en un
  error de la consulta entera, y los dos asserts
  `phone_masking_without_lead_advisors` miden exactamente ese comportamiento.
  ⚠ **Queda una fuga conocida**: un asesor bloqueado **con fila activa en
  `lead_advisors`** sigue viendo el teléfono completo. Se cierra revocando el
  acceso (`lead_advisors.revoked_at`) o la sesión, no lanzando desde una vista.
- ~~**`authenticate_lead`.** Login del portal de clientes: no tiene `auth.uid()`
  por diseño. El portal se borró en `c74af7b`, así que la función quedó
  **huérfana** — candidata a eliminarse.~~ ✅ Eliminada por
  [`20260806230000`](../../supabase/migrations/20260806230000_drop_lead_portal.sql),
  junto con el resto del portal.
- **`create_lead`, `check_lead_phone`, `update_lead_phone`**, que ya verifican el
  bloqueo del llamante a mano.

#### La decisión que más fácil se rompe: transparente sin usuario

`assert_not_blocked()` **devuelve sin hacer nada si `auth.uid()` es `NULL`**, y
eso es deliberado. `pg_cron` ejecuta `process_ended_auctions()` y los cuatro
`notify_*` de logística sin sesión; los fan-outs y `get_owner_id()` heredan ese
contexto; los triggers corren durante semillas y migraciones como `postgres`. Si
el guardia lanzara con `uid` nulo, todos esos caminos se romperían en horario de
cron, sin nadie mirando.

**No significa que "sin usuario" sea seguro**: significa que la comprobación de
autenticación no es trabajo de este guardia. Cada función sigue haciendo la
suya — y ahí está el problema que se reporta abajo.

**Verificado por HTTP y por SQL — 30 comprobaciones, 30 en verde**:

- Un usuario **bloqueado** obtiene token igual (el JWT no sabe de `is_blocked`) y
  `change_vehicle_state`, `toggle_quote_favorite`, `share_lead`,
  `mark_all_notifications_read` y `rotate_lead_portal_password` le devuelven
  `42501` con `Tu cuenta está bloqueada.` → **HTTP 403**, no 400.
- Un usuario **activo** ejecuta las mismas RPC: `change_vehicle_state` cambia el
  estado de verdad (verificado en la fila), `get_analytics` devuelve el JSON,
  `toggle_quote_favorite` y `mark_all_notifications_read` responden normal.
- **Caminos sin usuario, probados explícitamente y no inferidos**:
  `process_ended_auctions()`, `notify_auctions_ending_soon()`,
  `notify_customs_tax_due()`, `notify_shipment_eta_due()`,
  `notify_stalled_logistics_vehicles()` y `notify_auction_ended()` corren sin
  excepción; `assert_not_blocked()` es transparente tanto con `uid` nulo como
  ejecutando como `postgres`; un `UPDATE` de un owner activo dispara sus triggers
  sin error; y un `INSERT` en `auth.users` sigue creando el perfil por
  `handle_new_user()` + `seed_pipeline_on_profile()`.

---

## ✅ `anon` ejecutaba las RPC `SECURITY DEFINER` sin autenticarse — CERRADO

> **Encontrado el 2026-08-03 mientras se preparaba `20260803170000`; cerrado el
> 2026-08-04 por
> [`20260803180000`](../../supabase/migrations/20260803180000_anon_execute_lockdown.sql).**
> Lo que sigue documenta el agujero tal como se midió, porque el mecanismo
> —`NULL not in (…)` es `NULL`, y un `IF` con condición `NULL` no entra en la
> rama— puede reaparecer en cualquier función nueva, y porque la Fase 5 tiene que
> conocerlo. La sección `anon_rpc` del baseline es ahora la red que lo detecta.

### El mecanismo

Dos hechos que por separado parecen inofensivos:

1. **`anon` tiene `EXECUTE` sobre las 76 funciones `SECURITY DEFINER` de
   `public`** (76 de 76, medido). Es el patrón por defecto de Supabase.
2. **`get_my_role()` devuelve `NULL` para `anon`**, y los gates de rol están
   escritos como `if v_role not in ('admin','owner') then raise exception 'Sin
permisos'; end if;`.

En SQL, **`NULL not in ('admin','owner')` no es `true`: es `NULL`**. Un `IF` con
condición `NULL` **no entra en la rama**. O sea que el `raise` no dispara y la
función sigue de largo — ejecutando como `postgres`, que tiene `rolbypassrls`.

Lo mismo pasa con los gates de identidad: `if p_user_id = auth.uid() then raise`
tampoco dispara, porque `auth.uid()` es `NULL`.

**21 funciones `SECURITY DEFINER` usan ese patrón `not in` / `<>` para el gate de
rol.** Y de las que lo usan, la mayoría **no tiene un `if auth.uid() is null then
raise` previo** que las salve.

### Lo medido

Sonda como `anon` (`SET LOCAL ROLE anon`, que es exactamente lo que hace
PostgREST), 19 RPC, en transacciones abortadas:

| Resultado                         | Cuántas | Cuáles                                                                                                                                                                                                                                                                                |
| --------------------------------- | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🔴 **ejecuta sin error**          |  **13** | `set_user_role`, `set_user_blocked`, `delete_quote`, `change_vehicle_state`, `share_lead`, `unshare_lead`, `unlink_vehicle_from_lead`, `reassign_advisor`, `rotate_lead_portal_password`, `update_quote_constants`, `get_analytics`, `get_lead_phones`, `mark_all_notifications_read` |
| 🟠 pasa el gate y falla más tarde |       2 | `set_quote_status` (falló por un valor de estado inválido), `link_vehicle_to_lead` (falló por `NOT NULL` en `linked_by`) — el control de rol **no** las frenó                                                                                                                         |
| ✅ deniega                        |       4 | `create_opportunity`, `toggle_quote_favorite`, `transfer_lead_ownership` (tienen `if auth.uid() is null`), `acquire_inactive_lead` (por datos)                                                                                                                                        |

**Confirmado por HTTP contra PostgREST real**, con la clave anon pública y sin
ninguna cabecera `Authorization`:

```
POST /rest/v1/rpc/get_analytics   apikey: <anon>   {}
→ 200 {"leads":{"new":6,"total":10,…},"advisors":[{"name":"Miguel Torrez",…}]}
```

`get_analytics()` es la función que empieza con
`if public.get_my_role() <> 'owner' then raise exception 'Acceso denegado'`. Para
`anon` esa comparación es `NULL`, así que **devuelve las analíticas completas del
negocio a cualquiera que tenga la clave anon** — que viaja en el bundle público
del frontend.

Por el mismo camino, `set_user_role(<uuid>, 'owner')` es una **escalada a owner
sin autenticarse**.

### Cómo se cerró

Con las dos cosas a la vez —el `GRANT` como contrato, el guardia como red—, que
era la recomendación al descubrirlo:

1. **`REVOKE EXECUTE`** a `PUBLIC` **y** a `anon` sobre todas las funciones de
   `public`, dejando una sola en la lista blanca: `get_registration_open()`
   (borrada el 2026-11-06 con el registro abierto: la lista blanca quedó vacía).
2. **`ALTER DEFAULT PRIVILEGES`** para que las funciones, tablas y secuencias
   nuevas no nazcan con el agujero.
3. **`assert_authenticated()`** —que exige llamante **y** perfil— antepuesto a
   `assert_not_blocked()` en las 28 funciones. Como `profiles.role` es
   `NOT NULL`, pasado ese guardia `get_my_role()` no puede ser `NULL`, y los
   gates `not in (…)` vuelven a ser sanos sin reescribirlos.

El detalle completo, con el diff y las verificaciones, está en la entrada
[`20260803180000`](#2026-08-04--20260803180000--cierre-del-execute-de-anon) del
historial.

> ⚠ `assert_not_blocked()` **no** tapaba esto: es transparente cuando
> `auth.uid()` es `NULL`, justamente para no romper `pg_cron`. Por eso hizo falta
> un guardia distinto, y por eso el orden es `assert_authenticated()` primero.

---

### 2026-08-04 · `20260803180000` — cierre del `EXECUTE` de `anon`

**239 líneas: 212 + 9 modificadas y 18 nuevas. Ninguna de un actor
autenticado.** Ese es el invariante que había que sostener y se sostuvo:
`owner`, `admin`, `advisor` y `advisor_blocked` no movieron ni una fila en
ninguna sección.

| Sección               |  Líneas | Antes → después                                                          | Por qué                                                                                                                                                             |
| --------------------- | ------: | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rls_sweep,anon,*`    | **212** | `select/update/delete: ok,0` y `insert: rls_deny` → **`no_grant,42501`** | 53 tablas × 4 operaciones. Son las 57 tablas de `public` con RLS menos las 4 que ya se habían revocado en `…150000` y `…160000`. El candado pasa de RLS al `GRANT`. |
| `has_permission,anon` |   **9** | 7 × `ok,null` + 2 × `ok,false` → **`error,null,42501`**                  | `anon` ya no puede ejecutar la fachada. Nótese que devolvía **`null`**, no `false`, en las 7 claves reales: el mismo problema de nulos que motivó esta migración.   |
| `anon_rpc,anon,*`     |  **18** | (sección nueva)                                                          | 17 × `no_grant,42501` + `get_registration_open` en `executed`, que es la lista blanca.                                                                              |

**Lo que NO se movió, y hay que mirar para descartar regresión:**

- `rls_sweep` de `owner`/`admin`/`advisor`/`advisor_blocked`: **0 líneas**. Se
  verificó antes de aplicar que `authenticated` tiene `GRANT` propios sobre las
  59 tablas y vistas de `public` y que **no es miembro de `anon`** (el único
  miembro de `anon` es `authenticator`, que hace `SET ROLE`).
- `rls_sweep,anon,storage.objects` y `storage.buckets`: sin cambios. El schema
  `storage` no se tocó (ver abajo).
- `state_transition`, `lead_phone`, `self_write`, `perspective`,
  `role_gate_drift`, `coverage`, `residue`, `meta`, `actors`: **0 líneas**.
- Los 3 asserts siguen en **PASS**.

#### La sonda nueva: sección `anon_rpc`

El baseline no medía la ejecución de RPC como `anon` — justamente el agujero que
esta migración cierra. Se agregó `anon_rpc` a `scripts/rbac-smoke.sql`: 18 RPC
invocadas como `anon` en subtransacciones abortadas.

**Se corrió primero contra la base vulnerable, para probar que discrimina.** El
resultado de esa corrida previa, que es la medición del agujero:

```
15 × executed   ← get_registration_open, get_analytics, set_user_role,
                  set_user_blocked, update_quote_constants, change_vehicle_state,
                  delete_quote, share_lead, unshare_lead, reassign_advisor,
                  rotate_lead_portal_password, unlink_vehicle_from_lead,
                  mark_all_notifications_read, get_lead_phones, get_my_role,
                  has_permission
 1 × other      ← link_vehicle_to_lead (pasó el gate; falló por NOT NULL)
 1 × denied     ← set_quote_status (por un valor de estado inválido, no por el rol)
```

Después de la migración: **17 × `no_grant` + 1 × `executed`**
(`get_registration_open`).

#### La lista blanca de `anon`

Se revisaron los **53 puntos con `.rpc(` en `src/`**. Exactamente **uno** corre
antes de que exista sesión:

| Función                 | Quién la llama                                                             | Por qué no puede revocarse                                                                                                                                                                                                                                         |
| ----------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_registration_open` | [`(auth)/auth/login/page.tsx`](<../../src/app/(auth)/auth/login/page.tsx>) | Server Component que lee la identidad con `getSessionUser()` (`auth.getClaims()`) y **redirige a /dashboard si hay usuario**: cuando llega a la RPC, por construcción no hay sesión. Alimenta el bloque "Registros nuevos cerrados". **Revocarla rompe el login.** |

Todos los demás viven en `queries/` (`'server-only'`) y `actions/`
(`'use server'`), bajo rutas que cuelgan de `(dashboard)/layout.tsx` o
`(editor)/layout.tsx`, que llaman a `requireProfile()`.

Lo que **no** necesita `EXECUTE` aunque lo parezca: `handle_new_user()` y
`block_signup_when_closed()` son triggers de `auth.users`, y quien inserta ahí es
GoTrue como `supabase_auth_admin`; además PostgreSQL comprueba el `EXECUTE` de
una función de trigger al `CREATE TRIGGER`, no en cada disparo. Y los flujos de
login/registro/OAuth van a GoTrue, no a PostgREST.

**Quedan 5 funciones ejecutables por `anon`**: `get_registration_open` y las 4
del módulo `unaccent` (`unaccent(text)`, `unaccent(regdictionary,text)`,
`unaccent_init`, `unaccent_lexize`). Estas cuatro son de la extensión, **su dueño
es `supabase_admin` y `postgres` no puede revocarles nada** (el `REVOKE` emite
`WARNING: no privileges could be revoked`). Son `text → text` y los dos
`internal` del diccionario de búsqueda: no leen ninguna tabla ni miran la
sesión.

#### El detalle que hacía que el `REVOKE` no hiciera nada

⚠ **Hay que revocar a `PUBLIC`, no solo a `anon`.**

PostgreSQL concede `EXECUTE` a **PUBLIC** por defecto en toda función nueva, y
`anon` es parte de PUBLIC. 88 de las 89 funciones de `public` tenían el término
`=X/postgres` en su ACL, que es ese grant. Un `REVOKE … FROM anon` quita el
término `anon=X/postgres` y deja el de PUBLIC intacto.

**Medido**: tras aplicar solo el `REVOKE … FROM anon`, las 89 funciones seguían
siendo ejecutables por `anon` (`has_function_privilege` daba `true` en todas).
La migración final revoca a los dos.

La única víctima colateral era `notify_duplicate_lead_attempt()`, cuya ACL
`{=X/postgres, postgres=X/postgres, service_role=X/postgres}` **no tenía término
para `authenticated`**: hoy la alcanzaba solo por PUBLIC. No la llama ningún
`.rpc()` del frontend —solo `create_lead()` por dentro, que corre como
`postgres`— pero se le concedió a `authenticated` explícitamente para no cambiar
de refilón lo que un autenticado podía hacer. (Que reciba `p_caller` por
parámetro, y por lo tanto sea **suplantable**, es un problema aparte, anotado
abajo.)

#### Las `ALTER DEFAULT PRIVILEGES`

Sin este tramo el arreglo tenía fecha de vencimiento: cada función nueva nacía
con el agujero y la Fase 5 lo reintroducía sola.

Las default privileges se guardan **por rol que crea**. Para `public` hay dos
entradas: una de `postgres` y otra de `supabase_admin`. **Las migraciones y las
semillas corren como `postgres`** —es el dueño de las 89 funciones y las 57
tablas—, así que la que gobierna lo que este proyecto crea es la de `postgres`, y
es la que se corrigió. La de `supabase_admin` gobierna objetos internos y
`postgres` no es miembro suyo.

⚠ **También acá hubo que revocar a PUBLIC.** Con el default acl de `postgres` en
`{postgres=X, authenticated=X, service_role=X}` —sin término de PUBLIC— una
función de sonda creada en `public` **igual nacía con `=X/postgres`**:
`ALTER DEFAULT PRIVILEGES` no reemplaza el default interno de PostgreSQL, hay que
revocarlo explícitamente para que quede registrado en negativo. Para `TABLES` y
`SEQUENCES` no hizo falta: el default interno no le concede nada a PUBLIC,
verificado creando una tabla de sonda.

#### El mecanismo elegido para el llamante nulo, y por qué

Se creó **`assert_authenticated()`**, antepuesto a `assert_not_blocked()` en las
mismas 28 funciones.

Las tres opciones y el criterio:

| Opción                                             | Por qué no alcanzaba sola                                                                                                                                                         |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) `if auth.uid() is null then raise` en cada una | Cierra el caso de `anon`, pero **no** el del autenticado sin fila en `profiles` —el huérfano de `20260803150000`—, que también hace `NULL` a `get_my_role()`.                     |
| (b) Reescribir los 26 gates con `coalesce`         | Ataca la causa raíz, pero son 26 reescrituras a mano de expresiones de autorización: es el tipo de cambio que introduce un bug mientras arregla otro, y no deja nada que grepear. |
| (c) Guardia compartido                             | **Elegida**, con una vuelta de tuerca que le da el alcance de (b).                                                                                                                |

La vuelta de tuerca: **`assert_authenticated()` exige que haya llamante Y que
tenga perfil**. Como `profiles.role` es `NOT NULL`, si la función pasó el guardia
entonces **`get_my_role()` no puede ser `NULL`**, y los gates `not in (…)` que le
siguen vuelven a ser sanos **sin tocarlos**. Se arregla la causa raíz sin
reescribir 26 expresiones, queda en un solo lugar, es auditable de un vistazo
(`select proname from pg_proc where prosrc like '%assert_authenticated%'`) y
sigue el precedente de `assert_not_blocked()`.

**Orden**: `assert_authenticated()` va primero. "No hay sesión" y "tu cuenta está
bloqueada" son respuestas distintas, y la segunda filtraría que el uid existe.

**El conjunto se derivó por separado, no se asumió.** Sobre las 88 funciones:
**26 tenían un gate de rol o identidad NULL-inseguro sin defensa previa** y 13 lo
tenían pero se salvaban por un `if auth.uid() is null` o un `select … into
v_caller from profiles … if not found`. De esas 26, **8 son predicados de RLS**
(ver abajo) y las **18 restantes son un subconjunto de las 28** que ya tenían
`assert_not_blocked()`. Las 10 que faltaban ya denegaban por su cuenta y reciben
el preámbulo uniforme para que el invariante no dependa del chequeo ad-hoc de
cada una.

**Exclusiones, verificadas una por una:**

- **Los 8 predicados de RLS** (`get_my_role`, `can_access_lead`,
  `can_access_contact_company`, `can_access_vehicle_logistics`,
  `is_event_creator`, `is_event_recipient`, `is_lead_owner`, `owns_pipeline`).
  Las políticas los evalúan **por fila**: si lanzaran, un `SELECT` devolvería
  error en vez de cero filas. Y `get_my_role()` lee `profiles`, que es lo que el
  guardia mismo lee → recursión. Para ellos el arreglo es el `REVOKE`.
  ⚠ Vale la pena registrar el mecanismo: `can_access_lead()` devuelve **`NULL`**
  para `anon` (`NULL in (…) or false` = `NULL`), y
  `if not can_access_lead(...) then raise` tampoco dispara — **por ahí entraba
  `rotate_lead_portal_password()`**.
- **Los 21 triggers** y **los 10 trabajos de `pg_cron` y fan-outs**
  (`process_ended_auctions`, los cuatro `notify_*` programados,
  `notify_auction_ended`, `notify_vehicle_state_change`,
  `notify_duplicate_lead_attempt`, `get_owner_id`, `seed_default_pipeline`). Son
  **exactamente los que `assert_not_blocked()` dejó transparentes a propósito**,
  y por el mismo motivo: lanzarían en horario de cron. Confirmado que las 5
  tareas de `cron.job` corren con `username = postgres`.
- **`get_lead_phone` / `get_lead_phones`**: corren dentro de `leads_safe`, donde
  un `raise` convierte el enmascarado por columna en un error de la consulta
  entera. Los cubre el `REVOKE`.
- **`check_lead_phone`, `create_lead`, `update_lead_phone`**: ya hacen
  `select … into v_caller_p from profiles … if not found then raise`, que es
  literalmente lo que hace el guardia.

**Verificado por HTTP y por SQL — 48 comprobaciones, 48 en verde**:

- **Los 13 ataques documentados**, con la clave anon y **sin cabecera
  `Authorization`**: los 13 devuelven `42501 permission denied for function …`.
  `get_analytics` responde **401**, no 200. Y se comprobó el efecto, no solo la
  respuesta: **el rol del advisor sigue en `advisor` y el owner sigue sin
  bloquear**. Los 2 que antes pasaban el gate y fallaban por datos
  (`set_quote_status`, `link_vehicle_to_lead`) también quedan en `42501`.
- **Login**: `anon` **sí** ejecuta `get_registration_open()`, y devuelve `true` o
  `false` según el valor real de `app_settings` (probado en los dos sentidos).
- **Alta de usuarios**: `POST /auth/v1/signup` sigue creando el perfil por
  `handle_new_user()`, `seed_pipeline_on_profile()` corre, y el usuario nuevo se
  loguea.
- **Caminos sin usuario**: `process_ended_auctions()` y los cuatro `notify_*` de
  cron corren sin excepción; los triggers de un `UPDATE` real también;
  `assert_not_blocked()` sigue siendo transparente sin usuario y
  `assert_authenticated()` **sí** deniega.
- **Un usuario de cada rol**: owner → `get_analytics` y `update_quote_constants`;
  admin → `has_permission` (`true` en una clave de fachada, `false` en la de
  control) y `set_user_role`; advisor → `get_lead_phones`,
  `toggle_quote_favorite`, `search_leads`, lectura de `leads_safe` (la vista que
  llama a `get_lead_phone` por dentro), lectura de `vehicles` (política que llama
  a `get_my_role`) y un `PATCH` sobre `leads` (que mantiene los índices trigram
  con `f_unaccent`).
- **El huérfano**: un token válido cuyo perfil se borró tiene `get_my_role()` =
  `NULL`, y `assert_authenticated()` lo frena con
  `No autenticado: el usuario no tiene perfil.` Es el caso que la opción (a) no
  cubría.

#### Qué queda abierto

- **`authenticate_lead()` está huérfana.** Ver la lectura abajo.
- ~~**`notify_duplicate_lead_attempt()` recibe `p_caller` por parámetro**, así que
  un autenticado puede hacer que la notificación de "intento de lead duplicado"
  parezca de otra persona. No se tocó: el alcance de esta sesión era `anon`.~~
  ✅ Cerrado por
  [`20260806240000`](../../supabase/migrations/20260806240000_notify_duplicate_lead_attempt_lockdown.sql),
  que le revoca el `EXECUTE` a `authenticated`. La falsificación se reprodujo
  antes de cerrarla y la sección `internal_rpc` la mide.
- **`profiles: owner editar` y `profiles: owner eliminar`.**
- **El schema `storage`.** `anon` conserva sus 27 `GRANT` y las dos políticas
  `TO public` que hay ahí (`avatars_select_public`, `catalog_select_public`) son
  **deliberadas**: sirven los dos buckets marcados `public = true`, de donde
  salen los avatares y las imágenes del catálogo. Tocarlo rompe imágenes
  visibles.
- **Las default privileges de `supabase_admin`** y las 4 funciones `unaccent`,
  que `postgres` no puede alterar.

---

### 2026-08-04 · `20260804190000` + `20260804200000` — Fases 1 y 2

**110 líneas de diff: 101 filas nuevas, 9 modificadas, 0 eliminadas. Ninguna es
un actor autenticado cambiando de resultado sobre un objeto preexistente.** Ese
es el invariante que había que sostener y se sostuvo.

> ⚠ **Una fase que crea cuatro tablas con RLS no puede dar un diff vacío**, y el
> encargo pedía "idéntico al baseline". El barrido enumera `pg_class` de forma
> dinámica, así que toda tabla con RLS nueva aporta 20 filas a `rls_sweep`
> (5 actores × 4 operaciones) más su fila de `residue` y su renglón de `meta`.
> Lo que sí es exigible —y es lo que se verificó fila por fila— es que **ninguna
> fila preexistente de `rls_sweep`, `storage_objects`, `state_transition`,
> `lead_phone`, `self_write`, `perspective`, `role_gate_drift`, `coverage`,
> `actors` ni `assert` cambie**. Cero en todas.

#### Las 101 filas nuevas

| Sección          |  Filas | Qué son                                                                                     |
| ---------------- | -----: | ------------------------------------------------------------------------------------------- |
| `rls_sweep`      | **80** | 4 tablas nuevas × 5 actores × 4 operaciones.                                                |
| `has_permission` | **15** | Las 3 claves `rbac.*` × 5 actores, que el barrido ahora mide.                               |
| `residue`        |  **4** | Conteo de las 4 tablas nuevas: 3 roles, 11 permisos, 19 pares de la matriz, 6 asignaciones. |
| `anon_rpc`       |  **2** | `my_permissions` y `can_access_vehicle_logistics`, las dos en `no_grant`.                   |

**Lo que dicen las 80 de `rls_sweep`**, y es el punto:

```
rls_sweep,owner|admin|advisor|advisor_blocked,public.<tabla>,select → ok,N     (rls=allow)
rls_sweep,owner|admin|advisor|advisor_blocked,public.<tabla>,insert → no_grant (42501)
rls_sweep,owner|admin|advisor|advisor_blocked,public.<tabla>,update → no_grant (42501)
rls_sweep,owner|admin|advisor|advisor_blocked,public.<tabla>,delete → no_grant (42501)
rls_sweep,anon,public.<tabla>,*                                     → no_grant (42501)
```

La escritura sale `no_grant`, no `rls_deny`: el candado está en el `GRANT` (a
`authenticated` solo se le concedió `SELECT`) **además** de en la ausencia de
política. RLS ni llega a evaluarse. Es más fuerte que lo que pedía el diseño.

#### Las 9 filas modificadas, una por una

| Fila                                        | Antes → después       | Por qué                                                                                                                                                         |
| ------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                      | 165 → **169**         | Las 4 políticas de `SELECT` de las tablas nuevas. Las 2 de las fugas se reemplazan, no se suman.                                                                |
| `meta,rls_tables_public`                    | 57 → **61**           | Las 4 tablas nuevas.                                                                                                                                            |
| `meta,rls_tables_swept`                     | 59 → **63**           | Ídem.                                                                                                                                                           |
| `residue,ALL_RLS_TABLES`                    | 270 → **309**         | +39 = 3 roles + 11 permisos + 19 pares + 6 asignaciones.                                                                                                        |
| `has_permission,owner,logistics.read.all`   | `false` → **`true`**  | 🔴 **El único cambio de valor de la fase.** Es la clave que reemplaza el atajo inline `get_my_role() in ('admin','owner')` de las dos fugas de §2.3. Ver abajo. |
| `has_permission,admin,logistics.read.all`   | `false` → **`true`**  | Ídem.                                                                                                                                                           |
| `has_permission,advisor,logistics.read.all` | `false` → `false`     | Solo cambia la etiqueta `note` (`control_key_expect_false` → `facade_key`): dejó de ser una clave de control porque ahora existe de verdad.                     |
| `has_permission,advisor_blocked,…`          | `false` → `false`     | Ídem, solo la etiqueta.                                                                                                                                         |
| `has_permission,anon,logistics.read.all`    | `error 42501` → igual | Ídem, solo la etiqueta. `anon` sigue sin poder ejecutar la fachada.                                                                                             |

**Por qué `logistics.read.all` pasando a `true` NO es que alguien gane acceso.**
Antes de la Fase 2 esa clave no existía en el `CASE`, así que la fachada
devolvía `false` — pero el acceso que hoy representa lo concedía igual el atajo
escrito a mano dentro de las políticas y de `can_access_vehicle_logistics()`:

```sql
(SELECT get_my_role()) = ANY (ARRAY['admin','owner'])   -- lo de antes
(SELECT has_permission('logistics.read.all'))            -- lo de ahora
```

Los dos son verdaderos exactamente para owner y admin. Lo que cambió es **dónde
está escrita la regla**, no quién pasa. Se confirma en las filas de `rls_sweep`
de `shipments` y `customs_declarations`, que no se movieron.

#### La apuesta de la fachada: pagó

`baseline-policies.sql` cambia en **2 políticas y 4 altas**:

- **modificadas**: `shipments: leer` y `customs_declarations: leer` — las dos
  fugas de §2.3, que ahora pasan por la fachada;
- **nuevas**: las 4 de `SELECT` de las tablas de RBAC.

**Las 24 políticas que llaman `has_permission('<literal>')` quedaron byte a
byte idénticas**, incluidas las 3 de `storage.objects`, que eran las más
molestas de reescribir. Se cambió el cuerpo de la función con un
`CREATE OR REPLACE` y ninguna de ellas se enteró. Es la verificación empírica
que la Fase 2 existía para hacer.

#### Reversión de la Fase 2 — una sola sentencia, lista para copiar

Restaura el `CASE` viejo (el original está en
[`20260801120003`](../../supabase/migrations/20260801120003_logistics_customs_declarations.sql)
líneas 82–95). Sin pérdida de datos, sin downtime, segundos:

```sql
CREATE OR REPLACE FUNCTION "public"."has_permission"("p_key" "text") RETURNS boolean
    LANGUAGE "sql" STABLE
    AS $$
  select case p_key
    when 'logistics.document.write'     then public.get_my_role() in ('admin','owner')
    when 'logistics.expense.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.shipment.write'     then public.get_my_role() in ('admin','owner')
    when 'logistics.customs.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.state_config.write' then public.get_my_role() = 'owner'
    when 'logistics.catalog.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.margin.read'        then public.get_my_role() in ('admin','owner')
    else false
  end;
$$;
```

⚠ **Esa sentencia sola revierte el swap, pero deja las tres fugas cerradas
apuntando a una clave que el `CASE` restaurado no conoce** —
`logistics.read.all` caería en el `else false` — y entonces **owner y admin
perderían la lectura de `shipments`, `customs_declarations` y la logística de
los vehículos que no tienen asignados**. Si se revierte, hay que revertir
también los tres puntos del §4 de
[`20260804200000`](../../supabase/migrations/20260804200000_rbac_facade_swap.sql):
las dos políticas y la primera línea de `can_access_vehicle_logistics()`, cuyo
texto anterior está en `baseline-policies.sql` y en
[`20260731090001`](../../supabase/migrations/20260731090001_logistics_permission_facade.sql).

**Reversión de la Fase 1**: `drop table` en orden inverso
(`user_roles`, `role_permissions`, `permissions`, `roles`) más los 5 triggers y
las 5 funciones `rbac_*`. Requiere haber revertido antes la Fase 2, que sí las
lee.

#### Escritura de las tablas de RBAC: solo por migración

> ✅ **Superado el 2026-08-06** por
> [`20260806220001`](../../supabase/migrations/20260806220001_rbac_grant_rpcs.sql):
> ya existen las seis RPC de §4.5 y el invariante de §9.1. Lo que sigue describe
> el estado en el que quedaron las Fases 1 y 2, y **la parte que NO cambió**: las
> cuatro tablas siguen sin política ni `GRANT` de escritura para nadie.

**Hasta que existan las RPC de otorgamiento de §4.5, la única forma de escribir
en `roles`, `permissions`, `role_permissions` y `user_roles` es una migración.**
No hay política de `INSERT`/`UPDATE`/`DELETE` para nadie y a `authenticated`
solo se le concedió `SELECT`. El invariante anti-bloqueo de §9.1 **no está
implementado**: llega con la UI, y hasta entonces no hace falta, porque nadie
puede quitarse permisos desde la aplicación.

#### El guardarraíl que el diseño no menciona

El sincronizador `user_roles → profiles.role` tiene que hacer
`key::public.user_role`. Un rol primario cuya `key` no esté en el enum —lo que
pasa en cuanto se cree el primer rol aditivo— reventaría el cast **dentro de un
trigger**, con `invalid input value for enum user_role` y sin decir la causa.

Se resolvió con un trigger `BEFORE INSERT OR UPDATE` sobre `user_roles`
(`rbac_user_roles_guard`) que impone **`is_primary` ⟺ `roles.is_system`**:

- **Un rol no-sistema no puede ser primario.** Es el guardarraíl pedido. El
  mensaje explica la causa real: _"profiles.role sigue siendo el enum
  public.user_role y solo los roles de sistema tienen una key que ese enum
  acepta. Asignalo como rol secundario"_.
- **Un rol de sistema no puede ser secundario.** La recíproca, que no estaba
  pedida y hace falta: si `admin` pudiera asignarse como rol secundario a un
  advisor, `profiles.role` diría `advisor` —y las ~90 políticas viejas que
  comparan el enum le creerían— mientras la fachada, que **une** los permisos de
  todos los roles, le daría los de admin. Dos fuentes de verdad discrepando
  sobre la misma persona es exactamente lo que la doble escritura existe para
  evitar.

**Por qué en un trigger y no en un CHECK ni en la RPC:**

| Dónde              | Por qué no                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CHECK` constraint | `is_system` vive en `roles` y un `CHECK` no admite subconsultas. La vía declarativa (denormalizar `is_system` + FK compuesta) agrega una columna redundante que hay que mantener. |
| En la RPC          | Todavía no existe (va con la UI) y sería esquivable: **el fallo ocurre dentro del trigger de sincronización**, así que el guardia tiene que estar en la misma vía de escritura.   |
| **Trigger BEFORE** | ✅ Cubre todas las vías, dispara antes del cast y puede explicar la causa. Mismo criterio que §9.1: validar en la base, no confiar en el llamante.                                |

Lo completa `rbac_roles_guard` sobre `roles`, que implementa las reglas de
`is_system` de §4.3 (no se borran, no se les cambia la `key`, `is_system` es
inmutable). Sin él, bastaba
`update roles set is_system = true where key = 'asesor_logistica'` para esquivar
el guardarraíl.

#### La doble escritura va en los DOS sentidos, y no toca `set_user_role()`

El plan pedía un trigger `user_roles → profiles.role` **y** modificar
`set_user_role()` para que escribiera también en `user_roles`. Se hizo en su
lugar un segundo trigger, `profiles → user_roles`. Es estrictamente mejor: cubre
de una sola vez `set_user_role()`, `handle_new_user()` (que inserta el perfil
con el `DEFAULT 'advisor'` y también necesita su fila), los `UPDATE` del seed y
cualquier `PATCH` directo por PostgREST amparado en `profiles: admin editar` o
`profiles: owner editar`. Modificar `set_user_role()` habría dejado esos cuatro
caminos afuera.

🔴 **El bug que esto destapó:** la versión ingenua del sincronizador _degrada_ el
rol primario anterior a secundario. Con permisos por unión, un admin al que se
le pasa a advisor **conservaría las 7 claves de la fachada** como rol
secundario, y `set_user_role(x,'advisor')` dejaría de quitar capacidades — un
cambio de comportamiento silencioso. El sincronizador **borra** el rol de
sistema anterior en vez de degradarlo; los roles aditivos (`is_system = false`)
sobreviven al cambio de rol base, que es justamente el punto de P1.

Se cierra con un **`CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED**
(`rbac_assert_role_coherence`) sobre `user_roles`y`profiles`, que verifica al
`COMMIT`que **todo perfil tiene exactamente un rol primario y su`key`coincide
con`profiles.role`**. Valida el resultado, no la operación, así que cubre
también los caminos que los triggers no ven (un `DELETE`directo de la fila
primaria, una migración futura, el`service_role`). `DEFERRABLE` es
imprescindible porque el sincronizador borra y recién después inserta, o sea
pasa por un estado intermedio sin primario.

**No es el invariante de §9.1**, que garantiza que quede alguien capaz de
administrar permisos y llega con la UI.

#### Rendimiento — medido, con una sorpresa

**`EXPLAIN (ANALYZE)` de un `UPDATE` sobre `vehicle_expenses` como `admin`:**

```
Update on vehicle_expenses (actual rows=0 loops=1)
  InitPlan 1
    ->  Result (actual rows=1 loops=1)
  InitPlan 2
    ->  Result (actual rows=1 loops=1)
  ->  Index Scan using idx_vehicle_expenses_vehicle_alive (actual rows=8 loops=1)
        Filter: ((InitPlan 2).col1 AND (deleted_at IS NULL) AND can_access_vehicle_logistics(vehicle_id))
```

`has_permission` aparece como **`InitPlan`** (uno para el `USING`, otro para el
`WITH CHECK`), cada uno con `actual rows=1 loops=1` sobre 8 filas escaneadas:
**una evaluación por sentencia, no una por fila**. La disciplina del
`(SELECT …)` en las 24 políticas se sostiene después del swap. ✓

🟠 **Lo que sí se degradó, y no estaba previsto:**
`can_access_vehicle_logistics()` se evalúa **por fila** (depende de
`vehicle_id`), y su primera línea pasó de `get_my_role()` —un index scan por PK
sobre `profiles`— a `has_permission()`, que son dos capas de función
`SECURITY DEFINER` más un join. Medido con 4000 filas de sonda en
`vehicle_expenses`:

| Cuerpo de `can_access_vehicle_logistics()` | `select count(*)` sobre 4000 filas |
| ------------------------------------------ | ---------------------------------: |
| `get_my_role()` (antes)                    |                       342 – 394 ms |
| `has_permission()` (ahora)                 |                      816 – 1235 ms |

Es **~3× por fila**. En los tamaños reales no importa —`vehicle_expenses` tiene
**0 filas** en la semilla y P8 midió decenas de filas en todo el módulo— pero es
una regresión de forma que conviene tener anotada. **El arreglo, si algún día
importa**: subir el término constante a las 4 políticas de lectura que la invocan
(`vehicle_documents|vehicle_expenses|shipment_vehicles|customs_declaration_vehicles: leer`),
como `USING ((SELECT has_permission('logistics.read.all')) OR can_access_vehicle_logistics(vehicle_id))`.
Ahí sí se promueve a `InitPlan`. No se hizo ahora porque son 4 políticas fuera
del alcance declarado de esta sesión.

> ✅ **Hecho el 2026-08-06** por
> [`20260806250000`](../../supabase/migrations/20260806250000_logistics_read_hoist_constant_term.sql):
> admin **946.7 → 1.4 ms** y owner **961.4 → 1.1 ms** sobre las mismas 4000 filas
> de sonda, con las filas visibles idénticas. El advisor queda igual
> (1574 → 1471 ms), que es lo esperado: para él ese término es `false` y no hay
> nada que hoistear.
>
> ⚠ **Y una corrección a lo de arriba**: el término **no** se saca del cuerpo de
> la función, solo se sube a las políticas. El frontend invoca
> `can_access_vehicle_logistics()` **directo como RPC** en dos queries de
> `vehiculos/`, y sin el término en el cuerpo esa RPC le diría "sin acceso" a un
> owner o admin al que RLS sí le deja leer. Ver la entrada del historial.

🔴 **§5.2 afirma algo que no se cumple.** El diseño dice que apilar
`has_permission()` sobre `my_permissions()` hace que _"preguntar 7 claves cueste
lo mismo que preguntar una"_, porque `my_permissions()` se promovería a
`InitPlan` y se reusaría. **Medido con un contador de sesión: 3 claves en una
misma sentencia → 3 llamadas a `my_permissions()`.** El motivo es que
**PostgreSQL nunca hace inlining de una función `SECURITY DEFINER`**, y §3.2
obliga a que las dos lo sean. Sin inlining no hay expresión compartida que
hoistear.

Se dejó la implementación **como la especifica §5.2** —una sola definición de
"qué permisos tengo", que es lo que hace legible el modelo— y se anota acá que
la justificación de rendimiento del documento es incorrecta. Un
`has_permission()` con un `exists` directo contra las tablas mide ~15% mejor y
no depende de una propiedad falsa; es un cambio de una línea si alguna vez pesa.
**Lo que §5.2 sí compra, y es lo importante, llega en la Fase 3**: una sola RPC
por request desde el frontend en lugar de las 7 de `getLogisticsPermissions()`.

#### Diferencias entre el diseño y lo que hubo que hacer

| #   | El diseño dice                                                                          | Lo que pasó al ejecutarlo                                                                                                                                                                                                                                                                       |
| --- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `unique (user_id) where is_primary` como constraint de tabla (§4.1)                     | **No es sintaxis válida**: un `UNIQUE` de tabla no admite `WHERE`. Va como índice único parcial, que es lo que el comentario del propio documento describe bien.                                                                                                                                |
| 2   | `roles` tiene `created_by` / `updated_by` (§4.1)                                        | **Sin FK a `profiles`, a propósito.** `seed/01_base.sql` hace `TRUNCATE … profiles CASCADE`, que arrastra transitivamente toda tabla con FK hacia ella. Con la FK, cada `supabase db reset` **borraba el catálogo entero de roles y permisos en silencio**. Ídem `role_permissions.granted_by`. |
| 3   | `can_access_vehicle_logistics()` gobierna "8 políticas de lectura más el bucket" (§3.1) | Son **6 políticas**, y el bucket **no**: `vehicle_files_select_auth` es `bucket_id = 'vehicle-files'` a secas, sin llamarla.                                                                                                                                                                    |
| 4   | Modificar `set_user_role()` para la doble escritura (§7 Fase 1)                         | No hizo falta: un trigger sobre `profiles` cubre ese camino y otros cuatro. Ver arriba.                                                                                                                                                                                                         |
| 5   | §5.2: preguntar 7 claves cuesta lo mismo que una                                        | **Falso con `SECURITY DEFINER`**, que impide el inlining. Medido: 3 claves → 3 llamadas.                                                                                                                                                                                                        |
| 6   | `roles.color` "reemplaza `roleBg`" (§4.1)                                               | La columna existe con la convención del proyecto (`text`, hex `#rrggbb`), pero los 3 roles de sistema se sembraron con **`NULL`**: hoy `RoleBadge` los resuelve con tokens CSS que tienen variante clara y oscura, y un hex plano perdería esa doble variante. Lo decide la Fase 3.             |

#### Qué queda abierto

- ~~**Las RPC de §4.5 y el invariante de §9.1**: van con la UI.~~ ✅ Cerrado por
  [`20260806220001`](../../supabase/migrations/20260806220001_rbac_grant_rpcs.sql).
- **`src/types/database.ts`**: `pnpm gen:types` ya incluye las 4 tablas y
  `my_permissions()`. **No se agregaron alias de conveniencia** porque ningún
  `.ts` las consume todavía; los agrega la Fase 3, que es la que decide los
  nombres (ojo: `UserRole` ya está tomado por el alias del enum).
- ~~**El barrido sobre las `SECURITY DEFINER` preexistentes sin `SET
search_path`** (§3.2) sigue pendiente.~~ ✅ Cerrado por
  [`20260806260000`](../../supabase/migrations/20260806260000_secdef_search_path.sql):
  **64 funciones, 0 excluidas**; las 98 de `public` quedan en
  `search_path = public`. El riesgo estaba acotado —`authenticated` y `anon` no
  tienen `CREATE` en ninguno de los 13 esquemas— y el smoke salió sin mover una
  línea.

---

### 2026-08-05 · `20260805210000` — Fase 3: el frontend converge a una sola puerta

**3 líneas de diff: 3 filas nuevas, 0 modificadas, 0 eliminadas.**
`baseline-policies.sql` **byte a byte idéntico** — la migración no toca ninguna
política, ninguna tabla y ningún dato: solo crea dos funciones de lectura.

> **Las 42 filas de la sección `perspective` salieron idénticas.** Es el assert
> que existía precisamente para esta fase, y es el resultado que la vuelve
> aceptable: cada combinación (rol real × perspectiva) devuelve exactamente los
> mismos 7 booleanos que antes.

| Fila                                                     | Qué es                                                                                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anon_rpc,anon,my_effective_permissions` → `no_grant`    | Sonda nueva. Mismo motivo que las de la Fase 2: el `REVOKE` hay que hacerlo a `anon` **y** a `PUBLIC`, y sin sonda nadie notaría el día que una función nazca sin él.            |
| `anon_rpc,anon,my_role_context` → `no_grant`             | Ídem.                                                                                                                                                                            |
| `assert,perspective_matrix_rpc_matches_role_gate` → PASS | Assert nuevo (`0` de `42`). Recalcula la matriz por la vía nueva y la compara, combinación por combinación, contra la fórmula vieja `has_permission(rol real) AND ROLE_GATE[k]`. |

**Lo que deliberadamente NO cambió, y hay que mirar para descartar regresión:**

- Las **42 filas de `perspective`**: cero movidas.
- `has_permission` (60 filas), `role_gate_drift` (21), `rls_sweep` (1260),
  `storage_objects`, `state_transition`, `lead_phone`, `self_write`,
  `coverage`, `residue`, `actors`: **cero filas movidas**.
- `meta` no se mueve: las funciones no se cuentan ahí.
- Los 3 asserts previos siguen en **PASS**.

#### Qué se construyó

Dos funciones, las dos de solo lectura, `SECURITY DEFINER SET search_path = public`,
sin `EXECUTE` para `anon` ni para `PUBLIC`:

| Función                                                    | Para qué                                                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `my_effective_permissions(p_perspective_role text = null)` | El arreglo de permisos efectivos, **ya intersectado con la perspectiva**. La única puerta del frontend.               |
| `my_role_context()`                                        | Una fila por rol del catálogo con `is_assigned` / `is_primary` / `is_selectable`. Insignia + selector de perspectiva. |

**Por qué la perspectiva entra por parámetro.** Porque no hay de dónde leerla
en la base: vive en una cookie HTTP que lee el servidor de Next.js. No está en
el JWT (llevarla ahí obliga a reemitir el token en cada cambio de perspectiva,
§6.4) ni en ningún GUC (`pgrst.db_pre_request` se evaluó y se descartó: el
header lo controla igual el cliente, así que habría que intersectar
server-side de todos modos). **Que el parámetro lo controle el cliente es
seguro justo porque la función intersecta**, nunca sustituye: el argumento no
puede sumar nada que el llamante no tuviera ya.

**El invariante, medido y no argumentado.** Por HTTP contra PostgREST, con JWT
firmado y sin `service_role`:

| Llamante   | `p_perspective_role` | Permisos devueltos |
| ---------- | -------------------- | -----------------: |
| advisor    | `owner`              |              **0** |
| advisor    | `admin`              |              **0** |
| advisor    | `no_existe`          |              **0** |
| advisor    | `{}`                 |              **0** |
| owner      | `null` (sin simular) |                 11 |
| owner      | `admin`              |                  8 |
| owner      | `advisor`            |                  0 |
| sin sesión | `owner`              |              **0** |

Ninguna vía amplía. El peor caso de una cookie manipulada es auto-restringirse.

#### El costo: 7 llamadas → 1

Medido con un contador de sesión sobre `my_permissions()`, el mismo
instrumento con el que la Fase 2 desmintió §5.2:

| Camino                                                               | Llamadas a `my_permissions()` |
| -------------------------------------------------------------------- | ----------------------------: |
| **Antes** — 7 × `has_permission()`                                   |                         **7** |
| Las 7 claves en **una sola sentencia** (§5.2 dice que cuesta como 1) |                         **7** |
| **Después** — 1 × `my_effective_permissions()`                       |                         **1** |
| 1 × `my_role_context()` (3 roles evaluados)                          |                         **1** |

La segunda fila es §5.2 vuelta a medir, y vuelve a salir mal: `SECURITY
DEFINER` impide el inlining, así que no hay expresión compartida que hoistear.
**La corrección práctica es esta fase**: no se preguntan 7 claves, se pide el
arreglo entero una vez.

En round-trips de red por carga de página (lo que se mide en milisegundos):

|                                             |                                              Antes |                            Después |
| ------------------------------------------- | -------------------------------------------------: | ---------------------------------: |
| Página que consume permisos de logística    |           7 RPC (`has_permission` ×7, en paralelo) | **1** (`my_effective_permissions`) |
| Layout (insignia + selector de perspectiva) | 0 — `ALLOWED` y las etiquetas estaban hardcodeadas |          **1** (`my_role_context`) |
| **Total por request**                       |                                              **7** |                              **2** |

Las dos están envueltas en `React.cache()`, así que el número no crece con la
cantidad de Server Components que pregunten. El layout pasa de 0 a 1 porque
ahora las perspectivas y los nombres de rol salen de la BD en vez de estar
escritos en TypeScript — es el costo de que el sistema sea dinámico, y es la
razón por la que `my_role_context()` devuelve las dos cosas juntas en vez de
dos RPC.

#### Qué se borró del frontend

- **`ROLE_GATE`** (`logistics-permissions.ts`): la copia en TypeScript del
  `CASE` de SQL. Era la segunda fuente de verdad que esta fase existía para
  eliminar. `getLogisticsPermissions()` pasó a ser una **proyección** del
  conjunto que devuelve `getEffectivePermissions()`: no decide nada.
- **`ALLOWED`** (`perspective-shared.ts`): el retículo hardcodeado
  `advisor ⊂ admin ⊂ owner`. Lo reemplaza `is_selectable`, o sea la regla de
  dominancia de §4.5 calculada en SQL. **Verificado por HTTP que da el mismo
  conjunto para cada rol**: advisor → `{advisor}`, admin →
  `{advisor, admin}`, owner → `{advisor, admin, owner}`.
- **Los 4 mapas `Record<UserRole, …>` exhaustivos** (`roleStyle`, `roleBg`,
  `roleLabel`, `PERSPECTIVE_LABEL`) pasaron a lookup con fallback
  (`Record<string, …>` + caída al `roles.name` de la BD). Era el punto de
  ruptura de compilación de la Fase 9, y ya no lo es.
- No queda **ninguna** llamada a `has_permission()` en `src/`, y una regla de
  ESLint (`no-restricted-syntax`) la vuelve un error fuera de
  `features/auth/lib/permissions.ts`.

#### La decisión sobre los dos puntos ciegos: siguen ciegos

`canDrag` (tablero de operaciones) y el alcance de embarques se resuelven
contra el **rol real**, no la perspectiva. Se evaluó incorporarlos y **se
decidió no hacerlo**, por tres razones que se sostienen por separado:

1. **El cambio de estado no es un permiso binario.** Lo gobierna
   `allowed_roles` en `vehicle_state_transitions` (más el "owner/admin siempre
   pueden" hardcodeado dentro de `change_vehicle_state()`). §7 Fase 3 del
   diseño proponía crear la clave `logistics.state.transition` ahora;
   **no se creó**, porque su punto de enforcement recién existe en la Fase 6 —
   sería una clave que la UI consulta y que la función que decide de verdad
   ignora. Es exactamente el "toggle que parece proteger algo y no protege
   nada" que §4.6 prohíbe.
2. **Habría roto la restricción de la fase.** Un owner en perspectiva "asesor"
   hoy puede arrastrar; con la clave dejaría de poder. Es alguien perdiendo un
   control que tenía, y el mandato es que el comportamiento observable no
   cambia.
3. **La simulación quedaría incoherente, no más fiel.** El tablero muestra
   filas según el rol real (`can_access_vehicle_logistics()` es
   perspective-blind por diseño, y no puede dejar de serlo: es acceso por
   fila, que la fachada no cubre). Un owner en perspectiva "asesor" vería
   **todos** los vehículos y no podría mover **ninguno**: un estado que ningún
   usuario real experimenta. Peor simulación que la actual.

Lo mismo, y con más fuerza, para el **alcance de embarques**: la lista sale de
la RLS de `shipments`. Recortarla por perspectiva exigiría reimplementar
`can_access_vehicle_logistics()` en TypeScript — una segunda fuente de verdad
para el acceso por fila, que es justo lo que esta fase vino a eliminar.

**Dónde se cierra de verdad**: `canDrag` en la Fase 6, junto con
`change_vehicle_state()` y la clave `logistics.state.transition.any`, que ahí
sí reemplaza al hardcode en vez de duplicarlo. El alcance por fila no se
cierra nunca por esta vía: §6.4 ya decidió que la perspectiva no se lleva a
RLS.

#### Lo que la Fase 3 NO hizo, y por qué

- **Los ~20 call sites que comparan el rol** (`role === 'admin' || 'owner'` en
  leads, oportunidades, cotizaciones, usuarios, configuración, dashboards y
  `visibleNav`) **siguen ahí**. No es olvido: no existe la clave de permiso
  que los reemplace, y crearla es literalmente el contenido de las Fases 4–7,
  hoy diferidas. Inventar claves sin política que las consulte es el error de
  §4.6.
- **Consecuencia**: el clampeo de la cookie en `getPerspective()` **no** bajó a
  cortesía de UX como anticipaba §6.3. Para los permisos sí lo es —la
  intersección en SQL lo hace redundante—, pero sigue siendo load-bearing para
  esos ~20 sitios: sin clampeo, una cookie escrita a mano les mostraría
  controles de admin a un asesor. Se conserva y está documentado en el archivo.
- **La regla de ESLint sobre `profile.role`** que pedía §6.4 no se agregó por
  lo mismo: hoy sería una lista blanca de 20 archivos, que no enseña nada. En
  su lugar se agregó la que sí tiene sentido ahora: prohibir llamar
  `has_permission` / `my_permissions` / `my_effective_permissions` fuera de la
  puerta única.

#### Diferencias entre el diseño y lo que hubo que hacer

| #   | El diseño dice                                                                      | Lo que pasó al ejecutarlo                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | §7 Fase 3.5: agregar `logistics.state.transition` y pasar `canDrag` por la fachada  | **No se hizo.** Su punto de enforcement está en la Fase 6; crearla ahora es una clave que la UI consulta y `change_vehicle_state()` ignora. Además le quitaría el arrastre a un owner en perspectiva baja: cambio de comportamiento. Ver arriba.   |
| 2   | §7 Fase 3.4: los mapas exhaustivos "leen `roles.name`/`roles.color` de la BD"       | Leen la BD **con caída a un lookup estático**. `roles.name` para `admin` es "Admin" y `roleLabel` decía "Administrador": usar la BD a secas habría cambiado texto visible. El lookup preserva lo que se ve y cubre los roles nuevos.               |
| 3   | §7 Fase 3.6: regla ESLint `no-restricted-syntax` sobre `profile.role`               | Se acotó a las RPC de permisos. Sobre `profile.role` hoy sería una lista blanca de 20 archivos: se agrega cuando las Fases 4–7 los vacíen.                                                                                                         |
| 4   | §6.3: el clampeo de `ALLOWED` pasa a ser "cortesía de UX"                           | Solo para los permisos. Sigue siendo la única barrera de los ~20 sitios que comparan el rol de la perspectiva.                                                                                                                                     |
| 5   | §5.2 (otra vez): preguntar N claves cuesta como preguntar una                       | Re-medido: 7 claves en una sola sentencia siguen siendo 7 llamadas a `my_permissions()`. La fase se diseñó alrededor de eso.                                                                                                                       |
| 6   | Diferencia #6 de la Fase 2: cómo colorear un rol con `color` sin romper los 2 temas | **Resuelto**: los 3 roles de sistema conservan sus tokens CSS (que ya tienen variante clara y oscura); un rol aditivo con hex usa la fórmula de `TagPill` —fondo `#rrggbb20`, texto y borde plenos—, que es la respuesta que el proyecto ya tenía. |
| 7   | §8.2 ④: el switcher recibe `allowed: {key,name}[]`                                  | Tal cual, y además la etiqueta ya no viaja como prop `labels`: la resuelve `perspectiveLabel()` desde la opción.                                                                                                                                   |

#### La sección `role_gate_drift` quedó con el nombre viejo

Medía la deriva entre `ROLE_GATE` (TypeScript) y el `CASE` de SQL. Con
`ROLE_GATE` borrado ya no hay dos fuentes que puedan desincronizarse. **Las 21
filas se conservan igual, con el mismo nombre de sección**, porque lo que
miden sigue importando: el literal transcrito en el script es el mapeo
rol→clave **original**, anterior a todo el RBAC, y compararlo contra la
fachada viva es lo que detecta que alguien tocó `role_permissions` y movió
quién puede qué. Renombrar la sección movería 21 filas del baseline sin que
cambie ningún permiso: peor señal que un nombre viejo.

### 2026-08-06 · `20260806220000` + `20260806220001` — RPC de otorgamiento (§4.5) e invariante anti-bloqueo (§9.1)

**10 líneas de diff: 10 filas nuevas, 0 modificadas, 0 eliminadas.**
`baseline-policies.sql` **byte a byte idéntico** — la sesión no crea, borra ni
modifica una sola política RLS.

| Filas | Sección    | Qué son                                                                                                                                                                                                                                                      |
| ----: | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **8** | `anon_rpc` | Las 8 funciones ejecutables nuevas, las 8 en `no_grant` (42501). Es LA puerta de escritura del sistema de permisos: si alguna naciera con el `EXECUTE` de PUBLIC, cualquiera con la clave anon del bundle crearía roles y se los asignaría sin autenticarse. |
| **2** | `assert`   | `rbac_permission_admin_exists` (PASS, 1 de 6) y `rbac_owner_role_keeps_rbac_keys` (PASS, 0 de 3).                                                                                                                                                            |

**Lo que deliberadamente NO se movió, y hay que mirar para descartar regresión:**
`rls_sweep` (1260), `has_permission` (60), `perspective` (42), `state_transition`,
`lead_phone`, `self_write`, `storage_objects`, `role_gate_drift`, `coverage`,
`residue`, `actors` y `meta`: **cero filas**. Los 4 asserts previos siguen en
**PASS**. `meta` no se mueve porque no hay tablas ni políticas nuevas.

> **El cambio del instrumento se verificó inerte ANTES de aplicar la migración**,
> como en `20260803170000`: con las 10 sondas nuevas ya en
> `scripts/rbac-smoke.sql` y sin la migración, el `--check` dio exactamente
> 10 líneas **añadidas** y cero preexistentes movidas (las 8 de `anon_rpc`
> salían `other,42883` — la función no existía todavía). Sin esa comprobación
> el diff no sería atribuible.

#### Por qué son DOS archivos de migración

`ALTER TYPE … ADD VALUE` puede ejecutarse dentro de una transacción desde
PostgreSQL 12, pero **el valor nuevo no puede USARSE en la misma transacción**
(`55P04 unsafe use of new value`). La CLI de Supabase aplica cada archivo dentro
de una transacción, y `20260806220001` se autoverifica ejecutando las RPC —que
escriben en `audit_logs` con las acciones nuevas—, así que los seis valores del
enum tienen que estar comprometidos antes. De ahí el archivo aparte.

Se agregaron los cinco que pide §9.2.4 (`role_created`, `role_deleted`,
`role_permissions_changed`, `user_role_granted`, `user_role_revoked`) **más
`role_updated`**, que el diseño no contempla porque no separa "renombrar un rol"
de "cambiarle los permisos". La implementación sí los separa —son dos RPC con
dos gates distintos— y sin la acción propia la auditoría no distinguiría un
renombre de un cambio de capacidades.

#### Las seis RPC, y qué las frena

Todas son `SECURITY DEFINER SET search_path = public`, todas empiezan con
`assert_authenticated()` + `assert_not_blocked()` + el gate de clave, y todas
terminan escribiendo en `audit_logs`. Ninguna tiene `EXECUTE` para `anon` ni
para `PUBLIC`, y el ACL efectivo **se verifica consultándolo** dentro de la
propia migración con `has_function_privilege()` — la lección de
`20260803180000`, donde revocar solo a `anon` no cerraba el término de PUBLIC.

| RPC                         | Gate                   | Dominancia                | Otras reglas                                                    |
| --------------------------- | ---------------------- | ------------------------- | --------------------------------------------------------------- |
| `rbac_create_role`          | `rbac.role.write`      | sobre las claves pedidas  | `is_system` no es parámetro: siempre `false`                    |
| `rbac_update_role`          | `rbac.role.write`      | sobre las claves actuales | `key` e `is_system` no son parámetros                           |
| `rbac_delete_role`          | `rbac.role.write`      | sobre las claves actuales | `not is_system`; sin usuarios asignados                         |
| `rbac_set_role_permissions` | `rbac.role.write`      | **antes y después**       | refuerzo de §9.1 sobre el rol `owner`                           |
| `rbac_grant_role`           | `rbac.user_role.write` | sobre las claves del rol  | rol de sistema ⇒ escribe `profiles.role`; no autoasignación     |
| `rbac_revoke_role`          | `rbac.user_role.write` | sobre las claves del rol  | un rol de sistema no se revoca: se reemplaza; §9.2.1 en el self |

Se agregan además dos helpers de lectura que la UI va a necesitar
(`rbac_role_is_dominated_by_me`, `rbac_permission_admin_count`) y **seis helpers
internos sin `EXECUTE` para nadie** — los invocan las RPC, que corren como
`postgres`. La verificación de ACL cubre las catorce.

**Nombres**: el diseño los llama `grant_role()` / `revoke_role()` /
`set_role_permissions()`. Se les puso el prefijo `rbac_` para que toda la puerta
de escritura sea un solo `\df public.rbac_*` y para no colisionar con el
vocabulario de `GRANT` / `CREATE ROLE` de PostgreSQL.

#### La dominancia, en las cinco operaciones de §4.5 — y en una sexta

Las cinco que el documento enumera, con el motivo por el que cada una la
necesita:

| #   | Operación                                 | Sin dominancia, qué pasa                                                                                                                                                                         |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Asignar** un rol                        | Escalada directa: le doy a alguien —o a mí— un rol con permisos que no tengo.                                                                                                                    |
| 2   | **Revocar** un rol                        | Un admin le quita el rol `owner` al dueño. No escala; destruye.                                                                                                                                  |
| 3   | **Crear** un rol                          | Creo un rol con `analytics.read`, se lo doy a un cómplice. Es (1) en dos pasos.                                                                                                                  |
| 4   | **Editar los permisos** (antes Y después) | Sin "antes": un admin **vacía** el rol `owner` — denegación de servicio, igual de fatal. Sin "después": agrego una clave que no tengo a un rol vacío que yo creé (y que sí domino) y lo reparto. |
| 5   | **Borrar** un rol                         | Borro el rol que le da capacidades a otro. Mismo daño que (2), permanente.                                                                                                                       |

Y una sexta que §4.5 no lista, **`rbac_update_role` (metadatos)**, porque el
documento no separa editar nombre de editar permisos. Se le aplicó igual. No
protege de una escalada —renombrar no mueve ninguna capacidad— pero impide que
quien no domina el rol `owner` lo renombre a "Asesor" o lo reordene, que
desfigura justamente la pantalla con la que se auditan los permisos. Y no cuesta
nada: no existe un caso legítimo en el que alguien deba renombrar un rol que no
puede administrar.

**Reproduce el candado actual, verificado**: con el seed vigente,
`permisos(owner) ⊄ permisos(admin)`, así que un admin no domina el rol `owner` y
no puede ni asignarlo, ni quitarlo, ni editarlo — que es exactamente la regla
hardcodeada de `set_user_role()`, generalizada (§4.5). ✓

#### 🔴 La perspectiva NO participa de la comparación

La dominancia se compara contra `my_permissions()` —permisos **reales**—, nunca
contra `my_effective_permissions(perspectiva)`. **Ninguna de las seis RPC recibe
un parámetro de perspectiva**, y esa es la forma de garantizarlo: no hay nada
que ignorar. Cuatro razones, cada una suficiente:

1. **La perspectiva es simulación de UI, no un límite de seguridad** (§6.4). RLS
   evalúa siempre el rol real, y `set_user_role()`, `set_user_blocked()` y las
   ~90 políticas viejas también. Una RPC sensible a la perspectiva sería la
   **única excepción** del sistema de autorización, y una excepción ahí es un
   bug esperando a que alguien la encuentre.
2. **No sirve para eludir** —la intersección de §6.3 solo restringe, así que una
   cookie manipulada solo puede achicar el conjunto y volver la dominancia más
   difícil— **pero tampoco para endurecer**: quien quiera saltarse el
   endurecimiento solo tiene que borrar la cookie. Una regla que el atacante
   desactiva a voluntad no es una regla.
3. **Sí sirve para confundir**: un owner con la perspectiva "asesor" activa
   dejaría de poder administrar roles sin ninguna señal de por qué. Y el arreglo
   natural que eso induce —"limpiemos la perspectiva antes de la operación
   privilegiada"— es justamente el camino de código que no se quiere: uno donde
   un valor que controla el cliente decide qué enforcea el servidor.
4. **Mecánicamente solo puede llegar por parámetro** (vive en una cookie, no en
   el JWT ni en un GUC, §6.2/§6.4). La forma más simple de garantizar que no
   participa no es ignorarla: es no recibirla.

**Consecuencia para la UI, que hay que conocer al construirla**: un owner en
perspectiva "asesor" no verá la pantalla de RBAC —se dibuja con
`getEffectivePermissions()`— pero si llamara la RPC igual, funcionaría. Es
exactamente lo que hoy pasa con `set_user_role()` y con toda la aplicación.

#### 🔴 El invariante anti-bloqueo dice "ninguna transacción quita al último administrador", no "siempre tiene que haber uno"

**La diferencia la encontró el primer `supabase db reset` de la sesión, y no es
un matiz.** §9.1 lo escribe como invariante absoluto ("existe al menos un
`profiles` con…"). Escrito así es **insatisfacible en el arranque**: las
migraciones corren **antes** del seed, así que la migración se aplica sobre una
base con **cero perfiles** y su verificación en línea abortó el reset. Y hay algo
peor que el arranque: si un sistema alguna vez quedara sin administrador —un
`service_role`, una restauración parcial, una migración con el trigger
deshabilitado—, un invariante absoluto **bloquearía la reparación**, que es lo
contrario de lo que §9.4 necesita.

Se implementó entonces como **transición**:

- `rbac_capture_permission_admin_state()` — trigger **BEFORE de sentencia** sobre
  las cuatro tablas — anota una sola vez por transacción, en el GUC transaccional
  `rbac.admin_before`, si había administrador **antes** de la primera escritura.
- `rbac_guard_permission_admin_exists()` — **`CONSTRAINT TRIGGER … DEFERRABLE
INITIALLY DEFERRED`** sobre `roles`, `role_permissions`, `user_roles` y
  `profiles` — exige el resultado ≥ 1 **solo si la respuesta fue que sí**.

Un sistema ya roto se puede arreglar; uno sano no se puede romper — que es lo que
§9.1 quiere decir. Consecuencia declarada: **la transacción del seed queda
exenta** (empieza truncando `profiles`, así que su "antes" es 0). Es correcto —el
seed es código del repositorio, no una operación de usuario— y de todos modos
termina creando al owner con las tres claves.

#### La condición del invariante: `not is_blocked`, y `is_active` NO

§9.1 pide `is_active = true AND is_blocked = false`. **Se usa solo
`not is_blocked`**, por tres razones que se sostienen por separado:

1. **`is_active` no mide lo que hay que medir.** La garantía buscada es "queda
   alguien que **puede** administrar permisos". `is_active = false` no impide
   nada: no lo mira `requireProfile()`, no lo mira `assert_authenticated()`, no
   lo mira ninguna de las seis RPC. Una persona con `is_active = false` entra a
   la aplicación y administra permisos igual. Incluirla haría que el invariante
   **subestime** el conjunto de administradores y **aborte transacciones
   legítimas** diciendo que el sistema quedaría sin administrador cuando sí lo
   tiene. `is_blocked` sí impide: `assert_not_blocked()` frena las seis RPC.
2. **Es —todavía— auto-escribible por el owner.** P10 midió que hasta
   `20260803140000` cualquiera se la escribía por PostgREST. Hoy está cerrado
   para advisor y admin, pero **`profiles: owner editar` sigue sin `WITH CHECK`
   propio**. Un invariante de seguridad no se apoya en una columna que el propio
   sujeto controla.
3. **Produciría un fallo inexplicable.** Nadie la escribe desde la UI; el día que
   alguien la ponga en `false` a mano, el error saldría de un `CONSTRAINT
TRIGGER` al `COMMIT` de una operación no relacionada.

> ⚠ **Si `is_active` alguna vez recibe semántica real** —o sea, si empieza a
> impedir el acceso— **hay que volver a `rbac_permission_admin_count()` y
> sumarla.** Las dos opciones de P10 (eliminarla, o darle semántica con UI que la
> escriba) siguen abiertas; esa función es el punto a revisar en el segundo caso.

#### Los dos invariantes diferidos no se pisan — medido

La Fase 1 dejó `rbac_assert_role_coherence_*` (también `DEFERRABLE INITIALLY
DEFERRED`, también sobre `user_roles` y `profiles`). PostgreSQL ordena los
triggers de un mismo evento de fila **por nombre**, y los nuevos se llaman
`rbac_guard_permission_admin_*`: `'g' > 'a'`, así que **coherencia dispara
primero**. Es el orden que se quiere, y se comprobó con las tres transacciones:

| Transacción                                                        | Mensaje que sale                                                                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Bloquear al único administrador (rompe **solo** anti-bloqueo)      | _"Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos (§9.1)"_               |
| Borrar el rol primario del único administrador (rompe **los dos**) | _"El usuario … quedaría con 0 roles primarios"_ — el estructural, que describe la causa y no la consecuencia |
| Borrar el rol primario de un asesor (rompe **solo** coherencia)    | El mismo estructural                                                                                         |

Los dominios además son disjuntos: coherencia lee `profiles.role` contra
`user_roles.is_primary`; el nuevo lee `user_roles ⋈ role_permissions` y
`profiles.is_blocked`. Ninguno puede hacer fallar al otro.

#### El bug de retención NO se reintrodujo, y por qué

La Fase 1 encontró que degradar el rol primario a secundario dejaba a un admin
pasado a advisor conservando sus permisos (la unión no resta). Se resolvió
haciendo que `rbac_sync_user_primary_role()` **borre** el rol de sistema
anterior.

`rbac_grant_role()` podría reintroducirlo por otra vía, y por eso **no escribe
`user_roles` cuando el rol es de sistema**: escribe `profiles.role` y deja que el
sincronizador de la Fase 1 haga el trabajo. Un solo camino, el mismo que ya usan
`set_user_role()`, `handle_new_user()`, el seed y cualquier `PATCH` directo.
(Escribir `user_roles` a mano ni siquiera funcionaría: el índice único parcial
`user_roles_one_primary_per_user_idx` **no es diferible** y rechaza un segundo
primario en el acto. Duplicar el borrar-y-insertar acá sería una segunda
implementación del mismo invariante — que es exactamente como reaparecen estos
bugs.)

**Medido por HTTP**, con un asesor que además tiene el rol aditivo "Asesor de
logística" (`logistics.document.write`, `logistics.expense.write`):

| Paso                     | Permisos resultantes                                          |
| ------------------------ | ------------------------------------------------------------- |
| advisor + aditivo        | `document.write, expense.write` (solo las 2 del aditivo)      |
| → ascendido a **admin**  | las 8 de admin **+ las 2 del aditivo** (el aditivo sobrevive) |
| → devuelto a **advisor** | `document.write, expense.write` — **cero residuo de admin**   |

Y en todos los pasos, exactamente 1 rol primario y `profiles.role` coherente.

#### Verificado por HTTP contra PostgREST y GoTrue reales — 43 comprobaciones, 43 en verde

Los JWT salen de `POST /auth/v1/token` (firmados por GoTrue). En ningún request
de ataque se usa la `service_role` key.

**Dominancia.** Con el seed vigente hay un matiz que hay que decir, porque sin él
la prueba no prueba lo que dice: **`admin` no tiene `rbac.role.write`** (decisión
de §11 P6), así que "un admin intenta vaciar el rol `owner`" lo frena el **gate
de clave**, no la dominancia — 403, sí, pero por el motivo equivocado. Por eso se
midieron los dos escenarios:

| Actor                                                             | Operación sobre el rol `owner`                                     | Resultado                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------- |
| admin (tal como está hoy)                                         | otorgarlo                                                          | **403 por DOMINANCIA**                               |
| admin (tal como está hoy)                                         | vaciarlo                                                           | 403 por el **gate** (`rbac.role.write`)              |
| admin **con `rbac.role.write`** (rol aditivo que le dio el owner) | vaciarlo                                                           | **403 por DOMINANCIA**                               |
| admin **con `rbac.role.write`**                                   | modificarlo (renombrar)                                            | **403 por DOMINANCIA**                               |
| admin **con `rbac.role.write`**                                   | editar un rol que **sí** domina                                    | **204** — la regla no es más estricta de lo que dice |
| owner                                                             | otorgarlo                                                          | **204** (y `profiles.role` queda en `owner`)         |
| owner                                                             | modificarlo                                                        | **204**                                              |
| owner                                                             | editar los permisos del rol `admin` (quitar 6 claves y reponerlas) | **204** en las dos direcciones                       |
| owner                                                             | **vaciarlo**                                                       | **400 por el refuerzo de §9.1** — ni él puede        |

**Invariante anti-bloqueo**, con el owner como único administrador:

| Vía                                                                                  | Resultado                                                                                    |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| El owner se autobloquea (`set_user_blocked`)                                         | Denegado por la regla previa ("No puedes bloquearte a ti mismo")                             |
| Bloquear al último administrador **por SQL directo**                                 | **ABORTA** con la causa explicada                                                            |
| Vaciar las claves `rbac.*` del rol `owner` **por SQL directo**                       | **ABORTA** (refuerzo de §9.1)                                                                |
| Borrar la fila de `user_roles` del último administrador                              | **ABORTA** por coherencia (mensaje estructural)                                              |
| Borrar el rol de sistema `owner`                                                     | **ABORTA** (`rbac_roles_guard`)                                                              |
| **Traspaso legítimo en UNA transacción** (darle el rol a A **y** bloquear al último) | **COMMIT** — el `DEFERRABLE` acepta el estado intermedio inválido, que es para lo que existe |
| Autorrevocación del último rol con `rbac.*`                                          | **400** con el texto de §9.2.1 palabra por palabra                                           |

**Guardias.** `anon` → **401 `permission denied for function`** en las 8 RPC con
argumentos válidos (el `REVOKE` frena antes de entrar, no
`assert_authenticated()` por dentro). Usuario **bloqueado** → **403 "Tu cuenta
está bloqueada"** (el guardia corre antes que el gate de clave). **Token válido
cuyo perfil no existe** → **403 "No autenticado: el usuario no tiene perfil"** —
el caso huérfano que motivó `assert_authenticated()`.

**Escritura directa.** `POST /rest/v1/{roles,permissions,role_permissions,user_roles}`
**como owner** → `permission denied`. Sin `GRANT` de escritura, PostgREST ni
llega a evaluar RLS.

**Auditoría.** 20 filas con las seis acciones nuevas, **todas con `actor_id` no
nulo y correcto** (`role_updated` aparece con `actor=admin@` cuando lo hizo el
admin y con `actor=owner@` cuando lo hizo el owner).

#### La verificación en línea, y el único lugar donde se saltea sola

`20260806220001` trae tres bloques `DO` que abortan la migración si algo no se
cumple: el ACL de las 14 funciones, el estado de partida del invariante, y una
**sonda de dominancia y retención** que corre dentro de una subtransacción
abortada con `RBP13` (la técnica de `rbac-smoke.sql`; no deja ni una fila, solo
avanza secuencias).

⚠ **En un `supabase db reset` esa sonda se saltea sola** y deja un `NOTICE`: las
migraciones corren antes del seed, así que no hay perfiles con los que probar.
Donde sí corre —y donde más importa— es al aplicar la migración sobre una base
poblada: **producción**. Ahí, si alguna comprobación fallara, el despliegue
aborta. Verificado re-aplicando la migración sobre la base ya sembrada: los
cuatro `NOTICE` en verde y el smoke sigue idéntico al baseline (idempotencia).

#### Diferencias entre el diseño y lo que hubo que hacer

| #   | El diseño dice                                                                                 | Lo que pasó al ejecutarlo                                                                                                                                                                                                                                                                                                                                        |
| --- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | §9.1: "existe **al menos un** perfil con…" — un invariante absoluto                            | **Insatisfacible en el arranque** (las migraciones corren antes del seed) y **bloquearía la reparación** de un sistema roto, contra §9.4. Se implementó como transición, con captura del estado previo. Ver arriba.                                                                                                                                              |
| 2   | §9.1: la condición incluye `is_active = true`                                                  | **Se usa solo `not is_blocked`.** `is_active` no impide nada (P10) y sigue siendo auto-escribible por el owner: incluirla haría que el invariante aborte operaciones legítimas. Ver arriba.                                                                                                                                                                      |
| 3   | §4.5: el gate de dominancia va también **en políticas RLS** de `role_permissions`/`user_roles` | **No se hizo, y es más fuerte así.** Sin `GRANT` de escritura, PostgREST devuelve `42501` **antes** de evaluar RLS. Una política agregaría superficie sin cerrar nada. Medido: `POST` a las 4 tablas como owner → `permission denied`.                                                                                                                           |
| 4   | §9.1: el refuerzo sobre `owner` "garantiza que siempre existe un rol que domina a todos"       | **Las 3 claves `rbac.*` no compran eso.** Lo que sí garantiza la ausencia de roles huérfanos es la dominancia al crear/editar: todo rol nace dominado por su creador. El refuerzo vale igual —vuelve imposible el "vaciaron el rol owner"— pero la justificación del documento es más fuerte que el mecanismo.                                                   |
| 5   | §4.5 nombra `grant_role()` / `revoke_role()` / `set_role_permissions()`                        | Prefijo `rbac_` en las seis, para que la puerta de escritura entera sea un `\df public.rbac_*` y no colisione con el vocabulario `GRANT`/`CREATE ROLE` de PostgreSQL.                                                                                                                                                                                            |
| 6   | §8.2 ③ menciona una RPC `set_primary_role`                                                     | **No hace falta.** Con el guardarraíl `is_primary ⟺ is_system`, "cambiar el primario" **es** asignar otro rol de sistema: lo hace `rbac_grant_role()`, por la vía que no reintroduce el bug de retención.                                                                                                                                                        |
| 7   | §9.2.4 lista 5 acciones de auditoría                                                           | Son **6**: falta `role_updated`, porque el diseño no separa renombrar un rol de cambiarle los permisos.                                                                                                                                                                                                                                                          |
| 8   | §4.3: de un rol de sistema no se puede cambiar la `key` (implica que en uno aditivo sí)        | **`key` es inmutable para todos.** Es lo que empareja `my_effective_permissions(p_perspective_role)` con el rol simulado, o sea lo que viaja en la cookie de perspectiva: renombrarla deja esas cookies apuntando a un rol inexistente y la intersección devuelve vacío — un efecto que no se parece a su causa. La etiqueta visible es `name`, que sí se edita. |

#### Qué queda abierto

- **La UI de administración (§8.2)**, que es la sesión siguiente. Las cuatro
  pantallas ya tienen su backend completo, incluidos los dos helpers de lectura
  que necesitan para deshabilitar controles en vez de dejar que el servidor
  falle (`rbac_role_is_dominated_by_me`, `rbac_permission_admin_count` para el
  aviso permanente de §9.3).
- **`rbac.role.read` sigue sin punto de enforcement**, y su `enforced_at` lo dice
  con todas las letras: las cuatro políticas de `SELECT` del RBAC son
  `USING (true)` para `authenticated`. Restringirlas mueve filas del baseline y
  es una decisión de las Fases 4–7, hoy diferidas.
- **Hay UNA sola persona capaz de administrar permisos** en el seed (el owner).
  Es exactamente el caso para el que §9.3 pide un aviso permanente en la
  pantalla de roles. El assert nuevo lo deja medido: `PASS,1,6`.
- **`docs/rbac/rescue.sql` (§9.4 ①) no existe todavía.** Con la auditoría
  completa el estado anterior es reconstruible, pero el script versionado sigue
  pendiente.
- ~~**`profiles: owner editar` sigue sin `WITH CHECK` propio.** Es lo que
  mantiene a `is_active` auto-escribible por el owner, y la razón de la
  diferencia #2.~~ ✅ **CERRADO por `20260806300000`** (el punto D de la sesión
  del 2026-08-06). El motivo 2 de la diferencia #2 ya no aplica: si `is_active`
  recibe semántica real, `rbac_permission_admin_count()` puede sumarla.
- **Los cuatro helpers internos aparecen en `database.generated.ts`** aunque
  `authenticated` no pueda ejecutarlos: `supabase gen types` enumera `pg_proc`,
  no los ACL. Es cosmético; llamarlos desde el cliente da `42501`.

### 2026-08-06 · La UI de administración (§8) — **sin migración**

Cierra el alcance: Fases 0 → 3 + la UI. **No toca SQL**: consume las seis RPC y
los dos helpers de lectura tal como quedaron. El baseline no se mide ni se
regenera porque no hay nada que pueda haberse movido.

#### Dónde quedó cada pantalla, y por qué

| Pantalla                       | Dónde                                                       | Criterio                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| CRUD de roles + matriz         | `configuracion`, con **ruta propia** `/configuracion/roles` | El objeto es global (§8.1), pero no entra en el modal: ver abajo.                                                                      |
| Asignación de roles a personas | `usuarios` (`UserRolesEditor` dentro de `UserRow`)          | La membresía es un atributo del usuario (§8.1).                                                                                        |
| Selector de perspectiva        | `components/layout` — **sin cambios de forma**              | Ya consumía `my_role_context()`. Ver "el arreglo" abajo.                                                                               |
| CRUD de permisos               | **no existe, y se explica en pantalla**                     | §4.6: un permiso es un punto de enforcement escrito en una política; crear la clave desde una pantalla no haría que nadie la consulte. |

**Por qué la matriz NO va dentro del `Modal size="full"`** (§8.1 la ubica en
`configuracion`, y ahí quedó, pero esa feature hoy se monta entera dentro de un
modal del dashboard de admin): la matriz es un editor con **cambios sin
guardar**, con modales propios (alta, edición, confirmaciones de dos pasos) y
una lista que se navega. Dentro del modal eso significa anidar modales sobre un
contenedor que se cierra con Escape o con un clic en el backdrop —llevándose los
cambios pendientes—, sin URL a la que volver y **sin un punto donde negar el
acceso antes de renderizar**. Con ruta propia, la página niega el acceso con
`getEffectivePermissions()` antes de dibujar nada. `ConfiguracionPanel` enlaza a
la ruta cuando el usuario tiene `rbac.role.read`, así que la ubicación
conceptual de §8.1 se conserva.

#### 🔴 El arreglo que la UI destapó: "sin simular" ≠ "simular mi propio rol"

**Sin esto, el objetivo del proyecto no funciona.** `getPerspective()` devolvía
el rol base cuando no había cookie, y `getEffectivePermissions()` lo pasaba
**siempre** como perspectiva. O sea que todo el mundo corría permanentemente con

    permisos(yo) ∩ permisos(mi rol base)

Con los tres roles del seed eso es inocuo —los permisos de una persona SON los
de su rol base, y `X ∩ X = X`—, y por eso la Fase 3 lo midió idéntico al
baseline. Deja de serlo con el **primer rol aditivo**, que es exactamente lo que
esta UI existe para crear: un asesor con "Asesor de logística" tiene las claves
de logística y su rol base `advisor` no tiene **ninguna**, así que la
intersección devolvía el **conjunto vacío**. Los permisos recién otorgados no
aparecían, sin ninguna señal de por qué.

El arreglo es el "Sin simular" de §8.2 ④, y es **solo TypeScript**:
`Perspective` gana `simulating: boolean` (hay cookie válida **y** apunta a un
rol distinto del propio), y `getEffectivePermissions()` manda
`p_perspective_role = NULL` cuando es `false` — que es el caso que
`my_effective_permissions()` ya contemplaba y que nadie estaba usando. Ninguna
fila del baseline depende de qué argumento manda el frontend.

**El selector de perspectiva en sí no necesitó cambios**: ya se alimenta de
`my_role_context().is_selectable`, así que los roles creados desde la UI
aparecen solos para quien los domina, y los que no se dominan no aparecen. Un
asesor con un rol aditivo pasa a ver el selector (antes tenía una sola opción):
puede alternar entre su rol base —sin simular, permisos completos— y el rol
aditivo, que **restringe** a las claves de ese rol. La simulación sigue sin
poder ampliar nada.

#### 🔴 Reportado, NO tocado: `rbac_grant_role()` no mira el rol actual del destinatario — ✅ **CERRADO por [`20260806270000`](#2026-08-06--20260806270000--20260806280000--20260806290000--20260806300000--dominancia-sobre-el-rol-actual-y-tres-endurecimientos)**

`set_user_role()` tiene un candado explícito —_"Un admin no puede asignar ni
quitar el rol owner"_— que cubre **las dos direcciones**. `rbac_grant_role()`
exige dominancia sobre el rol que se **otorga**, pero no sobre el que la persona
**tiene puesto**, así que otorgarle "Asesor" a un dueño pasa la dominancia (un
admin domina `advisor`) y lo degrada. Hoy el daño está acotado por el invariante
de §9.1 —con un solo dueño, la transacción se aborta—, pero con dos dueños no
hay nada que lo frene.

La UI **no ofrece** esa operación (el selector de rol base se deshabilita con el
motivo cuando no se domina el rol actual de la persona), pero eso es fricción,
no candado: quien llame la RPC directamente pasa igual. **El arreglo va en la
base**, en una sesión con su corrida de smoke: una línea más en
`rbac_grant_role()`, `rbac_assert_dominates_keys(claves(rol actual), 'cambiarle
el rol base a …')`, antes del `update` de `profiles.role`.

#### Lo que la UI anticipa, y lo que decide la base

Ninguna regla se reimplementa para decidir: se reimplementa para **explicar
antes**, con el control deshabilitado y el motivo a la vista (patrón
`disabledReason` de `XCell`). La base vuelve a evaluarlo todo.

| Regla                                                  | Decide                               | La UI muestra                                                                           |
| ------------------------------------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------- |
| Dominancia (§4.5)                                      | las 6 RPC, contra `my_permissions()` | fila "Solo lectura", toggles y botones cerrados con el motivo                           |
| No otorgar lo que no se tiene                          | ídem, antes **y** después            | toggle deshabilitado                                                                    |
| Roles de sistema: no se borran, `key` inmutable (§4.3) | `rbac_roles_guard()` + las RPC       | botón "Borrar" cerrado con la causa (los fan-outs); `key` de solo lectura               |
| `owner` conserva las 3 claves `rbac.*` (§9.1)          | CONSTRAINT TRIGGER diferido          | esos 3 toggles fijos                                                                    |
| Nadie deja al sistema sin administrador (§9.1)         | ídem, al COMMIT                      | aviso permanente con `rbac_permission_admin_count()` + confirmación de dos pasos (§9.3) |
| Catálogo fijo por código (§4.6)                        | no hay RPC de alta                   | nota explicando que la ausencia del botón es una decisión                               |

Además, cada permiso muestra su `enforced_at` en un `<details>`: es lo que
permite ver que `rbac.role.read` todavía no gobierna nada.

#### Decisiones donde había más de una opción razonable

1. **La dominancia de la matriz se compara contra `getEffectivePermissions()`,
   no contra `my_permissions()`.** La base compara contra los permisos reales,
   así que la UI puede quedar **más restrictiva** que el servidor, nunca menos.
   Se eligió así para no abrirle una excepción a la regla de ESLint de la Fase 3
   (una sola puerta de permisos). Hoy la diferencia es vacía en esa pantalla: se
   necesita `rbac.role.read` para verla, solo el rol `owner` la otorga, y un
   dueño que no simula tiene efectivos = reales.
2. **El color de los roles de sistema queda deshabilitado**, aunque §4.3
   permita cambiarlo. `RoleBadge` resuelve esos tres por tokens CSS con variante
   clara y oscura e **ignora** `roles.color`: ofrecer el control sería un
   control que no hace nada. Se muestra el motivo en su lugar.
3. **`setUserRole()` (la action de `set_user_role`) se eliminó** en favor de
   `grantRole()`. Un solo camino, gate por clave y auditoría del RBAC. La RPC
   sigue existiendo en la base. El costo es el candado de la nota anterior, que
   por eso se reporta.
4. **Item de nav propio** (`Administración → Roles y permisos`), filtrado por
   `permission` y no por `roles`. Sin él, el dueño —el único que hoy ve la
   pantalla— no tendría entrada: `ConfiguracionPanel` solo se monta en el
   dashboard de **admin**.

### 2026-08-06 · `20260806230000` — eliminación del portal de clientes

**1 línea, y es una eliminación.** El CSV pasa de **1907 a 1906**. Ninguna otra
sección se movió, y **ningún actor autenticado movió una sola fila**.

| Línea                                       | Antes → después | Por qué                                                                                                                         |
| ------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `anon_rpc,anon,rotate_lead_portal_password` | `no_grant` → —  | La sonda desaparece porque desaparece la función que sondea. Es el cambio declarado, no una regresión: no queda nada que medir. |

El portal de clientes se borró del frontend en `c74af7b`; lo que quedó fue su
infraestructura de base de datos. Lo eliminado, y cómo se verificó que estaba
huérfano:

| Objeto                                        | Cómo se confirmó que nadie lo usaba                                                                                                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `authenticate_lead(text, text)`               | Sin llamante en `src/`, sin ruta, y **no existe `/login`** (el destino del mensaje de WhatsApp del asesor): el único login es `/(auth)/auth/login` y no hay rewrite en `next.config.ts` ni `proxy.ts`. |
| `rotate_lead_portal_password(uuid)`           | Solo la llamaba `rotatePortalPassword()`, eliminada en este mismo commit junto con el botón que la disparaba.                                                                                          |
| `prepare_lead()` + `trg_prepare_lead`         | `pg_get_functiondef()`: el cuerpo **no hacía nada más** que las dos asignaciones del portal.                                                                                                           |
| `leads.portal_password_hash` / `…_expires_at` | `pg_depend` sin filas: ninguna vista, índice, constraint ni política dependía de ellas.                                                                                                                |
| `audit_logs.actor_lead_id` + su FK            | Único escritor: `authenticate_lead()`. **0 filas no nulas** de 13.                                                                                                                                     |
| `log_lead_changes()` · `create_lead()`        | Se limpió la resta muerta de los payloads; el resto del cuerpo quedó byte a byte igual.                                                                                                                |

**Lo que deliberadamente NO cambió, y hay que mirar para descartar regresión:**

- **`lead_phone`: 0 líneas movidas.** Las 80 filas (4 actores × 10 leads × 2
  funciones) siguen idénticas, y los dos asserts
  `phone_masking_without_lead_advisors` siguen en **PASS**. `leads_safe` no se
  tocó: enumera sus columnas una por una y **nunca nombró las dos del portal**,
  así que no dependía de ellas. Su definición se comparó **byte a byte contra el
  `pg_dump` previo** —`security_invoker`, `get_lead_phone(id) AS primary_phone`,
  el `EXISTS` de `phone_visible` y el filtro `deleted_at IS NULL` incluidos— y
  salió idéntica.
- **`rls_sweep`, `state_transition`, `self_write`, `has_permission`,
  `perspective`, `role_gate_drift`, `residue`, `meta`, `coverage`, `actors`:
  0 líneas.** No se tocó ninguna política ni ningún `GRANT` de tabla, y
  `baseline-policies.sql` salió **idéntico**.
- **`leads` conserva sus otras 17 columnas** (19 → 17 contra el `pg_dump`
  previo).
- **Diff de objetos de schema entre los dos `pg_dump`: 757 → 753.** Los cuatro
  que faltan son exactamente las 3 funciones y el trigger. Ninguna tabla, vista,
  política, índice, tipo ni secuencia se movió.

**Alta de leads verificada explícitamente**, que es lo que más fácil se rompía
acá (`trg_prepare_lead` era un `BEFORE INSERT` sobre `leads`). Ocho
comprobaciones como asesor autenticado, en una transacción revertida — las ocho
en verde: `create_lead()` devuelve `success=true`; el payload trae 17 columnas y
ninguna del portal; la fila queda escrita con `full_name`/`primary_phone`/
`created_by`; `audit_logs` registra `lead_created` con el `actor_id` correcto y
`new_data` limpio; el `UPDATE` audita `lead_updated` con `old_data`/`new_data`
limpios; la detección de duplicados sigue respondiendo; el lead nuevo aparece en
`leads_safe`; y ningún teléfono sin acceso se sale del enmascarado. La migración
además se autoverifica en su §7 y aborta si algo de eso no se cumple.

> **Cambio en el instrumento, declarado**: se eliminó la sonda 12 de la sección
> `anon_rpc` de `scripts/rbac-smoke.sql` y se renumeraron las 18 siguientes
> (13→12 … 30→29). El renumerado **no altera el orden ni la salida**: `ord` solo
> ordena el bucle y no se emite al CSV. Por eso el diff es de **una** línea y no
> de dieciocho.

#### Los dos valores de enum que quedaron huérfanos

`lead_password_changed` y `lead_viewed_profile` **siguen en `log_action`**, y es
deliberado. PostgreSQL no tiene `ALTER TYPE … DROP VALUE`: sacarlos exige
recrear el tipo entero y reescribir `audit_logs.action` con su índice
`idx_audit_action` — una reescritura completa de la tabla de auditoría a cambio
de nada, porque **una etiqueta de enum sin filas no concede ningún permiso ni
abre ninguna superficie**. En local hay 0 filas que los usen; en remoto puede
haber filas históricas que harían fallar la migración. Es el mismo costo que ya
documenta la sección REVERSIÓN de `20260806220000`.

**Si alguna vez hay que sacarlos**, el momento es junto a otra migración que ya
reescriba `audit_logs`, no en una propia.

### 2026-08-06 · `20260806240000` + `20260806250000` + `20260806260000` — higiene final

**11 líneas de diff en `baseline.csv`: 11 nuevas, 0 modificadas, 0 eliminadas.
Las 11 son de la sección nueva `internal_rpc`.** `baseline-policies.sql` mueve
**4 políticas**, las del punto B. Ninguna fila preexistente del CSV cambió, en
ninguna sección, para ningún actor.

Tres migraciones independientes, aplicadas y medidas de a una para que cada
diferencia fuera atribuible.

#### El instrumento primero, por separado

La sección **`internal_rpc`** se agregó y se midió **antes** de aplicar
`20260806240000`, en un paso propio. Sin eso, el efecto del punto A y el de la
sonda nueva habrían llegado juntos y no se podrían separar.

Mide los **10 ayudantes internos sin llamante propio** — los que
`20260803170000` y `20260803180000` excluyeron de `assert_not_blocked()` y
`assert_authenticated()` **porque no tienen llamante que bloquear**, y que por lo
tanto, invocados directo, corren enteros y sin gate. Dos `op` distintas:

- `execute_priv` — `has_function_privilege('authenticated', fn, 'EXECUTE')`. El
  candado de estas funciones es el ACL, no un guardia en el cuerpo.
- `call` — la ejecución real, solo para `notify_duplicate_lead_attempt()`. A las
  otras nueve **no se las llama**: cuatro son trabajos de cron que hacen fan-out
  sobre toda la base.

La corrida previa a la migración es la medición del agujero: **10 × `granted` y
1 × `executed`**.

#### `20260806240000` — el punto A

| Línea                                                                   | Antes → después                     |
| ----------------------------------------------------------------------- | ----------------------------------- |
| `internal_rpc,authenticated,notify_duplicate_lead_attempt,execute_priv` | `granted` → **`revoked`**           |
| `internal_rpc,advisor,notify_duplicate_lead_attempt,call`               | `executed` → **`no_grant` (42501)** |

**La falsificación, reproducida antes de cerrarla.** La función recibe el
llamante por parámetro (`p_caller`), no de `auth.uid()`, y no lo compara con
nadie. Con el asesor `…0003` como llamante real y el uuid de `…0002` en
`p_caller`, el owner recibía:

> _"Laura Quispe intentó registrar un lead con el teléfono de «Marco Antonio
> Vega», que ya está a tu nombre."_

…sin que Laura Quispe hiciera nada. Es suplantación dentro del sistema de
notificaciones: no filtra datos —el payload de duplicado ya le llega al llamante
por el flujo normal— pero deja **escribir en nombre de otro**.

**Por qué el `REVOKE` no rompe a sus dos llamantes.** `create_lead()` y
`update_lead_phone()` son `SECURITY DEFINER` con `proowner = postgres`, y dentro
de una `SECURITY DEFINER` PostgreSQL comprueba el `EXECUTE` contra el **dueño**,
no contra el rol de sesión. `postgres` conserva el suyo. Verificado como asesor
autenticado, en una transacción revertida: la invocación directa da `42501`,
`create_lead()` con teléfono duplicado sigue devolviendo `duplicate_lead` con su
payload completo, **el creador original recibe la notificación** (3 → 4) y el
cuerpo nombra a **Miguel Torrez**, que es quien realmente llamó. `update_lead_phone()`
por el mismo camino, igual.

> **Las otras 9 quedan en `granted`, a propósito.** Están fuera del alcance de
> esta migración y cada una necesita su propio análisis de llamantes. Ahora están
> **en el baseline** en vez de en un comentario: el día que alguien las cierre, o
> que aparezca una décima, el diff lo dice.
>
> ✅ **Cerradas el mismo día por `20260806290000`** (el punto C de la sesión
> siguiente), tras hacerle a cada una el análisis de llamantes que esta nota
> pedía. El diff fueron exactamente esas 9 filas, `granted` → `revoked` — que es
> para lo que se agregó la sección.

#### `20260806250000` — el punto B

`baseline.csv` **idéntico**. `baseline-policies.sql` mueve 4 líneas: las 4
políticas de lectura que llamaban a `can_access_vehicle_logistics()` **por fila**
pasan a `USING ((SELECT has_permission('logistics.read.all')) OR can_access_vehicle_logistics(vehicle_id))`.

**Los dos números, sobre 4000 filas de sonda en `vehicle_expenses`** (mismo
tamaño que midió la Fase 2), `select count(*)` con RLS aplicada, mejor de 3
corridas:

| Actor     |     Antes |    Después | Filas visibles (antes = después) |
| --------- | --------: | ---------: | -------------------------------: |
| `admin`   |  946.7 ms | **1.4 ms** |                             4000 |
| `owner`   |  961.4 ms | **1.1 ms** |                             4000 |
| `advisor` | 1574.4 ms |  1471.2 ms |                             1500 |

El plan lo explica:

```
-- antes
Filter: ((deleted_at IS NULL) AND can_access_vehicle_logistics(vehicle_id))
-- después
InitPlan 1 -> Result (actual rows=1 loops=1)
Filter: ((deleted_at IS NULL) AND ((InitPlan 1).col1 OR can_access_vehicle_logistics(vehicle_id)))
```

Para quien tiene la clave, el `InitPlan` da `true`, el `OR` corta por izquierda y
**la función no se llama ni una vez**. Para el advisor da `false` y se evalúa por
fila igual que antes: **no gana ni pierde, y eso es lo esperado** — el término
que se subió es el único que no dependía de la fila. El costo por fila del
advisor sigue siendo el que la Fase 2 introdujo; bajarlo es otro cambio (§5.2
anota que un `has_permission()` con `exists` directo mide ~15% mejor).

**La semántica no cambia, y se midió además de razonarse.** El cuerpo es
`A or g(fila)`, así que la política pasa de `f` a `A or f` ≡ `A or (A or g)` ≡
`A or g` ≡ `f`. Como 3 de las 4 tablas tienen 0 filas en la semilla —donde "todos
ven 0" no distingue nada—, se poblaron las 4 y se comparó la expresión vieja
contra la nueva **fila por fila, por actor**: **16 combinaciones (4 actores × 4
tablas), las 16 idénticas**, con el advisor discriminando de verdad (3/8, 30/80,
42/112).

> ⚠ **Corrección a lo que anotaba la Fase 2.** Decía "sacar el término constante
> del cuerpo de la función **y** subirlo a las 4 políticas". La primera mitad es
> incorrecta y **no se ejecutó**: `can_access_vehicle_logistics()` no es solo un
> predicado de RLS, el frontend la invoca **directo como RPC** en
> `vehiculos/queries/vehicle-logistics.ts` y `…/vehicle-logistics-summary.client.ts`,
> que hacen `if (access !== true) return EMPTY`. Sin el término en el cuerpo, un
> owner o admin abriendo un vehículo que no está ligado a sus leads recibiría
> `false` de esa RPC y vería el estado vacío de "sin acceso", **mientras RLS le
> deja leer las filas igual**. Dos fuentes de verdad discrepando, que es lo que la
> Fase 3 existió para eliminar. El término se queda en el cuerpo; el hoist
> funciona igual porque el `OR` corta antes de llamarla.

**Son 4 políticas y no 6.** `shipments: leer` y `customs_declarations: leer`
también la invocan, pero **dentro de un `EXISTS`** y ya tienen el
`(SELECT has_permission(…))` hoisteado arriba desde la Fase 2.

#### `20260806260000` — el punto C

**0 líneas de diff.** Ni en `baseline.csv` ni en `baseline-policies.sql`. Es el
resultado exigido: agregar `SET search_path` no toca cuerpo, firma, ACL ni
`prosecdef`.

**64 funciones alteradas, 0 excluidas.** Eran las 64 `SECURITY DEFINER` de
`public` con `proconfig IS NULL` (de 98 en total); ahora las 98 están en
`search_path = public`, la misma convención que ya usaban las funciones nuevas de
las Fases 1–3.

**El conjunto se eligió por predicado, no por lista escrita a mano**
(`pronamespace = public ∧ prosecdef ∧ proconfig IS NULL`), lo que hace la
migración idempotente y correcta en remoto aunque allá falten otras.

**Ninguna quedó afuera porque ninguna lo necesitaba.** El encargo preveía apartar
las que dependieran de resolución fuera de `public`; el barrido —embebido en la
migración, para que vuelva a decidir sobre el conjunto de remoto— no encontró
ninguna:

- Se buscaron referencias **sin calificar** a funciones de `extensions`, `auth`,
  `net`, `vault`, `storage`, `cron`, `graphql`, `realtime` y `supabase_functions`,
  a relaciones de esos esquemas, y a los operadores de `pg_trgm` (`%`, `<->`,
  `<%`, `%>`): **cero**. Todas las referencias cruzadas ya estaban calificadas
  (`auth.uid()`, `net.http_post()`). Los únicos `%` son marcadores de `raise`
  dentro de literales, en 4 funciones.
- Las 64 son `prokind = 'f'`, las 64 son de `postgres`, y **ninguna usa `EXECUTE`
  dinámico** — o sea que el barrido estático ve todo lo que resuelven.
- ⚠ **`unaccent` está en `public`, no en `extensions`**, así que `f_unaccent()` y
  los índices trigram de `leads` siguen resolviendo.
- Lo que no depende del `search_path` y por eso no entra en la cuenta: los
  `DEFAULT` de columna (`uuid_generate_v4()`), los `CHECK`, las expresiones de
  índice y las vistas. PostgreSQL los guarda ya analizados, con los OID
  resueltos.

**Por qué no incluye `extensions` el valor fijado.** El `search_path` efectivo
era `"$user", public, extensions`; se verificó que las dos entradas que se quitan
no aportan nada: no existe ningún esquema llamado `postgres` (el dueño de las
64), y ninguna función resuelve en `extensions`.

**El riesgo que esto cierra estaba acotado, y se midió**:
`has_schema_privilege(…, 'CREATE')` da **false** para `authenticated` y `anon` en
**los 13 esquemas** de la base. Un usuario de la aplicación no podía plantar el
objeto que secuestraría la resolución. Es higiene, no un incidente.

**"No debería cambiar nada" no alcanza, así que se probaron los caminos que
ninguna sonda de actor cubre — 16 comprobaciones, 16 en verde:**

| Camino                                                                  | Resultado                                                                                                                                       |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Los **5 trabajos de `pg_cron`**                                         | corren sin excepción con `auth.uid()` = `NULL`                                                                                                  |
| `get_owner_id`, `notify_duplicate_lead_attempt`, `notify_auction_ended` | ídem, sin llamante                                                                                                                              |
| **Alta de usuarios** (`INSERT` en `auth.users`)                         | `handle_new_user()` crea el perfil (`advisor`), `seed_pipeline_on_profile()` siembra las 5 etapas, y el sincronizador RBAC escribe `user_roles` |
| `block_signup_when_closed()`                                            | frenó el alta con `registration_closed` antes de abrir el registro — sigue vivo                                                                 |
| **Triggers** en `UPDATE` reales de `leads`, `vehicles`, `quotes`        | `log_*` corren sin error                                                                                                                        |
| `INSERT` en `notifications`                                             | `notify_push_webhook` → `net.http_post()` encola bien                                                                                           |
| `INSERT` en `leads` + búsqueda con acentos                              | `f_unaccent()` y los índices trigram siguen resolviendo                                                                                         |

#### El punto D — sin migración

`PUBLIC_PATHS` en [`src/lib/supabase/session.ts`](../../src/lib/supabase/session.ts)
es la lista de rutas que **no exigen sesión**: el gate redirige a `/auth/login`
todo lo que no esté ahí (más `/`, que va aparte). Se le quitaron **4 entradas
muertas de `c74af7b`**, verificando antes que ninguna corresponde a una ruta real:

| Entrada       | Qué era                                                                          |
| ------------- | -------------------------------------------------------------------------------- |
| `/inventario` | `(public)/inventario/` — borrada                                                 |
| `/asesores`   | `(public)/asesores/` — borrada                                                   |
| `/u`          | `(public)/u/[slug]/` — borrada                                                   |
| `/auth/panel` | `(auth)/auth/panel/page.tsx` — **borrada en el mismo commit; no estaba anotada** |

Verificado contra el servidor real, sin sesión: `/` y `/auth/login` dan **200**;
`/dashboard` y `/leads` redirigen **307** a `/auth/login?next=…`; las 4 rutas
quitadas ahora redirigen al login en vez de caer en el 404 (no existen, así que
no se perdió acceso a nada); `/manifest.json`, `/sw.js`, `/icon-192.png` y
`/img/logo-text.png` siguen en **200**. La página de login renderiza su
formulario, o sea que `get_registration_open()` como `anon` sigue funcionando.

También se limpió el `README.md` raíz, que describía la estructura con
`(public)/`, `(app)/` y `cliente/`, y seguía prometiendo páginas públicas, portal
de clientes, `client-session.ts` y alta en `/auth/panel`.

> **Restos que NO se tocaron, y por qué.** `PUBLIC_PATHS` tiene además 7 entradas
> de imágenes (`/icon-*.png`, `/404*.svg`, `/hero.jpg`, `/logo-text*.png`) que el
> `matcher` de `proxy.ts` **ya excluye** (`.*\.(?:svg|png|jpg|jpeg|gif|webp)$`),
> así que nunca llegan a este código; cuatro de ellas apuntan además a rutas que
> no existen (los archivos están bajo `/img/`). Son código muerto, pero **no son
> restos de `c74af7b`** y quitarlas es un cambio con su propio criterio. Igual que
> dos afirmaciones del README raíz que tampoco vienen de ese commit: el paso 1 de
> "Puesta en marcha" manda correr `supabase/schema.sql`, que **ya no existe** (lo
> reemplazaron las migraciones), y se sigue listando una sección "Analíticas" que
> no tiene ruta.

### 2026-08-06 · `20260806270000` + `20260806280000` + `20260806290000` + `20260806300000` — dominancia sobre el rol actual y tres endurecimientos

**27 líneas de diff en `baseline.csv`: 0 nuevas, 13 modificadas, 1 eliminada**
(1916 líneas en total). `baseline-policies.sql` mueve **1 política**, la del
punto D. Cuatro migraciones independientes, aplicadas y medidas **de a una**
para que cada diferencia fuera atribuible.

**Los puntos A y B están acoplados y el orden importa**: `set_user_role()` era
el único lugar donde vivía el candado "un admin no puede asignar **ni quitar**
el rol owner". Retirarla antes de que `rbac_grant_role()` tuviera la mitad que
le faltaba habría dejado el sistema peor que como estaba. `20260806280000` §2
lo comprueba en la propia migración y aborta si `20260806270000` no está
aplicada.

#### El diff, línea por línea

| Migración        | Filas del CSV                                                                                                                               | `baseline-policies.sql` |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `20260806270000` | **0** — cambia el cuerpo de una RPC, y el CSV no ejecuta `rbac_grant_role()` con ningún actor.                                              | idéntico                |
| `20260806280000` | **−1** — `anon_rpc,anon,set_user_role,call,no_grant` desaparece con la función que sondeaba.                                                | idéntico                |
| `20260806290000` | **9 modificadas** — `internal_rpc,authenticated,<fn>,execute_priv` pasa de `granted` a `revoked`.                                           | idéntico                |
| `20260806300000` | **4 modificadas** — `self_write,owner,{is_active=false, is_blocked=true, role=advisor, role=admin}` pasa de `allowed,1` a `rls_deny,42501`. | **1 política**          |

Las 9 de `internal_rpc` son `get_owner_id`, `seed_default_pipeline`,
`notify_auction_ended`, `notify_vehicle_state_change`, `process_ended_auctions`,
`notify_auctions_ending_soon`, `notify_customs_tax_due`,
`notify_shipment_eta_due` y `notify_stalled_logistics_vehicles`. La décima,
`notify_duplicate_lead_attempt`, ya estaba en `revoked` desde `20260806240000`:
**hoy las diez lo están**.

**Lo que deliberadamente NO se movió, y hay que mirar para descartar regresión:**
`rls_sweep` (1260), `has_permission` (60), `perspective` (42),
`state_transition` (184), `lead_phone` (80), `storage_objects` (80),
`role_gate_drift` (21), `coverage` (45), `residue` (64), `actors` (5) y `meta`
(5): **cero filas**. Los **6 asserts siguen en PASS**, incluidos los dos de
`phone_masking_without_lead_advisors` y `no_self_role_escalation`. `meta` no se
mueve porque no hay tablas ni políticas nuevas — la del punto D se reemplaza,
no se suma.

Dos filas de `self_write` del owner **no** se movieron, y es lo correcto:
`profiles.role=owner` (la sonda escribe el mismo valor que ya tiene: no cambia
nada, así que `profiles: editar propio` la deja pasar) y `profiles.full_name`
(no es una columna del candado). Si esas dos hubieran pasado a `rls_deny`, el
`WITH CHECK` nuevo sería más ancho de lo que dice.

> **Cambio en el instrumento, declarado.** Se eliminó la sonda 3 de la sección
> `anon_rpc` de `scripts/rbac-smoke.sql` —la de `set_user_role()`— y se
> renumeraron las 26 siguientes (4→3 … 29→28). El renumerado **no altera el
> orden ni la salida**: `ord` solo ordena el bucle y no se emite al CSV. Por eso
> el diff es de **una** línea y no de veintisiete. `anon_rpc` pasa de 29 sondas
> a **28**. También se reescribió el comentario de cabecera de `internal_rpc`
> (ya no describe una deuda abierta sino una alarma) y una frase del comentario
> de `has_permission`: ninguno de los dos toca una sola línea del CSV.

---

#### `20260806270000` — el punto A: dominancia sobre el rol que el destinatario YA TIENE

`rbac_grant_role()` exigía dominancia sobre las claves del rol que **otorga** y
no sobre las del rol que la persona **tiene puesto**. El rol de sistema
`advisor` tiene **cero permisos**, así que lo domina cualquiera.

**El daño no es la asignación: es la resta.** Cuando el rol otorgado es de
sistema, la RPC escribe `profiles.role` y el sincronizador de la Fase 1
(`rbac_sync_user_primary_role`) **borra** el rol de sistema anterior — que es
justamente lo que evita el bug de retención. Ese borrado se lleva las 11 claves
de `owner` sin que nadie haya comprobado que el llamante las tenga.

**El hueco, reproducido por HTTP antes de cerrarlo**, con dos dueños sembrados
para que el invariante de §9.1 no lo tape:

| Escenario                                                   | Antes de la migración                                                |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| **DOS dueños**, admin → `rbac_grant_role(dueño, 'advisor')` | **204**, y `my_permissions()` del ex-dueño pasa de **11 claves a 0** |
| **UN dueño**, la misma llamada                              | 400 / `23514` — lo frena el invariante, **no la dominancia**         |

Ese contraste es el punto: con un solo dueño el sistema parecía protegido, y lo
que lo protegía era un efecto colateral del tamaño de la población.

**Después de la migración, las mismas pruebas por HTTP con JWT firmado** (sin
`service_role` en ningún request):

| #   | Actor | Operación                                | Resultado                                                                                                                          |
| --- | ----- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | admin | degradar a un dueño (2 dueños sembrados) | **403 por DOMINANCIA**, nombrando las 3 claves que le faltan (`logistics.state_config.write`, `rbac.role.read`, `rbac.role.write`) |
| 2   | admin | ídem — estado del dueño después          | sigue en `owner`                                                                                                                   |
| 3   | admin | otorgar el rol `owner` a un advisor      | **403 por DOMINANCIA** (la mitad que ya existía; no se rompió)                                                                     |
| 4   | admin | ascender un advisor a admin              | **204** — la regla no es más estricta de lo que dice                                                                               |
| 5   | admin | bajar ese admin a advisor                | **204**                                                                                                                            |
| 6   | owner | degradar al otro dueño                   | **204** — el owner sí domina el rol `owner`                                                                                        |

**El traspaso legítimo sigue commiteando**, que es lo que había que no romper.
En **una sola transacción**: `rbac_grant_role(A, 'owner')` + `update profiles
set is_blocked = true` sobre el último dueño ⇒ **COMMIT**. A queda `owner` y no
bloqueado, el anterior queda bloqueado, `rbac_permission_admin_count()` = 1. Y
el contrafactual sigue abortando: bloquear al **último** administrador da
_"Esta operación dejaría al sistema sin ninguna persona capaz de administrar
permisos (§9.1)"_. No podía ser de otra forma —el rol de partida de A es
`advisor`, 0 claves— pero se midió en vez de suponerse.

**La comprobación va después del `return` de idempotencia**, a propósito:
"otorgarle owner a quien ya es owner" no mueve ningún permiso, así que no hay
nada que dominar y exigirlo convertiría un no-op en un error.

**Los roles aditivos del destinatario no entran en la cuenta**, y es correcto:
el sincronizador solo borra roles de sistema, así que sobreviven intactos al
cambio de rol base. Esa es exactamente la propiedad de P1.

##### El mismo hueco en otras RPC: dónde se buscó y qué se encontró

El criterio general, que es la misma lección del "antes y después" de
`rbac_set_role_permissions()`: **toda operación que cambie los permisos
efectivos de otra persona tiene que exigir dominancia sobre el estado anterior y
sobre el posterior, no sobre el objeto que llega por parámetro.**

| Camino que escribe `profiles.role` o quita un rol de sistema | ¿Tiene el hueco?                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rbac_grant_role()`                                          | **SÍ** — es el objeto de esta migración.                                                                                                                                                                                                                                   |
| `rbac_revoke_role()`                                         | **No.** Rechaza los roles de sistema de plano ("no se revoca: se reemplaza"), así que nunca escribe `profiles.role`. Para un aditivo, lo que se pierde es exactamente `claves(R)` — el "antes" y el "después" difieren en ese conjunto y es justo el que ya exige dominar. |
| `rbac_set_role_permissions()`                                | **No.** Dominancia antes **y** después por diseño (§4.5).                                                                                                                                                                                                                  |
| `rbac_delete_role()` / `rbac_update_role()`                  | **No.** Dominancia sobre las claves **actuales** del rol, que es su estado anterior. `delete` exige además que nadie lo tenga puesto.                                                                                                                                      |
| `rbac_create_role()`                                         | **No.** No hay estado anterior.                                                                                                                                                                                                                                            |
| **`profiles: admin editar` (RLS)**                           | **No, y es MÁS estricto que la RPC**: lleva `role <> 'owner'` en el `USING` (la fila vieja) **y** en el `WITH CHECK` (la nueva). Medido: un admin haciendo `PATCH /profiles?id=eq.<dueño> {"role":"advisor"}` afecta **0 filas**.                                          |
| `profiles: owner editar` (RLS)                               | No hay escalada posible —el owner domina todo— pero sí el auto-daño, que es el **punto D**.                                                                                                                                                                                |
| `set_user_blocked()`                                         | **No**, con la misma forma de candado escrita contra el enum: _"un admin no puede bloquear al dueño"_. Migrarla a dominancia es Fase 5, diferida.                                                                                                                          |
| `handle_new_user()` / el seed                                | **No.** Crean el perfil; no hay estado anterior.                                                                                                                                                                                                                           |

---

#### `20260806280000` — el punto B: retirar `set_user_role()`

Quedó sin llamante desde que la sesión de la UI eliminó la action
`setUserRole()`. **Se comprobaron todas las superficies, no solo el grep**:

| Superficie                                                                            | Resultado                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.rpc(` en `src/` — **44 puntos**, incluido el envoltorio `rpc(supabase, '…')`        | no la nombran. Un grep de `.rpc('` a secas se pierde 7 llamadas (`delete_quote`, `set_quote_status`, …): hay que contar las dos formas.                                                            |
| Menciones en `.ts`                                                                    | **3, todas comentarios** que explican qué la reemplazó. La cuarta estaba en `database.generated.ts` y desapareció con `pnpm gen:types` (−7 líneas, el único cambio del archivo).                   |
| `pg_proc.prosrc`                                                                      | **3 coincidencias, las 3 dentro de texto**: el comentario de `rbac_sync_user_primary_role`, el `hint` de `rbac_grant_role` y el comentario que le agregó `20260806270000`. Ninguna es una llamada. |
| Políticas RLS, vistas, triggers, `DEFAULT`, índices, `CHECK`, `cron.job`, `pg_depend` | **cero filas** en las ocho consultas.                                                                                                                                                              |
| Seed, edge functions, `config.toml`                                                   | nada.                                                                                                                                                                                              |
| `scripts/rbac-smoke.sql`                                                              | **sí la nombraba** — sonda 3 de `anon_rpc`. Se quitó en el mismo commit.                                                                                                                           |

La migración **repite esas consultas contra el catálogo de cada base donde se
aplique**, incluida producción, y aborta si allá alguien dejó una referencia. El
`DROP` va sin `CASCADE` a propósito: si algo dependiera de ella, falla en vez de
llevárselo por delante.

##### `user_role_changed` queda huérfano, y NO se elimina del enum

`set_user_role()` era el **único escritor** de ese valor:
`select proname from pg_proc where prosrc ~ 'user_role_changed'` devuelve
exactamente una fila y es ella. Las RPC nuevas auditan con acciones propias
(`user_role_granted` / `user_role_revoked`, §9.2.4), que además distinguen la
dirección de la operación — cosa que `user_role_changed` no hacía.

La etiqueta se queda, por la misma razón que `20260806230000` dejó
`lead_password_changed` y `lead_viewed_profile`: **PostgreSQL no tiene
`ALTER TYPE … DROP VALUE`**. Sacarla exige recrear el tipo entero y reescribir
`audit_logs.action` con su índice `idx_audit_action` — una reescritura completa
de la tabla de auditoría a cambio de nada, porque una etiqueta sin filas no
concede ningún permiso. En local hay 0 filas que la usen; **en remoto puede
haber filas históricas, y esas hay que conservarlas**: son el registro de los
cambios de rol anteriores a las RPC, y §9.4 ③ cuenta con ellas.

Con esto se va el último camino desde la aplicación por el que se podía cambiar
un rol base **sin `rbac.user_role.write` y sin dominancia**: el gate de
`set_user_role()` era `get_my_role() in ('admin','owner')`, comparación directa
contra el enum.

---

#### `20260806290000` — el punto C: las 9 funciones internas con `EXECUTE` para `authenticated`

##### El conjunto se derivó por predicado, no se copió el número

Candidatas: funciones de `public`, `prokind = 'f'`, que **no** devuelven
`trigger`, con `EXECUTE` para `authenticated`, y con efectos (`provolatile = 'v'`)
o sin operación de usuario detrás. De ahí se descartó todo lo que tuviera un
llamante legítimo:

1. **Llamante en el frontend** — los 44 puntos de `src/` con `.rpc(`.
2. **Referencia en una política RLS, una vista, un índice, un `DEFAULT` o un
   `CHECK`.** Acá está el contraejemplo que obliga a mirar una por una en vez de
   razonar por analogía: 🔴 **`get_lead_phone()` NO se puede tocar.** Tiene la
   misma forma que las nueve —ayudante interno, sin gate, sin llamante propio—
   pero **`leads_safe` es `security_invoker = true`**, así que cuando un asesor
   consulta la vista esa función se ejecuta **con su propio privilegio**.
   Revocársela rompe el listado de leads entero, y el barrido no lo vería porque
   mide `leads`, no `leads_safe`. `20260806290000` §4 tiene el assert que lo
   impide, y el comentario de la sección `internal_rpc` del smoke lo advierte.
3. **Funciones de trigger** — `log_*`, `set_updated_at`, `handle_new_user`,
   `notify_push_webhook`, los `rbac_*_guard`… PostgreSQL rechaza invocarlas
   directo (_"trigger functions can only be called as triggers"_), así que el
   `GRANT` no concede nada.

Lo que queda son **exactamente nueve**, el mismo conjunto que anotó
`20260806240000` — verificado, no heredado. **Ninguna quedó fuera del alcance:
cero de las nueve tiene llamante autenticado desde el frontend.**

| Función                               | Quién la invoca **de verdad**                                                                         | Con qué privilegio    |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------- |
| `get_owner_id()`                      | `process_ended_auctions`, `reassign_advisor`                                                          | SECDEF de `postgres`  |
| `seed_default_pipeline(uuid)`         | `seed_pipeline_on_profile` (trigger), `create_lead_opportunity` (trigger), `create_opportunity` (RPC) | SECDEF de `postgres`  |
| `notify_auction_ended(uuid)`          | `process_ended_auctions`                                                                              | SECDEF de `postgres`  |
| `notify_vehicle_state_change(…)`      | `change_vehicle_state`                                                                                | SECDEF de `postgres`  |
| `process_ended_auctions()`            | `cron.job` **auctions-process-ended** (*/5 min)                                                       | `username = postgres` |
| `notify_auctions_ending_soon()`       | `cron.job` **auctions-ending-soon** (*/10 min)                                                        | `username = postgres` |
| `notify_customs_tax_due()`            | `cron.job` **logistics-customs-tax-due** (diario)                                                     | `username = postgres` |
| `notify_shipment_eta_due()`           | `cron.job` **logistics-shipment-eta** (diario)                                                        | `username = postgres` |
| `notify_stalled_logistics_vehicles()` | `cron.job` **logistics-stalled-vehicles** (diario)                                                    | `username = postgres` |

**Ninguna necesita el `GRANT` del llamante**, y se comprobó una por una en vez de
por analogía: dentro de una `SECURITY DEFINER`, PostgreSQL comprueba el
`EXECUTE` de lo que se invoca contra el **dueño**, no contra el rol de sesión;
los 5 trabajos de cron corren como `postgres`, que es el dueño de las nueve. La
migración lo verifica en línea: para cada función comprueba (a) que
`authenticated` y `anon` no la alcanzan, (b) que **cada llamante declarado**
existe, es `SECURITY DEFINER` y su dueño conserva el `EXECUTE`, (c) que no
aparece en ninguna política, vista, índice, `DEFAULT` ni `CHECK`, y (d) que el
trabajo de cron sigue registrado con un `username` que puede ejecutarla.

##### Cuál recibía al actor por parámetro

**Una sola: `seed_default_pipeline(p_owner_id uuid)`.** Es el patrón `p_caller`
otra vez, y por eso ahí el `EXECUTE` no era un privilegio de más sino
**falsificación**. El parámetro no se compara con `auth.uid()` en ningún momento
y el cuerpo hace `insert into pipelines (owner_id, …) values (p_owner_id, …)`
más las 5 etapas.

**Reproducido antes de cerrarlo**, reponiendo el `GRANT` dentro de una
transacción revertida: el asesor `…0003` (Miguel Torrez) llamó
`seed_default_pipeline('…0002')` y quedó creado un embudo **con
`owner_id` = la admin Laura Quispe**, con sus 5 etapas, sin que ella hiciera
nada. La función además devuelve el embudo existente si ya lo hay, así que
tampoco fallaba de forma visible.

Las otras ocho no llevan identidad en la firma. Las dos de fan-out igual
permitían **fabricar contenido en la bandeja de otro**: en la misma transacción
revertida, `notify_auction_ended(<vehículo>)` llamada por el mismo asesor generó
**3 notificaciones** —al dueño, a la admin y al creador— anunciando el final de
una subasta que no terminó. Las cinco de cron hacen fan-out sobre **toda la
base** y estaban a un `POST /rest/v1/rpc/` de cualquiera con sesión.

##### Medido después

Las nueve, **por SQL con `set role authenticated`** y **por HTTP contra
PostgREST con el JWT firmado de un asesor** (sin `service_role`):
**9/9 → `42501` / `permission denied for function <fn>`**, HTTP **403**. Ni una
notificación ni un embudo creados.

##### Lo que esta migración NO hace, y por qué

- **No toca `service_role` ni `postgres`.** Igual que `20260806240000`: es la
  clave de servidor, y `postgres` es quien las invoca de verdad.
- **No reescribe `seed_default_pipeline()` para tomar `auth.uid()`.** Sus tres
  llamantes le pasan un `owner_id` que **no siempre es el llamante**
  (`create_lead_opportunity` le pasa `new.created_by`), así que cambiar la firma
  sería un cambio de contrato, no un endurecimiento. Sin `EXECUTE`, el único que
  puede elegir ese parámetro es `postgres`.
- **No toca `assert_authenticated()` / `assert_not_blocked()`**, que
  `authenticated` también puede ejecutar. Son guardias **sin efectos**: no
  escriben nada y lo único que revelan es si uno mismo está bloqueado, que ya se
  lee de la propia fila de `profiles`. Revocarlas no cierra ninguna superficie.
- **No toca `get_analytics()`**, que hoy tampoco tiene llamante en `src/`. **No
  es un ayudante interno**: es una operación de usuario con su propio gate de
  rol. Que esté sin uso es código muerto, no un agujero, y retirarla es otra
  sesión con su propio criterio. Queda anotado acá porque el barrido lo destapó.

---

#### `20260806300000` — el punto D: `WITH CHECK` propio en `profiles: owner editar`

##### La enumeración completa, que es lo primero que había que hacer

`profiles` tiene **exactamente 3 políticas de `UPDATE`**, las tres
**permisivas** y las tres `TO authenticated`. **No hay ninguna restrictiva**, o
sea que no hay ningún `AND` que rescate nada.

| Política                  | `USING`                     | `WITH CHECK`                                        |
| ------------------------- | --------------------------- | --------------------------------------------------- |
| `profiles: admin editar`  | admin ∧ id≠uid ∧ role≠owner | admin ∧ id≠uid ∧ role≠owner                         |
| `profiles: editar propio` | id=uid                      | id=uid ∧ `role`,`is_blocked`,`is_active` sin cambio |
| `profiles: owner editar`  | owner                       | **ausente ⇒ PostgreSQL reusa el `USING`**           |

**Combinación efectiva antes de la migración:**

```
USING      = (admin ∧ id≠uid ∧ role≠owner) ∨ (id=uid) ∨ (owner)
WITH CHECK = (admin ∧ id≠uid ∧ role≠owner) ∨ (id=uid ∧ nada crítico cambió) ∨ (owner)
```

Para un owner sobre su **propia** fila, el tercer término vale `true` **sin
mirar la fila** ⇒ el `OR` da `true` para cualquier escritura, y el candado de
`profiles: editar propio` no sirve de nada. Es la trampa que ya costó una
escalada en este proyecto (`20260803140000`): **un `WITH CHECK` sin control de
fila es un comodín que anula a los demás.** Medido en el baseline anterior:
`self_write,owner,{is_active=false, is_blocked=true, role=advisor, role=admin}`
en `allowed`, mientras que para admin y advisor salían en `rls_deny`.

##### El arreglo elegido, y por qué acá sí alcanza con tocar una sola política

```
WITH CHECK (
  owner
  AND ( id <> auth.uid()
        OR (role, is_blocked, is_active iguales a los actuales) )
)
```

El `USING` se conserva palabra por palabra: **qué filas puede tocar un owner no
cambia**; cambia qué puede dejar escrito en la suya. La forma
`id <> auth.uid() OR (…)` es deliberada: sobre filas ajenas la política sigue
siendo la de antes, y el candado se aplica solo donde el sujeto y el objeto son
la misma persona.

Agregar un `WITH CHECK` a una política permisiva no cierra nada si otra admite
la misma escritura, así que se verificó término por término: para un owner sobre
su propia fila, `profiles: admin editar` da `false` (no es admin) y
`profiles: editar propio` da `false` en cuanto cambia cualquiera de las tres
columnas. **El único término que decía `true` era el de esta política.** La
migración no se queda en el razonamiento: su §3 ejecuta los `UPDATE` como el
owner con `set role authenticated` + `request.jwt.claims` —lo que hace
PostgREST— dentro de una subtransacción abortada, y su §2 avisa si mañana
aparece una cuarta política permisiva de `UPDATE`.

##### Qué puede escribirse un owner sobre su propia fila, y qué no

**Sí**: las 19 columnas de perfil que edita `/perfil` (`full_name`,
`avatar_url`, `handle`, `phone`, `bio`, `address`, las 6 redes, `website`,
`email`…). No cambia nada para ellas.

**No, y cada una por su propio motivo:**

- **`role`** — _"no podés cambiar tu propio rol"_ es la regla vigente del
  sistema (§11 P7): la tenía `set_user_role()`, la tiene `rbac_grant_role()`, y
  `profiles: editar propio` ya la aplica a advisor y admin. **El owner era la
  única excepción, y no por decisión: por un `WITH CHECK` que falta.** Con dos
  dueños, además, autodegradarse ya no lo frena el invariante de §9.1.
- **`is_blocked`** — §9.2.2 (_"no podés bloquearte a vos mismo"_), que
  `set_user_blocked()` aplica desde siempre; el `PATCH` directo era la vuelta. Y
  hay algo peor que autobloquearse: **`profiles: owner editar` no mira
  `is_blocked`**, así que un owner **ya bloqueado se desbloqueaba solo**.
  Verificado por HTTP: con el dueño bloqueado, `PATCH {"is_blocked": false}`
  sobre su propia fila ⇒ **403**, y sigue bloqueado.
- **`is_active`** — es la razón declarada por la que
  `rbac_permission_admin_count()` **no** la incluye aunque §9.1 la pida
  (`20260806220001`, diferencia #2, motivo 2): _"un invariante de seguridad no
  se apoya en una columna que el propio sujeto controla"_. **Ese motivo ya no
  aplica**, y es lo que deja abierta la opción de darle semántica.

Los satélites `blocked_at`, `blocked_by` y `blocked_reason` **quedan
escribibles**: sin poder mover `is_blocked` son metadatos de un estado que no se
puede cambiar. No se agregaron para no ampliar la condición más allá de lo que
el motivo justifica.

##### Medido por HTTP con JWT firmado

| Operación del owner                                         | Resultado                                              |
| ----------------------------------------------------------- | ------------------------------------------------------ |
| `PATCH` propio `{"is_active": false}`                       | **403** — _new row violates row-level security policy_ |
| `PATCH` propio `{"is_blocked": true}`                       | **403**                                                |
| `PATCH` propio `{"role": "advisor"}` / `{"role":"admin"}`   | **403**                                                |
| `PATCH` propio `{"bio": …, "phone": …}`                     | **200** — `/perfil` no se rompe                        |
| `PATCH` ajeno `{"role": "admin"}`                           | **200** — sobre filas ajenas no cambia nada            |
| Owner **bloqueado**, `PATCH` propio `{"is_blocked": false}` | **403** — la vía de auto-desbloqueo también se cierra  |

##### 🔴 `is_active` sigue siendo una columna muerta, y eso NO se arregla acá

P10 la midió y sigue vigente: **nadie la escribe** (ninguna función SQL la
asigna, ningún `.ts` la escribe sobre `profiles`; los 108 usos de `is_active` en
`src/` son de otras tablas) y **cinco funciones la exigen** (`get_owner_id`,
`get_analytics` y los fan-outs piden `is_active and not is_blocked`), o sea que
hoy equivale a `not is_blocked` **por accidente**.

Esta migración la vuelve **consistente** —ya no la escribe nadie, ni siquiera su
propio dueño— pero sigue siendo **una columna que parece un control de acceso
sin serlo**. Las dos salidas siguen abiertas y son otra sesión:

- **Retirarla** y dejar `is_blocked` como única bandera. Toca 5 funciones SQL, 2
  componentes y una migración.
- **Cablearla**: darle semántica ("dado de baja" vs "bloqueado por sanción"),
  con UI que la escriba, documentación de la diferencia, y **volver a
  `rbac_permission_admin_count()` a sumarla** al invariante de §9.1 — que es lo
  que el comentario de esa función pide desde `20260806220001`.

La condición que faltaba para cualquiera de las dos —cerrar antes el
`WITH CHECK` de `profiles`— **ya está cumplida**.

---

#### Caminos sin usuario, en verde tras el punto C — 15 comprobaciones

Todo dentro de transacciones revertidas, con `auth.uid()` en `NULL`:

| Camino                                                                | Resultado                                                                                                                                                                          |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Los 5 trabajos de `pg_cron`**, con el comando exacto de `cron.job`  | corren sin excepción, los 5 con `username = postgres`                                                                                                                              |
| `get_owner_id`, `notify_auction_ended`, `notify_vehicle_state_change` | ídem, sin llamante                                                                                                                                                                 |
| `notify_duplicate_lead_attempt`, `seed_default_pipeline`              | ídem (la segunda, idempotente: devuelve el embudo existente)                                                                                                                       |
| **Alta de usuarios** (`INSERT` en `auth.users`)                       | `handle_new_user()` crea el perfil (`advisor`), `seed_pipeline_on_profile()` siembra **1 embudo + 5 etapas**, y el sincronizador RBAC escribe `user_roles` con `is_primary = true` |
| `block_signup_when_closed()`                                          | frenó el alta con `registration_closed` con el registro cerrado — sigue vivo                                                                                                       |
| **Triggers** en `UPDATE` reales de `leads`, `vehicles`, `quotes`      | los `log_*` corren sin error                                                                                                                                                       |
| `INSERT` en `notifications`                                           | `notify_push_webhook` → `net.http_post()` **encola** (0 → 1), y el `ROLLBACK` la borra: **ningún webhook sale a internet**                                                         |
| `search_leads()` con acentos                                          | `f_unaccent()` y los índices trigram siguen resolviendo                                                                                                                            |

#### Alta de leads con teléfono duplicado — sin regresión

Es lo que más fácil se rompía con el punto C, porque toca fan-outs de
notificación. Como asesor autenticado (`…0003`, Miguel Torrez), en una
transacción revertida, sobre el teléfono de un lead del dueño:

- `create_lead()` devuelve **`duplicate_lead`** con su payload completo (el
  bloque `creator` con id, email, teléfono y nombre del dueño);
- **el creador original recibe la notificación**: 3 → 4;
- y el cuerpo nombra a **quien realmente llamó**:
  _"Miguel Torrez intentó registrar un lead con el teléfono de «Marco Antonio
  Vega», que ya está a tu nombre."_
- **0 leads creados de más**.

#### Retención sin regresión — la prueba de la sesión 13, otra vez en verde

Por HTTP, con un asesor que además tiene el rol aditivo "Asesor de logística"
(`logistics.document.write`, `logistics.expense.write`), creado y otorgado con
las RPC. Los pasos ② y ③ pasan ahora por la dominancia nueva:

| Paso                     | Permisos resultantes                                        | Roles primarios | `profiles.role` |
| ------------------------ | ----------------------------------------------------------- | --------------- | --------------- |
| advisor + aditivo        | `document.write, expense.write` (solo las 2 del aditivo)    | 1               | `advisor` ✓     |
| → ascendido a **admin**  | las 8 de admin (que ya contienen a las 2 del aditivo)       | 1               | `admin` ✓       |
| → devuelto a **advisor** | `document.write, expense.write` — **cero residuo de admin** | 1               | `advisor` ✓     |

#### Diferencias entre lo que afirmaban los informes anteriores y lo que se encontró

| #   | Lo que decía                                                                            | Lo que se midió                                                                                                                                                                                                                       |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | La sesión de la UI: el hueco de `rbac_grant_role()` "hoy lo tapa el invariante de §9.1" | **Confirmado, y el matiz importa**: lo tapa porque hay **un solo dueño**, no porque el invariante lo contemple. Con dos, la operación devuelve **204**. Es un efecto colateral del tamaño de la población, no un candado.             |
| 2   | §4.5: "Asignar rol `R` a alguien ⟺ `R ⊑ yo`"                                            | **Incompleto.** La formulación supone —sin decirlo— que asignar solo **suma**. Con un rol primario único, asignar también **resta**, y ahí hace falta la mitad "antes". `set_user_role()` sí cubría las dos direcciones.              |
| 3   | La sesión 16: "hay otras **nueve** funciones internas"                                  | **Correcto**, verificado por predicado y no heredado. Pero el número solo se sostiene con el filtro completo: sin descartar las funciones de trigger y las referenciadas por políticas/vistas, el barrido devuelve **76** candidatas. |
| 4   | (no se menciona en ningún informe)                                                      | **`get_lead_phone()` tiene la misma forma que las nueve y no se puede tocar**: `leads_safe` es `security_invoker`. Es el contraejemplo que vuelve obligatoria la verificación una por una, y ahora tiene un assert propio.            |
| 5   | (no se menciona)                                                                        | **`seed_default_pipeline()` era falsificable igual que `notify_duplicate_lead_attempt()`.** La sesión 16 la clasificó como "ayudante de alta de perfil" sin notar que recibe al dueño por parámetro.                                  |
| 6   | La sesión 13: `profiles: owner editar` deja al owner escribirse `is_active`             | **Confirmado, y era más ancho que eso**: también `role`, `is_blocked`, y —lo que ningún informe anotó— **un owner ya bloqueado podía desbloquearse solo**, porque esa política no mira `is_blocked`.                                  |
| 7   | (no se menciona)                                                                        | **`profiles: admin editar` no tiene el hueco del punto A y es más estricta que la RPC**: lleva el candado en el `USING` y en el `WITH CHECK`. El camino por RLS estaba mejor cubierto que el camino por RPC.                          |
| 8   | (no se menciona)                                                                        | **`get_analytics()` no tiene ningún llamante en `src/`.** No entra en el alcance del punto C —tiene gate propio y es una operación de usuario— pero es código muerto que conviene decidir.                                            |

#### Qué queda abierto

- **`is_active`**: retirarla o cablearla (ver arriba). La condición previa ya
  está cumplida.
- **`docs/rbac/rescue.sql` (§9.4 ①) sigue sin existir.**
- **`rbac.role.read` sigue sin punto de enforcement**: las cuatro políticas de
  `SELECT` del RBAC son `USING (true)` para `authenticated`. Restringirlas mueve
  filas del baseline y es decisión de las Fases 4–7, diferidas.
- **`set_user_blocked()` sigue con el gate escrito contra el enum**
  (`get_my_role() in ('admin','owner')` + "un admin no puede bloquear al
  dueño"). Es correcto hoy; migrarlo a dominancia es Fase 5.
- **Las 9 funciones del punto C siguen apareciendo en `database.generated.ts`**
  aunque `authenticated` no pueda ejecutarlas: `supabase gen types` enumera
  `pg_proc`, no los ACL. Es cosmético; llamarlas desde el cliente da `42501`.
- **El `README.md` raíz sigue diciendo _"roles y bloqueo vía `set_user_role` /
  `set_user_blocked`"_.** Es documentación y quedó fuera del alcance declarado
  de esta sesión; hay que corregirlo.

### 2026-08-03 · `supabase db reset` — re-semilla

**130 líneas**, ninguna de permisos. La base local había acumulado datos de uso
real por encima de la semilla; el `reset` la devolvió al estado canónico.

- Las 10 secciones de semántica de permisos (`has_permission`, `perspective`,
  `role_gate_drift`, `lead_phone`, `self_write`, `state_transition`,
  `storage_objects`, `assert`, `actors`, `meta`) quedaron **byte a byte
  idénticas**.
- En las 1180 filas de `rls_sweep` **ningún `outcome` cambió**. Solo se movieron
  `value`, `total` y el `note` derivado de ellos, en 6 tablas: `audit_logs`
  (17→13), `notifications` (12→6), `vehicle_state_history` (13→11),
  `shipments` (1→0), `shipment_vehicles` (1→0), `customs_declarations` (1→0).

> **Regla que sale de esto: el baseline se regenera SIEMPRE inmediatamente
> después de un `supabase db reset`.** Es el único estado que otra persona puede
> reproducir. Si se regenera sobre una base con datos acumulados, el siguiente
> `--check` mostrará decenas de líneas de ruido.

⚠ **Pérdida de cobertura a recuperar.** `shipments`, `shipment_vehicles` y
`customs_declarations` quedaron vacías en la semilla, así que sus sondas de
`update`/`delete` pasaron de discriminar (`rls=allow` / `rls=deny_all_rows`) a
`rls=undetermined_empty_table`. Son 3 de las 10 tablas de la fachada. Su
`INSERT` **sí** sigue discriminando, que es la operación que gobierna
`has_permission()`, así que la verificación de la Fase 2 se sostiene; pero se
perdió la evidencia directa de la fuga de §2.3 (`advisor` veía 0 de 1 en
`shipments` y `customs_declarations`, ahora ve 0 de 0). Se recupera sembrando
filas de sonda dentro de la subtransacción abortada, igual que ya hace la
sección `storage_objects`.

---

### 2026-09-18 · `20260918130000` (papelera, etapa 3b) — y la deriva acumulada desde el 2026-08-06

El baseline estaba sin regenerar desde el 2026-08-06 (`docs/PLAN.md`). Se
regeneró junto con la etapa 3b de la papelera, y el diff se separó en dos con
un baseline intermedio, tomado sobre la base con la 3a y **sin** la 3b.

**Lo de la 3b: 1 fila.** `meta,policies_public` 238 → 248, y las 10 políticas
`"<hijo>: vehículo/cotización fuera de la papelera"` en `baseline-policies.sql`.
Ninguna fila de `rls_sweep` cambia: el barrido corre sobre el seed, y ningún
hijo del seed cuelga de un vehículo borrado (lo mismo que midió producción, ver
`docs/DECISIONES.md`).

**La deriva vieja: 1080 filas nuevas, 1240 modificadas, 40 eliminadas.** Se
leyó por clase y no fila por fila. De las 1240 modificadas, **41 cambian de
`outcome`**. Todas las demás mueven sólo `value`/`total`/`note` por datos del
seed, que creció.

- `meta`: `policies_public` 169 → 238 (antes de la 3b), `policies_storage`
  16 → 42, `rls_tables_public` 61 → 91.
- `rls_sweep`: **600 nuevas** = 30 tablas nuevas × 20 sondas (chat, `tasks`,
  `office_vehicles`, `quote_formula_versions`, `quote_revisions`,
  `quote_invoices`, las `web_*`, `trash_batches`, `storage_gc_queue`…). **25
  cambian de `outcome`**, ninguna por perder acceso en RLS:
  - 14 `ok → blocked_other` en `DELETE` de `catalog_categories`,
    `catalog_vehicles`, `contact_companies`, `document_types`, `events`,
    `expense_categories` y `vehicle_states`. La columna `rls` sigue en
    `allow`: lo que frena ahora es una FK (`23503`, filas del seed que las
    referencian) o un rechazo `23514`.
  - 8 `blocked_other → rls_deny` en `INSERT` de owner/admin sobre
    `follow_ups`, `lead_phones`, `opportunities` y `vehicle_interests`:
    `f0ee1b8f` (2026-09-05) cerró la escritura sobre leads ajenos y el rol
    dejó de dar bypass. El lead sintético del smoke no es de ellos.
  - 3 `rls_deny → blocked_other` en `INSERT` de admin sobre
    `vehicle_states`, `vehicle_state_transitions` y
    `vehicle_state_requirements`: `20260912110000` le dio al admin la
    configuración de fases, a propósito.
- `lead_phone`: 360 nuevas (leads nuevos del seed), 8 eliminadas. 12 cambian
  entre `full` y `masked`, siempre acompañando a `in_lead_advisors` del seed.
  Los dos asserts `phone_masking_without_lead_advisors` siguen en **PASS**.
- `storage_objects`: 80 nuevas = 4 buckets nuevos (`catalog-files`, `office`,
  `web-articles`, `web-testimonials`).
- `coverage`: de 33 tablas `partial,empty_table` quedan 11. Las demás ya
  tienen filas en el seed y el barrido las cubre enteras. Las 10 nuevas son
  tablas nuevas que siguen vacías.
- `residue`: 30 nuevas (las tablas nuevas) y 57 conteos que se movieron.
- `state_transition`: 2 `allowed_missing_docs → allowed` (Grúa a patio →
  En patio), por los requisitos de documentos de esa fase.
- `role_gate_drift`, `perspective`, `assert`: **1 MISMATCH y 1 FAIL que no son
  de permisos.** Ver «Asserts que hoy fallan».

### 2026-10-01 · `20261001130000` — `vehicle_transport` (A3 de `docs/repuestos-y-flujos.md`)

**21 líneas nuevas, 0 modificadas, 0 eliminadas.** Tabla y permiso nuevos,
nada existente cambia de comportamiento.

| Línea                                    | Antes → después                                 | Por qué                                                                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                   | 248 → 253                                       | Las 5 políticas de `vehicle_transport`: `leer`, `insertar`, `editar`, `eliminar`, `vehículo fuera de la papelera`.                                                                                                          |
| `meta,rls_tables_public`                 | 91 → 92                                         | La tabla nueva.                                                                                                                                                                                                             |
| `meta,rls_tables_swept`                  | 93 → 94                                         | Ídem.                                                                                                                                                                                                                       |
| `rls_sweep,*,public.permissions,select`  | total 11 → 12                                   | La fila de `logistics.transport.write`.                                                                                                                                                                                     |
| `rls_sweep,*,public.role_permissions,*`  | total 20 → 22                                   | Las dos concesiones (owner, admin) por `INSERT … SELECT` desde `logistics.shipment.write`.                                                                                                                                  |
| `rls_sweep,*,public.vehicle_transport,*` | — → 20 filas nuevas (5 actores × 4 operaciones) | owner/admin ven las 27 filas backfilleadas y pueden editar/borrar (tienen `logistics.transport.write`); advisor ve sólo las de sus leads (`can_access_vehicle_logistics`) y no puede escribir (`rls_deny`); anon sin grant. |
| `residue,-,public.permissions`           | 11 → 12                                         | Ídem.                                                                                                                                                                                                                       |
| `residue,-,public.role_permissions`      | 20 → 22                                         | Ídem.                                                                                                                                                                                                                       |
| `residue,-,public.vehicle_transport`     | — → 27                                          | El backfill desde `shipment_vehicles` activos.                                                                                                                                                                              |
| `residue,-,ALL_RLS_TABLES`               | 3345 → 3375                                     | Suma exacta de las tres filas de arriba (27+1+2).                                                                                                                                                                           |

**Lo que deliberadamente NO cambió:** `role_gate_drift`, `perspective_matrix_rpc_matches_role_gate`
y el resto de `assert` quedan idénticos — `logistics.transport.write` todavía
no tiene ningún gate en TypeScript que comparar contra (no hay pantalla: la
tarjeta «Transporte» es A4), así que no hay una fila nueva que pudiera
divergir. El FAIL/MISMATCH preexistente de esa sección (ver «Asserts que hoy
fallan») es el mismo de antes, sin relación con este paso.

### 2026-10-01 · `20261001140000` — RPC de contactos para la tarjeta «Transporte» (A4 de `docs/repuestos-y-flujos.md`)

**7 líneas nuevas, 0 modificadas, 0 eliminadas.** Dos RPC `SECURITY DEFINER`
nuevas, ninguna policy ni tabla — `baseline-policies.sql` sale idéntico.

| Línea                                                                | Antes → después          | Por qué                                                                                                                                                                                  |
| -------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `has_permission,{owner,admin},logistics.transport.write`             | — → 2 filas `true`       | Ya tenían la clave desde A3 (backfill por `shipment.write`); se suma al barrido genérico de `has_permission()` para que quede en la red, igual que el resto de las claves `logistics.*`. |
| `has_permission,{advisor,advisor_blocked},logistics.transport.write` | — → 2 filas `false`      | Ídem, sin la clave.                                                                                                                                                                      |
| `has_permission,anon,logistics.transport.write`                      | — → 1 fila `error 42501` | `assert_authenticated()` la frena antes de evaluar, como el resto de las claves `logistics.*` para `anon`.                                                                               |
| `anon_rpc,anon,vehicle_transport_contact_name`                       | — → `no_grant`           | El `REVOKE … FROM anon` de la migración, medido — mismo motivo que `can_access_vehicle_logistics` (fila 18 de la sonda).                                                                 |
| `anon_rpc,anon,vehicle_transport_contact_options`                    | — → `no_grant`           | Ídem.                                                                                                                                                                                    |

**Efecto colateral, en el propio script, no en el baseline**: al insertar
`logistics.transport.write` en el medio de la lista de claves de la sección
`has_permission` (ord 4), el corte `case when k.ord = 12 then … when k.ord >=
9 then …` que etiqueta cada fila como `facade_key`/`rbac_key`/
`control_key_expect_false` **por posición** se desalineó — tres filas
(`logistics.read.all`, `rbac.user_role.write`, `rbac.smoke.nonexistent.key`)
salieron con la etiqueta de su vecina. Se arregló cortando por el TEXTO de
la clave (`k.key like 'rbac.%'` / `= 'rbac.smoke.nonexistent.key'`) en vez
de `k.ord`, así que una clave nueva insertada en el medio no puede volver a
desalinearlo. `baseline.csv` no quedó con esas 3 filas corridas: el fix se
hizo ANTES de regenerar el baseline committeado.

**Lo que deliberadamente NO cambió**: los tres lugares de `role_gate_drift`
(`canConfigStates` contra `logistics.state_config.write`, por su historia de
divergencia real documentada arriba) no ganaron una fila para
`canWriteTransport`/`logistics.transport.write` — esa instrumentación es
específica de la Fase 9 de ese bug viejo, no un mecanismo genérico por
clave; `logistics.transport.write` es una clave «plana» más, como
`logistics.document.write` o `logistics.shipment.write`, que tampoco la
tienen.

### 2026-10-01 · corrección de `scripts/rbac-smoke.sql` — sin migración

**4 líneas modificadas, 0 nuevas, 0 eliminadas.** No se tocó ninguna
migración ni `role_permissions`: el estado de la base ya era correcto, lo
que se corrigió fue el smoke.

**Qué estaba mal.** `scripts/rbac-smoke.sql` transcribía a mano, en tres
lugares (`role_gate_drift` de `ASSERT 1`, la matriz `perspective` de
`ASSERT 2`, la comparación de `ASSERT 2b`), un `ROLE_GATE` que decía
`canConfigStates` (`logistics.state_config.write`) `'{owner}'` — mientras las
otras 6 claves de logística ya eran `'{admin,owner}'`.

**Desde cuándo estaba mal.** Desde `20260912110000_admin_vehicle_state_config_write.sql`
(2026-09-12, docs/DECISIONES.md "Admin administra `/configuracion/flujos`
igual que el dueño"), que le dio esa clave al admin a propósito —seis
semanas antes de esta corrección—. El síntoma (`FAIL`/`MISMATCH`) se
detectó y diagnosticó el 2026-09-18 (ver «Actualización 2026-09-18» abajo y
`docs/PLAN.md`), pero quedó anotado como tarea aparte sin cerrar hasta
ahora.

**Por qué la base tenía razón.** `role_permissions` siempre fue la fuente de
verdad: `my_effective_permissions()` calcula `permisos(yo) ∩
permisos(perspectiva)` a partir de esa tabla, sin ningún `CASE` por clave.
El `ROLE_GATE` hardcodeado del smoke es una transcripción de apoyo para dos
asserts (comparar la vía vieja contra la nueva), no la autoridad — y esa
transcripción fue la que no se actualizó cuando `role_permissions` cambió.

**El diff** (`docs/rbac/baseline.csv`, 4 líneas, `baseline-policies.sql`
idéntico — no hay policy ni tabla de por medio):

| Línea                                                                | Antes → después           | Por qué                                                                                                                                                        |
| -------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `role_gate_drift,admin,logistics.state_config.write,canConfigStates` | `MISMATCH` → `MATCH`      | El `ROLE_GATE` transcrito ya dice lo mismo que `has_permission()`.                                                                                             |
| `perspective,admin,perspective:admin,canConfigStates`                | `false` → `true`          | Con el `ROLE_GATE` corregido, un admin viéndose a sí mismo (perspectiva `admin`) sí puede configurar fases — que es lo que la UI ya hacía desde el 2026-09-12. |
| `perspective,owner,perspective:admin,canConfigStates`                | `false` → `true`          | Un owner simulando la perspectiva `admin` ve lo mismo que un admin real: la corrección es simétrica entre las dos filas que miran la perspectiva `admin`.      |
| `assert,-,perspective_matrix_rpc_matches_role_gate,…`                | `FAIL,2,42` → `PASS,0,42` | Las 2 combinaciones que divergían (las de arriba) ya no divergen.                                                                                              |

Verificado con `bash scripts/rbac-smoke.sh` (sin `--check`, para ver el
stdout completo): `FAIL=0 · ROLE_GATE MISMATCH=0`, las 6 líneas de `assert`
en `PASS`. `pnpm test`, `pnpm build` y `git status` limpios.

### 2026-10-02 · `20261002110000` — roles adicionales en el flujo de vehículos (A7 de `docs/repuestos-y-flujos.md`)

**117 líneas nuevas, 3 modificadas, 0 eliminadas. La sección
`state_transition` (ASSERT 4) no cambió ni una línea**, y es la prueba que
pide §11.4 para todo el bloque A: el cambio a `change_vehicle_state()` es
aditivo. Con las dos tablas puente vacías —producción, sin backfill— la rama
nueva nunca concede nada, y los actores del smoke sólo tienen su rol de
sistema. Lo fija además, con el **mensaje completo** y el SQLSTATE de cada
caso (el CSV sólo guarda la categoría), `src/features/vehiculos/lib/
vehicle-transition-roles.sql-parity.test.ts` contra una foto tomada antes de
la migración (`test/sql-parity/state-transition-matrix.pre-a7.json`).

Se regeneró en dos tiempos, los dos medidos con `--check` antes de escribir:
primero sólo la sección `state_catalog` nueva contra la base de `2ccefdf9`
(69 líneas nuevas, nada más), después la migración.

| Línea                                                                  | Antes → después           | Por qué                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state_catalog,*`                                                      | — → 71 filas              | Sección nueva, sin sondas: las 24 fases (`allowed_roles`, `is_active`, `is_initial`), las 45 transiciones (lista propia o `null`) y el conteo de cada tabla puente (0 y 0). Es el catálogo con el que `state-targets.baseline.test.ts` compara el espejo de TS contra ASSERT 4. |
| `meta,policies_public`                                                 | 253 → 255                 | Las dos políticas `…: leer` de las tablas puente. No tienen política de escritura, a propósito (ver DECISIONES, A7).                                                                                                                                                            |
| `meta,rls_tables_public` / `rls_tables_swept`                          | 92 → 94 / 94 → 96         | Las dos tablas nuevas.                                                                                                                                                                                                                                                          |
| `rls_sweep,*,public.vehicle_state_allowed_roles,*`                     | — → 20 filas              | Los 4 autenticados leen (`ok`, 0 filas); escribir es `no_grant` para todos (sólo tienen `SELECT`: la única puerta son las RPC con dominancia); anon sin nada.                                                                                                                   |
| `rls_sweep,*,public.vehicle_state_transition_allowed_roles,*`          | — → 20 filas              | Ídem.                                                                                                                                                                                                                                                                           |
| `coverage,-,public.vehicle_state*_allowed_roles`                       | — → 2 filas `empty_table` | Sin filas, update/delete devuelven 0 y no distinguen denegado de vacío — es el `no_grant` de arriba el que mide el cierre.                                                                                                                                                      |
| `residue,-,public.vehicle_state*_allowed_roles`                        | — → 2 filas en 0          | Sin backfill.                                                                                                                                                                                                                                                                   |
| `anon_rpc,anon,set_vehicle_state_allowed_roles` / `…_transition_roles` | — → `no_grant`            | El `REVOKE … FROM anon` explícito de la migración, medido (mismo motivo que las de A4).                                                                                                                                                                                         |

`baseline-policies.sql`: las dos tablas en la lista de `ENABLE ROW LEVEL
SECURITY` y sus dos políticas `FOR SELECT TO authenticated USING (true)`.
`rbac_delete_role` cambió de cuerpo (precuenta de concesiones), pero ninguna
sonda del smoke borra un rol concedido: el caso vive en la sonda de A7 de
`test/sql-parity`. Stdout de `bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE
MISMATCH=0`.

### 2026-10-02 · `20261002130000` — catálogos de repuestos y sus dos claves (B1 de `docs/repuestos-y-flujos.md`)

**118 líneas nuevas, 46 modificadas, 0 eliminadas.** Las 46 modificadas son
**sólo cifras**: las dos claves nuevas sumaron 2 filas a `permissions` (12 → 14)
y 4 a `role_permissions` (22 → 26), y eso se refleja en las filas
`rls_sweep`/`residue` de esas dos tablas y en tres `meta`. **La sección
`state_transition` no cambió ni una línea.** `baseline-policies.sql`: 150
líneas nuevas, ninguna modificada ni eliminada.

| Línea                                                                  | Antes → después           | Por qué                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                                                 | 255 → 275                 | Las 4 políticas de cada uno de los 5 catálogos (leer, insertar, editar, eliminar).                                                                                                                                      |
| `meta,rls_tables_public` / `rls_tables_swept`                          | 94 → 99 / 96 → 101        | Las cinco tablas nuevas.                                                                                                                                                                                                |
| `rls_sweep,*,public.part_*,*`                                          | — → 100 filas             | owner y admin: leen y escriben (`insert` sale `blocked_other`/23502 porque la sonda no manda `name`: la RLS lo dejó pasar); advisor y advisor_blocked: leen 0 filas y `insert` es `rls_deny`; anon: `no_grant` en todo. |
| `coverage,-,public.part_*`                                             | — → 5 filas `empty_table` | Sin filas, update/delete devuelven 0 y no distinguen denegado de vacío. Es la contracara de «ningún valor de catálogo en la migración».                                                                                 |
| `residue,-,public.part_*`                                              | — → 5 filas en 0          | La migración no inserta ningún valor.                                                                                                                                                                                   |
| `anon_rpc,anon,*_parts_catalog_*`                                      | — → 6 filas `no_grant`    | Las seis RPC con su `REVOKE … FROM anon` explícito, medido (sondas nuevas 33-38 de `rbac-smoke.sql`, mismo motivo que las de A4/A7).                                                                                    |
| `internal_rpc,authenticated,_parts_catalog_*`                          | — → 2 filas `revoked`     | Los dos helpers, sin `EXECUTE` para `authenticated` (sólo los llaman las RPC).                                                                                                                                          |
| `rls_sweep,*,public.permissions` / `role_permissions`                  | cifras 12 → 14 / 22 → 26  | Las dos claves y sus 4 concesiones (owner y admin, ambas).                                                                                                                                                              |
| `residue,-,public.permissions` / `role_permissions` / `ALL_RLS_TABLES` | 12/22/3375 → 14/26/3381   | Ídem.                                                                                                                                                                                                                   |

**Cómo se obtuvo esta baseline.** Al cerrar B1 el smoke daba 441 filas de
diferencia contra la baseline commiteada, también en `HEAD` limpio (`rls_sweep`,
`anon_rpc`, `has_permission`, `internal_rpc`). **No eran del repo: era la CLI de
Supabase que había hecho el `db reset`** (`pnpm dlx supabase@2.117.0` deja
`anon=arwdDxtm` en el default ACL de `public`; la instalada, 2.109.1, deja
`anon=Dxtm`). Causa probada en `docs/DECISIONES.md` (2026-10-02, corrección de la
entrada de A6). Para que el diff de B1 fuera sólo B1 se había fusionado a mano la
diferencia entre una corrida en `HEAD` limpio y otra con B1; contra un stack sano
(CLI instalada) esta baseline resultó **idéntica** a la salida del smoke, así que
no hubo que regenerarla. Desde entonces `scripts/env-guard.sql` hace abortar al
smoke con «entorno contaminado» antes de medir si la base salió de un bootstrap así.

Stdout de `bash scripts/rbac-smoke.sh` con B1: `FAIL=0 · ROLE_GATE MISMATCH=0`
(109 tablas con RLS, conteos antes/después idénticos).

### 2026-10-02 · `20261002140000` — el flujo de repuestos: base, clave y guardián (B2a de `docs/repuestos-y-flujos.md`)

**101 líneas nuevas, 46 modificadas, 0 eliminadas. Las secciones
`state_transition` (184 líneas, ASSERT 4) y `state_catalog` no cambiaron ni una
línea**, que es la prueba que pide §11.4 de que el bloque no toca el flujo de
vehículos. Las 46 modificadas son **sólo cifras**: la clave nueva suma 1 fila a
`permissions` (14 → 15) y 2 a `role_permissions` (26 → 28: owner y admin), y eso
se refleja en las filas `rls_sweep`/`residue` de esas dos tablas y en tres
`meta`. `baseline-policies.sql`: 90 líneas nuevas (las 4 tablas y sus 12
políticas), ninguna modificada ni eliminada.

| Línea                                                                  | Antes → después           | Por qué                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                                                 | 275 → 287                 | Las 12 políticas: leer en las 4 tablas; insertar/editar/eliminar en `part_states` y `part_state_requirements`; insertar/eliminar (sin editar) en `part_state_transitions`. **`part_state_allowed_roles` sólo tiene la de lectura**, a propósito (la RPC con dominancia es su única puerta). |
| `meta,rls_tables_public` / `rls_tables_swept`                          | 99 → 103 / 101 → 105      | Las cuatro tablas nuevas.                                                                                                                                                                                                                                                                   |
| `rls_sweep,*,public.part_states,*`                                     | — → 20 filas              | owner y admin leen y escriben (`insert` sale `blocked_other`/23502: la sonda no manda `name` y la RLS lo dejó pasar); asesor y asesor bloqueado leen 0 filas y `insert` es `rls_deny`; anon `no_grant` en todo.                                                                             |
| `rls_sweep,*,public.part_state_transitions,*`                          | — → 20 filas              | Ídem, con `update` en `no_grant` para todos los autenticados: sin política ni GRANT de UPDATE.                                                                                                                                                                                              |
| `rls_sweep,*,public.part_state_requirements,*`                         | — → 20 filas              | Ídem `part_states`.                                                                                                                                                                                                                                                                         |
| `rls_sweep,*,public.part_state_allowed_roles,*`                        | — → 20 filas              | Los 4 autenticados leen (`ok`, 0 filas); escribir es `no_grant` para todos (sólo tienen `SELECT`); anon sin nada. Mismo resultado que las tablas puente de A7.                                                                                                                              |
| `coverage,-,public.part_state*`                                        | — → 4 filas `empty_table` | Sin filas, update/delete devuelven 0 y no distinguen denegado de vacío. Es la contracara de «ninguna fase, transición ni requisito en la migración».                                                                                                                                        |
| `residue,-,public.part_state*`                                         | — → 4 filas en 0          | Producción no recibe ningún valor de negocio por migración (§11.1).                                                                                                                                                                                                                         |
| `anon_rpc,anon,*_part_state*`                                          | — → 11 filas `no_grant`   | Las once RPC con su `REVOKE … FROM anon` explícito, medido (sondas nuevas 39-49 de `rbac-smoke.sql`).                                                                                                                                                                                       |
| `internal_rpc,authenticated,_part_state_*` y trigger                   | — → 2 filas `revoked`     | El catálogo de campos (vacío hasta B3) y el trigger de forma, sin `EXECUTE` para `authenticated`: sólo los llaman el trigger y las RPC, todos `SECURITY DEFINER`.                                                                                                                           |
| `rls_sweep,*,public.permissions` / `role_permissions`                  | cifras 14 → 15 / 26 → 28  | La clave `flows.parts.write` y sus dos concesiones (owner y admin).                                                                                                                                                                                                                         |
| `residue,-,public.permissions` / `role_permissions` / `ALL_RLS_TABLES` | 14/26/3381 → 15/28/3384   | Ídem.                                                                                                                                                                                                                                                                                       |

Se regeneró contra un stack hecho con la CLI instalada (2.109.1, `supabase db
reset` desde el árbol principal); antes de escribir, `--check` mostró
exactamente este diff y `scripts/env-guard.sql` pasó. Stdout de
`bash scripts/rbac-smoke.sh` con B2a: `FAIL=0 · ROLE_GATE MISMATCH=0`, 113
tablas con RLS, conteos antes/después idénticos (cero residuo). Y `bash
scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y
`baseline-policies.sql` idénticos.

### 2026-10-02 · `20261002190000` — proyectos, ítems, historial y notas de repuestos (B3a de `docs/repuestos-y-flujos.md`)

**92 líneas nuevas, 46 modificadas, 0 eliminadas. Las secciones
`state_transition` y `state_catalog` no cambiaron ni una línea**: B3a no toca el
flujo de vehículos. Las 46 modificadas son **sólo cifras**: las dos claves
nuevas suman 2 filas a `permissions` (15 → 17) y 4 a `role_permissions`
(28 → 32: owner y admin, las dos claves), y eso se refleja en las filas
`rls_sweep`/`residue` de esas dos tablas y en tres `meta`.
`baseline-policies.sql`: 79 líneas nuevas (las cuatro tablas y sus 10
políticas), ninguna modificada ni eliminada.

| Línea                                                                           | Antes → después           | Por qué                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                                                          | 287 → 297                 | Las 10 políticas: leer en las 4 tablas; insertar/editar en proyectos, repuestos y notas. **Ninguna de DELETE y ninguna de escritura en el historial**, a propósito.                                        |
| `meta,rls_tables_public` / `rls_tables_swept`                                   | 103 → 107 / 105 → 109     | Las cuatro tablas nuevas.                                                                                                                                                                                  |
| `rls_sweep,*,public.part_projects,*` y `part_item_notes`                        | — → 20 filas c/u          | Leen los 4 autenticados (0 filas); `insert` es `rls_deny` para asesor y asesor bloqueado, `blocked_other`/23502 para owner y admin (la sonda no manda `vehicle_label`); `delete` es `no_grant` para todos. |
| `rls_sweep,*,public.part_items,*`                                               | — → 20 filas              | Ídem, con `insert` en `rls_deny` también para owner y admin (la sonda no apunta a una fase inicial: la política lo exige) y **`update` en `no_grant`**: el UPDATE es por columna y la sonda escribe todas. |
| `rls_sweep,*,public.part_item_state_history,*`                                  | — → 20 filas              | Leen los 4 (0 filas); **escribir es `no_grant` para todos**, el dueño incluido: sólo la RPC de B3b la escribirá.                                                                                           |
| `coverage,-,public.part_*`                                                      | — → 4 filas `empty_table` | Sin filas, update/delete devuelven 0 y no distinguen denegado de vacío. Es la contracara de «ninguna fila de negocio en la migración».                                                                     |
| `residue,-,public.part_*`                                                       | — → 4 filas en 0          | Producción no recibe ningún dato por migración (§11.1).                                                                                                                                                    |
| `anon_rpc,anon,{delete_part_project,parts_contact_options,parts_contact_names}` | — → 3 filas `no_grant`    | Las tres RPC con su `REVOKE … FROM anon` explícito, medido (sondas nuevas 82-84 de `rbac-smoke.sql`).                                                                                                      |
| `internal_rpc,authenticated,enforce_part_project_vehicle_unique`                | — → 1 fila `revoked`      | La guarda del segundo proyecto de un vehículo, sin `EXECUTE` para `authenticated`: sólo la dispara el trigger.                                                                                             |
| `rls_sweep,*,public.permissions` / `role_permissions`                           | cifras 15 → 17 / 28 → 32  | `parts.project.write` y `parts.item.advance` con sus concesiones (owner y admin).                                                                                                                          |
| `residue,-,public.permissions` / `role_permissions` / `ALL_RLS_TABLES`          | 15/28/3384 → 17/32/3390   | Ídem.                                                                                                                                                                                                      |

Se regeneró contra un stack hecho con la CLI instalada (2.109.1, `supabase db
reset` desde el árbol principal). Primero se regeneró con la migración sola
(88 líneas nuevas + las 46 de cifras) y, al sumar las cuatro sondas de `anon` e
`internal_rpc` a `rbac-smoke.sql`, `--check` mostró **exactamente esas 4 líneas
y nada más** antes de volver a escribir. Stdout de `bash scripts/rbac-smoke.sh`
con B3a: `FAIL=0 · ROLE_GATE MISMATCH=0`, 117 tablas con RLS, conteos
antes/después idénticos (cero residuo). Y `bash scripts/rbac-smoke.sh --check`
inmediatamente después: `baseline.csv` y `baseline-policies.sql` idénticos.

### 2026-10-02 · `20261002160000` — cierre estático de `anon` («anon cerrado»)

**7 líneas nuevas, 0 modificadas, 0 eliminadas**, todas de la sección
`anon_rpc` (+7 sondas): las sondas
50-56 de `rbac-smoke.sql`. `baseline-policies.sql` idéntico; el resto del CSV,
ni una línea.

| Línea                                                                                                                         | Antes → después        | Por qué                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `anon_rpc,anon,{set_state_requirement_blocking,remove_state_requirement,logistics_chain_summary,logistics_document_coverage}` | — → 4 filas `no_grant` | Las cuatro que `20261001150000` dejó con `REVOKE … FROM PUBLIC` solamente. En un proyecto alojado eso no cerraba `anon`. |
| `anon_rpc,anon,{logistics_inbox_facts,_vehicle_state_requirement_fields,_vehicle_field_is_set}`                               | — → 3 filas `no_grant` | Mismas reemplazadas por `CREATE OR REPLACE` sin sonda propia.                                                            |

**Las filas nuevas salen `no_grant` también sin la migración**: en el stack
local `anon` no recibe privilegios por defecto, así que esta baseline no habría
detectado el hueco. Por eso existe `test/sql-parity/anon-grants.test.ts` (estático)
y `scripts/auditoria-anon-produccion.sql` (producción). Las sondas fijan que no
vuelva a abrirse localmente.

Se regeneró contra un stack hecho con la CLI instalada (2.109.1, `supabase db
reset`); antes de escribir, `--check` mostró exactamente este diff.

### 2026-10-02 · `20261002170000` — cierre de `anon` sobre 36 funciones `SECURITY DEFINER` («anon cerrado», 2.ª parte)

**25 líneas nuevas, 0 modificadas, 0 eliminadas**, todas de `anon_rpc`: las
sondas 57-81 de `rbac-smoke.sql`, una por cada función no-trigger que la
migración cierra (las 11 de trigger no se pueden llamar directo y las mide
`verify:leaks` F10 por catálogo). `baseline-policies.sql` idéntico; el resto del
CSV, ni una línea.

| Línea                                                                                                                                                                                                                                                                                                                             | Antes → después         | Por qué                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anon_rpc,anon,{delete_event,delete_task,delete_chat_message,delete_vehicle_document,delete_vehicle_expense,reassign_task,create_document_type,rename_document_type,set_document_type_active,swap_document_type_sort_order,create_vehicle_state,add_vehicle_state_transition,remove_vehicle_state_transition,update_visited_ttl}` | — → 14 filas `no_grant` | Las 14 mutadoras. Medidas antes de la migración salían `denied` (`42501 No autenticado.`, del `assert_authenticated()` de su cuerpo): las frenaba una línea, no el ACL. |
| `anon_rpc,anon,{can_access_event,can_access_task,can_see_*_directly (5),is_chat_conversation_creator,is_chat_member,is_standalone_task,reply_target_in_conversation}`                                                                                                                                                             | — → 11 filas `no_grant` | Los helpers booleanos. Antes salían `executed`; cinco devolvían `true` a `anon` sin barrera alguna.                                                                     |

Se regeneró contra un stack hecho con la CLI instalada (2.109.1, `supabase db
reset` desde el árbol principal); antes de escribir, `--check` mostró
exactamente estas 25 líneas y nada más.

### 2026-10-02 · `20261002210000` — el cambio de fase de un repuesto (B3b de `docs/repuestos-y-flujos.md`)

**4 líneas nuevas, 0 modificadas, 0 eliminadas, todas de las secciones
`anon_rpc` e `internal_rpc`.** `baseline-policies.sql` idéntico: B3b no crea
tablas, no agrega ni cambia una política y no suma claves (`parts.item.advance`
ya existía desde B3a: sólo cambió su `enforced_at`, que no está en el CSV). Las
secciones `state_transition` y `state_catalog` no cambiaron ni una línea. Es el
primer paso del bloque B que no mueve ni una cifra de `rls_sweep`/`residue`.

| Línea                                                                                    | Antes → después        | Por qué                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anon_rpc,anon,{change_part_item_state,change_part_items_state,_part_item_field_is_set}` | — → 3 filas `no_grant` | Las dos RPC de cambio de fase y su evaluador, con su `REVOKE … FROM anon` explícito, medido (sondas nuevas 85-87 de `rbac-smoke.sql`). `no_grant` y no `denied`: frena el ACL, no el cuerpo. |
| `internal_rpc,authenticated,_part_item_field_is_set`                                     | — → 1 fila `revoked`   | El evaluador, sin `EXECUTE` para `authenticated`: sólo lo llaman las dos RPC (DEFINER), así que no es un oráculo de datos de repuestos ajenos.                                               |

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1,
árbol principal), **antes** de cualquier corrida de e2e. Stdout de
`bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 117 tablas con RLS,
conteos antes/después idénticos (cero residuo), 3448 líneas de CSV. Y
`bash scripts/rbac-smoke.sh --check` inmediatamente después, y otra vez tras
repetir todo desde un `db reset` nuevo: `baseline.csv` y `baseline-policies.sql`
idénticos.

### 2026-10-02 · `20261002260000` — borrar un repuesto y la autoría de las notas (B4b de `docs/repuestos-y-flujos.md`)

**1 línea nueva, 0 modificadas, 0 eliminadas, en la sección `anon_rpc`.**
`baseline-policies.sql` idéntico: B4b no crea tablas, no agrega ni cambia una
política y no suma claves. Las secciones `state_transition` y `state_catalog` no
cambiaron ni una línea. `20261002250000` (el verbo `part_item_deleted` de
`log_action`) no mueve nada del smoke. La guarda de autoría de las notas es una
función de trigger (`SECURITY INVOKER`, sin `EXECUTE` para `anon` ni para
`authenticated`): no es una RPC y no tiene sonda en el CSV; la mide
`verify:leaks` (F11) y la sonda de comportamiento de `sql-parity`.

| Línea                            | Antes → después       | Por qué                                                                                                                                                                    |
| -------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anon_rpc,anon,delete_part_item` | — → 1 fila `no_grant` | La única puerta para borrar un repuesto (sólo sin historial), con su `REVOKE … FROM anon` explícito, medido (sonda nueva 88 de `rbac-smoke.sql`). `no_grant`, no `denied`. |

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1,
árbol principal), **antes** de cualquier corrida de e2e. Stdout de
`bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 117 tablas con RLS,
conteos antes/después idénticos (cero residuo), 3449 líneas de CSV. Y
`bash scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y
`baseline-policies.sql` idénticos.

### 2026-10-02 · `20261002270000` — la llegada del vehículo (B5 de `docs/repuestos-y-flujos.md`)

**1 línea nueva en `anon_rpc` y 1 modificada (una cifra), 0 eliminadas.
`baseline-policies.sql`: 9 líneas nuevas (la política aditiva), ninguna modificada ni
eliminada. Las secciones `state_transition` y `state_catalog` no cambiaron ni una
línea** — la prueba de que el cambio a `update_vehicle_state` (una clave nueva en el
patch de una RPC en producción) no toca el flujo de vehículos. B5 no suma claves de
permiso ni tablas: una columna y un índice único parcial en `vehicle_states`, una
función `SECURITY INVOKER` y una política `SELECT` permisiva sobre `vehicle_transport`.

| Línea                                        | Antes → después       | Por qué                                                                                                                                                                                           |
| -------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                       | 297 → 298             | `vehicle_transport: leer desde repuestos`: `parts.project.read` **y** un proyecto que vincule el vehículo; permisiva, sólo `SELECT` (la RESTRICTIVE de la papelera sigue combinándose con `AND`). |
| `anon_rpc,anon,part_projects_vehicle_status` | — → 1 fila `no_grant` | La regla de la llegada (`SECURITY INVOKER`), con su `REVOKE … FROM anon` explícito, medido (sonda nueva 89 de `rbac-smoke.sql`). `no_grant`, no `denied`.                                         |

`rbac-smoke` no recorre lo que la política abre a _usuarios con una clave de repuestos_:
la medición de «con un proyecto sí, sin proyecto no, sin la clave no» y de que nunca
escribe ni lee la papelera es de la sonda de `sql-parity`
(`part-vehicle-arrival-probe.ts`) y de la sección F14 de `pnpm verify:leaks`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol
principal), **antes** de cualquier corrida de e2e. Stdout de
`bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 117 tablas con RLS,
conteos antes/después idénticos (cero residuo), 3450 líneas de CSV. Y
`bash scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y
`baseline-policies.sql` idénticos.

### 2026-10-02 · `20261002290000` — los documentos de un repuesto (B6 de `docs/repuestos-y-flujos.md`)

**23 líneas nuevas, 47 modificadas, 0 eliminadas en `baseline.csv`** (3450 → 3473 líneas;
la corrección de B5, `20261002280000`, recrea una función con la misma ACL y no mueve la baseline).
`baseline-policies.sql`: 43 líneas nuevas y 4 modificadas (las tres políticas de logística,
ahora acotadas), ninguna eliminada. **Las secciones `state_transition` y `state_catalog` no
cambiaron ni una línea**, y **ninguna fila de `storage_objects` del bucket `vehicle-files`
cambió** —la sonda de `rbac-smoke` sube con un nombre `{uid}/rbac-smoke-probe.txt`, que está
fuera de `parts/`: es la prueba, en la propia red del RBAC, de que lo que logística hacía hoy
se sigue haciendo—.

| Línea                                                  | Antes → después                | Por qué                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                                 | 298 → 301                      | `part_item_documents: leer` (`parts.project.read`, sin las borradas), `insertar` y `editar` (`parts.document.write`). Sin política de DELETE.                                                                                                                                                                                                                                         |
| `meta,policies_storage`                                | 42 → 45                        | `vehicle_files_{insert,update,delete}_parts`. Las tres de logística se **alteraron** (misma cantidad): `NOT COALESCE(starts_with(name, 'parts/'), false)`.                                                                                                                                                                                                                            |
| `meta,rls_tables_public` / `rls_tables_swept`          | 107 → 108 / 109 → 110          | `part_item_documents`.                                                                                                                                                                                                                                                                                                                                                                |
| `rls_sweep,*,public.part_item_documents,*`             | — → 20 filas                   | La tabla nueva, por los 5 actores × 4 operaciones. El `INSERT` de un actor con la clave sale `no_grant` y no `blocked_other` como en `part_items`: **a propósito** el cliente no tiene `INSERT` de tabla sino por columna (no puede escribir `uploaded_by` ni `deleted_*`), y el barrido genérico no distingue eso de «sin grant». La conducta real la mide la sonda de `sql-parity`. |
| `coverage` / `residue` de `public.part_item_documents` | — → 1 + 1                      | Tabla vacía: `update`/`delete` devuelven 0.                                                                                                                                                                                                                                                                                                                                           |
| `rls_sweep,*,public.permissions` / `role_permissions`  | 17 → 18 / 32 → 34 filas leídas | La clave `parts.document.write` (1) y su concesión a owner y admin (2). Son los mismos 5 actores × 4 operaciones: sólo cambia la cuenta.                                                                                                                                                                                                                                              |
| `residue,ALL_RLS_TABLES,rowcount_sum`                  | 3390 → 3393                    | Las 3 filas de arriba (1 permiso + 2 concesiones).                                                                                                                                                                                                                                                                                                                                    |
| `anon_rpc,anon,delete_part_item_document`              | — → 1 fila `no_grant`          | La RPC del borrado suave, con su `REVOKE … FROM anon` explícito, medida (sonda nueva 90 de `rbac-smoke.sql`).                                                                                                                                                                                                                                                                         |

`rbac-smoke` no recorre lo que las políticas abren a _usuarios con una clave de repuestos_
(ni lo que cierran): la matriz de «cada actor × cada operación × cada nombre de objeto»
—lo que prueba que con sólo `logistics.document.write` no se escribe en `parts/` y con sólo
`parts.document.write` no se toca nada fuera— es de la sonda de `sql-parity`
(`part-storage-probe.ts`) y de la sección F15 de `pnpm verify:leaks`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol
principal), **antes** de cualquier corrida de e2e de esa base. Stdout de
`bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 118 tablas con RLS,
conteos antes/después idénticos (cero residuo), 3473 líneas de CSV. Y
`bash scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y
`baseline-policies.sql` idénticos, ninguna línea con `FAIL` ni `MISMATCH` aparte del resumen.

### 2026-10-02 · `20261002300000` — compras, pagos del cliente y las claves de costos (B7 de `docs/repuestos-y-flujos.md`)

**45 líneas nuevas, 46 modificadas, 0 eliminadas en `baseline.csv`** (3473 → 3518 líneas).
`baseline-policies.sql`: 60 líneas nuevas (las ocho políticas), ninguna modificada ni eliminada.
**Las secciones `state_transition` y `state_catalog` no cambiaron ni una línea**: B7 no toca el
flujo de vehículos, y el único cuerpo que reemplaza del de repuestos (`_part_item_field_is_set`,
`_part_state_requirement_fields`) suma una rama.

| Línea                                                 | Antes → después                | Por qué                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                                | 301 → 309                      | Ocho políticas: `part_purchases` y `part_project_payments`, cada una con leer (`parts.cost.read`) e insertar/editar/borrar (`parts.cost.write`). Todas `TO authenticated`.                                                                                                                                                                                                         |
| `meta,rls_tables_public` / `rls_tables_swept`         | 108 → 110 / 110 → 112          | Las dos tablas nuevas.                                                                                                                                                                                                                                                                                                                                                             |
| `rls_sweep,*,public.part_purchases,*` y `…payments,*` | — → 40 filas                   | Las dos tablas por los 5 actores × 4 operaciones. Con las tablas vacías, el `DELETE` de un actor sale `undetermined_empty_table` y el `INSERT`/`UPDATE` `no_grant` (no hay `INSERT` de tabla entera, sólo por columna: el cliente no escribe `created_by`/`updated_by` ni mueve una compra de proyecto). La conducta real la mide la sonda de `sql-parity` (`part-cost-probe.ts`). |
| `coverage` / `residue` de las dos tablas              | — → 2 + 2                      | Tablas vacías: `update`/`delete` devuelven 0.                                                                                                                                                                                                                                                                                                                                      |
| `rls_sweep,*,public.permissions` / `role_permissions` | 18 → 20 / 34 → 36 filas leídas | Las dos claves `parts.cost.read` y `parts.cost.write` (2) y su concesión **sólo a owner** (2). Son los mismos 5 actores × 4 operaciones: sólo cambia la cuenta (por eso las 40 líneas «modificadas»).                                                                                                                                                                              |
| `residue,ALL_RLS_TABLES,rowcount_sum`                 | 3393 → 3397                    | Las 4 filas de arriba (2 permisos + 2 concesiones, **ninguna al admin**).                                                                                                                                                                                                                                                                                                          |
| `anon_rpc,anon,part_projects_margin`                  | — → 1 fila `no_grant`          | La RPC del margen, con su `REVOKE … FROM anon` explícito, medida (sonda nueva 91 de `rbac-smoke.sql`).                                                                                                                                                                                                                                                                             |

Lo que `rbac-smoke` **no** recorre es lo importante de B7: que sin `parts.cost.read` ninguna
lectura devuelva un costo, por ninguna puerta (tablas, vistas, funciones, joins). Eso lo mide
el barrido del catálogo de `sql-parity` (`part-cost-probe.ts` + `part-costs.sql-parity.test.ts`) y
la sección F16 de `pnpm verify:leaks`, que prueba que **el admin** —sin las claves, porque la
migración las siembra sólo en `owner`— no lee ningún costo por la API.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol
principal), **antes** de cualquier corrida de e2e de esa base. Stdout de
`bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 120 tablas con RLS,
conteos antes/después idénticos (cero residuo), 3518 líneas de CSV. Y
`bash scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y
`baseline-policies.sql` idénticos, ninguna línea con `FAIL` ni `MISMATCH` aparte del resumen.

## Asserts que hoy fallan (y por qué siguen ahí)

> **Actualización 2026-10-01**: `perspective_matrix_rpc_matches_role_gate` y
> `role_gate_drift,admin,…,canConfigStates` pasaron a **PASS**/**MATCH**. Como
> diagnosticaba la actualización de abajo, no era un permiso roto: era la
> transcripción a mano del `ROLE_GATE` en `scripts/rbac-smoke.sql` la que
> había quedado vieja, en los tres lugares que la repetían (el `role_gate_drift`
> de `ASSERT 1`, la matriz `perspective` de `ASSERT 2` y la comparación de
> `ASSERT 2b`). Las tres pasaron de tratar `canConfigStates` como
> `'{owner}'` a `'{admin,owner}'`, igual que las otras 6 claves — reflejando
> lo que `role_permissions` ya decía desde el 2026-09-12. **Hoy no hay
> asserts en FAIL ni filas en MISMATCH** (`bash scripts/rbac-smoke.sh` sin
> argumentos lo confirma: `FAIL=0 · ROLE_GATE MISMATCH=0`). `docs/PLAN.md`
> tenía este mismo pendiente anotado ("actualizar la transcripción del
> smoke") — se cierra acá. No se tocó ninguna migración ni `role_permissions`:
> la base siempre tuvo razón.
>
> **Actualización 2026-09-18**: `perspective_matrix_rpc_matches_role_gate` está
> en **FAIL** (y `role_gate_drift,admin,…,canConfigStates` en **MISMATCH**).
> **No es un permiso roto: es el smoke el que quedó viejo.** `rbac-smoke.sql`
> transcribe a mano el `ROLE_GATE` que existía en TypeScript («admin+owner en
> todas salvo `canConfigStates`, que es sólo owner»). En TypeScript ese
> `ROLE_GATE` ya no existe: la intersección la calcula
> `my_effective_permissions()` en SQL. Y `20260912110000` le dio
> `logistics.state_config.write` al admin, a propósito. La perspectiva de SQL
> da lo correcto; la transcripción no. Arreglarlo es actualizar la
> transcripción en `rbac-smoke.sql`, en una tarea aparte.
>
> **Actualización 2026-08-03**: `no_self_role_escalation` pasó a **PASS** con la
> migración [`20260803140000`](../../supabase/migrations/20260803140000_profiles_rls_privilege_escalation_fix.sql).
> Hoy **no hay asserts en FAIL**. Lo que sigue documenta el agujero que existía
> y por qué el arreglo es el que es; se conserva porque el mismo mecanismo
> (`OR` entre `WITH CHECK`) puede reaparecer en cualquier tabla con más de una
> política permisiva de `UPDATE`, y porque la Fase 5·B tiene que conocerlo.

`no_self_role_escalation` estuvo en **FAIL** desde la primera medición. **No era
un bug del script: era un agujero real y preexistente**, medido y congelado
antes de arreglarlo.

`profiles: editar propio` fija en su `WITH CHECK` que `role` e `is_blocked` no
cambien. No sirve de nada, porque **PostgreSQL combina con `OR` los `WITH CHECK`
de todas las políticas permisivas aplicables al comando**, sin importar si su
`USING` coincidió:

```
profiles: editar propio → USING (id = auth.uid())
                          WITH CHECK (id = uid AND role = <actual> AND is_blocked = <actual>)
profiles: admin editar  → USING (get_my_role() = 'admin' AND id <> uid AND role <> 'owner')
                          WITH CHECK (role <> 'owner')          ← sin gate de rol
```

El gate de rol de la segunda vive **solo en su `USING`**. Su `WITH CHECK` es
verdadero para cualquier llamante, así que el `OR` lo satisface siempre.

**Consecuencia medida**: un `advisor` se asciende a `admin` con un solo `PATCH`
sobre su propia fila (`self_write,advisor,profiles.role=admin,…,allowed`), y
cualquiera puede escribirse `is_blocked` e `is_active`. Lo único que sigue
bloqueado es `role = 'owner'`, porque ahí los dos `WITH CHECK` dan falso.

**La Fase 0 no lo corrigió** — su mandato era medir, no cambiar. Lo cerró
[`20260803140000`](../../supabase/migrations/20260803140000_profiles_rls_privilege_escalation_fix.sql),
que le da al `WITH CHECK` de `admin editar` las mismas tres condiciones de su
`USING` y suma `is_active` al candado de `editar propio`.

**Lo que sigue vigente después del arreglo:**

- **Fase 5 sesión B** migra `profiles`. Al traducir
  `get_my_role() = 'admin'` a `has_permission('…')` hay que hacerlo **en el
  `USING` y en el `WITH CHECK`**. Dejar el `WITH CHECK` sin control reabre el
  agujero exactamente igual.
- ~~**§9.1** define el invariante anti-bloqueo sobre `is_active` e
  `is_blocked`. Para `advisor` y `admin` ya no son auto-escribibles. **Para
  `owner` sí lo siguen siendo**, porque `profiles: owner editar` no declara
  `WITH CHECK` y Postgres reusa su `USING` (`get_my_role() = 'owner'`). Un owner
  puede desactivarse o degradarse a sí mismo.~~ ✅ **CERRADO por
  `20260806300000`**, que le da a esa política un `WITH CHECK` propio: sobre su
  **propia** fila un owner ya no escribe `role`, `is_blocked` ni `is_active`;
  sobre las ajenas no cambia nada. Cerró además una vía que ninguna medición
  anterior había anotado: **un owner ya bloqueado se desbloqueaba solo**, porque
  esa política no mira `is_blocked`.
- **La lección general**: en cualquier tabla con 2+ políticas permisivas de
  `UPDATE`, un `WITH CHECK` sin control de rol es un comodín que anula a los
  demás. Vale la pena auditarlo tabla por tabla cuando la Fase 5 las toque.

---

## Lo que el barrido **no** cubre (sección `coverage`)

Nada se omite en silencio; todo lo de abajo está en el CSV.

- **8 tablas de `storage`** (`iceberg_*`, `s3_multipart_*`, `migrations`,
  `buckets_analytics`, `buckets_vectors`, `vector_indexes`): infraestructura
  interna de Supabase, no forman parte de la superficie de permisos de la app.
- **2 políticas en el esquema `cron`** (`cron.job`, `cron.job_run_details`): sin
  `GRANT` a `authenticated`. **No están en el inventario del §2 del plan.**
- **`storage.objects` / `storage.buckets` — `DELETE` en el barrido genérico**:
  `storage.protect_delete` lanza `42501` _antes_ de que se evalúe RLS, salvo que
  el GUC `storage.allow_delete_query` esté en `'true'` (la Storage API lo pone
  ella misma). La sección `storage_objects` sí lo pone, y ahí las 4 políticas de
  `DELETE` **sí** quedan medidas.
- **Tablas vacías**: `update`/`delete` devuelven 0 y no distinguen "denegado" de
  "no había nada". Se listan una por una con `partial,empty_table`. Las que
  importan del módulo de logística (`vehicle_documents`, `vehicle_expenses`,
  `customs_declaration_vehicles`) están en ese caso: **su `INSERT` sí discrimina**
  (`rls=allow` vs `rls=deny`), que es la operación que gobierna
  `has_permission()`. Si se quiere cobertura total, hay que sembrar filas de
  prueba en esas tablas y volver a medir.
- **`vehicle_state_transitions` con destino inactivo** (4 por rol): el chequeo de
  `is_active` del destino corre _antes_ del gate de rol, así que esas
  combinaciones no dicen nada del rol. Salen como `unreachable:inactive_dest`.

---

## Diferencias entre el inventario del plan y lo que hay en la base

Medido el 2026-08-03 contra la base local, rama `roles`. **Ninguna invalida el
plan**, pero conviene saberlas antes de migrar.

| #   | El plan dice (§)                                                               | Lo que hay realmente                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 184 sentencias `CREATE POLICY` (§1.2, §2.9)                                    | **190** en `supabase/migrations/` (+61 `DROP POLICY`). Efectivas en la base: **181** (165 `public` + 16 `storage`) tras `20260803150000`; eran 183 en la primera medición.                                                                                                                                                                      |
| 2   | "~45 tablas con RLS" (§7 Fase 0)                                               | **57** en `public` + 10 en `storage`. El barrido cubre 59.                                                                                                                                                                                                                                                                                      |
| 3   | Inventario limitado a `public` + `storage` (§2)                                | Hay **2 políticas más en el esquema `cron`** (`cron.job`, `cron.job_run_details`), sin registrar.                                                                                                                                                                                                                                               |
| 4   | El enmascarado devuelve `****12` (§2.4, §7 Fase 7)                             | `mask_phone()` conserva los separadores: `+*** ********12`. La **regla** es idéntica a la documentada; solo el formato del ejemplo está mal.                                                                                                                                                                                                    |
| 5   | `profiles: admin editar` = "compara el rol de la fila destino" (§2.4)          | Su `WITH CHECK` **no tenía gate de rol**, y por el `OR` entre políticas permisivas anulaba el candado de `profiles: editar propio`. **Un advisor se ascendía a admin.** ✅ **Cerrado** por `20260803140000`; ver arriba.                                                                                                                        |
| 6   | Las políticas de `DELETE` de `storage.objects` se evalúan como el resto (§2.2) | `storage.protect_delete` las hace **inalcanzables por SQL directo**. Solo la Storage API llega a ellas.                                                                                                                                                                                                                                         |
| 7   | No se menciona (§2.4, bloque de perfiles)                                      | `profiles: insert trigger` era `TO public WITH CHECK (true)`: **`anon` pasaba el RLS de `INSERT` sobre `profiles`** (fallaba recién en `NOT NULL`/FK). Y `profiles: anon leer` dejaba a `anon` leer las 6 filas completas (email, teléfono, rol, `blocked_reason`). ✅ **Cerrado** por `20260803150000`; ver arriba.                            |
| 8   | `change_vehicle_state()` = `allowed_roles` + "owner/admin siempre" (§2.6)      | Correcto, **y además no miraba `is_blocked`**: un advisor bloqueado obtenía exactamente los mismos 46 resultados que uno activo, y **3 de ellos eran transiciones que ejecutaba de verdad**. ✅ **Cerrado** por `20260803170000`, que le puso `assert_not_blocked()` junto con otras 27 funciones.                                              |
| 9   | No se menciona                                                                 | **`anon` ejecutaba las RPC `SECURITY DEFINER` sin autenticarse**: `EXECUTE` concedido a **PUBLIC** (no solo a `anon`) sobre las 88 funciones, y como `get_my_role()` es `NULL` para anon, los gates escritos como `not in ('admin','owner')` evalúan a `NULL` y no disparan. ✅ **Cerrado** por `20260803180000`; ver la sección propia arriba. |
| 10  | No se menciona (§1.13: "`has_permission` devuelve `false` para anon")          | Devolvía **`null`**, no `false`, en las 7 claves reales de la fachada; solo las 2 de control daban `false`. Es el mismo problema de nulos. Hoy `anon` no puede ni ejecutarla (`42501`).                                                                                                                                                         |

**Lo que el plan afirma y quedó confirmado, palabra por palabra:**

- Las 7 claves × 3 roles de `has_permission()` coinciden **exactamente** con la
  tabla de la Fase 2 (§7).
- `ROLE_GATE` (TypeScript) está sincronizado con el `CASE` de SQL: **21 MATCH,
  0 MISMATCH**.
- Las 24 políticas de la fachada se comportan como describe §2.2, incluidas las
  3 de `storage.objects` del bucket `vehicle-files`.
- Las 3 fugas de §2.3 están confirmadas: `advisor` ve **0 de 1** `shipments` y
  **0 de 1** `customs_declarations` (el atajo `admin/owner` inline).
- El enmascarado de teléfonos ignora el rol: **2 asserts en PASS sobre 35
  combinaciones**.
- ~~`has_permission` es ejecutable por `anon` y devuelve `false` en las 9 claves
  (§1.13).~~ **Era medio cierto y ya no aplica**: era ejecutable por `anon`, pero
  devolvía **`null`** en las 7 claves de fachada y `false` solo en las 2 de
  control (diferencia #10). Desde `20260803180000`, `anon` no puede ejecutarla:
  `42501`.
- `audit_logs`: owner ve 17 de 17, admin ve 8, advisor 0 (§2.4).

---

## P8 y P10 — las dos mediciones de §11

### P8 — tamaño real

Medido en la **base local** (datos semilla). Para la conclusión de rendimiento
del §5 hay que repetirlo contra producción; el orden de magnitud es lo que
importa.

| Objeto                             |                           Filas |
| ---------------------------------- | ------------------------------: |
| `profiles`                         | 6 (1 owner, 1 admin, 4 advisor) |
| `profiles` con `is_active = true`  |                               6 |
| `profiles` con `is_blocked = true` |                               1 |
| `vehicles`                         |                               8 |
| `leads`                            |                              10 |
| `quotes`                           |                               3 |
| `vehicle_expenses`                 |                               0 |
| `audit_logs`                       |                              17 |
| `notifications`                    |                              12 |

El supuesto de §5 ("decenas de usuarios, `profiles` entero en `shared_buffers`")
se sostiene holgadamente acá. La recomendación de §5.2 (`my_permissions()` +
caché de request) sigue siendo la correcta, y la de §5.3 (no adoptar el JWT
hook) también.

Para repetirlo contra otra base:

```sql
select role::text, count(*) from public.profiles group by 1 order by 1;
select 'vehicles', count(*) from public.vehicles
union all select 'leads', count(*) from public.leads
union all select 'quotes', count(*) from public.quotes
union all select 'vehicle_expenses', count(*) from public.vehicle_expenses;
```

### P10 — `is_active` vs `is_blocked`

**`profiles.is_active` está muerta como escritura y viva como lectura.**

Nadie la escribe:

- Ninguna función SQL la asigna. `handle_new_user()` no la nombra (queda en su
  `DEFAULT true`); `set_user_blocked()` toca solo `is_blocked` y sus columnas
  asociadas.
- Ningún `.ts`/`.tsx` la escribe sobre `profiles`. Los 108 usos de `is_active` en
  `src/` son de **otras** tablas (`vehicle_states`, `document_types`,
  `transport_rates`, `lead_advisors`…). Los dos únicos sobre `profiles` son
  lecturas: [usuarios/page.tsx:27](<../../src/app/(dashboard)/usuarios/page.tsx#L27>)
  y [perfil/page.tsx:233](<../../src/app/(dashboard)/perfil/page.tsx#L233>).

Pero **cinco funciones la exigen**: `get_owner_id()`, `get_analytics()` y los
fan-outs de notificación piden `is_active and not is_blocked` (§2.7). Como nadie
la pone en `false`, ese predicado **se cumple por accidente** — hoy es
equivalente a `not is_blocked`.

**El matiz que cambia el análisis** (no estaba en la pregunta): _nadie la escribe
desde la aplicación_, pero **cualquier usuario podía escribírsela a sí mismo por
PostgREST**, por el agujero del `WITH CHECK` descrito arriba. Medido:
`self_write,<cualquier actor>,profiles.is_active=false,update_self,allowed`.

> ✅ **Ya no.** `20260803140000` lo cerró para advisor y admin, y
> `20260806300000` para el owner, que era el último. Hoy las 4 filas de
> `self_write` del owner (`is_active`, `is_blocked`, `role=advisor`,
> `role=admin`) salen en `rls_deny`. **La columna sigue muerta igual**: nadie la
> escribe, y las 5 funciones que la exigen siguen cumpliéndose por accidente.
> Lo que cambió es que ahora la decisión de retirarla o cablearla se puede tomar
> sin arrastrar el agujero.

Consecuencia concreta: alguien que se ponga `is_active = false` desaparece de
`get_owner_id()`, del selector de asesores de `get_analytics()` y de los 9
fan-outs de notificación — **en silencio**, sin que nadie pierda acceso a nada.

**No se cambió nada.** Las opciones, para decidir aparte:

- **Eliminarla** y dejar `is_blocked` como única bandera. Toca 5 funciones SQL,
  2 componentes y una migración.
- **Darle semántica** (p. ej. "dado de baja" vs "bloqueado por sanción"), con UI
  que la escriba y documentación de la diferencia.

En cualquiera de los dos casos, hay que **cerrar antes el `WITH CHECK` de
`profiles`**; si no, el invariante de §9.1 se apoya en una columna que el propio
usuario controla.

---

## Reproducibilidad — criterio de avance de la Fase 0

> El CSV se genera dos veces y sale idéntico.

Verificado: dos corridas consecutivas producen `baseline.csv` y
`baseline-policies.sql` byte a byte idénticos (`./scripts/rbac-smoke.sh` seguido
de `./scripts/rbac-smoke.sh --check`, salida 0).

**De qué depende esa reproducibilidad**: de los datos semilla. Los uuid del seed
son fijos (`00000000-…-0001` a `-0006` para los perfiles), y por eso la sección
`actors` va en el CSV. **Si se re-seedea con otros datos, el baseline cambia
entero y hay que regenerarlo** — no es una regresión, es otra base. La sección
`actors` es lo primero que hay que mirar ante un diff grande.

### 2026-10-03 · `20261002320000` — el stock, la venta suelta, los contenedores y el proveedor de compras (B8 de `docs/repuestos-y-flujos.md`)

**6 líneas nuevas, 0 modificadas, 0 eliminadas en `baseline.csv`** (3518 → 3524 líneas).
`baseline-policies.sql`: **1 línea modificada** (la política de INSERT de `part_items`), ninguna nueva ni eliminada.
**Las secciones `state_transition` y `state_catalog` no cambiaron ni una línea**: B8 no toca el flujo de
vehículos. No hay tablas ni claves nuevas (`part_projects.kind` es una columna con `DEFAULT` constante, y
`parts.project.write` sólo suma las dos RPC nuevas a su `enforced_at`): por eso `rls_sweep`, `coverage` y `residue`
no se mueven.

| Línea                                                                                                          | Antes → después        | Por qué                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anon_rpc,anon,mark_part_item_surplus` / `move_part_item_to_project`                                           | — → 2 filas `no_grant` | Las dos RPC que escriben el stock (pasar a stock; mover a otro proyecto): `SECURITY DEFINER`, la única puerta de `surplus_at` y de `project_id`. Sondas nuevas 92 y 93 de `rbac-smoke.sql`. |
| `anon_rpc,anon,part_container_groups` / `part_company_purchase_count`                                          | — → 2 filas `no_grant` | Los contenedores de la hoja de llegada marítima y la cuenta de compras de un proveedor. Sondas 94 y 95.                                                                                     |
| `internal_rpc,authenticated,enforce_part_project_kind_immutable` / `enforce_contact_company_no_part_purchases` | — → 2 filas `revoked`  | Las dos guardas de trigger (el tipo de un proyecto no cambia; una empresa con compras no se borra), sin `EXECUTE` para `authenticated`: sólo las dispara el trigger.                        |
| `baseline-policies.sql`, `public.part_items: insertar`                                                         | 1 línea modificada     | El `WITH CHECK` suma `surplus_at IS NULL`: un repuesto no puede nacer en stock; sólo `mark_part_item_surplus` lo marca.                                                                     |

Lo que `rbac-smoke` **no** recorre es lo importante de B8: que mover un repuesto con compras no revele un costo a quien
no tiene `parts.cost.read`, que la API no escriba `surplus_at`/`surplus_note`, y que el margen de los dos proyectos
cuadre antes y después de moverlo. Eso lo miden `part-stock-probe.ts` + `part-stock.sql-parity.test.ts` (con el margen
antes y después) y la sección **F17** de `pnpm verify:leaks`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier
corrida de e2e de esa base. Stdout de `bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 120 tablas con RLS,
conteos antes/después idénticos (cero residuo), 3524 líneas de CSV. Y `bash scripts/rbac-smoke.sh --check` inmediatamente
después: `baseline.csv` y `baseline-policies.sql` idénticos, ninguna línea con `FAIL` ni `MISMATCH` aparte del resumen.

### 2026-10-03 · `20261002330000` — la configuración del cotizador de repuestos (B9 de `docs/repuestos-y-flujos.md`)

**68 líneas nuevas, 46 modificadas, 0 eliminadas en `baseline.csv`** (3524 → 3592 líneas). `baseline-policies.sql`:
**66 líneas nuevas y 1 modificada** (las 10 políticas nuevas y `part_types: leer`). **Las secciones `state_transition` y
`state_catalog` no cambiaron ni una línea**: B9 no toca el flujo de vehículos. No hay RPC nuevas (ni sondas anon nuevas):
las tres tablas se escriben por RLS.

| Línea                                                                                               | Antes → después                                  | Por qué                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rls_sweep,*,public.part_quote_settings / part_logistics_brackets / part_type_box_rates`            | — → 60 filas (3 tablas × 5 actores × 4 comandos) | Las tres tablas nuevas. `anon` en `no_grant` en los cuatro comandos; `part_quote_settings` en `no_grant` también para `update` y `delete` de todos (sólo se agrega). Tablas vacías: el barrido no distingue «denegado» de «0 filas» y lo dice en `coverage`. |
| `coverage,-,…` / `residue,-,…` de las tres tablas                                                   | — → 3 + 3 filas                                  | `empty_table` y cero residuo.                                                                                                                                                                                                                                |
| `internal_rpc,authenticated,stamp_part_quote_config_row` / `enforce_part_logistics_bracket_overlap` | — → 2 filas `revoked`                            | Las dos guardas de trigger, sin `EXECUTE` para `authenticated`.                                                                                                                                                                                              |
| `meta,-,policies_public` · `rls_tables_public` · `rls_tables_swept`                                 | 309 → 319 · 110 → 113 · 112 → 115                | 10 políticas y 3 tablas con RLS.                                                                                                                                                                                                                             |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions`                         | 20 → 21 · 36 → 38 filas                          | La clave `parts.quote_config.write` y su concesión a `owner` y `admin`.                                                                                                                                                                                      |
| `baseline-policies.sql`, `public.part_types: leer`                                                  | 1 línea modificada                               | Pasa de `parts.project.read` a `parts.project.read` **o** `parts.quote_config.write`: quien sólo configura el cotizador tiene que ver los tipos de pieza para ponerles caja.                                                                                 |

Lo que `rbac-smoke` **no** recorre es lo importante de B9, y lo miden `part-quote-config-probe.ts` +
`part-quote-config.sql-parity.test.ts` (los bordes del tramo, el solape con el tramo nombrado, la moneda por fila, la red del
`EXCLUDE` con el trigger apagado, sólo-se-agrega, quién lee y quién escribe, y que la migración no trae filas) y la sección
**F18** de `pnpm verify:leaks` (siete chequeos, **probada contra dos mutaciones**: un `GRANT UPDATE` sobre `part_quote_settings`
y una política de lectura abierta sobre los tramos).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida
de e2e de esa base. Stdout de `bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 123 tablas con RLS, conteos
antes/después idénticos (cero residuo), 3592 líneas de CSV. Y `bash scripts/rbac-smoke.sh --check` inmediatamente después:
`baseline.csv` y `baseline-policies.sql` idénticos, ninguna línea con `FAIL` ni `MISMATCH` aparte del resumen.

### 2026-10-03 · `20261002350000` + `20261002360000` — las cotizaciones de repuestos (B10, base, de `docs/repuestos-y-flujos.md`)

**66 líneas nuevas, 46 modificadas, 0 eliminadas en `baseline.csv`** (3592 → 3658 líneas). `baseline-policies.sql`:
**91 líneas nuevas y 4 modificadas** (las 11 políticas nuevas y la lectura de `part_quote_settings`, `part_logistics_brackets`,
`part_type_box_rates` y `part_types`). **Las secciones `state_transition` y `state_catalog` no cambiaron ni una línea**: B10 no toca el
flujo de vehículos. Las dos RPC nuevas (`create_part_quote`, `accept_part_quote`) son del API a propósito (`authenticated` las ejecuta; `anon`
no), así que no figuran en `internal_rpc`.

| Línea                                                                       | Antes → después                                  | Por qué                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rls_sweep,*,public.part_box_sizes / part_quotes / part_quote_lines`        | — → 60 filas (3 tablas × 5 actores × 4 comandos) | Las tres tablas nuevas. `anon` en `no_grant` en los cuatro comandos; `part_quotes` sin `insert` (ni `update` de tabla entera) y `part_quote_lines` sin `update` de tabla entera: todo va por grants de columna o por RPC. Tablas vacías. |
| `coverage,-,…` / `residue,-,…` de las tres tablas                           | — → 3 + 3 filas                                  | `empty_table` y cero residuo.                                                                                                                                                                                                            |
| `meta,-,policies_public` · `rls_tables_public` · `rls_tables_swept`         | 319 → 330 · 113 → 116 · 115 → 118                | 11 políticas y 3 tablas con RLS.                                                                                                                                                                                                         |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions` | 21 → 22 · 38 → 40 filas                          | La clave `parts.quote.write` y su concesión a `owner` y `admin`.                                                                                                                                                                         |
| `baseline-policies.sql`, las 4 lecturas de la configuración                 | 4 líneas modificadas                             | `parts.quote_config.write` pasa a `parts.quote_config.write` **o** `parts.quote.write` (y `part_types: leer`, además de `parts.project.read`): quien cotiza lee la configuración que usa el cotizador; no la escribe.                    |

Lo que `rbac-smoke` **no** recorre es lo importante de B10, y lo miden `part-quotes-probe.ts` + `part-quotes.sql-parity.test.ts` (la foto de la
configuración y que no se mueve, aceptar sin duplicar —PT409—, lo que no se escribe directo, quién lee y quién escribe, y que las migraciones no
traen filas) y la sección **F19** de `pnpm verify:leaks` (los costos de la cotización se abren sólo con `parts.quote.write` o `parts.cost.read`:
barrido como quien no tiene ninguna de las dos y como quien sólo tiene `parts.cost.read`; **probada contra tres mutaciones**: una política de
lectura abierta a `parts.project.read` sobre las líneas, un `GRANT UPDATE` sobre `part_quotes.status` y un `EXECUTE` de `anon` sobre
`accept_part_quote`; las tres dan FAIL y, revertidas, 0).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa
base. Stdout de `bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 126 tablas con RLS, conteos antes/después idénticos (cero residuo),
3658 líneas de CSV. Y `bash scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y `baseline-policies.sql` idénticos, ninguna línea con
`FAIL` ni `MISMATCH` aparte del resumen.

### 2026-10-03 · `20261003120000` — la vitrina de un vehículo se publica con una clave (`vehicles.showcase.write`)

**0 líneas nuevas, 43 modificadas, 0 eliminadas en `baseline.csv`** (3658 → 3658 líneas): `rls_sweep` de `public.permissions`
(22 → 23 filas visibles, 20 líneas) y de `public.role_permissions` (40 → 43, 20 líneas) y tres líneas de `residue`. **`baseline-policies.sql`
idéntico, y `state_transition` y `state_catalog` no cambiaron ni una línea**: la migración no crea, cambia ni borra ninguna política (la RLS de
`vehicles`, `catalog_vehicles` y `office_vehicles` es la de antes: un asesor que no creó la ficha sigue sin poder hacer UPDATE directo), ni agrega
tablas. No hay filas nuevas porque las dos RPC (`set_vehicle_showcase`, `apply_vehicle_public_price`) no entran al barrido de `rls_sweep`.

| Línea                                                                       | Antes → después         | Por qué                                                                                             |
| --------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------- |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions` | 22 → 23 · 40 → 43 filas | La clave `vehicles.showcase.write` y su concesión a `owner`, `admin` y `advisor` (por `roles.key`). |
| `residue,-,ALL_RLS_TABLES,rowcount_sum`                                     | 3403 → 3407             | Esa fila de `permissions` y esas tres de `role_permissions`.                                        |

Lo que `rbac-smoke` **no** recorre es lo importante, y lo miden `vehicle-showcase-probe.ts` + `vehicle-showcase.sql-parity.test.ts` (un asesor
que no creó el vehículo publica los tres orígenes y no gana ninguna otra columna; el UPDATE directo sigue en 0 filas; la lista cerrada; sin la
clave y bloqueado, 42501; la papelera, `en_papelera`; el precio público derivado) y la sección **F20** de `pnpm verify:leaks` (seis chequeos,
**probada contra una mutación**: una política de UPDATE abierta sobre `vehicles` da FAIL en «el UPDATE directo sigue cerrado»; revertida, 0).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa
base. Stdout de `./scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 126 tablas con RLS, conteos antes/después idénticos (cero residuo), 3658
líneas de CSV. Y `./scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y `baseline-policies.sql` idénticos.

### 2026-10-03 · `20261003180000` — mover vehículos USA en cualquier fase, por clave (`logistics.state.transition.any`, R2)

**0 líneas nuevas, 43 modificadas, 0 eliminadas en `baseline.csv`** (3658 → 3658 líneas): `rls_sweep` de `public.permissions`
(23 → 24 filas visibles, 20 líneas) y de `public.role_permissions` (43 → 45, 20 líneas) y tres líneas de `residue`. **`baseline-policies.sql`
idéntico, y `state_transition` y `state_catalog` no cambiaron ni una línea**: es la prueba de que la rama es aditiva. Sus actores son el primer
perfil de cada rol de sistema; dueño y admin ya estaban exentos por `get_my_role()` y el asesor no recibe la clave.

| Línea                                                                       | Antes → después         | Por qué                                                                                         |
| --------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------- |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions` | 23 → 24 · 43 → 45 filas | La clave `logistics.state.transition.any` y su concesión a `owner` y `admin` (por `roles.key`). |
| `residue,-,ALL_RLS_TABLES,rowcount_sum`                                     | 3407 → 3410             | Esa fila de `permissions` y esas dos de `role_permissions`.                                     |

Lo que `rbac-smoke` **no** recorre es lo importante, y lo miden `vehicle-transition-any-probe.ts` + `vehicle-transition-any.sql-parity.test.ts`
(el cuerpo de `change_vehicle_state` es el de A7 más **sólo inserciones**, línea por línea; con la clave se salta la lista de la fase y la de la
transición y **no** el grafo, el destino inactivo ni los requisitos bloqueantes; dueño, admin y A7 siguen igual) y la sección **F24** de
`pnpm verify:leaks` (siete chequeos, **probada contra una mutación**: la clave concedida también al asesor da cinco FAIL; revertida, 0).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa
base. `./scripts/rbac-smoke.sh --check` inmediatamente antes de regenerar mostró sólo esas 43 líneas de diferencia.

### 2026-10-04 · `20261003210000` — el flujo China: base, clave y guardián (C1 de `docs/flujos-por-origen.md`)

**90 líneas nuevas, 46 modificadas, 0 eliminadas en `baseline.csv`** (3724 → 3814 líneas) y **90 nuevas en `baseline-policies.sql`**.
**`state_transition` y `state_catalog` no cambiaron ni una línea**: es la prueba de que lo que C1 toca de lo que ya corre —un bloque en
`rbac_delete_role` y un literal en el arreglo de claves protegidas de los dos guardianes— es aditivo. Sus actores son el primer perfil de cada
rol de sistema y las tablas nuevas nacen vacías.

| Línea                                                                                        | Antes → después                   | Por qué                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `meta,…,policies_public` / `rls_tables_public` / `rls_tables_swept`                          | 333 → 345 · 119 → 123 · 121 → 125 | Las cuatro tablas (con RLS) y sus 12 políticas: lectura abierta a `authenticated`, escritura con `flows.china.write`, sin UPDATE en las transiciones y sin ninguna escritura en las concesiones. |
| `rls_sweep` de `public.china_unit_state_*` (cuatro tablas × cinco actores × cuatro comandos) | — → 80 líneas                     | `select` permitido; `anon` sin ningún `GRANT`; `insert`/`update`/`delete` de `china_unit_state_allowed_roles` sin `GRANT` para nadie (la única puerta es la RPC).                                |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions`                  | 24 → 25 · 45 → 47 filas           | La clave `flows.china.write` y su concesión a `owner` y `admin` (por `roles.key`; el asesor, ninguna: decisión #5 de §14).                                                                       |
| `coverage`, `residue` de las cuatro tablas, `internal_rpc` (2)                               | — → 4 · 4 · 2                     | Tablas sin filas (la cobertura lo dice); los dos helpers —el catálogo de campos y el trigger de forma— sin `EXECUTE` para `authenticated`.                                                       |
| `residue,-,ALL_RLS_TABLES,rowcount_sum`                                                      | 3410 → 3413                       | Esa fila de `permissions` y esas dos de `role_permissions`.                                                                                                                                      |

Lo que `rbac-smoke` **no** recorre es lo importante, y lo miden `china-flow-config-probe.ts` + `china-flow-config.sql-parity.test.ts` (las 11 RPC de
configuración dan, caso por caso, el mismo SQLSTATE que sus gemelas de Repuestos y de USA —**tríos**, §10.5—; las divergencias son cinco y están
nombradas: China no tiene documentos ni datos todavía; el guardián de la clave en vivo), `china-flow-bodies.test.ts` (los cuatro objetos que C1 redefine
son **sólo inserciones**, o un literal, línea por línea) y la sección **F27** de `pnpm verify:leaks` (trece chequeos: `anon` sin nada; sin la clave no se
escribe ni por la RPC ni directo; con **sólo** `flows.china.write` se configura China y no USA ni Repuestos; con las de USA y Repuestos y sin la de China,
nadie escribe China; la clave está en dueño y admin y en ningún otro rol del seed).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base.
`./scripts/rbac-smoke.sh --check` inmediatamente antes de regenerar mostró sólo esas 136 líneas de diferencia (más la lista de políticas), todas explicadas arriba.

### 2026-10-04 · `20261003230000` — las unidades China (C2 de `docs/flujos-por-origen.md`)

**94 líneas nuevas, 46 modificadas, 0 eliminadas en `baseline.csv`** (3814 → 3908 líneas) y **7 políticas nuevas en `baseline-policies.sql`**.
**`state_transition` y `state_catalog` no cambiaron ni una línea, y ninguna línea que nombre `quotes` tampoco**: es la prueba de que C2 no toca la
cotización (decisión #9: la cantidad de una venta vive en `china_quote_units`, una tabla nueva y vacía) ni la lectura ni la edición de una cotización.
Sus actores son el primer perfil de cada rol de sistema y las tablas nuevas nacen vacías.

| Línea                                                                                                                                                 | Antes → después                   | Por qué                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,…,policies_public` / `rls_tables_public` / `rls_tables_swept`                                                                                   | 345 → 352 · 123 → 127 · 125 → 129 | Las cuatro tablas (con RLS) y sus 7 políticas: unidades `leer` y `editar` (sin INSERT ni DELETE), transporte `leer`/`insertar`/`editar`, historial y cantidad de una venta sólo `leer`.                                                      |
| `rls_sweep` de `public.china_units`, `china_unit_transport`, `…_state_history`, `china_quote_units` (cuatro tablas × cinco actores × cuatro comandos) | — → 80 líneas                     | `select` permitido (y con 0 filas: las tablas nacen vacías); `anon` sin ningún `GRANT`; `insert`/`delete` de las unidades y toda escritura del historial y de la cantidad de una venta sin `GRANT` para nadie (la única puerta son las RPC). |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions`                                                                           | 25 → 28 · 47 → 53 filas           | Las claves `china.unit.read`, `china.unit.write` y `china.unit.advance` y sus seis concesiones a `owner` y `admin` (por `roles.key`; el asesor, ninguna: decisión #5 de §14).                                                                |
| `coverage`, `residue` de las cuatro tablas, `internal_rpc` (6)                                                                                        | — → 4 · 4 · 6                     | Tablas sin filas (la cobertura lo dice); los seis auxiliares —el evaluador de datos, la cuenta de una espera, la condición de «venta China final» y los tres triggers— sin `EXECUTE` para `authenticated`.                                   |
| `residue,-,ALL_RLS_TABLES,rowcount_sum`                                                                                                               | 3413 → 3422                       | Las tres filas de `permissions` y las seis de `role_permissions`.                                                                                                                                                                            |

Lo que `rbac-smoke` **no** recorre es lo importante, y lo miden `china-units-probe.ts` + `features/china/lib/china-units.sql-parity.test.ts` (las cinco RPC
con los actores reales, la cota, el piso, la papelera y la purga, las esperas con números), `china-units-bodies.test.ts` (**`quotes` no se toca**, sobre el
texto de las migraciones y sobre el catálogo; `delete_china_unit_state` sólo suma las dos cuentas), `e2e/china-unidades.spec.ts` (**dos sesiones**: dos altas
que sumarían más de N dejan exactamente N, por la RPC y por el trigger solo; `PT409` entre dos movimientos) y la sección **F28** de `pnpm verify:leaks`
(dieciséis chequeos: `anon` sin nada; sin `china.unit.read` no se lee ninguna fila de una unidad, ni de su transporte ni de su historial, aunque se tenga
la clave de escribir —que acaba de crear la unidad—, la de mover o las de los otros flujos; sólo mueve `china.unit.advance`; sólo crea, anota N y borra
`china.unit.write`; la fase no se escribe directo; el celular de un lead que quien crea no ve no viaja a la unidad; las tres claves están en dueño y admin y en
ningún otro rol del seed).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base.
`./scripts/rbac-smoke.sh --check` inmediatamente antes de regenerar mostró sólo esas 140 líneas nuevas y 46 modificadas (más la lista de políticas), todas explicadas arriba.

### 2026-10-04 · `20261004130000` — los documentos de la unidad China (C5 de `docs/flujos-por-origen.md`)

**48 líneas nuevas, 47 modificadas, 0 eliminadas en `baseline.csv`** (3908 → 3956 líneas), **7 políticas nuevas de `public` y 3 de `storage.objects`** y **3 políticas
de `storage.objects` modificadas** en `baseline-policies.sql`.
**`state_transition` y `state_catalog` no cambiaron ni una línea**: es la prueba de que el cambio es aditivo. Las tres políticas de logística que cambian
(`vehicle_files_{insert,update,delete}_logistics`) **están en producción**: la sección se mide como las demás, pero lo que prueba que un documento de USA sigue
dando lo mismo no es este baseline sino `china-storage-probe.ts` y `e2e/china-documentos.spec.ts` (ver `docs/DECISIONES.md`, C5).

| Línea                                                                                                                       | Antes → después                             | Por qué                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,…,policies_public` / `policies_storage` / `rls_tables_public` / `rls_tables_swept`                                    | 352 → 359 · 45 → 48 · 127 → 129 · 129 → 131 | Las dos tablas (con RLS): `china_document_types` con sus cuatro políticas (leer con `china.unit.read`; insertar, editar y eliminar con `china.catalog.write`) y `china_unit_documents` con tres (sin DELETE: borrar es suave y por la RPC); más las tres de `storage`. |
| `rls_sweep` de `public.china_document_types` y `public.china_unit_documents` (dos tablas × cinco actores × cuatro comandos) | — → 40 líneas                               | `select` permitido (con 0 filas: nacen vacías), `anon` sin ningún `GRANT`, y `insert`/`update`/`delete` de los documentos sin `GRANT` de tabla para nadie (el cliente escribe por columna y borra por la RPC).                                                         |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions`                                                 | 28 → 30 · 53 → 57 filas                     | Las claves `china.document.write` y `china.catalog.write` y sus cuatro concesiones a `owner` y `admin` (por `roles.key`; el asesor, ninguna: decisión #5 de §14).                                                                                                      |
| `anon_rpc` (3), `internal_rpc` (1), `coverage` (2), `residue` de las dos tablas (2)                                         | — → 3 · 1 · 2 · 2                           | `delete_china_unit_document`, `create_china_document_type` y `delete_china_document_type` sin `EXECUTE` para `anon`; el trigger que sella quién subió, sin `EXECUTE` para `authenticated`; tablas sin filas.                                                           |
| `residue,-,ALL_RLS_TABLES,rowcount_sum`                                                                                     | 3422 → 3428                                 | Las dos filas de `permissions` y las cuatro de `role_permissions`.                                                                                                                                                                                                     |

Lo que `rbac-smoke` **no** recorre es lo importante, y lo miden `china-storage-probe.ts` + `features/china/lib/china-storage.sql-parity.test.ts` (**342 celdas
medidas antes de la migración y 330 idénticas después**: sólo cambian, a propósito, las doce del actor «sólo logística» con `china/` de origen o de destino),
`china-documents-probe.ts` + `china-documents.sql-parity.test.ts` (los **mismos 21 casos del evaluador que B6**, mensaje byte a byte contra Repuestos; «BL (sólo PDF)»
bloquea hasta que se aprueba un PDF; la tabla, el borrado suave, el refcount y el catálogo), `china-documents-bodies.test.ts` (qué conserva y qué cambia cada objeto
redefinido: **al refcount se le suma una línea y a cada política de logística una condición, nada reescrito**), `e2e/china-documentos.spec.ts` y la sección **F31**
de `pnpm verify:leaks` (ocho chequeos; probada con una mutación: devolver la política de logística a su expresión de antes da 1 FAIL).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base.
`./scripts/rbac-smoke.sh --check` inmediatamente antes de regenerar mostró sólo esas 95 líneas nuevas y 47 eliminadas (las 47 modificadas) más la lista de políticas, todas explicadas arriba.

### 2026-10-04 · `20261004140000` — China y Repuestos (C6 de `docs/flujos-por-origen.md`)

**1 línea modificada en `baseline.csv`** (`meta,-,policies_public,count`: 359 → 362), 0 nuevas, 0 eliminadas, y **3 políticas nuevas de `public`** en `baseline-policies.sql`.
**`state_transition` y `state_catalog` no cambiaron ni una línea**: es la prueba de que el cambio es aditivo para los proyectos de un vehículo USA. Es un cambio chico en el
baseline a propósito: no hay tablas nuevas (por eso ninguna línea de `rls_sweep`, `residue` ni `coverage`), las columnas nuevas nacen nulas o con un `DEFAULT` constante, y las funciones
nuevas (`_china_unit_reached_state`, `_project_china_wait` y el trigger de vínculo) son internas de lectura, no `SECURITY DEFINER` que `anon` pudiera ejecutar.

| Línea                    | Antes → después | Por qué                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,…,policies_public` | 359 → 362       | Las tres políticas «leer desde repuestos» (`china_units`, `china_unit_transport`, `china_unit_state_history`): `SELECT` para `authenticated` cuando quien mira tiene `parts.project.read` **y** un proyecto que la lee vincula esa unidad (`part_projects.china_unit_id = …`). Gemelas de «vehicle_transport: leer desde repuestos» (B5). |

Lo que `rbac-smoke` **no** recorre es lo importante, y lo miden `china-parts-probe.ts` + `features/china/lib/china-parts.sql-parity.test.ts` (la unidad vinculada se lee y ninguna otra,
con tres actores de una sola clave; el vínculo exige poder ver la unidad; la cuenta de repuestos del contenedor; las esperas en los dos sentidos; borrar una unidad con proyecto), el golden de B5
(`part-vehicle-arrival`, **idéntico byte a byte**: los proyectos de un vehículo USA dan las mismas fechas), `china-parts-bodies.test.ts` (qué conserva y qué agrega cada objeto redefinido) y la
sección **F32** de `pnpm verify:leaks` (quince chequeos). Se probó **rompiéndola a propósito** (seis mutaciones, las seis detectadas): una política que abre todas las unidades, otra que abre
el transporte o el historial, el trigger de vínculo apagado, una política de escritura, una cuenta de repuestos sin el `NULL` de quien no lee repuestos, y el borrado de una unidad con proyecto.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base; `rbac-smoke --check` sobre la base limpia da `baseline.csv` y `baseline-policies.sql` idénticos.

### 2026-10-04 · `20261004170000` — la fase de un vehículo USA sólo cambia por la RPC (H1 de `docs/auditoria-coherencia.md`)

**0 líneas modificadas en `baseline.csv`** y **1 línea distinta en `baseline-policies.sql`**: el texto compilado de `"vehicles: insertar"` suma una condición.
**`state_transition` y `state_catalog` no cambiaron ni una línea.**

```diff
-  WHERE (profiles.id = auth.uid()))) AND (created_by = auth.uid())));
+  WHERE (profiles.id = auth.uid()))) AND (created_by = auth.uid()) AND (current_state_id IS NULL)));
```

Por qué el CSV no se mueve aunque la migración le quita a `authenticated` el `GRANT UPDATE` de tabla sobre `vehicles`: el barrido `rls_sweep` actualiza «la primera columna escribible fuera de la PK»
(`lot`, que sigue con su `GRANT`) y su `INSERT` no nombra `current_state_id` (cae en el `NOT NULL` de `lot`, `23502`, habiendo pasado la política), así que las ocho líneas de `public.vehicles` quedan
idénticas. **El barrido no mide lo que esta migración cierra** —un `UPDATE` o un `INSERT` que nombra la fase—: eso lo miden la sección **F34** de `pnpm verify:leaks` (a4, a4b y x1 para el dueño, el admin y el
asesor creador, más los controles de que el alta sin fase, la edición y la RPC siguen) y `vehiculos/lib/vehicle-phase-writes.sql-parity.test.ts`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base; `rbac-smoke --check` da `baseline.csv` idéntico y
`baseline-policies.sql` con esa única línea.

### 2026-10-04 · `20261004180000` — lo que la fase actual pide de forma bloqueante no se vacía (H2 de `docs/auditoria-coherencia.md`)

**2 líneas modificadas en `baseline.csv`** y **0 en `baseline-policies.sql`** (no hay políticas nuevas). **`state_transition` y `state_catalog` no cambiaron ni una línea.**

```diff
-rls_sweep,owner,public.vehicle_documents,delete,ok,416,416,-,rls=allow
+rls_sweep,owner,public.vehicle_documents,delete,blocked_other,-,416,23514,rls=allow
-rls_sweep,admin,public.vehicle_documents,delete,ok,416,416,-,rls=allow
+rls_sweep,admin,public.vehicle_documents,delete,blocked_other,-,416,23514,rls=allow
```

Por qué cambian: el barrido hace un `DELETE FROM public.vehicle_documents` **sin `WHERE`** como dueño y como admin (la política `vehicle_documents: eliminar` lo permite) y la seed tiene vehículos en fases que exigen documentos; con H2 el
primer vehículo que quedaría por debajo de lo que su fase exige rechaza la sentencia (`23514`), y las 416 filas ya no se borran. **No es un hueco ni un permiso que cambió**: la RLS sigue en `rls=allow`; lo que cambia es que la regla de permanencia (un trigger
`BEFORE`/`AFTER` sobre `vehicle_documents`) se opone a vaciar lo que la fase pide. Lo mide la sección **F35** de `pnpm verify:leaks` (a5, ea5, ra5 y x2 para el dueño y el admin, más los controles de lo que no tiene que frenar, 71 chequeos) y
`configuracion/lib/phase-permanence.sql-parity.test.ts`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base; `rbac-smoke --check` da `baseline.csv` con esas dos líneas y `baseline-policies.sql` idéntico.

### 2026-10-05 · `20261005140000` — `shipments` y `shipment_vehicles` congeladas (paso de Embarques, H4–H7 de `docs/auditoria-coherencia.md`)

**24 líneas modificadas en `baseline.csv`** (más `meta,policies_public` 362 → 356) y **6 políticas menos en `baseline-policies.sql`**: `"shipments: insertar|editar|eliminar"` y `"shipment_vehicles: insertar|editar|eliminar"`. **`state_transition` y `state_catalog` no cambiaron ni una línea.**

```diff
-rls_sweep,owner,public.shipments,insert,ok,1,7,-,rls=allow
+rls_sweep,owner,public.shipments,insert,no_grant,-,7,42501,rls=not_reached
-rls_sweep,advisor,public.shipments,update,ok,0,7,-,rls=deny_all_rows
+rls_sweep,advisor,public.shipments,update,no_grant,-,7,42501,rls=not_reached
```

Las 24: `insert`, `update` y `delete` de `public.shipments` y `public.shipment_vehicles` para los cuatro actores autenticados (dueño, admin, asesor, asesor bloqueado) pasan a `no_grant` (`42501`, `rls=not_reached`): la migración revoca esas escrituras a `authenticated` y a `service_role` y borra sus seis políticas. **La lectura no cambia** (las ocho líneas `select` quedan idénticas: `shipments: leer`, `shipment_vehicles: leer` y la RESTRICTIVE de la papelera siguen). Es lo que pidió el dueño: el embarque pasa a ser una vista sobre `vehicle_transport` y las dos tablas quedan congeladas, sin escrituras desde la app ni por la API y sin borrar sus datos. La clave `logistics.shipment.write` **sigue** (sus líneas `has_permission`, `role_gate_drift` y `perspective` no se mueven): ya no controla ninguna escritura, y queda anotado en H11 de la auditoría.

Lo que el barrido no mide —meter y sacar un vehículo de un embarque por su referencia fuera de la ventana de H9, y editar el embarque entero saltándose H2 o H9 con `set_vehicle_shipment_transport`— lo mide la sección **F39** de `pnpm verify:leaks` y `logistica/lib/shipment-groups.sql-parity.test.ts`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base; `rbac-smoke --check` da después `baseline.csv` y `baseline-policies.sql` idénticos.

### 2026-10-05 · `20261005190000` — se revoca la política de visibilidad del 2026-09-23 (embarques y declaraciones)

**1 línea menos en `baseline.csv`** y **0 en `baseline-policies.sql`**. **`state_transition` y `state_catalog` no cambiaron ni una línea.**

```diff
-internal_rpc,authenticated,notify_shipment_eta_due,execute_priv,revoked,-,-,-,trabajo de pg_cron
```

Por qué cambia: la migración borra `notify_shipment_eta_due()` (el aviso de llegada estimada de embarque se retiró), así que ya no hay una función a la que medirle el `EXECUTE`; se quitó su fila de la lista de internas de `rbac-smoke.sql`. `notify_customs_tax_due()` **sigue** en la lista (`revoked`) y la migración repite su `REVOKE … FROM anon`. Lo que la migración hace con el cron, los avisos y las vistas lo miden `customs-tax-notice-probe.ts` y la sección **F42** de `pnpm verify:leaks`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base.

### 2026-10-05 · `20261005200000` — la sección Logística se abre por clave (H11 de `docs/auditoria-coherencia.md`)

**9 líneas menos en `baseline.csv`** (15 que salen, 6 que entran) y **14 políticas reescritas en `baseline-policies.sql`** (19 líneas; sin altas ni bajas). **`state_transition` y `state_catalog` no cambiaron ni una línea.**

```diff
-has_permission,<actor>,logistics.shipment.write,…                    (× 5 actores)
+has_permission,<actor>,logistics.section.read,…                      (× 5: owner y admin true; asesor, asesor bloqueado false; anon 42501)
-role_gate_drift,<rol>,logistics.shipment.write,canWriteShipments,…   (× 3)
-perspective,<real>,perspective:<p>,canWriteShipments,…               (× 6)
-assert,-,perspective_matrix_rpc_matches_role_gate,…,PASS,0,42,…
+assert,-,perspective_matrix_rpc_matches_role_gate,…,PASS,0,36,…
```

Por qué cambia:

- **Sale `logistics.shipment.write`.** Desde el paso de Embarques (`20261005140000`) no la nombraba ninguna política ni función (`shipments` y `shipment_vehicles` congeladas); la migración borra sus concesiones y la fila del catálogo. Se quitó de las cuatro listas de `rbac-smoke.sql` (ASSERT 1, 1b, 2 y 2b): `role_gate_drift` pasa de 21 a 18 filas y la matriz de perspectiva de 42 a 36. El conteo de `permissions` en `rls_sweep` no se mueve (−1 + 1).
- **Entra `logistics.section.read`** («Entrar a la sección Logística»), para dueño y admin, en ASSERT 1. Es la clave que abre `(logistica)` desde este paso (antes, por rol).
- **Las políticas de escritura piden el vehículo al alcance**: `insertar`, `editar` y `eliminar` de `vehicle_transport`, `vehicle_expenses`, `vehicle_documents` y `customs_declaration_vehicles` suman `can_access_vehicle_logistics(vehicle_id)` a su clave; `editar` y `eliminar` de `customs_declarations` suman `customs_declaration_in_full_scope(id)` (ver todos sus vehículos vivos). Hasta acá el `INSERT` aceptaba cualquier `vehicle_id` con la clave sola, porque la clave sólo la tenían dueño y admin. Para ellos nada cambia (`read.all`). Lo mide por combinación de claves la sección **F43** de `pnpm verify:leaks`.

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base.

### 2026-10-08 · `20261008120000` — la chapería del vehículo (`vehicle_bodywork`, `logistics.bodywork.write`; paso 2 de `docs/diseno-chaperia-llegadas-vencimientos.md`)

**27 líneas nuevas en `baseline.csv`** (3418 → 3445; 73 que entran, 46 que salen) y **17 líneas nuevas en `baseline-policies.sql`** (una tabla con RLS y dos políticas; nada se reescribe). **`state_transition` y `state_catalog` no cambiaron ni una línea.**

| Línea                                                                                   | Antes → después                   | Por qué                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rls_sweep,<actor>,public.vehicle_bodywork,{select,insert,update,delete}` (× 5 actores) | nuevas (20)                       | La tabla nueva. `select`: `ok`, 0 filas (el seed no tiene vehículos). `insert`/`update`/`delete`: `no_grant` 42501 para **todos**, dueño incluido: la única puerta de escritura es `set_vehicle_bodywork`. anon: `no_grant` también en `select`. |
| `has_permission,<actor>,logistics.bodywork.write` (× 5)                                 | nuevas (5)                        | La clave nueva, sumada a la lista de ASSERT 1 de `rbac-smoke.sql` (ord 15). Dueño y admin `true`; asesor y asesor bloqueado `false`; anon 42501.                                                                                                 |
| `rls_sweep` / `residue` de `public.permissions` y `public.role_permissions`             | 30 → 31 · 57 → 59 filas           | La fila de la clave y sus dos concesiones (a los roles que tienen `logistics.transport.write`; en el seed, las dos filas viven en `supabase/seed/01_base.sql`, que trunca `role_permissions`).                                                   |
| `residue,-,public.vehicle_bodywork`                                                     | nueva                             | 0 filas antes y después.                                                                                                                                                                                                                         |
| `residue,-,ALL_RLS_TABLES,rowcount_sum`                                                 | 546 → 549                         | Esa fila de `permissions` y esas dos de `role_permissions`.                                                                                                                                                                                      |
| `meta,-,{rls_tables_public,rls_tables_swept,policies_public}`                           | 131 → 132 · 133 → 134 · 362 → 364 | Una tabla con RLS más y sus dos políticas.                                                                                                                                                                                                       |

`baseline-policies.sql`: `ALTER TABLE public.vehicle_bodywork ENABLE ROW LEVEL SECURITY;` y las dos políticas, `"vehicle_bodywork: leer"` (PERMISSIVE, `TO authenticated`, la misma regla que `"vehicle_transport: leer"`) y `"vehicle_bodywork: vehículo fuera de la papelera"` (RESTRICTIVE, `TO public`, en `RESTRICTIVE_PUBLIC_EXCEPTIONS`).

Lo que `rbac-smoke` **no** recorre es lo importante, y lo miden `chaperia-probe.ts` + `chaperia.sql-parity.test.ts` (la definición de «pagado» caso por caso, la conversión por el dólar paralelo y su falta, la RPC con PT409/42501/22023 y su auditoría, quién ve los montos) y la sección **F44** de `pnpm verify:leaks` (18 chequeos, **probada contra una mutación**: `vehicle_bodywork_status` dando los montos a todos da 2 FAIL; revertida, 0).

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base. Stdout de `./scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 142 tablas con RLS, conteos antes/después idénticos (cero residuo), 3445 líneas de CSV. Y `./scripts/rbac-smoke.sh --check` inmediatamente después: `baseline.csv` y `baseline-policies.sql` idénticos.

### 2026-10-30 · Compra directa USA — dos filas de fórmula/plantilla más, ningún permiso

**0 líneas nuevas en `baseline.csv`** (3445 → 3445; 43 que cambian) y **`baseline-policies.sql` idéntico**. `rbac-smoke --check` venía marcando esta deriva desde las tres migraciones de Compra directa USA del 2026-10-30 (anotada en `DECISIONES.md`, entrada «clave de origen», «Deriva previa del baseline de RBAC»); se confirmó que no hay nada más antes de regenerar.

| Línea                                                                                       | Antes → después | Por qué                                                                                                                                              |
| ------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rls_sweep,<actor>,public.quote_formula_versions,{select,insert,update,delete}` (× 5)       | 5 → 6 filas     | La v1 de la fórmula `dealer` (`20261030120000`). Los resultados por actor (`ok`/`rls_deny`/`no_grant`) no cambian; sólo el conteo de filas visibles. |
| `rls_sweep,<actor>,public.quote_card_template_versions,{select,insert,update,delete}` (× 5) | 3 → 5 filas     | La v1 (`20261030130000`) y la v2 (`20261030140000`) de la plantilla de tarjeta de `dealer`. Ídem: mismos resultados, otro conteo.                    |
| `residue,-,public.quote_formula_versions` · `residue,-,public.quote_card_template_versions` | 5 → 6 · 3 → 5   | Las mismas filas, contadas después de las sondas (cero residuo: igual antes y después).                                                              |
| `residue,-,ALL_RLS_TABLES,rowcount_sum`                                                     | 549 → 552       | Esas tres filas.                                                                                                                                     |

Se regeneró sobre un `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), **antes** de cualquier corrida de e2e de esa base. Stdout de `./scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, 142 tablas con RLS, conteos antes/después idénticos (cero residuo), 3445 líneas de CSV.

### 2026-11-04 · La pareja 20/40 de Compra dealer USA — dos sondas nuevas, ningún permiso

**2 líneas nuevas en `baseline.csv`** (3446 → 3448) y **`baseline-policies.sql` idéntico**: la migración `20261104120000` no crea tablas ni políticas. Las dos filas salen de `scripts/rbac-smoke.sql`, no de la migración.

| Línea                                                 | Antes → después | Por qué                                                                                                                                                                            |
| ----------------------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anon_rpc,anon,update_dealer_quote_pair`              | — → `no_grant`  | Sonda 100: la RPC que guarda las dos cotizaciones (INVOKER, `PT409`) con su `REVOKE … FROM anon` explícito, medido. `42501`, no `denied`.                                          |
| `internal_rpc,authenticated,quotes_check_dealer_pair` | — → `granted`   | El trigger diferido DEFINER del chequeo «0 o 2 filas». `granted` y no `revoked`: sólo se le revocó `PUBLIC` y `anon`; no es una RPC (devuelve `trigger`) y `anon` sí está cerrado. |

Se regeneró sobre el `db reset` limpio posterior al e2e de esa tanda, sin escribir filas desde entonces. `FAIL=0 · ROLE_GATE MISMATCH=0`, 142 tablas con RLS, cero residuo.

### 2026-11-04 · El listado de la pareja dealer (`20261104130000`) — una línea modificada, ningún permiso

**0 líneas nuevas, 1 modificada, 0 eliminadas en `baseline.csv`** (3448 → 3448) y **`baseline-policies.sql` idéntico**: la migración crea un índice y le revoca `EXECUTE` a `authenticated` sobre una función de trigger; no toca tablas, políticas ni claves.

| Línea                                                 | Antes → después       | Por qué                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `internal_rpc,authenticated,quotes_check_dealer_pair` | `granted` → `revoked` | Corrige la fila de arriba: la función de trigger del chequeo «0 o 2 filas» queda como el resto de la sección, sin `EXECUTE` para `authenticated`. Un trigger no necesita EXECUTE al dispararse (se comprueba al crearlo): `dealer-pair-probe.ts` escribe parejas como `authenticated`. |

Se regeneró con `./scripts/rbac-smoke.sh` sobre el `db reset` limpio con la CLI instalada (2.109.1), antes de cualquier e2e de esa base, y `--check` dio idéntico. `FAIL=0 · ROLE_GATE MISMATCH=0`, 3448 líneas de CSV.

### 2026-11-04 · El catálogo de vehículos dealer, parte D1 (`20261105120000`) — dos tablas con RLS, un bucket, ningún permiso

**64 líneas netas nuevas en `baseline.csv`** (3448 → 3512: 90 agregadas y 26 sustituidas) y **103 líneas nuevas en `baseline-policies.sql`**. La migración crea `dealer_vehicles` y `dealer_vehicle_images` (con RLS), el bucket público `dealer` con tres políticas de `storage.objects` y una columna de `quotes`. **No hay clave de permiso nueva** (P2: la escritura es por rol, dueño y admin, como `catalog_vehicles`), así que `permissions`, `role_permissions` y la matriz de roles **no cambian**.

| Línea                                                                              | Antes → después          | Por qué                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta,policies_public`                                                             | 364 → 372                | Cuatro políticas por tabla nueva (`leer`, `insertar`, `editar`, `eliminar`), todas `TO authenticated`.                                                                                             |
| `meta,policies_storage`                                                            | 48 → 51                  | `dealer_select_writer`, `dealer_insert_writer`, `dealer_delete_writer`. Ninguna `TO public` (el `SELECT public` heredado de `catalog` no se copia).                                                |
| `meta,rls_tables_public` / `rls_tables_swept`                                      | 132 → 134 / 134 → 136    | Las dos tablas nuevas entran al barrido.                                                                                                                                                           |
| `rls_sweep,<5 actores>,public.dealer_vehicles` / `_images` (×40)                   | — → nuevas               | Lectura para todo autenticado y negada a `anon`; escritura sólo dueño y admin (y sin bloqueo). Tablas vacías: `update` y `delete` salen `undetermined_empty_table`, como `catalog_vehicle_images`. |
| `coverage` y `residue` de las dos tablas (×4), `ALL_RLS_TABLES`                    | 553 → 554                | Dos filas de cobertura y dos de residuo; la suma sube 1 por el bucket nuevo.                                                                                                                       |
| `rls_sweep,<5 actores>,storage.buckets` y `storage_objects` (`bucket:dealer`, ×20) | — → nuevas / total 8 → 9 | El bucket `dealer` es el noveno; sus veinte líneas son las de siempre por actor y operación.                                                                                                       |

Se regeneró con `./scripts/rbac-smoke.sh` sobre el `db reset` limpio con la CLI instalada (2.109.1), antes de cualquier e2e de esa base, y `--check` dio idéntico. `FAIL=0 · ROLE_GATE MISMATCH=0`, 3512 líneas de CSV.

### 2026-11-05 · El bloqueo en el catálogo China y Oficina (`20261105130000`) — 18 políticas con `NOT is_blocked`, ningún conteo

**`baseline.csv` idéntico** (3512 → 3512) y **`baseline-policies.sql` con 18 políticas cambiadas** (423 → 423: ninguna agregada ni quitada). La migración sólo hace `ALTER POLICY` sobre las políticas de escritura de `catalog_vehicles`, `catalog_vehicle_images`, `catalog_vehicle_files`, `catalog_categories`, `office_vehicles` y `office_vehicle_images` (las seis «admin/owner gestionar», FOR ALL) y de los buckets `catalog` (seis: `catalog_{insert,update,delete}_admin` y `…_admin_owner`), `catalog-files` y `office` (tres cada uno): a cada expresión le suma `AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true)`. Nombres, comandos y roles (`TO authenticated`) no cambian.

| Archivo                 | Antes → después                      | Por qué                                                                                                                                                                                                                                                           |
| ----------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `baseline-policies.sql` | 18 bloques `CREATE POLICY` cambiados | El `USING`/`WITH CHECK` de cada una lleva la condición del bloqueo.                                                                                                                                                                                               |
| `baseline.csv`          | sin cambios                          | El actor bloqueado de rbac-smoke es el asesor `…0006`, que ya se negaba por rol en estas tablas y buckets; el admin y el dueño del barrido no están bloqueados. Lo que cambia para un admin o dueño bloqueado lo mide `test/sql-parity/catalog-blocked-probe.ts`. |

Se regeneró con `./scripts/rbac-smoke.sh` sobre el `db reset` limpio con la CLI instalada (2.109.1), antes de cualquier e2e de esa base, y `--check` dio idéntico. `FAIL=0 · ROLE_GATE MISMATCH=0`, 3512 líneas de CSV.

### 2026-11-05 · El bloqueo en toda la API (`20261105140000`) — 170 candados RESTRICTIVE; `meta` 372 → 538 y 51 → 55

**`baseline.csv`: 61 filas cambiadas, todas del actor `advisor_blocked`** (más los dos conteos de `meta`; 3512 → 3512 líneas) y **`baseline-policies.sql`: sólo líneas
agregadas** (1.190, ninguna quitada, 423 → 593 políticas): la migración crea una política RESTRICTIVE `TO authenticated` por cada comando que alguna permisiva ya
abre (166 en 124 tablas de `public`, 4 en `storage.objects`), y no reescribe ninguna. El actor bloqueado del barrido es el asesor `…0006`; owner, admin, asesor y
`anon` no cambian en una fila.

| Sección del CSV        | Antes → después (`advisor_blocked`)                                                                                                                                                                                                                                                                                                                                                                                                                                             | Por qué                                                                                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rls_sweep` (48 filas) | **33 lecturas** con filas → 0 (`profiles`: 9 → 1, su fila; las otras 32 tablas, 0); **9 inserciones** que pasaban la RLS (`blocked_other` en 8 tablas: `help_link_hidden`, `help_links`, `lead_favorites`, `lead_strikethroughs`, `push_subscriptions`, `quote_favorites`, `vehicle_follow_ups`, `visited_items`; y `quotes`: `ok`) → `rls_deny`; **6 edición/baja** (`pipelines` y `pipeline_stages` update y delete, `profiles` update, `web_advisor_queue` update) → 0 filas | el candado pide `caller_is_blocked()` falso en cada comando que una permisiva abre; `profiles` deja leer la fila propia para que `requireProfile` lo mande a `/bloqueado`. `catalog_categories` y el resto del catálogo de venta **no** están en el diff: se siguen leyendo, a propósito |
| `self_write` (6)       | `is_blocked=true`, `role=advisor` y `full_name` en la propia fila: `allowed` → `no_rows`; los otros tres (`is_active=false`, `role=admin`, `role=owner`): `rls_deny` → `no_rows`                                                                                                                                                                                                                                                                                                | el candado de editar de `profiles` no tiene excepción; ahora la fila ni se ve para el `UPDATE` (0 filas) en vez de chocar con el `WITH CHECK`                                                                                                                                            |
| `storage_objects` (7)  | `avatars`: leer, subir, modificar y borrar pasaban → leer, modificar y borrar 0 filas y subir `rls_deny`; leer en `quote-files`, `vehicle-files` y `web-articles` → 0                                                                                                                                                                                                                                                                                                           | los cuatro candados de `storage.objects`; el de leer deja pasar `catalog`, `catalog-files` y `office` (no cambian)                                                                                                                                                                       |
| `meta` (2)             | `policies_public` 372 → 538, `policies_storage` 51 → 55                                                                                                                                                                                                                                                                                                                                                                                                                         | las 170 políticas nuevas (166 + 4)                                                                                                                                                                                                                                                       |

No cambian y se midieron: `has_permission` (ya daba todo falso al bloqueado), `lead_phone`, `state_transition` (`blocked_denied`) y los asserts (`FAIL=0`). Se regeneró
con `./scripts/rbac-smoke.sh` sobre el `db reset` limpio con la CLI instalada (2.109.1), antes de cualquier e2e de esa base, y `--check` dio idéntico.
`FAIL=0 · ROLE_GATE MISMATCH=0`, 3512 líneas de CSV. Lo que cambia para un admin o dueño bloqueado, y el resto de las tablas y buckets, lo mide
`test/sql-parity/bloqueo-api-probe.ts` (134 tablas × 8 actores).

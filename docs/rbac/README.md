# RBAC — red de seguridad y cómo usarla

Este directorio contiene el plan de migración a roles y permisos dinámicos y
la **medición** que lo vuelve reversible.

| Archivo                                                        | Qué es                                                                                              |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [`00-diseno-rbac.md`](00-diseno-rbac.md)                       | El plan. Inventario del acoplamiento actual, modelo propuesto, fases.                               |
| [`baseline.csv`](baseline.csv)                                 | La foto del comportamiento de permisos actual. **Commiteado.** Se regenera; no se edita.            |
| [`baseline-policies.sql`](baseline-policies.sql)               | Las 181 políticas RLS tal como Postgres las tiene compiladas. Fuente para revertir. **Commiteado.** |
| [`../../scripts/rbac-smoke.sql`](../../scripts/rbac-smoke.sql) | La medición. Solo lectura: corre entera dentro de una transacción que termina en `ROLLBACK`.        |
| [`../../scripts/rbac-smoke.sh`](../../scripts/rbac-smoke.sh)   | El envoltorio. Un comando, sin pasos manuales.                                                      |

---

## Alcance acotado del plan ⚠ leer antes que el plan

`00-diseno-rbac.md` describe **9 fases**. El alcance decidido es
**Fases 0 → 1 → 2 → 3 + la UI**. Las **Fases 4 a 7 quedan diferidas** hasta que
aparezca un caso de negocio que las pida.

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

| Sección del CSV                 | Un diff acá significa                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| `assert`                        | Se rompió (o se arregló) un invariante nombrado. **Mirar esto antes que nada.**          |
| `lead_phone`                    | 🔴 Cambió quién ve teléfonos de clientes. Ver la advertencia de abajo.                   |
| `has_permission`                | Cambió la fachada. Es el objeto de la Fase 2.                                            |
| `role_gate_drift`               | El `ROLE_GATE` de TypeScript y el SQL se desincronizaron.                                |
| `perspective`                   | Cambió lo que la UI habilita por perspectiva. Objeto de la Fase 3.                       |
| `rls_sweep` / `storage_objects` | Cambió una política RLS.                                                                 |
| `state_transition`              | Cambió `change_vehicle_state()` o `allowed_roles`.                                       |
| `self_write`                    | Cambió lo que un usuario puede escribirse a sí mismo en `profiles`.                      |
| `meta` / `coverage` / `residue` | Cambió el **schema** (tablas o políticas nuevas), no el comportamiento.                  |
| `actors`                        | Cambiaron los datos semilla. Todo el resto del diff es ruido: re-seedeá y volvé a medir. |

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
| `rls_sweep`        |  1180 | 5 actores × 59 tablas con RLS × {select, insert, update, delete}.                      |
| `storage_objects`  |    80 | 5 actores × 4 buckets × 4 operaciones, con una fila de sonda sembrada.                 |
| `state_transition` |   184 | 4 actores × (45 transiciones + 1 estado inicial) de `change_vehicle_state()`.          |
| `lead_phone`       |    80 | 4 actores × 10 leads × {`get_lead_phone`, `get_lead_phones`}.                          |
| `residue`          |    60 | Conteo por tabla después de todas las sondas.                                          |
| `has_permission`   |    45 | 5 actores × (7 claves de la fachada + 2 claves de control).                            |
| `perspective`      |    42 | 6 combinaciones (rol real × perspectiva) × 7 booleanos de `getLogisticsPermissions()`. |
| `coverage`         |    42 | Lo que quedó fuera del barrido y por qué.                                              |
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

| Fecha      | Migración / causa                                                                                      | Líneas | Qué cambió                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------ | -----: | --------------------------------------------------------------------- |
| 2026-08-03 | Fase 0 — primera medición                                                                              |      — | Baseline inicial.                                                     |
| 2026-08-03 | [`20260803140000`](../../supabase/migrations/20260803140000_profiles_rls_privilege_escalation_fix.sql) |      9 | Cierre de la escalada de privilegios en `profiles`. Detalle abajo.    |
| 2026-08-03 | `supabase db reset` (re-semilla)                                                                       |    130 | Solo conteos de datos, ningún permiso. Detalle abajo.                 |
| 2026-08-03 | [`20260803150000`](../../supabase/migrations/20260803150000_profiles_anon_surface_lockdown.sql)        |      9 | Cierre de los dos vectores de `anon` sobre `profiles`. Detalle abajo. |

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

- **`assert_not_blocked()` para las 16 funciones `SECURITY DEFINER`.** Es el
  guardia que falta; explícitamente fuera del alcance de esta migración.
- **`change_vehicle_state()` no mira `is_blocked`** (diferencia #8 de la tabla de
  abajo). Función en uso diario.
- **`profiles: owner editar` sigue sin `WITH CHECK` propio** — un owner puede
  desactivarse o degradarse a sí mismo. Toca el invariante anti-bloqueo de §9.1.
- **`profiles: owner eliminar`** — ver la lectura de arriba.
- **Otras superficies de `anon`, del mismo origen que la de `profiles`.** El
  barrido muestra que `anon` todavía lee `public.vehicles` (8 de 8),
  `public.vehicle_states` (24) y `public.vehicle_state_transitions` (45). Son las
  políticas que alimentaban la página `/inventario`, borrada en el **mismo**
  commit `c74af7b` que `/asesores`. No se tocaron acá porque el encargo eran los
  dos vectores de `profiles`, pero el diagnóstico es idéntico: políticas
  `TO public` sin consumidor. `vehicles` es además la vía por la que se llegaba a
  `profiles` por _embedding_ de PostgREST.
- **`GRANT ALL … TO anon` en las otras 58 tablas de `public`.** Solo se revocó
  sobre `profiles`. Incluye `TRUNCATE`, que no está sujeto a RLS.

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

## Asserts que hoy fallan (y por qué siguen ahí)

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
- **§9.1** define el invariante anti-bloqueo sobre `is_active` e `is_blocked`.
  Para `advisor` y `admin` ya no son auto-escribibles. **Para `owner` sí lo
  siguen siendo**, porque `profiles: owner editar` no declara `WITH CHECK` y
  Postgres reusa su `USING` (`get_my_role() = 'owner'`). Un owner puede
  desactivarse o degradarse a sí mismo. No es escalada —ya está arriba de
  todo— pero es la vía de auto-bloqueo que §9.1 tiene que contemplar.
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

| #   | El plan dice (§)                                                               | Lo que hay realmente                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 184 sentencias `CREATE POLICY` (§1.2, §2.9)                                    | **190** en `supabase/migrations/` (+61 `DROP POLICY`). Efectivas en la base: **181** (165 `public` + 16 `storage`) tras `20260803150000`; eran 183 en la primera medición.                                                                                                                                           |
| 2   | "~45 tablas con RLS" (§7 Fase 0)                                               | **57** en `public` + 10 en `storage`. El barrido cubre 59.                                                                                                                                                                                                                                                           |
| 3   | Inventario limitado a `public` + `storage` (§2)                                | Hay **2 políticas más en el esquema `cron`** (`cron.job`, `cron.job_run_details`), sin registrar.                                                                                                                                                                                                                    |
| 4   | El enmascarado devuelve `****12` (§2.4, §7 Fase 7)                             | `mask_phone()` conserva los separadores: `+*** ********12`. La **regla** es idéntica a la documentada; solo el formato del ejemplo está mal.                                                                                                                                                                         |
| 5   | `profiles: admin editar` = "compara el rol de la fila destino" (§2.4)          | Su `WITH CHECK` **no tenía gate de rol**, y por el `OR` entre políticas permisivas anulaba el candado de `profiles: editar propio`. **Un advisor se ascendía a admin.** ✅ **Cerrado** por `20260803140000`; ver arriba.                                                                                             |
| 6   | Las políticas de `DELETE` de `storage.objects` se evalúan como el resto (§2.2) | `storage.protect_delete` las hace **inalcanzables por SQL directo**. Solo la Storage API llega a ellas.                                                                                                                                                                                                              |
| 7   | No se menciona (§2.4, bloque de perfiles)                                      | `profiles: insert trigger` era `TO public WITH CHECK (true)`: **`anon` pasaba el RLS de `INSERT` sobre `profiles`** (fallaba recién en `NOT NULL`/FK). Y `profiles: anon leer` dejaba a `anon` leer las 6 filas completas (email, teléfono, rol, `blocked_reason`). ✅ **Cerrado** por `20260803150000`; ver arriba. |
| 8   | `change_vehicle_state()` = `allowed_roles` + "owner/admin siempre" (§2.6)      | Correcto, **y además no mira `is_blocked`**: un advisor bloqueado obtiene exactamente los mismos 46 resultados que uno activo.                                                                                                                                                                                       |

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
- `has_permission` es ejecutable por `anon` y devuelve `false` en las 9 claves
  (§1.13).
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
desde la aplicación_, pero **cualquier usuario puede escribírsela a sí mismo por
PostgREST**, por el agujero del `WITH CHECK` descrito arriba. Medido:
`self_write,<cualquier actor>,profiles.is_active=false,update_self,allowed`.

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

# RBAC: la red de regresión de permisos

`scripts/rbac-smoke.sh` mide contra la base local qué puede hacer cada rol y lo compara con una foto commiteada. Si una
migración mueve un permiso, aparece en el diff.

| Archivo                                                        | Qué es                                                                 |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [`baseline.csv`](baseline.csv)                                 | La foto del comportamiento de permisos. Generado: no se edita a mano.  |
| [`baseline-policies.sql`](baseline-policies.sql)               | Las políticas RLS de `public` y `storage` como las compila Postgres.   |
| [`../../scripts/rbac-smoke.sh`](../../scripts/rbac-smoke.sh)   | El envoltorio: conexión, volcado de políticas, comparación.            |
| [`../../scripts/rbac-smoke.sql`](../../scripts/rbac-smoke.sql) | Las sondas. Corren en una transacción que termina en `ROLLBACK`.       |
| [`../../test/rbac-baseline.ts`](../../test/rbac-baseline.ts)   | Lee `baseline.csv` para contrastar los espejos de TypeScript de fases. |

El diseño y sus reglas viven en [`../DECISIONES.md`](../DECISIONES.md), sección «Base, RLS y permisos». El historial de
regeneraciones de la foto se lee con `git show docs-hasta-2026-12:docs/rbac/README.md`.

---

## Alcance acotado: los roles sólo suman

- Cada persona tiene un **rol base** (`profiles.role`, enum `advisor` / `admin` / `owner`), que es su único rol primario, y
  cero o más **roles aditivos** (`user_roles`). Sus permisos son la unión de las claves de todos sus roles
  (`my_permissions()`, y sobre ella `has_permission()`). No hay denegación: un rol aditivo nunca quita nada.
- Un rol nuevo no puede ser primario y un rol de sistema no puede ser secundario (`rbac_user_roles_guard`). La insignia
  muestra el rol aditivo de mayor `sort_order` y, si no hay ninguno, el rol base.
- **Una clave sólo gobierna lo que la consulta.** Muchas políticas y funciones siguen preguntando por el rol
  (`get_my_role()`): quitarle una clave a un rol base no cierra esos caminos. Migrarlos para poder **restringir** (las
  Fases 4 a 7 del plan original) está diferido hasta que un caso de negocio lo pida; no se busca un «admin recortado».
- El cambio de fase de un vehículo (`change_vehicle_state()`) decide por rol (`allowed_roles` y la exención de dueño y
  admin), suma los roles aditivos concedidos en la fase o la transición y la clave `logistics.state.transition.any`.
- `roles`, `permissions`, `role_permissions` y `user_roles` no tienen política de escritura: se escriben con las RPC
  `rbac_*` o por migración. El catálogo `permissions` crece sólo por migración. El rol base también lo fija el alta por
  invitación.
- **Dominancia**: quien da o quita un rol tiene que tener todas sus claves; para cambiar el rol base, las del rol nuevo y
  las del actual. Nadie cambia su propio rol base, y un rol de sistema no se revoca: se reemplaza.
- **Anti-bloqueo**: `owner` conserva las tres claves `rbac.*`, queda al menos una persona no bloqueada que puede
  administrar permisos y ciertas claves de configuración de flujos no pueden quedar sin ningún rol.
- La **perspectiva** («ver como») sólo recorta la UI: la intersección se calcula en `my_effective_permissions()` y RLS
  evalúa siempre los roles reales.

---

## Cómo se corre

En un carril (un worktree con base propia). La base de la principal es de la persona y no se mide desde una sesión.

```bash
bash scripts/worktree/preparar.sh   # una vez: levanta el stack del carril y resetea su base
pnpm db:reset                       # base limpia: antes de medir, y antes de cualquier e2e
bash scripts/rbac-smoke.sh --check  # mide y compara; no toca los archivos commiteados
bash scripts/rbac-smoke.sh          # mide y REESCRIBE baseline.csv y baseline-policies.sql
```

`--help` imprime la cabecera del script.

- **Conexión**: con `psql` en el PATH usa `$DATABASE_URL` o `127.0.0.1:$SUPABASE_DB_PORT` (54342 si no hay carril); sin
  `psql`, `docker exec` sobre `supabase_db_<project_id>`. Se niega a correr si `DATABASE_URL` no es local.
- **Entorno**: primero corre `scripts/env-guard.sql`. «entorno contaminado» significa que la base la armó otra CLI de
  Supabase; en el carril se recrea como dice `.claude/rules/migraciones.md`. La CLI es la del repo (`pnpm exec supabase`).
- **Salida**: `0` todo bien; `1` diferencia con `--check`, error del SQL, CSV de menos de 100 líneas o filas de residuo;
  `2` base no local, contenedor caído o entorno contaminado.
- Sin `--check` los archivos se sobrescriben a medida que corre: si falla a mitad, revisar `git diff docs/rbac/`.

**En CI**, el job «Base» de `.github/workflows/ci.yml` corre `bash scripts/rbac-smoke.sh --check` sobre una base limpia
cuando `scripts/ci-cambios.sh` ve cambios que la tocan (`supabase/`, `docs/rbac/`, estos scripts, dependencias, CI).

### Qué deja en la base

Ninguna fila ni objeto: cada sonda corre además en su propia subtransacción, abortada con el error `RB000`, y el
envoltorio cuenta las filas de todas las tablas con RLS antes y después, fuera de la transacción. Los webhooks que las
sondas disparan quedan en la cola de `pg_net` y el `ROLLBACK` los borra. Lo que sí avanza son **secuencias** (`nextval()`
no es transaccional): quedan huecos de `id` y el script informa cuáles.

---

## Cómo se compara contra el baseline

`--check` hace `diff -u` de los dos archivos. Sale `0` con «idéntico al baseline» en ambos o muestra el diff y sale `1`.

Un diff es una de dos cosas: el cambio que la tarea declaró, o una regresión. **Un diff sin explicación es una
regresión**, y el baseline nunca se regenera «para que pase». El texto anterior de una política está en la versión
commiteada de `baseline-policies.sql`.

| Sección del diff                | Qué significa                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| `actors`                        | Cambió el seed. El resto del diff es ruido: resetear y volver a medir.                            |
| `assert`                        | Se rompió o se arregló un invariante con nombre. Mirarlo antes que nada.                          |
| `lead_phone`                    | 🔴 Cambió quién ve teléfonos de clientes.                                                         |
| `anon_rpc`                      | 🔴 Cambió lo que consigue alguien sin autenticarse. Todo tiene que ser `no_grant`.                |
| `internal_rpc`                  | 🔴 Cambió qué ayudantes internos puede ejecutar un autenticado. Un `granted` es superficie nueva. |
| `has_permission`                | Cambió qué claves da la fachada a cada rol.                                                       |
| `role_gate_drift`               | `role_permissions` ya no da el mapeo rol → clave transcrito en el SQL.                            |
| `perspective`                   | Cambió lo que se habilita bajo una perspectiva.                                                   |
| `rls_sweep` / `storage_objects` | Cambió una política o un `GRANT` (o las filas del seed: columnas `value` y `total`).              |
| `state_catalog`                 | Cambió la configuración sembrada de fases y transiciones de vehículos.                            |
| `state_transition`              | Cambió `change_vehicle_state()` o los roles permitidos.                                           |
| `self_write`                    | Cambió lo que alguien puede escribirse en su fila de `profiles`.                                  |
| `meta` / `coverage` / `residue` | Cambiaron las tablas, las políticas o las filas sembradas; no necesariamente el comportamiento.   |

En `self_write`, ojo con las tablas con dos o más políticas permisivas de `UPDATE`: Postgres une sus `WITH CHECK` con
`OR`, así que cada uno necesita su propio control de rol.

---

## Cómo se actualiza el baseline

1. Si la migración agrega una **clave**, una **RPC** o un **ayudante interno**, sumarlo a mano a su lista en
   `scripts/rbac-smoke.sql` (`has_permission`, `anon_rpc`, `internal_rpc`): no entran solos. Las tablas, políticas y
   buckets nuevos sí.
2. En el carril: `pnpm db:reset` y `bash scripts/rbac-smoke.sh`.
3. Leer `git diff docs/rbac/` y poder explicar cada línea por la migración. La corrida imprime `asserts en FAIL=0` y
   `ROLE_GATE MISMATCH=0`.
4. `bash scripts/rbac-smoke.sh --check` tiene que dar idéntico.
5. `pnpm test`: `state-targets.baseline.test.ts` y `role-flows.baseline.test.ts` leen `baseline.csv`.
6. Commitear los dos archivos en el mismo cambio que la migración, con la explicación del diff en el PR.

La foto depende del seed (`supabase/seed/`, con uuid fijos), de partir de un reset limpio (las filas que deje un e2e la
mueven) y de la versión de la CLI. Dos corridas seguidas sobre la misma base dan bytes idénticos.

---

## Qué mide

`baseline.csv` tiene nueve columnas: `section,actor,object,op,outcome,value,total,sqlstate,note`.

**Actores**: `owner`, `admin`, `advisor`, `advisor_blocked` (asesor con `is_blocked`) y `anon`; de cada rol, el perfil de
menor `id`. No todas las secciones usan los cinco.

| Sección            | Qué mide                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `meta`, `actors`   | Conteos de políticas y tablas con RLS; con qué uuid se midió cada rol.                                |
| `rls_sweep`        | Cada actor × cada tabla con RLS (`public`, `storage.objects`, `storage.buckets`) × las 4 operaciones. |
| `storage_objects`  | Cada actor × cada bucket × las 4 operaciones, con una fila de sonda sembrada.                         |
| `has_permission`   | Cada actor × las claves listadas en el SQL, más una inexistente que tiene que dar `false`.            |
| `anon_rpc`         | Las RPC listadas en el SQL, invocadas como `anon`.                                                    |
| `internal_rpc`     | Si `authenticated` tiene `EXECUTE` sobre los ayudantes internos listados, más una invocación real.    |
| `role_gate_drift`  | El mapeo rol → clave de logística transcrito contra `has_permission()` (`MATCH` / `MISMATCH`).        |
| `perspective`      | Cada combinación de rol real y perspectiva × las claves de logística transcritas.                     |
| `lead_phone`       | `get_lead_phone` y `get_lead_phones` por actor autenticado y lead vivo.                               |
| `state_catalog`    | Las fases, transiciones y concesiones sembradas que `state_transition` tiene delante.                 |
| `state_transition` | `change_vehicle_state()` por actor autenticado, para cada transición y cada estado inicial.           |
| `self_write`       | Lo que cada actor autenticado puede escribirse en `is_active`, `is_blocked`, `role` y `full_name`.    |
| `assert`           | Invariantes con nombre, `PASS` / `FAIL`.                                                              |
| `coverage`         | Lo que el barrido deja fuera o mide a medias.                                                         |
| `residue`          | Filas por tabla después de las sondas.                                                                |

### Cómo leer el barrido

`select` cuenta las filas visibles. `update` (`set col = col` sobre la primera columna fuera de la PK) y `delete` van sin
`WHERE` y cuentan las filas alcanzadas. `insert` rellena sólo las columnas de propiedad (`created_by`, `author_id`…) con
`auth.uid()`: casi siempre falla por `NOT NULL` o FK, y eso indica que RLS **sí** dejó pasar la fila.

| `outcome`         | Significa                                                             |
| ----------------- | --------------------------------------------------------------------- |
| `ok`              | Se ejecutó; `value` dice cuántas filas (0 puede ser denegado).        |
| `rls_deny`        | La política lo negó.                                                  |
| `no_grant`        | Falta el `GRANT`; RLS no se evaluó.                                   |
| `blocked_trigger` | Un trigger lanzó `42501`; RLS no se evaluó.                           |
| `blocked_other`   | Otro `SQLSTATE`. Si empieza en `23` (restricción), RLS sí dejó pasar. |

La columna `note` lo resume como `rls=allow`, `deny`, `deny_all_rows`, `not_reached`, `unknown` o
`undetermined_empty_table`.

### Teléfonos de clientes

El número completo lo ve sólo quien está en `lead_advisors` del lead sin revocar: el rol no cuenta, tampoco el del dueño.
Los demás lo ven enmascarado (`mask_phone()`: los dígitos por `*`, salvo los dos últimos) y un bloqueado recibe `NULL`.
Si el assert `phone_masking_without_lead_advisors` pasa a `FAIL`, **parar**: nadie pierde acceso, alguien gana ver datos
personales y ninguna otra prueba lo nota.

---

## Qué NO mide

- **Producción.** Mide la base local armada con las migraciones y el seed.
- **Roles aditivos.** Los actores sólo tienen su rol base, así que tampoco las concesiones por fase o transición.
- **Admin o dueño bloqueados.** El único actor bloqueado es un asesor.
- **Claves, funciones y ayudantes fuera de las listas** escritas a mano en el SQL: `has_permission` no recorre todo el
  catálogo, y `perspective` y `role_gate_drift` miran sólo algunas claves de logística.
- **RPC llamadas por un autenticado**, salvo las nombradas arriba.
- **Vistas** (`leads_safe`, el esquema `web`), `GRANT` por columna y políticas fuera de `public` y `storage` (sólo se
  cuentan).
- **Tablas vacías** en el seed: `update` y `delete` no distinguen «denegado» de «no hay filas» (`partial,empty_table`).
- **Reglas que dependen de los datos**: hay pocas filas, un solo lead (el sintético de `04_sondas.sql`), un vehículo que
  la sonda fabrica y una sola ruta de archivo por bucket.

Para eso están `pnpm verify:demo` (entre otros `verify:leaks`, con datos demo), las sondas de comportamiento de
`test/sql-parity/` (corren con `pnpm gen:sql-snapshot`) y `test/sql-parity/anon-grants.test.ts`.

---

## Asserts que hoy fallan

**Ninguno.** Tampoco hay filas en `MISMATCH`. Los que se miden:

- `rbac_permission_admin_exists` y `rbac_owner_role_keeps_rbac_keys` (anti-bloqueo).
- `perspective_matrix_rpc_matches_role_gate`.
- `phone_masking_without_lead_advisors`, una vez por cada función.
- `no_self_role_escalation`.

Un assert en `FAIL` **no** hace fallar el script: se ve en la salida y como diff en `--check`.

---
paths:
  - 'supabase/**'
  - 'test/sql-parity/**'
  - 'src/types/**'
  - 'scripts/*.sql'
  - 'scripts/gen-sql-snapshot.ts'
---

# Base de datos: migraciones, tipos y Supabase local

Una migración entra sólo si la spec la pide; a producción la aplica la persona a mano (`docs/FLUJO.md` › «Migraciones»).

## Supabase local

**La CLI del repo (`pnpm exec supabase …`, fijada en `2.109.1` como devDependency), nunca la global ni `pnpm dlx supabase`**
(`scripts/guardas/supabase-fijada.test.ts`). `dlx` sin versión resuelve la última y su `db reset` deja a `anon` con privilegios de
tabla que las migraciones no pretenden: `pnpm verify:leaks` falla y `rbac-smoke` mueve cientos de filas sin que el repo haya
cambiado. Los scripts corren antes `scripts/env-guard.sql` y abortan con «entorno contaminado»; se arregla, **en un carril**, con
`pnpm exec supabase stop --no-backup && pnpm exec supabase start && pnpm db:reset`.

- **La base de la principal (`project_id "ip"`, 54340–54349) es de la persona: no se resetea, no se para con `--no-backup` y no se
  escribe desde una sesión.** Para base propia: un **carril** (`bash scripts/worktree/preparar.sh`, ver abajo).
- `pnpm db:reset`, `pnpm db:reset:demo` y `pnpm verify:demo` sólo corren en un carril (`exigir_carril`, `scripts/lib/carril.sh`): en
  la principal salen con 64.
- `pnpm verify:demo` corre los siete `verify:*` que necesitan datos demo (leaks, customs-tax, chat-visibility, document-tasks, inbox,
  chain-scale, formulas): resetea con `supabase/seed-demo/`, los corre y vuelve al seed normal. Sobre el seed normal fallan «por falta
  de filas»; no es regresión. `appraisal-report`, `card-templates` y `rbac-smoke` no lo necesitan.

### Carriles

`bash scripts/worktree/preparar.sh` en un worktree toma la primera letra libre (`a`, `b`, `c`), escribe `.env.carril` (stack
`cli-ip-crm-<carril>`, puertos +100/+200/+300: API 54441/54541/54641, app 3120/3220/3320, e2e 3330/3430/3530), levanta su stack,
escribe su `.env` **por lista blanca** (lo de Supabase sale de su `supabase status`, lo demás son valores de prueba; el `.env` de la
principal no se lee nunca) y resetea su base. `pnpm dev` y `pnpm test:e2e` usan los puertos del carril solos.
`bash scripts/worktree/quitar.sh` baja el stack y borra `.env.carril` y `.env` antes de `git worktree remove`.

## Tipos de BD

- **Siempre** importar desde `@/types/database`, nunca desde `@/types/database.generated`.
- `src/types/database.generated.ts` = salida cruda de `pnpm gen:types`. **No editar a mano.**
- `src/types/database.ts` = `export * from './database.generated'` + alias a mano (`Vehicle`, `Quote`, enums, tipos de RPC…). No se
  regenera; aquí se agregan alias nuevos.
- Colocación de tipos (de más local a más compartido): inline → inicio del archivo → `feature/types.ts` → junto a su query/action →
  `src/types/` (sólo si deriva de la BD o es dominio compartido genuino).

### Tras un cambio de schema

1. `pnpm gen:types`.
2. Ajustar o añadir alias en `database.ts` si hace falta.
3. `pnpm typecheck`: los errores nuevos marcan qué código tocar.
4. `pnpm gen:sql-snapshot` (regenera `test/sql-parity/schema-snapshot.json` desde el catálogo local). **No es opcional**: el snapshot
   guarda el sha256 de `supabase/migrations/*.sql` y `test/sql-parity/snapshot-freshness.test.ts` falla mientras no se regenere. Por lo
   mismo, **una migración ya integrada no se edita, ni un comentario**. Sus citas a un doc borrado se leen con
   `git show docs-hasta-2026-12:docs/<archivo>`.

## Migraciones: `anon` siempre cerrado

Regla dura, vigilada por `test/sql-parity/anon-grants.test.ts` (estático, sobre **todo** `supabase/migrations/`; no depende del entorno
local, que no concede nada a `anon` por defecto — un proyecto alojado sí):

- cada `CREATE TABLE` y cada `CREATE FUNCTION/PROCEDURE` (menos las que devuelven `trigger`) en `public` lleva **en el mismo archivo**
  un `REVOKE ALL … FROM anon` **estático y con firma completa**. `FROM PUBLIC` solo no alcanza;
- un `CREATE OR REPLACE` **repite** su `REVOKE` (las ACL se conservan, pero la red no ve la migración original);
- **nada de `DO` + `EXECUTE format` para revocar**: es indecidible y falla;
- cada `CREATE POLICY` lleva `TO` explícito, sin `public` ni `anon`. Única excepción: las `RESTRICTIVE` listadas por nombre exacto en
  `RESTRICTIVE_PUBLIC_EXCEPTIONS`.

Los tres archivos aplastados (`20261007120000`…`120002`) reproducen residuos de antes de la regla (tablas con `MAINTAIN` para anon,
`get_registration_open`, las políticas `TO public` de la papelera y de los buckets públicos) y pasan **sólo en esos tres**, por nombre y
con el GRANT exacto (`test/sql-parity/anon-legacy.ts`). No se agregan entradas: una migración nueva que toque uno de esos objetos lo
cierra como cualquier otra.

Además, `pnpm verify:leaks` (F10) mira el catálogo: `anon` no ejecuta ninguna función `SECURITY DEFINER` de `public` fuera de la lista
del sitio público (hoy **vacía**: el alta es sólo por invitación). Una función nueva —también una de trigger— nace sin `EXECUTE` para
`anon` (`REVOKE ALL … FROM PUBLIC` y `FROM anon`) o ese chequeo falla. Si el analizador no puede decidir una sentencia, falla y dice
por qué. Lo aplicado en producción se mira con `scripts/auditoria-anon-produccion.sql`.

`SECURITY DEFINER` lleva siempre `set search_path = ''`. Un conflicto de edición se levanta con `PT409`, nunca `40001`
([`datos.md`](datos.md)).

## Tests de `sql-parity`

Los `*.sql-parity.test.ts` fijan un TypeScript de permisos o de reglas contra el SQL que de verdad manda: impiden, por ejemplo, que
`canManageTask` derive de `"tasks: editar"` o que alguien reimplemente la condición de «DUI pagada» de
`logistics_customs_tax_status()`.

- **Leen el catálogo de Postgres, no el texto de las migraciones**: `pg_policies.qual` viene deparseado en una forma canónica y no
  cambia porque cambie cómo se escribió el SQL.
- **El catálogo viaja congelado** en `test/sql-parity/schema-snapshot.json` (auto-generado), para que `pnpm test` corra sin docker y sin
  skipearse. **No editarlo a mano** para volver a verde: o cambió el SQL (hay que decidir si está bien) o falta `pnpm gen:sql-snapshot`.
- **Agregar un test de paridad** = agregar el objeto a `test/sql-parity/manifest.ts` y regenerar. El generador falla si el objeto no
  existe o si el nombre es ambiguo.
- `gen:sql-snapshot` también corre dos sondas de la papelera, cada una en un `BEGIN … ROLLBACK`: `trash-probe.ts` (siembra un vehículo
  visible por origen, lo manda a la papelera y mira cada vista de `web` como `anon`) y `trash-children-probe.ts` (lee cada hijo como
  cada usuario del seed, con y sin las RESTRICTIVE de padre, y ejercita notificadores de cron y RPC que escriben hijos). Necesitan en
  el seed un owner y un admin; la de hijos, además, un lead, una categoría de gasto y un tipo de documento.
- Dos cosas fallan a propósito hasta que alguien decide: una función `SECURITY DEFINER` nueva que lea vehículos o cotizaciones
  (`trash-readers.sql-parity.test.ts`, se clasifica en `trash-readers.ts`) y una FK nueva hacia una raíz de la papelera
  (`trash-policies.sql-parity.test.ts`, se clasifica en `TRASH_FOREIGN_KEYS` de `manifest.ts`).
- **El texto de una migración se lee con `readMigration()` / `historyFiles()`** de `test/sql-parity/catalog.ts`, nunca con un
  `path.join` a `supabase/migrations`. La CLI aplica los tres archivos aplastados (`SQUASH_FILES`) y lo posterior; las 145 migraciones
  anteriores están congeladas en `test/sql-parity/historial-migraciones/` (no se editan ni se les agregan archivos): son la única fuente
  de cómo era una función antes. `historyFiles()` = ese historial + lo posterior al aplastado.

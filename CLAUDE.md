# CLAUDE.md

Guía operativa para trabajar en este repo sin re-explorarlo. Conciso a
propósito: los detalles de cada dominio están en el `README.md` de su feature
(ver [Índice de features](#índice-de-features)).

## Criterio de terminado

Un trabajo no está terminado hasta que su **PR quedó integrado en `main`**
(por la cola de integración, con el CI en verde: `docs/FLUJO.md`). Dejarlo en
el árbol de trabajo (aunque esté staged) no cuenta, y un commit en la rama sin
PR integrado tampoco, sin importar si build/lint/typecheck están en verde.
`main` no recibe commits directos.

- Antes de reportar una tarea como hecha, correr `git status` y pegar o
  describir lo que devuelve. No alcanza con recordar que se corrió antes en
  la conversación: se corre de nuevo, después del último cambio.
- **Nunca** afirmar que "el árbol está limpio" o que "no queda nada
  pendiente" sin haber corrido `git status` en ese mismo turno para
  comprobarlo. Fue precedente real: tres turnos seguidos se reportó como
  terminado un trabajo que seguía sin commitear.
- Si el usuario no pidió explícitamente "no commitees" o "dejalo sin
  commitear", el flujo por defecto termina en una rama con commits que siguen
  las convenciones de este archivo (mensaje en español, formato
  `tipo(scope): descripción`, atribución si corresponde) y su PR integrado
  (skill `entregar`, `bash scripts/flujo/publicar.sh`) — no en dejarlo como
  cambios sueltos para que el usuario lo comitee después.
- **Producción (base, Vercel, secretos) es de la persona; una sesión no la lee
  ni la escribe.** Una migración entra sólo si la spec la pide, y su PR lleva el
  SQL para el SQL Editor, la consulta que confirma que se aplicó y cómo volver
  atrás (`docs/FLUJO.md` › «Migraciones»).

## Stack y comandos

- **Next.js 16** (App Router) · **React 19** (React Compiler activo) ·
  **TypeScript** `strict` · **Supabase** (Postgres + Auth + Realtime + Storage) ·
  **Tailwind CSS 4** · **nuqs** (estado de filtros en la URL) · **pnpm**
  (obligatorio, `only-allow pnpm`).
- Comandos (`package.json`):
  - `pnpm dev` — desarrollo.
  - `pnpm build` — build de producción (debe quedar en verde antes de commitear).
  - `pnpm typecheck` — `tsc --noEmit`.
  - `pnpm run lint` / `pnpm lint:fix` — ESLint.
  - `pnpm format` — Prettier.
  - `pnpm gen:types` — regenera los tipos de la BD (ver [Tipos](#tipos-de-bd)).
  - `pnpm gen:sql-snapshot` — regenera la foto del catálogo que leen los tests
    de paridad (ver [Tests de `sql-parity`](#tests-de-sql-parity)).
  - `pnpm verify:demo` — corre los siete `verify:*` que necesitan datos demo
    (leaks, customs-tax, chat-visibility, document-tasks, inbox, chain-scale,
    formulas): resetea con `supabase/seed-demo/` (el seed viejo, fuera de
    `config.toml`), los corre y vuelve al seed de prod. Sobre el seed normal esos
    siete fallan «por falta de filas»; no es regresión. `appraisal-report`,
    `card-templates` y `rbac-smoke` no lo necesitan. **Sólo en un carril**
    (ver abajo), igual que `pnpm db:reset` y `pnpm db:reset:demo`: en la
    principal salen con 64.
  - `pnpm test:e2e` — Playwright contra el stack local (`supabase start`),
    **sobre la app compilada**: compila en `.next-e2e` (`NEXT_DIST_DIR`) y
    levanta **su propio `next start`** (`E2E_PROD=1`) en el puerto 3210
    (`E2E_PORT`; en un carril, el de su `.env.carril`). El stack, el contenedor de
    la base y el de Kong salen de `stackLocal()` (`scripts/lib/stack-local.mjs`),
    y `e2e/auth.setup.ts` aborta si la API del `.env` no es la de ese stack. El scrape de apibara (pago) corre ahí en **modo
    fixture**: respuestas grabadas, sólo con `APIBARA_FIXTURE=1` **y** `E2E_PROD=1`
    (`vehiculos/lib/vehicle-auction/fixture.ts`, README de `vehiculos`). No reaprovecha el `pnpm dev` del 3000: otra sesión lo
    reinicia cuando quiere y una corrida colgó por eso. Si el 3210 está
    ocupado, aborta. Sobre `next dev` la suite tardaba 25-30 min, caía sola
    por el servidor saturado y escondía dos bugs que sólo existen compilados
    (`docs/DECISIONES.md`, 2026-10-05); `pnpm test:e2e:dev` la corre igual
    sobre dev, para depurar. Sin reintentos: no se suben tiempos de espera ni
    se marca nada como flaky. **Filtrar por spec**: `pnpm test:e2e e2e/x.spec.ts
e2e/y.spec.ts` (con o sin `--` antes; `scripts/test-e2e.mjs` quita el `--`
    que pnpm agrega, y sin él Playwright ignora los filtros y corre toda la
    suite). Sigue compilando una vez antes de correr. Si se corta a mano, el `next-server` del 3210
    puede quedar vivo: bajarlo por su PID exacto (ver abajo). Primera vez: `npx playwright install chromium`. No hay
    baseline que regenerar; `e2e/fixtures/db.ts` siembra y limpia sus propios
    datos de prueba por `psql` dentro del contenedor de la base.
    Los **omitidos** de la suite completa (hoy 38) son los `test.skip` por `isMobile` de los specs que corren en `chromium` y
    `movil`: están así a propósito y no son fallos.
    **Un test que falla deja sus rastros en `e2e-fallos/<corrida>/<test>/`** (gitignored,
    últimas 10 corridas; `e2e/reporters/failure-artifacts.ts`): `trace.zip`, `error-context.md`,
    `consola.txt` y `kong.log` (sin docker, se omite). `test-results/` es por corrida
    (`E2E_RUN_ID`). Si falta un rastro, el access log de Kong lo reconstruye: `docker logs
supabase_kong_ip --since <ISO UTC> --until …` da hora, status, bytes y UA (`Mozilla…Android` =
    `movil`, `node` = servidor) de cada pedido (`docs/diagnostico-candado-auth.md`).
    **La salida del servidor** (`next start`/`next dev` del 3210) queda, con la hora en cada línea, en
    `test-results/<corrida>/servidor.log` (y copiada a `e2e-fallos/<corrida>/servidor.log` si la corrida tuvo
    fallos; la escribe `scripts/e2e-server.mjs`). **Si el servidor cae** (`ERR_CONNECTION_REFUSED` en cadena), mirar
    el final de ese log: dice cuándo terminó, con qué código o señal y cuál era el último test. Un código ≠ 0 con
    el error unas líneas antes es un crash de Node; `SIGTERM/SIGINT/SIGHUP`, un kill; `SIGKILL` sin ninguna línea
    previa, un kill externo o el OOM del kernel (`journalctl -k | grep -i oom`). Para simular una caída, matar el
    `next-server` por el PID del que **escucha** (`ss -ltnp 'sport = :3210'`); `lsof -ti:3210` devuelve también
    los Chromium clientes.
    Una espera de ~2–5 s en que no sale ningún pedido, a ningún host, y sin aviso del candado en la consola, es la espera
    de proxy de Chromium tras un cambio de red del host (otro stack de Docker): ver `docs/diagnostico-espera-5s.md`; la
    config ya pasa `--proxy-server=direct://`, y si vuelve, primero comprobar que el argumento sigue.
- **Supabase local: la CLI del repo (`pnpm exec supabase …`, fijada en
  `2.109.1` como devDependency), nunca la global ni `pnpm dlx supabase`.**
  `scripts/guardas/supabase-fijada.test.ts` vigila la versión exacta.
  `dlx` sin versión resuelve la última y su `db reset` deja a `anon` con
  privilegios de tabla que las migraciones no pretenden: `pnpm verify:leaks`
  da FAIL en `WEB` y `rbac-smoke` mueve cientos de filas sin que el repo haya
  cambiado (causa probada en `docs/DECISIONES.md`, 2026-10-02). Ambos scripts
  corren antes `scripts/env-guard.sql` y abortan con «entorno contaminado» si la
  base salió de un bootstrap así; se arregla con `supabase stop --no-backup &&
supabase start && supabase db reset`, **en un carril**.
- **La base de la principal (`project_id "ip"`, 54340–54349) es de la persona:
  no se resetea, no se para con `--no-backup` y no se escribe desde una
  sesión.** Para trabajar con base propia se usa un **carril**: un worktree
  preparado con `bash scripts/worktree/preparar.sh`, que toma la primera letra
  libre (`a`, `b`, `c`), escribe `.env.carril` (stack `cli-ip-crm-<carril>`,
  puertos +100/+200/+300: API 54441/54541/54641, app 3120/3220/3320, e2e
  3330/3430/3530), levanta su stack, escribe su `.env` **por lista blanca** (lo
  de Supabase sale de su `supabase status`, lo demás son valores de prueba;
  el `.env` de la principal no se lee nunca) y resetea su base. `pnpm dev` y
  `pnpm test:e2e` usan los puertos del carril solos.
  `bash scripts/worktree/quitar.sh` baja el stack y borra `.env.carril` y `.env`
  antes de `git worktree remove`. Todo lo que cambia una base entera
  (`db:reset`, `db:reset:demo`, `verify:demo`) pasa por `exigir_carril`
  (`scripts/lib/carril.sh`) y en la principal sale con 64.
- **Hook de Claude Code** (`.claude/hooks/bloquear-peligrosos.sh`, casos en
  `scripts/guardas/bloquear-peligrosos.casos.ts`): bloquea **todo lo remoto**
  (la principal está enlazada a producción: `db push`, `link`, `--linked`,
  `--project-ref`, un `--db-url` que no es local, `migration repair`,
  `secrets`, `functions deploy`, Vercel), un `supabase` directo fuera de un
  carril con el candado, `docker` sobre los contenedores `supabase_*_ip`,
  `pkill`/`killall`, `git reset --hard` y `git clean`.
- **Ganchos de git** (lefthook, `lefthook.yml`): `pre-commit` corre `prettier
--write` + `eslint --fix --max-warnings 0` sobre lo staged y `pnpm typecheck`
  global; `commit-msg` corre commitlint (`commitlint.config.mjs`: `tipo(scope):
descripción`, scopes = las features + `ui db e2e rbac docs ci deps app
flujo`). Todo commit debe dejar `typecheck` + `lint` + `build` en **0
  errores / 0 warnings**. Node 24 (`.nvmrc`).
- **CI** (`.github/workflows/ci.yml`): un PR a `main` se integra sólo con el
  check **«Listo · todo en verde»**, por la cola de integración y en squash.
  Corre el Nivel 1 (título del PR, lint, typecheck, `pnpm test` en 3 bloques),
  la base si se tocó (`scripts/ci-cambios.sh`: `gen:types` y
  `gen:sql-snapshot` sin diff y `rbac-smoke --check` sobre el seed normal;
  `verify:leaks` sobre el demo, que necesita sus filas) y el e2e
  sobre la build: los specs dirigidos a lo tocado (`scripts/e2e-dirigidos.mjs`)
  o la suite completa en 8 bloques si se toca algo compartido
  (`scripts/nivel.mjs`), siempre con `APIBARA_FIXTURE=1` y sin reintentos.
  Sin secretos: el `.env` del e2e es el de prueba. Las reglas del workflow las
  vigila `scripts/guardas/workflows.test.ts`.
- **Nunca matar procesos con `pkill` por patrón amplio en esta máquina.**
  Hay más de un proyecto Supabase/Next corriendo en paralelo acá (`ip` y
  `coramo`, puertos separados — ver
  `docs/DECISIONES.md#2026-08-26--separación-de-puertos-de-supabase-entre-ip-y-coramo`),
  y algo como `pkill -f "next dev"` mata el `next dev` de **todos**, no solo
  el de este repo — ya pasó. Para bajar solo el propio: matar el PID exacto
  que devolvió el `&`/`nohup ... & echo $!` con el que se lo arrancó, o
  `lsof -ti:<puerto> | xargs kill` acotado al puerto elegido para _este_
  repo.

## Arquitectura por features

Todo el dominio vive en `src/features/<nombre>/`. Convención (uniforme en las 20
features):

```
features/<nombre>/
├── actions/  o  actions.ts     # mutaciones — cada archivo empieza con 'use server'
├── queries/                    # lecturas — cada archivo empieza con import 'server-only'
│   └── *.client.ts             # (opcional) fetch/realtime desde el browser (@/lib/supabase/client)
├── lib/                        # helpers puros (sin I/O, sin React)
├── hooks/                      # hooks de cliente
├── components/                 # un componente por archivo; subcarpeta + index.ts (barrel) cuando agrupan
└── types.ts                    # tipos transversales de la feature
```

- **Un componente por archivo.** Los grupos usan una subcarpeta con `index.ts`
  de barrel (ej. `lead-detail/`, `vehicle-detail-sections/`).
- **Componentes grandes stateful** se parten en "padre dueño del estado +
  hijos de solo presentación" (ej. `share/ShareModal`,
  `oportunidades/pipeline-config`), **no** por número de líneas.
- **Criterio de split = responsabilidad, no tamaño.** Un archivo grande pero
  cohesivo (un solo concern) se deja intacto.

### Dirección de dependencia entre features

Una feature puede depender de otra, pero en un solo sentido por tipo de
cosa — nunca lo contrario, y nunca contra el barrel raíz de la otra:

- **Lo que una feature expone a propósito para que otras importen**:
  utilidades de `lib/` sin estado y funciones puntuales de `queries/` (ej.
  `logistica/lib/stepper-status`, `logistica/lib/document-progress`,
  `logistica/queries/vehicle-field-facts` — todas
  consumidas desde `vehiculos`). Esa dirección es la real y no se invierte
  copiando o reimportando desde el otro lado: si dos features necesitan la
  misma constante de validación, se define una vez del lado que la expone a
  propósito y se importa desde ahí, aunque eso signifique duplicar unas
  líneas (`vehiculos/queries/vehicle-documents.client.ts` mantiene su propia
  copia de `MAX_FILE_BYTES`/`ALLOWED_MIME_TYPES` en vez de importarlas de
  `logistica`, precisamente para no invertir el sentido: `vehiculos` depende
  de `logistica` para lo compartido, no al revés).
- **Import prohibido: el barrel `index.ts` raíz de otra feature.** Importar
  submódulos concretos (`lib/x`, `components/shared/x`, `queries/x`) está
  bien; importar `@/features/otra` (el barrel) puede formar un ciclo entre
  dos barrels sin que ningún archivo individual parezca culpable — ya pasó
  entre `logistica` y `vehiculos` (un componente de `logistica` importa el
  barrel de `vehiculos/components/vehicle-detail`, y ese barrel exporta un
  componente que a su vez importa el barrel de `logistica/components`).
- Cuando una feature solo necesita **componer** la vista de otra (mostrar el
  detalle de un lead o una cotización dentro de un drawer ajeno), eso no es
  una dependencia de datos — es composición de UI y puede ir en cualquier
  sentido; documentarla igual en la sección "Dependencias" del README de la
  feature que importa.

### Qué vive fuera de features

- **`src/components/`** — UI compartida por **2+ features**. `ui/` = genérico
  (Modal, Drawer, SearchCombobox —botón + opciones en drawer—, DateTimePicker,
  ColorPicker, TagPill,
  SegmentedControl, PhotoSwipeViewer, use-confirm, XCell —la celda numérica editable de los cotizadores y de la hoja de repuestos: núcleo sin features, cada feature le pone su ⚙; su rótulo nunca pisa el monto, el chip de % ni el ⚙: en reposo se recorta con «…» a lo que cabe (`--xcell-label-max`, medido en el navegador) y el texto completo queda en el `title` del botón, lo fija `e2e/xcell-solape.spec.ts`—…); `ui/publish-to-web/` =
  el panel y el badge de vitrina del sitio público, compartidos por
  `catalogo` (China/Oficina) y `vehiculos` (USA) — presentacionales: cada
  feature calcula su propio `WebVisibility` en su `lib/web-visibility.ts`,
  que espeja el `WHERE` de SU vista de `web`; `ui/filters/` = panel de
  filtros declarativo de los listados grandes (`FilterShell`: sidebar plegable
  en desktop + bottom-sheet en mobile, chips, accordions; lo usan vehículos,
  leads y cotizaciones). Su estado vive en la URL con **nuqs**
  (`useQueryStates` + `shallow: false`, obligatorio para que los Server
  Components vuelvan a consultar); `useFilterMemory` recuerda la última
  selección por página en `sessionStorage` para cuando se vuelve desde el menú
  (un enlace con filtros siempre gana). **No usar zustand para esto.**
  `ui/filter-bar.tsx` es la barra compacta de un solo
  valor por param y sigue viva en actividad, logística y el drawer de lead — son
  dos componentes distintos a propósito. `layout/` = chrome de la app (sidebar,
  topbar, UpdateBanner). Si algo lo usa una sola feature, va dentro de esa
  feature.
- **`src/lib/`** — infraestructura sin dominio: `supabase/` (clientes
  server/client/admin/session, y `ephemeral` —sin sesión ni cookies, sólo para
  llamadas de Auth que no deben tocar la sesión de nadie: el correo de
  recuperación y la comprobación de la contraseña actual), `request-origin.ts`
  (el origen del pedido, para armar el `redirectTo` de los correos de Auth),
  `dates.ts`, `utils.ts`, `filter-params.ts`
  (codificación de filtros en la URL, compartida servidor/cliente),
  `return-to.ts` (ver [Volver al contexto](#volver-al-contexto-anterior-returnto)),
  `layout/` (live, perspective, nav — con sus `*-actions.ts` `'use server'` y
  `*-shared.ts`), `images/` (`compress.ts` + `uploads.ts`, ver
  [Imágenes subidas](#imágenes-subidas-por-el-usuario)).
- **`src/hooks/`** — hooks genéricos compartidos (`use-click-outside`,
  `use-push-subscription`, `use-url-state`, `use-return-to`).
- **`src/types/`** — tipos de BD generados + alias (ver abajo).
- **`src/app/`** — solo rutas (App Router). Las páginas son Server Components
  delgados que llaman a `queries/` y pasan datos a los componentes de la feature.

## Regla de la capa de datos (dura)

**Ningún componente, hook o página consulta Supabase directamente.**

- Lecturas → `queries/` (`import 'server-only'`), o `*.client.ts` para
  fetch/realtime desde el browser.
- Mutaciones → `actions/` (`'use server'`).
- Las páginas de `src/app/` obtienen todo vía `queries/` y lo bajan por props.
- **Patrón de refresh tras mutar: la action revalida y el cliente no vuelve a
  refrescar.** `revalidatePath(...)` en la action ya re-renderiza la pantalla
  actual completa dentro del mismo POST (de _cualquier_ ruta: Next marca
  `pathWasRevalidated` sin mirar el path, ver `revalidate.js` de `next`), así
  que un `router.refresh()` a continuación repite el render entero. Medido en
  editar lead: 61 lecturas a Supabase con el refresh, 32 sin él.
  - **`router.refresh()` sólo cuando la action invocada NO revalida en el
    camino de éxito.** Si revalida, se quita. No se agrega un `revalidatePath`
    a una action para poder quitar un refresh: si no revalida, su refresh se
    queda.
  - **Se queda** en: (a) una mutación hecha desde el browser
    (`*.client.ts`, Storage, `supabase` directo) o una action sin
    `revalidatePath`; (b) el camino de **error o conflicto** que no revalidó
    (un rechazo que obliga a releer, el botón «Recargar» tras un PT409); (c) una
    action que revalida sólo en **algunas ramas** del éxito: se deja el refresh
    y se anota; (d) lo que no sigue a una action (realtime, efectos).
  - Una action puede devolver `{ error }` o `{ duplicate }` sin revalidar:
    eso no cuenta como éxito, así que el refresh del `onSuccess` que sólo corre
    tras un `ok` igual se quita.
  - Una rama `ok` temprana sin revalidar (p. ej. «ya estaba hecho», o un lote
    vacío) hace que la action revalide sólo en algunas ramas: su refresh se
    deja y se anota.
  - Si una action cambia a revalidar (o deja de hacerlo), revisar los
    `router.refresh()` de sus consumidores en el mismo cambio.
- **El cliente de servicio (`createAdminClient()`, `@/lib/supabase/admin`) no
  lee las cuatro tablas raíz de la papelera** (`vehicles`, `catalog_vehicles`,
  `office_vehicles`, `quotes`; docs/papelera-vehiculos.md §1.6). Bypasea RLS,
  así que un lector nuevo con ese cliente vería filas en la papelera que todo
  el resto del sistema esconde — hoy son cero los sitios que lo hacen (el
  webhook de push y la función `avatar-gc`,
  ninguno lee vehículos ni cotizaciones), y la regla es para que siga siendo
  cero. Si algún día hace falta leer esas tablas sin RLS, es una RPC
  `SECURITY DEFINER` explícita (como `trash_preview`/`trash_vehicles`), no un
  `createAdminClient().from(...)` suelto.

**Escala:** toda búsqueda tiene un índice que la sostiene y ninguna respuesta se
trunca en silencio (el corte de 1000 filas de PostgREST, el `414`); cómo se
prueba, con `EXPLAIN (ANALYZE, BUFFERS)` sobre volumen sembrado, en
[`.claude/rules/escala.md`](.claude/rules/escala.md).

### Acotar una query de seguimiento a los ids de una página ya paginada

Cuando una query trae una página de filas (`.range()`, o un `.eq()` ya
acotado a un subconjunto chico) y necesita datos relacionados de otra tabla
para esas mismas filas, la segunda query se acota **con los ids de la
página**, nunca con un filtro sin cota:

```ts
const { data: rows } = await query.range(from, to) // página ya acotada
const ids = rows.map((r) => r.id)
await supabase.from('otra_tabla').select('*').in('fk_id', ids) // acotado a la página
```

Es la lección de un incidente real (`logistica`, ver su README): un `.or()`
armado en TypeScript con todos los ids accesibles de un usuario, sin cota,
devolvía `414 URI Too Long` pasado cierto tamaño — y por debajo de ese
límite, las lecturas que lo alimentaban truncaban en silencio en el máximo
de filas del cliente. La regla no es "paginar la query principal" (eso ya se
hace), es no construir un `.in()`/`.or()` de seguimiento a partir de una
lista de ids que nunca se acotó.

**No aplica a datos agregados.** Una vista pre-agregada (una fila por
categoría, no por entidad — ej. `logistics_state_durations`, una fila por
fase) se consulta entera, sin acotar por ids: acotarla en TypeScript
obligaría a traer la tabla grande de origen a la app para agregarla ahí. La
agregación se empuja a SQL una vez, no se recalcula por página.

## Tipos de BD

- **Siempre** importar desde `@/types/database`. Nunca desde
  `@/types/database.generated`.
- `src/types/database.generated.ts` = salida cruda de `pnpm gen:types`
  (`supabase gen types typescript --local`). **No editar a mano.**
- `src/types/database.ts` = `export * from './database.generated'` + alias de
  conveniencia mantenidos a mano (`Vehicle`, `Quote`, enums, tipos de RPC…).
  Este archivo **no** se regenera; aquí se agregan alias nuevos.
- Los 4 clientes de Supabase pasan `Database` como genérico → las queries están
  tipadas.
- **Colocación de tipos** (de más local a más compartido): inline → bloque al
  inicio del archivo → `feature/types.ts` → junto a su dueño (query/action) →
  `src/types/` (solo si deriva de la BD o es dominio compartido genuino entre
  features).

### Tras un cambio de schema

1. `pnpm gen:types` (regenera `database.generated.ts` desde la BD local).
2. Ajustar/añadir alias en `database.ts` si hace falta.
3. `pnpm typecheck` — los errores nuevos marcan qué código tocar.
4. `pnpm gen:sql-snapshot` (regenera `test/sql-parity/schema-snapshot.json`
   desde el catálogo de la BD local). **No es opcional**: el snapshot guarda el
   sha256 de `supabase/migrations/*.sql`, así que mientras no se regenere
   `test/sql-parity/snapshot-freshness.test.ts` falla en rojo. Es a propósito —
   ver [Tests de `sql-parity`](#tests-de-sql-parity).

### Migraciones: `anon` siempre cerrado

Regla dura, vigilada por `test/sql-parity/anon-grants.test.ts` (estático, sobre
**todo** `supabase/migrations/`; no depende del entorno local, que no concede
nada a `anon` por defecto — un proyecto alojado sí):

- cada `CREATE TABLE` y cada `CREATE FUNCTION/PROCEDURE` (menos las que
  devuelven `trigger`) en `public` lleva **en el mismo archivo** un
  `REVOKE ALL … FROM anon` **estático y con firma completa**. `FROM PUBLIC` solo
  no alcanza;
- un `CREATE OR REPLACE` **repite** su `REVOKE` (las ACL se conservan, pero la
  red no ve la migración original);
- **nada de `DO` + `EXECUTE format` para revocar**: es indecidible y falla;
- cada `CREATE POLICY` lleva `TO` explícito, sin `public` ni `anon`. Única
  excepción: las `RESTRICTIVE` listadas por nombre exacto en
  `RESTRICTIVE_PUBLIC_EXCEPTIONS`.

Los tres archivos del aplastado (`20261007120000`…`120002`) reproducen
residuos de antes de que existiera la regla (tablas con `MAINTAIN` para anon,
`get_registration_open` —ya borrada por `20261106131000`; su entrada se queda
porque el test lee el texto del aplastado—, las políticas `TO public` de la
papelera y de los buckets públicos). Pasan **sólo en esos tres archivos**, por nombre y con el
GRANT exacto (`test/sql-parity/anon-legacy.ts`), y el test prueba contra el
historial que ninguno estaba cubierto antes. No se agregan entradas: una
migración nueva que toque uno de esos objetos lo cierra como cualquier otra.

Además, `pnpm verify:leaks` (F10) mira el catálogo: `anon` no ejecuta ninguna
función `SECURITY DEFINER` de `public` fuera de la lista del sitio público
(hoy **vacía**: desde el 2026-11-06 el alta es sólo por invitación y no queda
ninguna). Una función nueva —también una de trigger— nace sin `EXECUTE` para
`anon` (`REVOKE ALL … FROM PUBLIC` y `FROM anon`) o ese chequeo falla.

Si el analizador no puede decidir una sentencia, falla y dice por qué. Lo ya
aplicado en producción se mira con `scripts/auditoria-anon-produccion.sql`.
Detalle: `docs/DECISIONES.md#2026-10-02--anon-cerrado-una-red-estática-sobre-las-migraciones-y-una-auditoría-de-lo-ya-aplicado`.

### Tests de `sql-parity`

Cinco archivos `*.sql-parity.test.ts` (agenda ×2, leads, cotizaciones,
logística) fijan un TypeScript de permisos o de reglas contra el SQL que de
verdad manda: son la red que impide que `canManageTask` derive de `"tasks:
editar"`, o que alguien reimplemente la condición de «DUI pagada» que vive en
`logistics_customs_tax_status()`.

- **Leen el catálogo de Postgres, no el texto de las migraciones.** Esa es la
  lección del squash del 2026-09-07: los lectores buscaban `assignee_id =
auth.uid()` y el dump escribió `"assignee_id" = "auth"."uid"()`, así que 8
  asserts se cayeron **sin que ninguna política hubiera cambiado** y la red
  estuvo un mes sin proteger nada. `pg_policies.qual` viene deparseado por
  Postgres en una sola forma canónica y no cambia porque cambie cómo se
  escribió el SQL.
- **El catálogo viaja congelado** en `test/sql-parity/schema-snapshot.json`
  (auto-generado, **no editar a mano**), para que `pnpm test` corra sin docker y
  sin skipearse — un test que se skipea en silencio es una red que no existe.
- **Agregar un test de paridad** = agregar el objeto a
  `test/sql-parity/manifest.ts` y regenerar. El generador falla si el objeto no
  existe o si el nombre es ambiguo.
- **`gen:sql-snapshot` también corre dos sondas de comportamiento de la
  papelera**, cada una dentro de un `BEGIN … ROLLBACK`:
  - `test/sql-parity/trash-probe.ts` (Red 1): siembra un vehículo visible por
    origen, lo manda a la papelera y mira cada vista de `web` como `anon`.
  - `trash-children-probe.ts`: lee cada hijo como cada usuario del seed, con
    y sin las RESTRICTIVE de padre, y ejercita los notificadores de cron y las
    RPC que escriben hijos.

  Necesitan en el seed un owner y un admin; la de hijos, además, un lead, una
  categoría de gasto y un tipo de documento. Dos cosas fallan a propósito
  hasta que alguien decide: una función `SECURITY DEFINER` nueva que lea
  vehículos o cotizaciones (`trash-readers.sql-parity.test.ts`, se clasifica en
  `trash-readers.ts`), y una FK nueva hacia una raíz de la papelera
  (`trash-policies.sql-parity.test.ts`, se clasifica en `TRASH_FOREIGN_KEYS`
  de `manifest.ts`).

- **El texto de una migración se lee con `readMigration()` / `historyFiles()`**
  de `test/sql-parity/catalog.ts`, nunca con un `path.join` a
  `supabase/migrations`. Desde el aplastado del 2026-10-07 la CLI aplica tres
  archivos (`SQUASH_FILES`) y las 145 migraciones anteriores están congeladas en
  `test/sql-parity/historial-migraciones/` (no se editan ni se les agregan
  archivos): son la única fuente de «cómo era una función antes de que la
  redefinieran». `historyFiles()` = ese historial + las migraciones posteriores
  al aplastado, sin los tres archivos aplastados.

## Estilo e imports (ESLint los obliga)

- **Alias `@/`** → `src/`. Preferir alias sobre imports relativos que suban
  carpetas.
- **Prettier**: comillas simples, sin punto y coma, trailing commas.
- Reglas ESLint activas (extracto): `curly` (siempre llaves),
  `eqeqeq` con **`null: 'ignore'`** (`!= null` es intencional y permitido),
  `prefer-const`, `no-var`, `object-shorthand`, `prefer-template`,
  `no-duplicate-imports`, `no-console` (solo `warn`/`error`).
- En `src/components`, `src/lib` y las features `cotizaciones`/`leads`/
  `vehiculos` hay además reglas de tipos: `consistent-type-definitions:
interface` (para tipos-objeto simples), `consistent-type-imports`,
  `no-explicit-any`, `no-import-type-side-effects`. (Ampliar este glob al resto
  de features requiere corregir ~42 hallazgos auto-fixables primero.)

## Imágenes subidas por el usuario

Todo upload va **desde el browser** (`bodySizeLimit` de server actions es 2 MB).
Hay ocho buckets (`supabase/migrations/20261007120002_storage_y_cron.sql`):
`avatars`, `catalog`, `office`, `web-articles` y `web-testimonials` son
**públicos**; `quote-files`, `vehicle-files` y `catalog-files` son **privados**
y se sirven con `createSignedUrl()`.
`vehicle-files` lo comparten logística, repuestos y China: los objetos de repuestos
viven bajo `parts/` y los de las unidades China bajo `china/`, y las políticas de
`storage.objects` separan los tres por prefijo (`logistics.document.write` no toca
`parts/` ni `china/`; `parts.document.write` y `china.document.write` no tocan nada
fuera del suyo; `repuestos` README, «Documentos de un repuesto (B6)», y `china`
README, «Documentos de la unidad (C5)»). **Las políticas de logística están en
producción**: un prefijo nuevo se les agrega con `ALTER POLICY` y sólo insertando la
condición, y que un documento de USA siga dando lo mismo con cada rol se **mide**
contra la base (`test/sql-parity/china-storage-probe.ts`), no se lee en la política.

Un volcado del schema `public` no lleva ni las **políticas** de
`storage.objects` ni las **filas** de `storage.buckets`: por eso las dos viven
en su propia migración, con los jobs de `pg_cron`. Sin las filas, las políticas
quedan apuntando a buckets inexistentes y no se puede subir nada, aunque se lean
perfectas (fue lo que perdió el aplastado del 2026-09-07).

El criterio de público vs. privado no es "imagen vs. documento" sino a quién
tiene que llegar el archivo: las fotos de catálogo son **material de venta** que
se manda por WhatsApp y pasa por el editor Konva de `share`, así que necesitan
URL pública estable. Un DUI o un título escaneado es **evidencia** y va privado.

- **Comprimir**: `compressImage()` de `@/lib/images/compress` (WebP, 1280 px de
  lado mayor, calidad 0.72; sin dependencias, solo canvas). Aplícalo a **fotos**.
  **No** a documentos: comprimir un título escaneado destruye evidencia legal de
  forma irreversible. El avatar tiene su propio recorte cuadrado en
  `@/lib/supabase/avatar`.
- **Subir**: `uploadImageByHash()` de `@/lib/images/uploads` nombra el objeto por
  hash de contenido (dedupe). Consecuencia: **dos registros pueden compartir un
  objeto**, así que borrar sin contar referencias antes rompe la ficha del otro.

### Las cuatro capas contra archivos huérfanos

Son la referencia para cualquier upload nuevo. El catálogo Oficina
(`features/catalogo`) las implementa las cuatro; ver su README.

1. **Commit diferido** — los `File` viven en el estado del cliente y se suben al
   confirmar. Cancelar el formulario no deja nada en el bucket, y por eso **no
   hace falta un TTL** sobre no-confirmados.
2. **Rollback** — si la fila falla tras subir, `remove([path])`.
3. **Refcount al reemplazar/quitar** — borrar el objeto solo si ninguna fila lo
   referencia. **Quién cuenta es la BD, no la action**:
   `storage_object_refcount(bucket, path)` (`SECURITY DEFINER`) es el mapa
   único de «quién referencia un objeto» para los cinco buckets, y lo usan
   tanto los `cleanupOrphan*Objects` como la purga de la papelera. No volver a
   contar con un `.eq('url', …)` local: ataría el refcount a que la policy de
   lectura de esa tabla siga abierta, y el día que se le ponga un filtro
   contaría 0 para un objeto todavía en uso. Una columna nueva que guarde un
   path entra sola al guardarraíl de `test/sql-parity` y hay que clasificarla
   en `STORAGE_REFERENCE_COLUMNS`.
4. **Cascada al borrar el registro** — para lo que va a la papelera esto vive
   en la purga (`_trash_purge_one`): dentro de la misma transacción que borra
   las filas, encolar en `storage_gc_queue` cada objeto que referencian, y que
   `supabase/functions/trash-storage-gc` recuente y borre por la API después.
   Los objetos no se borran por SQL — `delete from storage.objects` deja el
   archivo en el backend, huérfano y facturado. Para lo que **no** va a la
   papelera, sigue siendo leer las URLs **antes** del `DELETE` (los FK de
   imágenes son `ON DELETE CASCADE`) y pasarlas por el refcount después.

Red de seguridad para lo que se escapa: `supabase/functions/avatar-gc` (barrido
con gracia de 24 h). `vehicle_documents` es borrado **suave** y a propósito no
toca Storage (un objeto puede estar compartido por N filas): limpiar los suyos
sigue siendo una tarea de mantenimiento pendiente.

## Volver al contexto anterior (`returnTo`)

El cotizador se abre desde media docena de sitios (ficha de un lead, drawer del
listado, detalle de un vehículo, sidebar…). Para que al guardar el usuario
vuelva **de donde salió** y no al listado genérico, el punto de entrada anota su
propia URL en `?returnTo=` y quien guarda la respeta.

- `@/lib/return-to` — `sanitizeReturnTo()` (solo rutas internas: filtra
  `https://`, `//host` y `/\host`; es el único punto de lectura del param) y
  `withReturnTo(href, returnTo)` para componer el enlace.
- `@/hooks/use-return-to` — `useReturnTo()` lo lee en quien guarda;
  `useCurrentReturnTo()` captura la URL de la pantalla actual en quien enlaza.
  Como el tab, el drawer y los filtros ya viven en la query (nuqs), volver a esa
  URL restaura la pantalla tal cual estaba.
- Quien guarda usa siempre `returnTo ?? <destino de siempre>`: los puntos de
  entrada sin contexto (sidebar, topbar, listado) no cambian de comportamiento.
- **No se usa `router.back()`** para esto: los wizards hacen `router.replace()`
  para reflejar origen y preventa/final, así que el historial no apunta a la
  pantalla anterior sino a un estado intermedio del propio wizard.
- Excepción viva: al crear una cotización USA con adjuntos que fallaron, el
  destino de adjuntos **gana** sobre `returnTo` (hay que reintentar la subida
  ahí).

## Errores comunes a evitar

- **No hacer barrels de server actions.** Importar cada archivo `'use server'`
  directamente; un `index.ts` que re-exporta acciones rompe el tree-shaking de
  `'use server'`.
- **`exactOptionalPropertyTypes: true`** está activo: `{ x?: T }` no acepta
  `x: undefined` explícito. Usar spreads condicionales (`...(v ? { x: v } : {})`).
- **`!= null` es deliberado** (chequea null y undefined a la vez) — no
  "corregirlo" a `=== null`/`!== undefined`; ESLint lo permite.
- **Confiar en los tipos generados**: tiparon los clientes de Supabase y eso
  destapó bugs reales (una query pedía una columna `price` inexistente; otra
  comparaba `user_id` cuando la columna era `author_id`). Si un tipo generado
  contradice el código, el código probablemente está mal.
- **No editar `test/sql-parity/schema-snapshot.json` a mano** para que un test
  vuelva a verde. Es la foto del catálogo; editarla es apagar la alarma, no
  arreglar nada. Si un `sql-parity` falla, o cambió el SQL (y entonces hay que
  decidir si el cambio está bien) o falta `pnpm gen:sql-snapshot`.
- **Un conflicto de edición concurrente (un `p_expected_*` que ya no coincide)
  se levanta con `using errcode = 'PT409'`, nunca `40001`.** PostgREST reintenta
  toda transacción que termina en `40001`; un valor esperado viejo no se
  resuelve reintentando, así que la petición colgaba 60 s con un 504 y el
  mensaje no llegaba. `PT409` sale como HTTP 409 en milisegundos. La action lo
  reconoce con `conflictFlag` de `@/lib/db-conflict` (no leyendo la redacción
  del mensaje). `test/sql-parity` falla si alguna función de `public` levanta
  `40001`. Detalle: `docs/DECISIONES.md#2026-10-02--conflictos-de-edición-concurrente-sqlstate-pt409-nunca-40001`.
- **No consultar la BD desde un componente/hook** (ver capa de datos).
- **No dividir un archivo por tamaño** si es un solo concern cohesivo.
- **Un badge con color usa `badge badge-pine` / `badge-copper` / `badge-rust`**
  (definidas en `globals.css`), no las variables del tema escritas a mano.
  Escribirlas a mano era el patrón correcto mientras las clases no existían;
  ya existen, y encima resuelven el modo oscuro. Verde = positivo o cerrado
  bien · azul = informativo · rojo = negativo o alerta; el estado por defecto
  va **sin** color (si todo es verde, el verde no dice nada). **Alcance**:
  es para enums chicos (hasta 3-4 valores + default) que mapean limpio a ese
  semántico y se renderizan como píldora. Un enum con más estados, o que
  necesita otro tratamiento visual (relleno de fondo en vez de píldora),
  sigue con `style` inline sobre las variables del tema — no es una
  excepción a corregir, son dos sistemas a propósito (ver `shipment-card.tsx`
  y `customs-card.tsx` en `logistica` para ejemplos de cada uno). Si ese
  `style` inline pinta texto, igual aplica la regla `-ink` de abajo — pintar
  texto con el hue base ahí es un bug, no una excepción.
- **Un hue del tema como color de TEXTO va con su token `-ink`**
  (`--color-pine-ink`, `--color-copper-ink`, `--color-rust-ink`), no con el hue
  base. Los `-ink` conmutan con el tema; los hues base no, y como texto se caen
  por debajo de 4.5:1 sobre fondo oscuro. El hue base sigue mandando en
  rellenos, puntos de color y bordes decorativos.
- **Una regla `.dark .foo` le gana a `.foo-variante`** por especificidad. Es lo
  que tenía muertas a las clases de badge en oscuro; si agregás un variante de
  un componente que tiene override en `.dark`, calificalo con dos clases
  (`.badge.badge-pine`).

## Índice de features

Cada feature tiene su `README.md` con propósito, estructura, flujo de datos,
componentes principales, dependencias y puntos de extensión.

| Feature                                                   | Qué resuelve                                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`cotizaciones`](src/features/cotizaciones/README.md)     | Cotizador con 4 orígenes: importación USA/China, venta en plaza (Oficina) y compra directa USA (dealer, preventa)    |
| [`leads`](src/features/leads/README.md)                   | CRM de clientes potenciales                                                                                          |
| [`vehiculos`](src/features/vehiculos/README.md)           | Inventario + scraper Copart + combobox/shims públicos                                                                |
| [`catalogo`](src/features/catalogo/README.md)             | Orígenes china/oficina de `/vehiculos`: catálogo Oficina (venta en plaza) + tab China                                |
| [`logistica`](src/features/logistica/README.md)           | La cadena (vehículos agrupados por fase) + gestión de embarques y declaraciones aduaneras                            |
| [`china`](src/features/china/README.md)                   | El tercer flujo: unidades China de una venta final, su transporte y su fase (hoja, ficha y bloque de la cotización)  |
| [`repuestos`](src/features/repuestos/README.md)           | Sección Repuestos, por clave `parts.project.read`: catálogos, flujo, pedidos, documentos, compras, stock y cotizador |
| [`oportunidades`](src/features/oportunidades/README.md)   | Embudo kanban de oportunidades                                                                                       |
| [`share`](src/features/share/README.md)                   | Compartir cotización/vehículo (texto IA, imagen, editor Konva)                                                       |
| [`configuracion`](src/features/configuracion/README.md)   | Ajustes del cotizador, estados, fiscal, transporte, puertos, equipo (roles/bloqueo)                                  |
| [`contactos`](src/features/contactos/README.md)           | Directorio de empresas/personas de logística (navieras, despachantes, talleres...)                                   |
| [`dashboard`](src/features/dashboard/README.md)           | Inicio por rol (asesor/admin/dueño)                                                                                  |
| [`finanzas`](src/features/finanzas/README.md)             | `/finanzas`: resultado, costos y cobranza del mes — **la única ruta exclusiva del dueño**                            |
| [`notificaciones`](src/features/notificaciones/README.md) | Campanita + listado + realtime + push                                                                                |
| [`chat`](src/features/chat/README.md)                     | Chat interno: conversaciones directas/grupales, mensajes en vivo por realtime y fichas de evento/tarea embebidas     |
| [`agenda`](src/features/agenda/README.md)                 | Eventos/recordatorios                                                                                                |
| [`actividad`](src/features/actividad/README.md)           | Bitácora de auditoría (owner/admin)                                                                                  |
| [`perfil`](src/features/perfil/README.md)                 | Perfil propio + etiquetas                                                                                            |
| [`live`](src/features/live/README.md)                     | Infraestructura de "modo presentación" (transversal)                                                                 |
| [`auth`](src/features/auth/README.md)                     | Gate de autenticación/roles (base de todo)                                                                           |
| [`buscador`](src/features/buscador/README.md)             | Buscador global del header (Cmd/Ctrl+K), acotado a lo que cada rol ve                                                |

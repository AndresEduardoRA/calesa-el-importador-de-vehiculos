# Flujo de trabajo

Cómo entra un cambio a `main` en cli-ip-crm. Cada actualización es una rama, un PR y un commit en `main` (squash). Nadie integra a
mano ni espera a nadie: el CI decide.

**Producción (base, Vercel, secretos) es de la persona; una sesión no la lee ni la escribe.** Tampoco la base local de la
persona (`project_id "ip"`, puertos 54340–54349): una sesión que necesita base usa un carril (`.claude/rules/migraciones.md` ›
«Carriles»).

## Una actualización

0. **Mirar el estado:** `bash scripts/flujo/estado.sh` (la rama, las ramas locales sin worktree, los cambios apartados, los PR
   abiertos y el CI de `main`). Un PR abierto en rojo va antes que lo pedido. Una rama suelta o un stash es trabajo de otra sesión que
   no llegó a `main`: se le dice a la persona; una sesión no los borra.
1. **Rama** desde `main` al día (`feat/`, `fix/`, `chore/`, `docs/`, `refactor/`, `perf/`, `test/`). Una rama, un cambio: si el título
   necesita «y», son dos actualizaciones.
2. **Trabajo.** Lo pedido sale de la persona o de `docs/PENDIENTES.md`. Una pantalla o un caso de uso: skill `feature`. Mientras se
   trabaja corre lo barato solo: ESLint del archivo editado (hook `PostToolUse`) y, al parar, typecheck, las pruebas de lo tocado y las
   guardas (hook `Stop`).
3. **Entregar** (skill `entregar`): verificación local (abajo), docs al día, commits convencionales y `bash scripts/flujo/publicar.sh`,
   que empuja la rama, abre el PR con un título de commit convencional, le enciende el **auto-merge** y espera. Verde: entra a la
   **cola de integración**, que lo prueba combinado con `main` y los PR de delante y lo integra. Rojo, o sacado de la cola: se arregla
   en la misma rama, se commitea y se vuelve a publicar.
4. **Terminado es integrado.** Un trabajo está terminado cuando su PR quedó integrado en `main`, no cuando está commiteado en la rama.
   Si la sesión se corta, el PR sigue solo (el auto-merge no depende de ella).

El commit que queda en `main` es el **título del PR** (`tipo(scope): descripción`, `commitlint.config.mjs`; el CI lo valida). El cuerpo
del PR cuenta qué cambió, por qué y cómo se verificó: es la bitácora.

## Migraciones

La persona aplica cada migración **a mano en el SQL Editor** de producción; el registro de migraciones de producción no sigue al
repo. Por eso:

- Una tarea lleva una migración **sólo si su spec la pide** («lleva migración» en «Decisiones ya tomadas»). Si hace falta y la spec no
  la pide, la tarea termina TRABADA con el motivo.
- La migración se escribe y se prueba en un carril (`pnpm exec supabase migration new`, `pnpm db:reset`, `pnpm gen:types`,
  `pnpm gen:sql-snapshot`, `pnpm verify:demo`) y cumple las reglas de `.claude/rules/migraciones.md` («Migraciones: `anon` siempre
  cerrado»).
- El PR lleva la sección **«Migración para producción»**: el SQL listo para pegar en el SQL Editor; una consulta de sólo lectura que
  confirma que quedó aplicada; y cómo volver atrás.
- Las migraciones **no se aplastan nunca** (`CIERRE_APLASTAR="no"` en `scripts/orquestador/config.env`): las tres aplastadas del
  2026-10-07 son sólo para las bases locales; producción tiene su propio historial.
- Una migración que quedó antes de una ya integrada se crea de nuevo con `pnpm exec supabase migration new`: un reset aplica por el
  orden del nombre (el CI de ip todavía no lo comprueba: `docs/PENDIENTES.md`).

## Capturas

Una tarea que toca interfaz deja el antes y el después de cada pantalla que cambió, en 1280 y 390 px, con
`node scripts/flujo/capturas.mjs <ID> <carpeta>` (`<antes|despues>-<pantalla>-<1280|390>.png`): sube las imágenes a la rama
`capturas/<ID>` del repo (un commit sin relación con `main`, por la API de GitHub) y devuelve la tabla que va en el PR. **El repo es
público: sólo datos sembrados como los siembran los e2e** (`e2e/fixtures/`), nunca la base de la persona. Las ramas de capturas de las
tareas terminadas las borra `scripts/flujo/limpiar-tanda.sh` al cerrar la tanda.

## Qué se verifica y dónde

| Dónde                        | Qué corre                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Al editar (hook)             | ESLint del archivo                                                                                                                   |
| Al parar (hook `Stop`)       | Árbol sucio: typecheck, ESLint y `vitest related` de lo cambiado, `scripts/guardas`, mapa. Árbol limpio: typecheck y mapa            |
| Al commitear (lefthook)      | Prettier y ESLint de lo que va en el commit, typecheck y commitlint                                                                  |
| Antes de publicar (la skill) | `bash scripts/flujo/verificar.sh` (una vez, al final); con `supabase/` tocado, los `pnpm` de la base en un carril; los e2e dirigidos |
| CI del PR (la autoridad)     | Nivel 1 (título, lint, tipos, `pnpm test` en 3 partes); «Base» si se tocó (`gen:types` y `gen:sql-snapshot` sin diff, leaks, rbac)   |
|                              | y el e2e sobre la build: los specs dirigidos a lo tocado o la suite completa en 8 bloques si toca algo compartido                    |
| Cola de integración          | Lo mismo otra vez sobre el commit combinado (`merge_group`)                                                                          |

`scripts/flujo/verificar.sh` corre lint, tipos, `pnpm test` y `bash scripts/mapa.sh --check` en paralelo (más `shellcheck` si la rama
toca un `.sh`) y guarda el árbol que pasó: con el mismo árbol dice «ya verificado» sin correr nada (`--forzar` lo corre igual). Los e2e
dirigidos: `node scripts/e2e-dirigidos.mjs --rango origin/main...HEAD` dice cuáles y por qué; se corren con `pnpm test:e2e <specs>`.

Lo largo (la verificación, los e2e) se lanza en segundo plano y se espera su aviso: `.claude/hooks/bloquear-esperas.sh` (parte de
`bloquear-peligrosos.sh`, sobre `Bash` y `Monitor`) rechaza un bucle de espera con `sleep` en primer plano.

## Ganchos, hook y CI

- **Ganchos de git** (`lefthook.yml`): `pre-commit` corre `prettier --write` + `eslint --fix --max-warnings 0` sobre lo staged y
  `pnpm typecheck` global; `commit-msg` corre commitlint (`commitlint.config.mjs`: `tipo(scope): descripción`, scopes = las features +
  `ui db e2e rbac docs ci deps app flujo`).
- **Hook de Claude Code** (`.claude/hooks/bloquear-peligrosos.sh`, casos en `scripts/guardas/bloquear-peligrosos.casos.ts`): bloquea
  **todo lo remoto** (la principal está enlazada a producción), un `supabase` directo fuera de un carril con el candado, `docker` sobre
  los contenedores `supabase_*_ip`, `pkill`/`killall`, `git reset --hard` y `git clean`.
- **CI** (`.github/workflows/ci.yml`): sin secretos (el `.env` del e2e es el de prueba), con `APIBARA_FIXTURE=1` y sin reintentos.
  «Base» compara `gen:types` y `gen:sql-snapshot` (`scripts/ci-cambios.sh`), corre `rbac-smoke --check` sobre el seed normal y
  `verify:leaks` sobre el demo. El e2e es el dirigido (`scripts/e2e-dirigidos.mjs`) o el completo si se toca algo compartido
  (`scripts/nivel.mjs`). Las reglas del workflow las vigila `scripts/guardas/workflows.test.ts`.

## GitHub

- `main` sólo avanza por PR, en squash, por la **cola de integración**, y exige el check **`Listo · todo en verde`** (el job `listo` de
  `ci.yml`). Una sesión no empuja `main` (`.claude/hooks/bloquear-peligrosos.sh`).
- El orquestador y sus sesiones actúan como la app `imandresalpiri-orquestador[bot]` (`scripts/orquestador/README.md` › «Como la app
  de GitHub»); si la app no está instalada en el repo, con la sesión de gh de la persona. La app no va en ningún bypass de `main`.
- `gh pr edit` falla en este repo: el cuerpo de un PR se edita con `gh api -X PATCH repos/imandresalpiri/cli-ip-crm/pulls/<n>`.
- Disparar un workflow a mano es de la persona. La única excepción es del orquestador: el e2e completo sobre `main` antes de cerrar
  una tanda.

## En paralelo: carriles y orquestador

Dos actualizaciones a la vez van en dos worktrees, cada uno con su rama y su PR. Un worktree que necesita base o e2e se vuelve un
**carril** con `bash scripts/worktree/preparar.sh` (a, b o c: su pila de Supabase y sus puertos); al terminar,
`bash scripts/worktree/quitar.sh` y se borra el worktree.

Una tanda de varias actualizaciones va con el **orquestador** (`scripts/orquestador/README.md`): una tarea por issue con la etiqueta
`cola` en `imandresalpiri/cli-ip-crm`, cada una en su carril, su sesión de `claude -p` y su PR, que cierra su issue. Una tarea nombra
un nivel de modelo (`rapido`, `normal` o `capaz`), nunca un modelo. Sin `NTFY_TEMA` no manda avisos: todo queda en
`.orquestador/estado/orquestador.log`. Al vaciarse la cola de una tanda, verifica `main` con el e2e completo y encola el cierre de la
tanda (docs al día, la lista de migraciones de la tanda y la retro); al integrarse el cierre, `scripts/flujo/limpiar-tanda.sh` deja la
máquina limpia y nunca llama a Supabase. Corre a la vez que el de otro proyecto sin cruzarse (comparten los turnos de sesión de la
máquina y la pausa por el límite del plan).

Si dos PR tocan lo mismo, el segundo choca: `git merge origin/main` en su rama (nunca rebase con push forzado), se resuelve, se
commitea y se vuelve a publicar.

## El flujo con el kit

El flujo (orquestador, hooks, guardas, skills, `publicar.sh`, este doc y lo demás de `scripts/kit/flujo.txt`) viene del kit
(`imandresalpiri/kit`) por calesa-app; nunca toca `src/`, `supabase/` ni nada del producto. **`.kit/version`** es el commit del kit del
que sale; **`.kit/omitir`**, lo que este repo no quiere del kit (con su motivo). La tarea semanal que trae el flujo del kit está apagada
(`KIT_SEMANAL="no"`) hasta que termine la primera tanda.

## Docs: qué se toca en cada actualización

| Doc                       | Cuándo                                                                                                        | Tope  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- | ----- |
| `docs/PENDIENTES.md`      | Se borra la línea de lo que se cerró; se anota en una línea lo que se descubrió y no se hizo                  | 25 KB |
| El `README.md` de feature | Si cambió su contrato (qué entra, qué sale, una regla, una trampa). Dice lo que es, no cómo se llegó          | 20 KB |
| `docs/DECISIONES.md`      | Una decisión no obvia: `- **AAAA-MM-DD · Título.** Regla y porqué.` en su sección. Si reemplaza, se edita     | 80 KB |
| `docs/LECCIONES.md`       | Una trampa que costó tiempo y volvería a pasar: la regla que la evita, en una línea (`(kit)` si es del flujo) | 40 KB |
| `docs/ESTADO.md`          | Qué hace hoy el producto (lo pone al día el cierre de una tanda; 60 líneas como mucho)                        | 15 KB |
| `CLAUDE.md`               | Si cambia una regla del repo o se agrega una feature (su fila en el índice)                                   | 8 KB  |
| Cualquier otro            |                                                                                                               | 20 KB |

El tope es en bytes del archivo (`wc -c`). Un contrato que no cabe se parte en `src/features/<feature>/docs/<tema>.md`, enlazado desde
su README. Quedan fuera `docs/despliegue-repuestos.md`, `docs/MAPA.md` (generado), `scripts/orquestador/README.md` (del kit) y los
datos de `docs/rbac/`.

`docs/MAPA.md` no se escribe a mano ni se versiona: lo genera `bash scripts/mapa.sh` (las features de `src/features/` con su
propósito, sus actions y queries y de qué otras dependen; las rutas, las tablas y las reglas) y `--check` falla si una feature no
tiene README o fila en el índice de `CLAUDE.md`, o si alguien importa el barrel raíz de otra feature.

**La regla de los docs:** un doc dice lo que es y qué no hacer, nunca cómo se llegó: la historia de un cambio es su PR. Una lección es
una regla en una línea («X: hacer Y, nunca Z»). `test/docs/enlaces.test.ts` falla si un doc o un comentario cita un doc, o una fecha
de `DECISIONES.md`, que no existe.

**Lo anterior a la poda de 2026-12** (diseños borrados, el plan viejo y la historia de `DECISIONES.md` y de `ESTADO.md`) se lee en
la etiqueta: `git show docs-hasta-2026-12:docs/<archivo>`.

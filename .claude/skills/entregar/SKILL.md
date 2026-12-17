---
name: entregar
description: Cierra el trabajo actual de cli-ip-crm — verificación, docs que toca el cambio, commits convencionales y el PR integrado en main con el CI en verde.
---

# /entregar

Una actualización está terminada cuando su PR quedó integrado en `main` (`docs/FLUJO.md`). En orden:

1. **Rama.** Si estás en `main`, crea la rama del cambio (`git switch -c <tipo>/<tema>`); el trabajo sin commitear viaja con ella.
2. **Verificar.** `bash scripts/flujo/verificar.sh` (una vez, al final: corre en paralelo `pnpm lint`, `pnpm typecheck`, `pnpm test` y
   `bash scripts/mapa.sh --check`, más `shellcheck` si la rama toca un `.sh`; no repite si el árbol es el que ya pasó; `--forzar` lo
   corre igual). Si tocaste `supabase/` (sólo con una migración que la spec pide, en un carril): `pnpm db:reset`, `pnpm gen:types`,
   `pnpm gen:sql-snapshot` y `pnpm verify:demo` (lo que compara el job «Base» del CI). Si tocaste `src/` o `e2e/`: los e2e de lo
   tocado, sin elegirlos a mano: `node scripts/e2e-dirigidos.mjs --rango origin/main...HEAD` dice cuáles y por qué; córrelos con
   `pnpm test:e2e <specs>` en una sola corrida (`chromium`, y `movil` si toca interfaz). Si algo falla, arréglalo: no se entrega
   trabajo rojo.
3. **Docs que toca el cambio** (la tabla de `docs/FLUJO.md`): borra de `docs/PENDIENTES.md` lo que cerraste y anota en una línea lo que
   descubriste y no hiciste; el `README.md` de la feature si cambió su contrato; `docs/DECISIONES.md` si hubo una decisión no obvia;
   `docs/LECCIONES.md` si una trampa costó tiempo. Nunca historia.
4. **Commits.** `git status` en este turno y Conventional Commits (`tipo(scope): descripción`, en español; scopes en
   `commitlint.config.mjs`); un commit, un cambio. Nunca saltarse los hooks.
5. **Publicar.** `bash scripts/flujo/publicar.sh` (con `--titulo '<tipo(scope): descripción>'` si la rama lleva más de un commit, y
   `--cuerpo <archivo.md>` con qué cambió, por qué y cómo se verificó; si toca interfaz, las capturas de
   `node scripts/flujo/capturas.mjs`; si lleva migración, la sección «Migración para producción»). Empuja, abre el PR con auto-merge
   (en verde entra a la cola de integración) y espera a verlo integrado:
   - integrado → ya estás en `main` al día, con las ramas integradas borradas;
   - rojo → lee el job que cayó (`gh run view <id> --log-failed`), arregla en la misma rama, commitea y vuelve a correr el guion;
   - choca con `main` → `git merge origin/main`, resuelve, commitea y vuelve a correrlo.
6. **Reportar** en tres líneas: qué quedó en `main` (el PR), qué se anotó en `docs/PENDIENTES.md` y qué decisión espera a la persona
   (una migración que tiene que aplicar en producción va aquí, siempre).

Producción (base, Vercel, secretos) es de la persona; una sesión no la lee ni la escribe.

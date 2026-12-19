---
paths:
  - 'e2e/**'
  - 'playwright.config.ts'
  - 'scripts/test-e2e.mjs'
  - 'scripts/e2e-server.mjs'
---

# E2E (Playwright)

`pnpm test:e2e` corre contra el stack local **sobre la app compilada**: compila en `.next-e2e` (`NEXT_DIST_DIR`) y levanta **su propio
`next start`** (`E2E_PROD=1`) en el puerto 3210 (`E2E_PORT`; en un carril, el de su `.env.carril`). Primera vez:
`npx playwright install chromium`.

- El stack y los contenedores salen de `stackLocal()` (`scripts/lib/stack-local.mjs`); `e2e/auth.setup.ts` aborta si la API del `.env`
  no es la de ese stack. No reaprovecha el `pnpm dev` del 3000. Si el puerto está ocupado, aborta.
- El scrape de apibara (pago) corre en **modo fixture** (respuestas grabadas), sólo con `APIBARA_FIXTURE=1` **y** `E2E_PROD=1`
  (`vehiculos/lib/vehicle-auction/fixture.ts`).
- **Filtrar por spec**: `pnpm test:e2e e2e/x.spec.ts e2e/y.spec.ts`. Sigue compilando antes de correr. `pnpm test:e2e:dev` corre sobre
  `next dev`, para depurar: ahí la suite es inestable y esconde bugs que sólo existen compilados.
- **Sin reintentos**: no se suben tiempos de espera ni se marca nada como flaky. No hay baseline que regenerar; `e2e/fixtures/db.ts`
  siembra y limpia sus datos por `psql` en el contenedor de la base.
- Los `test.skip` por `isMobile` de los specs que corren en `chromium` y `movil` están así a propósito: no son fallos.
- Abrir o cerrar un drawer, guardar o navegar se espera por un **estado observable**, nunca por `networkidle`.
- Si se corta a mano, el `next-server` del puerto puede quedar vivo: bajarlo por su PID exacto, nunca con `pkill`.

## Cuando un test falla

Deja sus rastros en `e2e-fallos/<corrida>/<test>/` (gitignored, últimas 10 corridas; `e2e/reporters/failure-artifacts.ts`):
`trace.zip`, `error-context.md`, `consola.txt` y `kong.log` (sin docker, se omite). `test-results/` es por corrida (`E2E_RUN_ID`).

- Si falta un rastro, el access log de Kong lo reconstruye: `docker logs supabase_kong_<proyecto> --since <ISO UTC> --until …` da hora,
  status, bytes y UA (`Mozilla…Android` = `movil`, `node` = servidor) de cada pedido.
- La salida del servidor queda, con hora en cada línea, en `test-results/<corrida>/servidor.log` (y en `e2e-fallos/<corrida>/` si hubo
  fallos; `scripts/e2e-server.mjs`). **Si el servidor cae** (`ERR_CONNECTION_REFUSED` en cadena), el final de ese log dice cuándo
  terminó, con qué código o señal y cuál era el último test: código ≠ 0 = crash de Node; `SIGTERM/SIGINT/SIGHUP` = un kill; `SIGKILL`
  sin línea previa = kill externo o el OOM del kernel (`journalctl -k | grep -i oom`). Para simular una caída, matar el `next-server`
  por el PID del que **escucha** (`ss -ltnp 'sport = :3210'`); `lsof -ti:3210` devuelve también los Chromium clientes.

## Dos esperas conocidas

- **~2–5 s sin ningún pedido a ningún host**, sin aviso en la consola: es la espera de proxy de Chromium tras un cambio de red del host
  (otro stack de Docker). La config ya pasa `--proxy-server=direct://` (lo vigila `test/playwright-config.test.ts`); si vuelve, primero
  comprobar que el argumento sigue.
- **El candado de auth del navegador** (`navigator.locks`): otra pestaña lo retiene y se roba a los 5 s porque
  `src/lib/supabase/client.ts` pasa `lockAcquireTimeout: 5000`. No quitarlo mientras supabase-js reenvíe `undefined`.

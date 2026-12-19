# CLAUDE.md

Guía de cli-ip-crm. Lo de una capa está en `.claude/rules/` ([tabla](#reglas-por-capa)); lo de un dominio, en el `README.md` de su
feature.

## Criterio de terminado

Terminado = **PR integrado en `main`** (cola de integración y CI en verde: `docs/FLUJO.md`). `main` no recibe commits directos.

- Antes de reportar, correr `git status` después del último cambio y contar lo que devuelve.
- Nunca afirmar «árbol limpio» o «nada pendiente» sin haberlo corrido en ese mismo turno.
- Salvo «no commitees», el trabajo termina en una rama con commits y su PR integrado (skill `entregar`).

## Stack y comandos

Next.js 16 (App Router) · React 19 (React Compiler) · TypeScript `strict` · Supabase · Tailwind 4 · nuqs · **pnpm** · Node 24.

`pnpm dev` · `pnpm build` · `pnpm typecheck` · `pnpm run lint` (`lint:fix`) · `pnpm format` · `pnpm test` · `pnpm test:e2e [specs]` ·
`pnpm gen:types` · `pnpm gen:sql-snapshot` · en un carril: `pnpm db:reset`, `pnpm verify:demo`.

Todo commit deja `typecheck`, `lint` y `build` en **0 errores y 0 warnings**, con mensaje `tipo(scope): descripción` en español.

## Reglas duras

- **Producción (base, Vercel, secretos) es de la persona**: una sesión no la lee ni la escribe. Una migración entra sólo si la spec la
  pide; su PR lleva el SQL para el SQL Editor, la consulta que confirma que quedó y cómo volver atrás.
- **La base local de la principal (`ip`, puertos 54340–54349) es de la persona**: no se resetea, ni se para, ni se escribe. Base propia
  = carril (`scripts/worktree/preparar.sh`).
- **Supabase: sólo la CLI del repo** (`pnpm exec supabase`, 2.109.1), nunca la global ni `dlx`.
- **Nunca `pkill`/`killall`** (hay otros stacks en esta máquina): matar el PID exacto que arrancaste.
- **Capa de datos**: ningún componente, hook o página consulta Supabase; lecturas en `queries/`, mutaciones en `actions/`.
- **`router.refresh()` sólo si la action no revalida** en el camino de éxito.
- **`createAdminClient()` no lee las raíces de la papelera** (`vehicles`, `catalog_vehicles`, `office_vehicles`, `quotes`).
- **`anon` siempre cerrado**: `REVOKE ALL … FROM anon` estático en el mismo archivo y policies con `TO` explícito.
- **Conflicto de edición = `PT409`, nunca `40001`.**
- **Toda búsqueda tiene un índice y ninguna respuesta se trunca en silencio** (PostgREST corta en 1000).
- **Storage**: los documentos (evidencia) son privados y no se comprimen; no se borra un objeto sin contar sus referencias.
- **No editar a mano** `database.generated.ts` ni `schema-snapshot.json`; los tipos se importan de `@/types/database`.
- **`!= null` es deliberado** (null y undefined a la vez).

## Arquitectura por features

El dominio vive en `src/features/<nombre>/`:

```
actions/ o actions.ts   # mutaciones, cada archivo con 'use server' (sin barrel)
queries/                # lecturas con 'server-only'; *.client.ts para el browser
lib/                    # helpers puros
hooks/ · components/ (uno por archivo) · types.ts · README.md
```

`src/components/` = UI de 2+ features · `src/lib/` = infraestructura sin dominio · `src/hooks/` = hooks genéricos · `src/types/` = tipos
de BD · `src/app/` = sólo rutas: Server Components delgados que llaman a `queries/`.

### Dirección de dependencia entre features

Una feature depende de otra **en un solo sentido** por tipo de cosa (p. ej. `vehiculos` importa de `logistica` lo compartido, nunca al
revés; si hace falta, se duplican unas líneas).

- Se importa lo que la otra expone a propósito: `lib/`, `queries/`, componentes concretos.
- **Prohibido el barrel `index.ts` raíz de otra feature** (`@/features/otra`): forma ciclos.
- Componer una vista ajena puede ir en cualquier sentido; se anota en «Dependencias» del README.

## Reglas por capa

Se cargan solas al tocar sus rutas; Codex las lee a mano.

| Archivo en `.claude/rules/` | Secciones                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| `datos.md`                  | Regla de la capa de datos · `router.refresh()` · Acotar una query de seguimiento · PT409   |
| `migraciones.md`            | Supabase local · Carriles · Tipos de BD · Tras un cambio de schema · `anon` · `sql-parity` |
| `e2e.md`                    | Playwright, rastros de fallos, caídas del servidor                                         |
| `ui.md`                     | Color y badges · Componentes · Filtros · Volver al contexto anterior (`returnTo`)          |
| `imagenes.md`               | Imágenes subidas por el usuario · Storage · Las cuatro capas contra huérfanos              |
| `escala.md`                 | Índices y truncamiento                                                                     |

Además: `docs/FLUJO.md` (ramas, ganchos, hook, CI), `docs/DECISIONES.md`, `docs/LECCIONES.md`, `docs/PENDIENTES.md`, `docs/MAPA.md`
(generado: `bash scripts/mapa.sh`).

## Índice de features

| Feature                                                   | Qué resuelve                        |
| --------------------------------------------------------- | ----------------------------------- |
| [`cotizaciones`](src/features/cotizaciones/README.md)     | Cotizador de los 4 orígenes         |
| [`leads`](src/features/leads/README.md)                   | CRM de clientes potenciales         |
| [`vehiculos`](src/features/vehiculos/README.md)           | Inventario USA y scraper de subasta |
| [`catalogo`](src/features/catalogo/README.md)             | Catálogos China, Oficina y dealer   |
| [`logistica`](src/features/logistica/README.md)           | La cadena, embarques y aduana       |
| [`china`](src/features/china/README.md)                   | Unidades China vendidas             |
| [`repuestos`](src/features/repuestos/README.md)           | Pedidos y cotizador de repuestos    |
| [`oportunidades`](src/features/oportunidades/README.md)   | Embudo kanban                       |
| [`share`](src/features/share/README.md)                   | Compartir cotización o vehículo     |
| [`configuracion`](src/features/configuracion/README.md)   | Ajustes, flujos, equipo y sitio web |
| [`contactos`](src/features/contactos/README.md)           | Directorio de logística             |
| [`dashboard`](src/features/dashboard/README.md)           | Inicio por rol                      |
| [`finanzas`](src/features/finanzas/README.md)             | Resultado y cobranza (sólo dueño)   |
| [`notificaciones`](src/features/notificaciones/README.md) | Campanita, listado y push           |
| [`chat`](src/features/chat/README.md)                     | Chat interno                        |
| [`agenda`](src/features/agenda/README.md)                 | Eventos y tareas                    |
| [`actividad`](src/features/actividad/README.md)           | Bitácora de auditoría               |
| [`perfil`](src/features/perfil/README.md)                 | Perfil propio y etiquetas           |
| [`live`](src/features/live/README.md)                     | Modo presentación                   |
| [`auth`](src/features/auth/README.md)                     | Sesión, roles y permisos            |
| [`buscador`](src/features/buscador/README.md)             | Buscador global (Cmd/Ctrl+K)        |

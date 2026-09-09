# Estado del proyecto

Foto tomada el **2026-09-09** sobre `HEAD` en `58b91de`. Es una **foto**, no
un log: qué es cada feature hoy y qué conviene saber antes de tocarla. El
historial vive en `git log`; los pendientes abiertos, en
[PLAN.md](PLAN.md); el porqué de las decisiones que todavía restringen el
código, en [DECISIONES.md](DECISIONES.md).

Este documento se desactualiza. Antes de confiar en una fila vieja, corré de
nuevo los comandos de la sección [Método](#método) — son baratos y son la
única fuente de verdad real.

## Entorno local

- **Stack instalado**: Next 16.2.6, React 19.2.4, pnpm 11.2.2 (obligatorio).
- Supabase local corre **en paralelo** con el proyecto vecino "coramo" en la
  misma máquina, cada uno en su rango de puertos (`ip` con offset **+20**
  sobre los defaults: api 54341, db 54342, studio 54343), sostenido por
  `project_id = "ip"` en `supabase/config.toml`. Detalle en
  [DECISIONES.md](DECISIONES.md#2026-08-26--separación-de-puertos-de-supabase-entre-ip-y-coramo).
- `[api] schemas` expone `public`, `graphql_public` y **`web`** (las vistas de
  vitrina que consume el sitio público). `supabase db reset` **no** regenera
  esa config: hace falta `supabase stop && supabase start`.
- **Las migraciones se aplastaron el 2026-09-07** en
  `20260907123007_remote_schema.sql`. Cualquier referencia a un archivo de
  migración anterior a esa fecha ya no existe en disco — el catálogo vigente
  se lee de ese dump y de las migraciones posteriores.
- El gate no es solo `typecheck`/`lint`/`test`/`build`: hay ocho scripts
  `verify:*` en `package.json` (`leaks`, `chat-visibility`,
  `appraisal-report`, `formulas`, `chain-scale`, `inbox`, `customs-tax`,
  `document-tasks`), varios de los cuales necesitan Supabase local levantado.

## Método

```bash
git log --oneline -30
git status --short
git diff --stat
for d in src/features/*/; do [ -f "$d/README.md" ] && echo "$d: OK" || echo "$d: sin README"; done
```

Las **18** features de `src/features/` tienen las 18 su propio `README.md` —
ninguna está "sin empezar" por ese criterio, así que ninguna fila de abajo
lleva la etiqueta "sin verificar". Si en el futuro se agrega una feature sin
README o sin historial claro, esa sí debe marcarse así en vez de asumida.
Las columnas de fecha y commits salen de `git log -- src/features/<nombre>/`
y se recalculan con esos mismos comandos, no se copian de una foto anterior.

## Por feature

Las 16 features del índice de [CLAUDE.md](../CLAUDE.md#índice-de-features),
más `logistica` y `chat`, que existen en `src/features/` pero todavía no
figuran en ese índice.

| Feature          | Último commit | Commits | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cotizaciones`   | 2026-09-09    | 174     | Cotizador con tres orígenes (importación USA, importación China, venta en plaza «Oficina»), un motor por origen en `<origen>/lib/build-quote-*.ts`. Las 28 constantes de cálculo se versionan en `quote_formula_versions`, no en `app_settings`: leer `docs/formulas-versionadas.md` antes de tocar una fórmula. El modo de cambio / mostrar-Bs con los que arranca una cotización nueva es **por origen** (`app_settings.quote_exchange_mode_{usa,china,office}` + `quote_show_bob_{usa,china,office}`, ver DECISIONES.md 2026-09-09): China sólo ofrece `blue`/`unified`, nunca `official`/`both`. |
| `vehiculos`      | 2026-09-08    | 102     | Inventario USA + importador de lotes Copart/IAAI vía apibara.tech (`lib/vehicle-auction/`). Los duplicados se detectan en dos capas (URL antes de scrapear, VIN después) sobre el índice único `(platform, lot)`; el único camino de alta es `actions/vehicle-crud.ts#createVehicleFromForm`.                                                                                                                                                                                                                                                                                                        |
| `leads`          | 2026-09-08    | 80      | CRM de clientes potenciales. **La escritura no la da el rol**: `can_write_lead()` en SQL y `canWriteLead()` (`queries/lead-scope.ts`) son las dos mitades del mismo permiso —creador, o asesor con acceso vigente—, fijadas por `lead-write-scope.sql-parity.test.ts`.                                                                                                                                                                                                                                                                                                                               |
| `configuracion`  | 2026-09-09    | 60      | Hub `/configuracion` con cinco sub-rutas (cotización, flujos, roles, equipo, contactos), todas bajo `requireRole('admin','owner')`. Absorbió la feature `usuarios`: `/usuarios` redirige 308 a `/configuracion/equipo`. `/configuracion/cotizacion` es donde se editan los tres defaults de modo de cambio/Bs juntos (`QuoteDisplayDefaultsCard`); el ⚙ del wizard sólo edita el del origen abierto.                                                                                                                                                                                                 |
| `share`          | 2026-09-08    | 45      | Compartir cotización/vehículo: texto base, tarjeta exportable, informe de avalúo en PDF y editor Konva con plantillas (`share_templates`). El lienzo es un `<canvas>`, no DOM: zoom y pan van por props del `Stage`, y `renderPng` lo resetea a identidad antes de rasterizar.                                                                                                                                                                                                                                                                                                                       |
| `logistica`      | 2026-09-08    | 39      | Seguimiento de embarque, aduana, gastos y documentos por vehículo. Es la feature que **expone** helpers a `vehiculos` (`lib/stepper-status`, `lib/document-progress`), nunca al revés; sus «pendientes conocidos» están en [PLAN.md](PLAN.md).                                                                                                                                                                                                                                                                                                                                                       |
| `agenda`         | 2026-09-08    | 36      | Calendario Mes/Semana/Día con eventos y tareas mezclados por estilo, no en carriles aparte. Sus formularios usan puentes de `<input type="text">` controlados a propósito: React 19 resetea los campos no controlados de un `<form action>` al terminar la action, haya error o no.                                                                                                                                                                                                                                                                                                                  |
| `dashboard`      | 2026-09-09    | 36      | Inicio por rol. Solo admin y dueño tienen vista propia: `dashboard/page.tsx` redirige a `/leads` a cualquier otra perspectiva (por `getPerspective()`, no por rol real). El asesor arranca en `/leads`, sin "Inicio" en el nav; la vista de asesor (`views/advisor-view.tsx` y sus `AdvisorReminders`/`getAdvisorReminders`) se borró del repo.                                                                                                                                                                                                                                                      |
| `catalogo`       | 2026-09-01    | 23      | Orígenes china/oficina de `/vehiculos` y las vistas de vitrina `web.*` que consume el sitio público. Los labels de enum viven duplicados en TS y en funciones SQL a propósito; `catalog-vehicle-options.sql-parity.test.ts` impide que se separen.                                                                                                                                                                                                                                                                                                                                                   |
| `oportunidades`  | 2026-09-06    | 22      | Embudo kanban sobre `opportunities`. No tiene permisos propios: gatea con `canWriteLead()` de `leads`, y el board resuelve ese permiso por oportunidad para no ofrecer un arrastre que va a fallar.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `live`           | 2026-09-04    | 17      | Infraestructura del «modo presentación» (transversal): ventana de cámara flotante + tarjeta «Ruta de importación», ambas arrastrables y escalables sobre `src/hooks/use-pointer-gesture.ts`. Todo el chrome decorativo es `pointer-events: none`.                                                                                                                                                                                                                                                                                                                                                    |
| `chat`           | 2026-09-09    | 19      | Chat interno (`/chat` + widget flotante) con fichas operables de evento/tarea, referencias a vehículo/lead/cotización, y editar/eliminar mensaje de texto (autor, o admin/owner para eliminar cualquier `kind`). **Una ficha concede acceso**: toda columna de referencia nueva necesita su gate en el `WITH CHECK` de «chat_messages: insertar». **El borrado suave no se propaga por realtime**: quien borra se lo saca de su propia sesión, las demás lo ven al reconectar/recargar. Cubierto por `verify:leaks` y `verify:chat-visibility`.                                                      |
| `auth`           | 2026-09-05    | 12      | Gate de autenticación y roles, base de todo. RBAC fases 0–3 hechas; las 4–7 están diferidas, y por eso ~20 páginas todavía comparan rol de perspectiva en vez de clave de permiso ([PLAN.md](PLAN.md)).                                                                                                                                                                                                                                                                                                                                                                                              |
| `perfil`         | 2026-09-03    | 8       | Perfil propio, redes, etiquetas y «limpiar mis vistos». Estable y sin gaps de código; su README tiene una línea desactualizada ([PLAN.md](PLAN.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `buscador`       | 2026-09-08    | 7       | Buscador global del header (Cmd/Ctrl+K). El recorte por rol vive en SQL (`search_global`), no en el cliente: un resultado fuera de alcance **no se tacha ni se pinta gris**, directamente no llega.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `notificaciones` | 2026-08-31    | 7       | Campanita + listado + realtime + push. La feature más quieta del repo; sin gaps documentados en su README.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `contactos`      | 2026-09-04    | 6       | Directorio de empresas y personas de logística (navieras, despachantes, talleres…), administrado en `/configuracion/contactos`. La integración con `logistica`/`vehiculos` ya existía: lo que aportó la feature es la pantalla de administración.                                                                                                                                                                                                                                                                                                                                                    |
| `actividad`      | 2026-09-07    | 4       | Bitácora de auditoría (`/actividad`, owner/admin) sobre `audit_logs`. Solo lectura: nada escribe desde acá.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Una nota que no entra en una celda: el mapeo carrocería/combustible → tipo
fiscal y tarifa de transporte que alimenta al cotizador China se edita desde
`/configuracion` y **vive en las filas de la base, no en código** — el porqué,
en
[DECISIONES.md](DECISIONES.md#2026-08-31--mapeo-carroceríacombustible--tipo-fiscal-y-transporte-por-qué-vive-en-las-filas-y-por-qué-el-combustible-manda).

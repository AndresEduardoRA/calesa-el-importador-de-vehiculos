# Papelera de vehículos con retención de 30 días

Diseño de **una** papelera para los tres orígenes (USA `vehicles`, China
`catalog_vehicles`, Oficina `office_vehicles`): mandar a la papelera esconde el
vehículo y todo lo que la política dice que viaja con él, restaurar lo devuelve
exactamente como estaba, y a los 30 días un job lo purga de verdad, storage
incluido.

Esto es **diseño, no implementación**. No hay migración, ni componentes, ni
actions: el SQL y los tipos que aparecen acá son ilustrativos y viven sólo en
este documento. Todo lo que dice «hoy» fue leído contra el catálogo de la base
local (`supabase_db_ip`, 2026-09-18), contra `src/` y contra el repo del sitio
(`../elimportador-web`), no contra la memoria.

**La política ya está decidida y este documento no la discute**: a la papelera
van el vehículo, sus imágenes, archivos, seguimientos, reservas, pagos y sus
cotizaciones. Los leads/clientes nunca se borran ni se tocan: se desvinculan.
Restaurar devuelve todo. A los 30 días se purga. Aplica a los tres orígenes.

**Reuso, no mecanismo paralelo.** USA ya tiene la mitad de esto: `deleted_at`/
`deleted_by`, una RPC `SECURITY DEFINER` (`delete_vehicle`) como única puerta,
y —esto es lo que define "el mecanismo de USA"— una política de `SELECT` que
esconde la fila (`"vehicles: leer todos autenticado"` = `deleted_at IS NULL`,
`20260907123007_remote_schema.sql:15715`) más un filtro explícito donde la RLS
no llega (`web.vehiculos_usa`, `search_vehicles_global`, `portal_snapshot`). La
papelera extiende **ese** mecanismo a China, Oficina y cotizaciones, y le agrega
lo único que USA no tiene: la identidad del lote (§3) y la purga (§6).

---

## 0. El modelo en una página

Cuatro palabras que el resto del documento usa con significado preciso:

- **Raíz**: fila que se **marca** al entrar a la papelera (`deleted_at`,
  `deleted_by`, `trash_batch_id`). Son cuatro tablas: `vehicles`,
  `catalog_vehicles`, `office_vehicles` y `quotes`.
- **Hijo**: fila que **no se escribe**; está en la papelera porque su padre lo
  está, y la esconde una política `RESTRICTIVE` que mira al padre (§2.2).
- **Vínculo**: referencia entre un vehículo y algo del lado del lead. Se
  **corta** al entrar a la papelera, se **anota** en el lote y se intenta
  **rehacer** al restaurar (§2.4, §8.3).
- **Lote** (`trash_batches`): una operación de "mandar a la papelera", sea de un
  vehículo o de doscientos. Es la unidad de restaurar y de purgar (§3).

```
            mandar a la papelera                 restaurar
 vivo  ───────────────────────────►  en la papelera  ───────────►  vivo
                 (RPC, un lote)          │    (RPC, el mismo lote)
                                         │ purge_after (30 días)
                                         ▼
                                      purgado ──► cola de storage ──► objetos borrados
                                   (DELETE por lote)      (refcount, edge function)
```

### 0.1 Hechos del catálogo que deciden el diseño

| Hecho verificado                                                                                                                                                                                                                                  | Consecuencia                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Las vistas de `web` (`vehiculos_usa`/`_china`/`_oficina`/`vehiculos`) son de `postgres`, **sin `security_invoker`**, con `GRANT SELECT` a `anon`                                                                                                  | La RLS **no** se les aplica. Si la vista no filtra, nada filtra (§1.1)                                                                               |
| `catalog_vehicles` y `office_vehicles` tienen, además de `"…: leer autenticado"` (`USING (true)`), una política **`FOR ALL`** `"…: admin/owner gestionar"` (`remote_schema.sql:14619`, `:15077`). Sus hijas, igual (`:14597`, `:14608`, `:15066`) | Las políticas permisivas se combinan con `OR`: tocar sólo la de lectura **no esconde nada a un admin**. Hace falta una política `RESTRICTIVE` (§2.2) |
| Ninguna tabla con `deleted_at` en su `SELECT` se puede borrar suave desde `authenticated`: la fila nueva queda fuera de su propia policy → `42501` (`docs/PLAN.md`, 2026-08-28)                                                                   | Mandar a la papelera y restaurar son RPC `SECURITY DEFINER`, nunca un `.update()` desde TS. Es a favor: la RPC es la única puerta (§5)               |
| Los hijos de un USA borrado **hoy quedan visibles**: ningún lector hace `vehicles!inner` ni filtra por el padre                                                                                                                                   | Pagos, gastos y ventas de vehículos borrados **ya** cuentan en `/finanzas` (§1.5). La papelera tiene que arreglarlo, no copiarlo                     |
| `web.solicitar_asesor` (`SECURITY DEFINER`, `anon`) resuelve el vehículo por id contra las **tablas base**, sin `deleted_at`, en los **tres** orígenes (USA incluido)                                                                             | Una página cacheada de un vehículo borrado sigue generando contactos etiquetados con él (§1.1)                                                       |
| Los dos gates de borrado existen por un error de Postgres (`SET NULL` → CHECK `quotes_final_requires_vehicle` → `23514`), no por una regla de negocio. USA no tiene gate por cotización final                                                     | §7 se decide sobre el negocio, no sobre el CHECK                                                                                                     |
| `quote_invoices.quote_id` y `chat_messages.{vehicle_id,quote_id}` son `RESTRICT`; `chat_messages_payload_chk` exige la referencia no nula para `kind = 'vehicle'/'quote'`                                                                         | Sin decisión explícita, la purga revienta (§6.4, §7)                                                                                                 |
| `quotes` tiene `trg_quotes_enforce_final` (BEFORE UPDATE, gate de rol con `get_my_role()`), `trg_quote_revisions` (AFTER UPDATE, historial) y `trg_quotes_upd` (`updated_at`)                                                                     | Marcar una cotización es un `UPDATE` y los tres reaccionan (§5)                                                                                      |
| `idx_vehicles_platform_lot_active` es único **parcial** (`WHERE deleted_at IS NULL`); `public_slug` es único **global** en las tres tablas                                                                                                        | Un lote reusado choca al restaurar (§8.1); un slug nunca choca, y un vehículo restaurado vuelve a su misma URL                                       |
| Hay **8** buckets, no 5 como dice CLAUDE.md (`catalog-files`, `web-articles`, `web-testimonials` además de los cinco). Borrar de `storage.objects` por SQL no borra el archivo                                                                    | La purga de storage no puede vivir en SQL (§6.1)                                                                                                     |
| En la base local hay 4 vehículos USA con `deleted_at` y ningún lote que los contenga                                                                                                                                                              | Existe un **legado** que la purga no puede agarrar por edad (§11, etapa 6)                                                                           |

---

## 1. Inventario de lecturas

Esta es la sección que importa. Para cada punto que lee `catalog_vehicles`,
`office_vehicles` o `quotes` (y, porque la papelera ahora los hace viajar, los
hijos de USA): si hoy filtra, si va a tener que filtrar, y qué pasa si se
olvida.

Regla de lectura de las tablas: **"hoy no filtra" en China, Oficina y
cotizaciones es obvio** — la columna no existe. Lo que la tabla dice es si,
una vez que exista, el filtro llega solo (RLS) o hay que escribirlo.

### 1.1 El sitio público (schema `web`, rol `anon`) — donde vive el peor caso

El sitio (`../elimportador-web`) lee **sólo** `web.vehiculos` (7 lugares en
`src/infra/repositorios/vehiculos.ts`) y llama tres RPC (`solicitar_asesor`,
`portal_*`, `registrar_evento`). Cachea con `cacheTag('catalogo')` +
`cacheLife('hours')`, y la base le avisa con `notify_web_content_revalidate()`
(trigger por sentencia en las tres tablas de vehículos,
`20260917110000_web_revalidate_vehiculos.sql`).

| Objeto                                                                                                                  | Tipo                                    | ¿Filtra hoy?                                                            | ¿Tiene que filtrar?                                                                                               | Si se olvida                                                                 |
| ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `web.vehiculos_usa`                                                                                                     | vista, dueño `postgres`, RLS no aplica  | **Sí**: `v.deleted_at IS NULL`                                          | Sí, igual que hoy                                                                                                 | —                                                                            |
| `web.vehiculos_china`                                                                                                   | ídem                                    | No                                                                      | **Sí**: `AND c.deleted_at IS NULL`                                                                                | **El peor caso** (abajo)                                                     |
| `web.vehiculos_oficina`                                                                                                 | ídem                                    | No                                                                      | **Sí**: `AND o.deleted_at IS NULL`                                                                                | **El peor caso**                                                             |
| `web.vehiculos`                                                                                                         | `UNION ALL` de las tres hojas           | Hereda                                                                  | No lleva filtro propio: lee **sólo** vistas hoja (ya lo fija `web-price-leak.sql-parity.test.ts`)                 | Si alguien le agrega una rama contra una tabla base, la Red 1 lo agarra      |
| `web.solicitar_asesor`                                                                                                  | función `SECURITY DEFINER`, `anon`      | **No, en ningún origen** (tampoco USA)                                  | **Sí**, y no con un `deleted_at` más: resolviendo el vehículo contra `web.vehiculos` (misma regla de visibilidad) | Contacto etiquetado con un vehículo que el asesor no puede encontrar (abajo) |
| `web.portal_snapshot`                                                                                                   | `SECURITY DEFINER` (portal del cliente) | Sí: `v.deleted_at IS NULL` en el vehículo; los hijos cuelgan de ese `v` | Sí, igual                                                                                                         | —                                                                            |
| `web.portal_document_path`                                                                                              | `SECURITY DEFINER`                      | Sí                                                                      | Sí, igual                                                                                                         | —                                                                            |
| `web.registrar_evento`, `portal_login`, `portal_change_password`, `web.ajustes`/`asesores`/`faqs`/`guias`/`testimonios` | —                                       | No leen vehículos ni cotizaciones                                       | No                                                                                                                | —                                                                            |

**El peor caso, con todas las letras.** Un admin manda a la papelera un
vehículo de China que estaba publicado (`is_public`, `is_active`, categoría
activa, `show_china` prendido). La RPC marca `deleted_at`; el `UPDATE` dispara
`trg_catalog_vehicles_revalidate`; el sitio invalida `catalogo`, **vuelve a
consultar `web.vehiculos` y la vista le devuelve la misma fila**, porque su
`WHERE` no mira `deleted_at`. La revalidación, que existe para sacar cosas de
la vidriera, en este caso **re-publica** el vehículo con caché fresco. Queda en
`elimportadordevehiculos.com` —listado, ficha, comparador, sitemap— mientras
en el CRM ya no existe para nadie: la RLS lo esconde hasta al admin que lo
borró. Un visitante aprieta «Contactar asesor»: `web.solicitar_asesor` lo
encuentra en la tabla base, inserta un `web_contact_requests` con
`catalog_vehicle_id` apuntando a la fila escondida y le manda al asesor la
notificación «Sobre: _BYD Song Plus_…». El asesor busca el vehículo y no
existe. Así durante 30 días, hasta que la purga borra la fila; ahí desaparece
de la web y el contacto queda con `SET NULL`. Oficina igual (con
`status = 'available'`). Nadie lo ve desde adentro: **la única forma de
enterarse es que un cliente pregunte por un auto que ya no tenemos.**

Dos precisiones que cierran salidas falsas:

- **Apagar `is_public` al mandar a la papelera no es el arreglo.** Restaurar
  tiene que devolver `is_public` como estaba (y entonces habría que guardarlo en
  otro lado), y convierte "está en la papelera" en una convención de dos
  columnas que cualquier `UPDATE` de vitrina rompe. El filtro es `deleted_at`,
  en la vista.
- **El filtro no puede vivir en TypeScript**: el sitio es otro repo, lee como
  `anon`, a través de vistas `SECURITY DEFINER`. Ningún archivo de `src/`
  participa de esa lectura.

`web.solicitar_asesor` tiene además un problema propio que **ya existe hoy
para USA**: ni siquiera filtra `vehicles.deleted_at`. Resolverlo contra
`web.vehiculos` (que ya filtra `is_public`, fase de vitrina, `show_*`, y
filtrará `deleted_at`) hace que el contacto sólo se etiquete con un vehículo
que el visitante **podía** estar viendo. Un id que no está en la vista se trata
igual que `p_vehiculo_id = NULL`: contacto genérico, sin etiqueta.

### 1.2 Funciones `SECURITY DEFINER` y RPC (la RLS no llega)

Son el segundo agujero: corren como `postgres`, así que la política
`RESTRICTIVE` de §2.2 no las toca. Listado completo de las funciones de
`public`/`web` cuyo cuerpo lee `quotes`, `catalog_vehicles`, `office_vehicles`
o sus hijas (consulta a `pg_proc`, 209 funciones revisadas):

| Función                                                               | Sec.    | Lee                             | ¿Filtra hoy?  | ¿Tiene que filtrar?                                                                                                | Si se olvida                                                                                                                                                                                    |
| --------------------------------------------------------------------- | ------- | ------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web.solicitar_asesor`                                                | DEFINER | las 3 tablas por id             | No            | Sí (§1.1)                                                                                                          | El peor caso, segunda mitad                                                                                                                                                                     |
| `convert_quote_to_sale`                                               | DEFINER | `quotes`, `office_vehicles`     | No            | **Sí**, en la cotización y en la unidad                                                                            | Convertir en venta una cotización en la papelera; marcar `sold` una unidad en la papelera; y una final en la papelera **bloquea** convertir a su hermana viva ("ya tiene una venta registrada") |
| `can_see_quote_directly`                                              | DEFINER | `quotes`                        | No            | Sí                                                                                                                 | Es el chequeo de la policy de INSERT de `chat_messages`: se puede mandar al chat una cotización de la papelera                                                                                  |
| `get_vehicle_margin`                                                  | DEFINER | `quotes`, `sales`, gastos       | Sólo hijos    | Sí                                                                                                                 | `/finanzas` y el dashboard del dueño calculan margen contra una cotización de la papelera                                                                                                       |
| `get_vehicle_estimate`                                                | DEFINER | `quotes`                        | No            | Sí                                                                                                                 | Hoy lo protege la forma de la página (lee el vehículo primero); el día que otro lo llame, no                                                                                                    |
| `notify_expense_over_budget` (trigger)                                | DEFINER | `quotes`                        | Sólo vehículo | Sí, en la cotización                                                                                               | Alerta de sobrepresupuesto medida contra una cotización de la papelera                                                                                                                          |
| `report_quote`, `set_quote_status`, `toggle_quote_favorite`           | DEFINER | `quotes` por id                 | No            | Sí (rechazar el id)                                                                                                | Reportar, invalidar o marcar favorita una cotización de la papelera con un id viejo                                                                                                             |
| `delete_quote`                                                        | DEFINER | `quotes` por id                 | No            | **Sí, rechazar**                                                                                                   | Un borrado duro individual se "come" una fila que pertenece a un lote: restaurar el lote devolvería menos de lo que se llevó                                                                    |
| `get_analytics`                                                       | DEFINER | `quotes`, pagos                 | No            | Sí                                                                                                                 | Sin llamador en `src/` hoy (sólo un comentario en `finanzas/page.tsx:33`); cuenta cotizaciones y pagos de la papelera el día que se use                                                         |
| `tg_quote_favorites_count`, `tg_quote_reports_apply`                  | DEFINER | escriben contadores de `quotes` | —             | No: sólo tocan contadores, que `enforce_final_quote_edit` ya ignora                                                | —                                                                                                                                                                                               |
| `log_quote_changes`, `log_quote_revision`, `enforce_final_quote_edit` | DEFINER | triggers de `quotes`            | —             | Ver §5                                                                                                             | Revisión fantasma y aborto del gate de rol                                                                                                                                                      |
| `notify_web_content_revalidate`                                       | DEFINER | trigger por sentencia           | —             | No: es lo que vacía el caché del sitio al mandar a la papelera. Tiene que seguir disparándose                      | —                                                                                                                                                                                               |
| `search_catalog_vehicles`, `search_office_vehicles`                   | INVOKER | tablas + portada                | No            | La RLS lo cubre; igual se agrega `deleted_at is null` explícito, como `search_vehicles_global` (índices parciales) | Aparece en el buscador global                                                                                                                                                                   |
| `catalog_vehicles_set_public_slug`, `office_vehicles_set_public_slug` | INVOKER | trigger                         | —             | No                                                                                                                 | —                                                                                                                                                                                               |

**Desde P4 (2026-10-31, `20261031120000`)** hay una lectora más, a propósito:
`vehicle_trash_lookup(p_source_key, p_platform, p_lot)` (DEFINER, sólo lectura) le
responde al cotizador USA si el lote o la URL pegada es un vehículo en la papelera. Busca
**sólo** entre las filas de la papelera, por dos índices parciales propios
(`idx_vehicles_trashed_source_key`, `idx_vehicles_trashed_lot`). A quien puede restaurarlo
(la misma puerta que `trash_restore`) le da el lote y la ficha mínima; a cualquier otro,
sólo que existe. Clasificada `ve-la-papelera` en `test/sql-parity/trash-readers.ts`.

Y las de USA que **heredan** trabajo porque la papelera ahora hace viajar a
los hijos (funciones `SECURITY DEFINER` que leen `vehicles` o sus hijas sin
mencionar `deleted_at`):

| Función                                                                                                                       | Qué hay que hacer                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_reservation`, `confirm_reservation`, `release_reservation`, `link_vehicle_to_lead`, `unlink_vehicle_from_lead`        | **Rechazar** un vehículo en la papelera. Hoy aceptan un id borrado: se le puede crear una reserva a un vehículo invisible                                                             |
| `notify_customs_tax_due`, `notify_shipment_eta_due` (cron)                                                                    | Excluir vehículos en la papelera del conteo y del texto de la notificación                                                                                                            |
| `notify_reservation_win`, `notify_vehicle_state_change`, `notify_auction_ended`                                               | Salir temprano si el vehículo está en la papelera                                                                                                                                     |
| `vehicle_reservation_summary`                                                                                                 | Filtrar (sin llamador en `src/` hoy)                                                                                                                                                  |
| `can_access_vehicle_logistics`                                                                                                | **No se toca**: es un helper de RLS de acceso; el filtro de papelera va en una política aparte (§2.2), no mezclado con acceso                                                         |
| `delete_vehicle_state`, `rename_document_type`, `log_payment_changes`, `log_vehicle_changes`, `notify_web_content_revalidate` | No filtran y está bien: una fase usada por un vehículo en la papelera **tiene** que seguir bloqueando su borrado (el FK lo exige igual). `log_vehicle_changes` sí cambia, pero por §5 |

### 1.3 Vistas de `public`

| Vista                                                                                                 | Sec.               | ¿Filtra hoy?                                             | Con la papelera                                                                                                                 |
| ----------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `quote_picker_vehicles`                                                                               | `security_invoker` | No; expone `deleted_at` y `search_quote_vehicles` filtra | Su `last_quoted_at = max(quotes.created_at)` corre como invoker: la política de `quotes` ya saca las de la papelera. Sin cambio |
| `logistics_vehicles`, `logistics_vehicles_scoped`                                                     | `security_invoker` | Exponen `deleted_at`; los lectores filtran               | Sin cambio                                                                                                                      |
| `logistics_state_spans` → `logistics_state_durations`                                                 | —                  | Sí: `v.deleted_at IS NULL`                               | Sin cambio                                                                                                                      |
| `chat_conversation_summaries`, `events_agenda`, `leads_safe`, `web_funnel_diario`, `web_queue_status` | —                  | No leen vehículos ni cotizaciones                        | —                                                                                                                               |

### 1.4 TypeScript

**Cero sitios usan el cliente de servicio.** La service key aparece sólo en
`api/push/webhook/route.ts` (`createAdminClient()`, `push_subscriptions`),
`scripts/seed-storage-fixtures.ts` (retirado el 2026-10-07) y `supabase/functions/avatar-gc`. Todos los
lectores de estas tablas usan `@/lib/supabase/server` o `@/lib/supabase/client`,
así que **la política `RESTRICTIVE` los cubre sin tocar una línea**. Lo que
sigue es el inventario completo para que eso sea verificable, y después la
lista corta de lo que la RLS **no** resuelve sola.

**`quotes`** (30 lecturas directas + 1 embed; rutas bajo `src/features/`):

| Sitio                                                                                                         | Forma                     | Si una cotización de la papelera se colara                                                                                                     |
| ------------------------------------------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `cotizaciones/queries/quotes-list.ts:69`, `:350`                                                              | listado paginado + página | Listada y contada en `/cotizaciones`                                                                                                           |
| `cotizaciones/queries/quote-detail.client.ts:37`                                                              | por id                    | Se abre desde deep links (actividad, moderación, chat, ficha Oficina)                                                                          |
| `cotizaciones/queries/quote-for-edit.ts:19`                                                                   | por id                    | Se abre el editor                                                                                                                              |
| `cotizaciones/queries/quote-for-share.ts:38` (`/compartir/[quoteId]`, **no** es pública)                      | por id                    | Se regenera la imagen                                                                                                                          |
| `cotizaciones/queries/quote-search.client.ts:31`                                                              | lista ≤ 200               | Se puede elegir en el selector del chat                                                                                                        |
| `cotizaciones/queries/quote-reports.client.ts:24` (embed), `:48`                                              | embed + ids por vehículo  | La tab de moderación lista reportes con `quote: null`                                                                                          |
| `cotizaciones/queries/vehicle-quote-history.client.ts:71`                                                     | paginado por vehículo     | Historial del drawer                                                                                                                           |
| `cotizaciones/queries/sold-vehicles.ts:58` (`getSoldVehicleInfo`)                                             | existencia                | Badge «vendido» apuntando a una cotización invisible                                                                                           |
| `cotizaciones/queries/sold-vehicles.ts:109`, `:157`; `china/queries/catalog-vehicle-quote-flags.client.ts:19` | existencia (gates)        | Ver abajo: **se reemplazan**                                                                                                                   |
| `cotizaciones/actions.ts:180` (`getDeliveredQuoteForVehicleLink`)                                             | existencia                | Aviso falso de «ya hay una cotización entregada»                                                                                               |
| `cotizaciones/invoice-actions.ts:54`                                                                          | por id                    | Comprobante emitido sobre una cotización de la papelera. **Es la única guarda**: la policy de INSERT de `quote_invoices` no mira la cotización |
| `cotizaciones/lib/card-templates/preview-quote.ts:25`                                                         | última por origen         | Muestra de vista previa del editor de plantillas                                                                                               |
| `cotizaciones/{usa/actions/quotes.ts:65,:150, china/actions.ts:60,:136, office/actions.ts:59,:134}`           | insert/update + `.select` | Update sobre una de la papelera: 0 filas → mensaje engañoso «No tenés permiso»                                                                 |
| `vehiculos/queries/vehicle-quotes.client.ts` (`fetchQuotesByLink`)                                            | paginado por vehículo     | Tab «Cotizaciones» de USA, China y Oficina (antes China/Oficina tenían `catalogo/queries/catalog-link-quotes.client.ts`, ya borrado)           |
| `chat/lib/hydrate-messages.ts:115`                                                                            | por ids (una página)      | Ficha de chat; con RLS queda inerte (el código ya lo maneja)                                                                                   |
| `finanzas/queries/budget-variance.ts:91`                                                                      | agregado acotado a ids    | El presupuesto sale de una cotización de la papelera                                                                                           |
| `leads/queries/lead-quote-history.ts:40`, `lead-quote-history.client.ts:31`                                   | paginado por lead         | Historial del cliente                                                                                                                          |
| `leads/queries/leads-list.ts:260`                                                                             | última por lead, acotado  | Monto en la tarjeta del lead                                                                                                                   |
| `vehiculos/queries/vehicle-detail.ts:154`, `vehicle-quotes.client.ts:38`, `vehicles-list.ts:225`              | por vehículo              | Detalle/drawer/tarjeta del vehículo                                                                                                            |

Hijas de `quotes` (`quote_revisions`, `quote_attachments`, `quote_comments`,
`quote_invoices`, `quote_favorites`, `quote_reports`): **todas** se leen con un
`quote_id` ya en la mano (`cotizaciones/queries/quote-*.client.ts`), salvo los
favoritos propios (`quotes-list.ts:151`), que pasan por `.in('id', …)` sobre
`quotes` y ahí la RLS los descarta. No hay realtime sobre `quotes` (sólo sobre
`quote_comments`, filtrado por `quote_id`).

**`catalog_vehicles`, `office_vehicles` y sus hijas** (rutas bajo `src/features/`):

| Sitio                                                                                                                                                                          | Forma                             | Si un vehículo de la papelera se colara                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------ |
| `catalogo/queries/office-vehicles.ts:102`; `cotizaciones/china/queries/catalog-vehicles.client.ts:74`                                                                          | listados paginados                | Aparece en `/vehiculos?origen=…` y en el selector del cotizador    |
| `catalogo/queries/office-vehicles.client.ts:80`, `:162`                                                                                                                        | selectores del cotizador Oficina  | Se puede cotizar                                                   |
| `catalogo/queries/office-vehicles.ts:147`, `:173`; `catalogo/queries/catalog-vehicles.ts:26`                                                                                   | por id                            | Se abre la ficha / el editor por deep link                         |
| `catalogo/queries/office-vehicles.client.ts:119`, `:201`; `cotizaciones/china/queries/catalog-vehicles.client.ts:148`                                                          | por id, cotización enlazada       | El cotizador abre un vehículo de la papelera                       |
| `catalogo/queries/office-vehicle-edit.client.ts:24`                                                                                                                            | por id                            | Se abre el editor                                                  |
| `catalogo/queries/catalog-filter-options.ts:21`                                                                                                                                | marcas (≤ 2000)                   | Una marca que sólo tiene autos en la papelera sigue en el filtro   |
| `cotizaciones/queries/quote-select.ts:62`, `:72`, `:78`                                                                                                                        | embeds a-uno desde `quotes`       | Ver abajo: acá el riesgo es el **inverso**                         |
| `catalogo/queries/office-vehicle-images.client.ts:11`; `cotizaciones/china/queries/catalog-vehicle-images.client.ts:11`; `catalogo/queries/catalog-vehicle-files.client.ts:52` | hijas por id del padre            | Sólo se llega desde la ficha de un padre vivo                      |
| `catalogo/actions/office-actions.ts:205`; `cotizaciones/catalog-actions.ts:45`                                                                                                 | **refcount** de storage por `url` | Ver §4: acá **tiene** que ver las filas de la papelera             |
| `catalogo/actions/office-actions.ts:363`, `:367`; `cotizaciones/catalog-actions.ts:277`, `:285`, `:290`                                                                        | borrado duro + lectura previa     | **Desaparecen**: el borrado pasa a ser la RPC de papelera          |
| `catalogo/actions/office-actions.ts:267`, `:311`, `:404-426`; `cotizaciones/catalog-actions.ts:234`, `:374-396`; `catalogo/actions/publish-actions.ts:90`, `:137`              | updates por id                    | Con la RLS, 0 filas sobre una de la papelera (ver abajo)           |
| `cotizaciones/public-price-actions.ts:290-332`, `:372-387`                                                                                                                     | recálculo de precio público       | Ver abajo                                                          |
| `buscador/queries/global-search.ts:102`, `:107`                                                                                                                                | RPC invoker                       | Aparece en el buscador (la RLS lo cubre; §1.2 agrega el explícito) |

**Lo que la RLS no resuelve sola** (esto sí es trabajo de TS):

1. **Los gates** (`office-delete-gate.ts`, `china-catalog-delete-gate.ts` y
   sus lectores) se reemplazan por `trash_preview()` en SQL (§7). Leídos con la
   RLS nueva, **no verían** una final ya en la papelera — la pregunta que
   contestaban deja de tener sentido, no hay que adaptarlos.
2. **`public-price-actions.ts:319`/`:332`** recalcula **todas** las filas de
   China, activas o no, sin filtro (a diferencia de USA, `:211`, que filtra
   `deleted_at`). Con la RLS el admin ya no las ve, pero se agrega el filtro
   explícito igual —mismo criterio que USA— y **restaurar dispara el recálculo**
   de los restaurados: el sello (`public_price_version_id` + tipos de cambio)
   quedó viejo durante la papelera, y la vista esconde el precio hasta
   recalcular. Es una falla segura (sin precio, nunca precio viejo), pero es una
   falla.
3. **Updates sin comprobación de fila** (`office-actions.ts:267`) devuelven
   `ok` sobre una fila escondida. Sólo se alcanza con un editor abierto antes de
   que otro mandara el vehículo a la papelera; se agrega `.select()` + chequeo,
   el patrón que ya usa `:311`. **Corrección (etapa 4):** la tabla de arriba
   da «0 filas» también para `:404-426` y `catalog-actions.ts:374-396`, y no es
   así: son `syncOfficeImages`/`syncCatalogImages`, que escriben las tablas de
   imágenes, sin RESTRICTIVE a propósito (§4). Funcionaban sobre un padre
   escondido; ahora preguntan por el padre antes de tocar nada.
4. **Los embeds de `quote-select.ts`** van en sentido contrario: una cotización
   **viva** con dos anclas (China con unidad de Oficina) cuyo vehículo de
   catálogo está en la papelera trae `catalog: null`. Hace falta un placeholder
   («vehículo en la papelera» para admin/owner, «vehículo no disponible» para el
   resto), no un filtro.
5. **`web-visibility.ts`** (espejo TS del `WHERE` de las vistas) suma el
   bloqueo «en la papelera» y su test. Inalcanzable desde la UI hoy, pero el
   espejo que no espeja es peor que ninguno.
6. Los tres `update` de cotización (`usa/.../quotes.ts:150`,
   `china/actions.ts:136`, `office/actions.ts:134`) cambian el mensaje de 0
   filas: «no existe o está en la papelera», no «no tenés permiso».

### 1.5 Hijos de USA que **hoy** se filtran por no mirar al padre

No es de la papelera, es de hoy — pero la papelera lo vuelve masivo (un
borrado por lotes de doscientos vehículos con gastos). Todos usan el cliente
de sesión, y todos quedan cubiertos por las políticas de §2.2 salvo dos, a
propósito: la venta (§2.3) y las notificaciones (§13):

| Lector                                                                                                     | Lee                                     | Fuga actual                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `finanzas/queries/month-payments.ts:84`                                                                    | `vehicle_payments`                      | Pagos de vehículos borrados en los buckets del mes y en el total, como «Vehículo sin nombre»                                                          |
| `finanzas/queries/receivables.ts:108`, `:148`                                                              | `sales`, `vehicle_payments`             | La venta se queda (es del lead, §2.3); sus pagos salen con §2.2, así que la cobranza pendiente sube. Por eso borrar un vendido pide confirmación (§7) |
| `finanzas/queries/expense-breakdown.ts:84`                                                                 | `vehicle_expenses`                      | Gastos de vehículos borrados en el desglose por categoría                                                                                             |
| `dashboard/queries/owner-committed.ts:103`                                                                 | `vehicle_expenses`                      | «Plata comprometida» los suma                                                                                                                         |
| `logistica/queries/shipments.ts:77`                                                                        | `shipment_vehicles` (conteo)            | Columna «Vehículos» de embarques                                                                                                                      |
| `logistics_customs_tax_status()` (INVOKER) → badge de vencidos, flag de la bandeja, `getUpcomingDeadlines` | `customs_declaration_vehicles` + gastos | Un vehículo borrado sin «Tributos» deja la DUI «parcial»: sus hermanos **vivos** aparecen «Vencido en aduana»                                         |
| `logistica/queries/logistics-files.ts:248`, `:352`                                                         | `vehicle_documents`                     | Archivos de vehículos borrados en `/logistica/archivos/tipo/[id]`; URL firmada por id                                                                 |
| `logistica/queries/logistics-metrics.ts:724`                                                               | `vehicle_state_history`                 | Throughput mensual cuenta transiciones de borrados                                                                                                    |
| `leads/queries/lead-detail.ts:197`                                                                         | `vehicle_interests`                     | Placeholder «Vehículo eliminado» en la ficha del lead                                                                                                 |
| `oportunidades/queries/pipeline-board.ts:93`                                                               | `opportunities` + embed                 | Tarjeta sin vehículo (se resuelve cortando el vínculo, §2.4)                                                                                          |
| `notificaciones` (`ref_table/ref_id`)                                                                      | polimórfica                             | La campanita enlaza a `/vehiculos/usa/{id}` → 404. Se acepta (§13)                                                                                    |

### 1.6 La red: cómo se garantiza que no se escape ninguna

Tres redes, cada una contra un agujero distinto. Las tres corren en
`pnpm test` sin docker, sobre el snapshot de `sql-parity`, y ninguna se puede
skipear: el snapshot guarda el sha de las migraciones y
`snapshot-freshness.test.ts` falla en rojo si alguien cambia el schema sin
regenerarlo.

**Red 1 — El sitio: una sonda de comportamiento, no de texto.** Para la web no
alcanza con verificar que el filtro "está escrito": `view_column_usage` dice
que la vista **lee** `deleted_at`, no que **filtra** por ella (un `CASE` que la
mencione pasa), y buscar `deleted_at IS NULL` en `pg_get_viewdef()` es la
lección del squash del 2026-09-07 con otra ropa. Lo que importa es el
resultado, así que se mide el resultado: `pnpm gen:sql-snapshot` —que ya corre
contra una base viva— ejecuta, dentro de un `BEGIN … ROLLBACK`, una sonda:

```sql
-- Ilustrativo. Corre en build-snapshot.ts, dentro de una transacción que se revierte.
update web_settings set show_usa = true, show_china = true, show_office = true where id = 1;
-- un vehículo por origen con TODO lo que habilita la vitrina prendido:
-- is_public, is_active, public_highlight, categoría activa, status 'available',
-- fase con is_public_listing ∧ is_active, precio sellado vigente.
insert into catalog_vehicles (...) values (...) returning id into v_china;
-- …ídem vehicles y office_vehicles…

-- control positivo: ANTES de la papelera, cada vista de web que exponga `id`
-- y lea (view_table_usage, transitivo) una tabla raíz tiene que mostrarlo.
-- después: mandarlos a la papelera. En la etapa 3a (todavía sin RPC) con un
-- UPDATE directo de deleted_at + trash_batch_id; desde la etapa 5, con la RPC
-- real y el jwt de un admin del seed, para ejercitar también la RPC.
select public.trash_vehicles('[{"origin":"china","id":"…"}, …]', 'sonda', true, …);
-- y volver a mirar las MISMAS vistas, más solicitar_asesor con esos ids.
```

El snapshot guarda, por vista de `web` (enumeradas de `pg_class`, **no** del
manifiesto: una vista nueva entra sola) y por origen, `{ before, after }`, y
para `solicitar_asesor` si el mensaje o el `web_contact_requests` insertado
llevan el vehículo. El test exige `after === false` en todas, `before === true`
en toda vista que lea una raíz (si la sonda no logra hacer visible un vehículo
en una vista nueva, falla pidiendo ajustar el fixture — un control positivo en
falso deja pasar cualquier cosa), y etiqueta nula en `solicitar_asesor`. No
importa cómo esté escrito el filtro —`WHERE`, `JOIN` a otra vista, `NOT EXISTS`—
sólo que funcione.

**Red 2 — Funciones `SECURITY DEFINER`: clasificación obligatoria.** Una sonda
no puede ejercitar cada RPC con sus parámetros, así que acá la red fuerza una
decisión humana. El snapshot suma `trashReaders`: toda función de `public` y
`web` cuyo `prosrc` matchea `\m(vehicles|catalog_vehicles|office_vehicles|quotes|vehicle_payments|…)\M`
(regex con bordes de palabra, no `position()`: `vehicles` es subcadena de
`catalog_vehicles` y de `logistics_vehicles`), con su
`prosecdef`. Un manifiesto en TS clasifica cada `DEFINER`:

```ts
// test/sql-parity/trash-readers.ts — ilustrativo
export const TRASH_READERS: Record<string, TrashReaderClass> = {
  convert_quote_to_sale: { kind: 'filtra' },
  can_see_quote_directly: { kind: 'filtra' },
  trash_vehicles: { kind: 've-la-papelera', why: 'es la papelera' },
  _trash_purge_one: { kind: 've-la-papelera', why: 'la purga' },
  storage_object_refcount: {
    kind: 've-la-papelera',
    why: 'el refcount cuenta filas de la papelera (§4)',
  },
  delete_vehicle_state: {
    kind: 've-la-papelera',
    why: 'una fase en uso por un vehículo de la papelera no se borra',
  },
  notify_web_content_revalidate: {
    kind: 'no-lee-filas',
    why: 'trigger por sentencia',
  },
  // …
}
```

El test falla si una función `DEFINER` del snapshot no está clasificada, si una
clasificada ya no existe, y si una `'filtra'` no menciona `deleted_at` en su
cuerpo. Lo último es un cable trampa, no una prueba de corrección — lo que la
red garantiza es que **nadie agrega una RPC `DEFINER` que lea cotizaciones sin
que el test lo obligue a pensar en la papelera**. Es el mismo patrón que las
sondas de «esta regla está escrita en un solo lugar».

**Red 3 — Las políticas, fijadas por nombre.** Al `MANIFEST_POLICIES` entran
(§2.2): la `RESTRICTIVE` de cada raíz, con `using === '(deleted_at IS NULL)'`
y `permissive === 'RESTRICTIVE'`; la `RESTRICTIVE` de padre de cada hijo con
lector propio; y —en sentido contrario— las `SELECT` de
`catalog_vehicle_images`/`office_vehicle_images`, que **tienen** que seguir en
`USING (true)` por el refcount (§4). Un refactor que "unifique" esas dos con
el resto rompe el test antes de borrar una foto compartida.

**Por qué tres redes y no una.** La web es la superficie donde el error se ve
desde afuera, y es la única que se puede medir por comportamiento; ésa es la
red fuerte. Las funciones `DEFINER` no se pueden medir en general; su red es
de proceso. Y la RLS es texto canónico del catálogo, que es exactamente lo que
`sql-parity` ya sabe fijar. Lo que **no** tiene red y se asume: un lector
nuevo en TS que use `createAdminClient()` sobre estas tablas. Hoy hay cero; la
regla va a CLAUDE.md en la etapa 5 («el cliente de servicio no lee tablas
raíz»).

---

## 2. Qué entra a la papelera, tabla por tabla

### 2.1 Las raíces

| Tabla              | Columnas nuevas                                       | Por qué es raíz                                                                                                                                                                                                     |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vehicles`         | `trash_batch_id` (ya tiene `deleted_at`/`deleted_by`) | Es el vehículo                                                                                                                                                                                                      |
| `catalog_vehicles` | `deleted_at`, `deleted_by`, `trash_batch_id`          | Ídem                                                                                                                                                                                                                |
| `office_vehicles`  | ídem                                                  | Ídem                                                                                                                                                                                                                |
| `quotes`           | ídem                                                  | **No tiene un padre único** (hasta dos anclas) y es la tabla más leída: una columna local es más barata que un `EXISTS` de tres ramas, y es la única forma de expresar "esta cotización está en **este** lote" (§3) |

Con un invariante en las cuatro:

```sql
alter table public.quotes
  add column deleted_at     timestamptz,
  add column deleted_by     uuid,
  add column trash_batch_id uuid references public.trash_batches(id) on delete restrict,
  add constraint quotes_trash_pair_chk
    check ((deleted_at is null) = (trash_batch_id is null));
-- vehicles: el CHECK entra NOT VALID y se valida en la etapa 6, después de adoptar el legado.
```

`deleted_at` se conserva (y no se reemplaza por `trash_batch_id is not null`)
porque es la columna que USA ya lee en decenas de lugares, y porque un filtro
sobre la misma columna en las cuatro tablas es el que la Red 3 puede fijar con
un solo texto canónico.

**Qué cotizaciones viajan: la regla de la ancla propia.** Las "anclas propias"
de una cotización son las columnas que satisfacen `quotes_final_requires_vehicle`
para su origen:

| `import_source` | Anclas propias                            |
| --------------- | ----------------------------------------- |
| `usa`           | `vehicle_id`                              |
| `china`         | `catalog_vehicle_id`, `office_vehicle_id` |
| `office`        | `office_vehicle_id`                       |

Una cotización entra al lote **si alguna de sus anclas propias está entre las
raíces del lote y, hecho el lote, no le queda ninguna ancla propia viva**. Una
China con unidad de Oficina cuyo modelo va a la papelera **se queda viva**,
anclada a la unidad (y a la purga, el `SET NULL` sobre `catalog_vehicle_id` no
viola el CHECK, porque la ancla que queda lo satisface — que es exactamente el
caso que `chinaCatalogVehicleDeleteGate` ya dejaba pasar). Una cotización sin
ninguna ancla (preliminar USA sin vehículo) nunca se toca. La regla vive **una
vez**, en SQL, dentro de `trash_preview()`; TS no la replica.

### 2.2 Los hijos: viajan por la cuenta del padre

Los `CASCADE` dejan de cascadear porque el padre ya no se borra. **Decisión:
ningún hijo se escribe.** Un hijo está en la papelera porque su padre lo está,
y lo esconde una política `RESTRICTIVE` que mira al padre:

```sql
create policy "vehicle_payments: vehículo fuera de la papelera"
  on public.vehicle_payments as restrictive for select to authenticated
  using (exists (select 1 from public.vehicles v
                  where v.id = vehicle_payments.vehicle_id
                    and v.deleted_at is null));
```

`RESTRICTIVE` porque se combina con `AND` con las permisivas que ya existen
(incluidas las `FOR ALL` de admin, que con `OR` lo anularían). El
`v.deleted_at is null` es explícito aunque la RLS de `vehicles` ya lo imponga
dentro del `EXISTS`: la política no depende de que la otra no cambie. Todos
estos `vehicle_id` son `NOT NULL` (verificado), así que el `EXISTS` no esconde
filas huérfanas por accidente.

Por qué por el padre y no marcando cada hijo, en cuatro razones (la discusión
completa, con la alternativa, en §12):

1. **Restaurar exacto por construcción.** Nada del hijo cambió, así que no hay
   nada que deshacer. Un pago que el dueño había borrado a mano antes
   (`vehicle_payments.deleted_at`, borrado suave propio) sigue borrado después
   de restaurar: la papelera nunca lo tocó.
2. **Cero escrituras en tablas de plata.** Marcar pagos dispararía
   `log_payment_changes` → una fila `vehicle_payment_updated` por pago en la
   bitácora del dueño, por algo que nadie editó.
3. **Concurrencia.** Un pago registrado en otra pestaña mientras corre la RPC
   queda escondido igual; marcando, quedaría vivo colgando de un padre
   invisible.
4. **Arregla §1.5 y el legado** sin backfill.

Tabla por tabla (FK hacia el padre, `ON DELETE` hoy, qué hace durante la
papelera, qué hace la purga):

| Hija                                                                        | FK → padre                | Hoy          | Durante la papelera                                                                                                          | En la purga                                  |
| --------------------------------------------------------------------------- | ------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `vehicle_payments` (pagos)                                                  | `vehicle_id` → `vehicles` | CASCADE      | Escondida por `RESTRICTIVE` de padre                                                                                         | Se va con el padre                           |
| `vehicle_reservations` (reservas)                                           | ídem                      | CASCADE      | Ídem                                                                                                                         | Ídem                                         |
| `vehicle_follow_ups` (seguimientos)                                         | ídem                      | CASCADE      | Ídem                                                                                                                         | Ídem                                         |
| `vehicle_expenses` (gastos)                                                 | ídem                      | CASCADE      | Ídem                                                                                                                         | Ídem; sus recibos a la cola de storage (§4)  |
| `vehicle_documents` (archivos)                                              | ídem                      | CASCADE      | Ídem                                                                                                                         | Ídem; sus paths a la cola (§4)               |
| `vehicle_state_history`                                                     | ídem                      | CASCADE      | Ídem (hoy `USING (true)`)                                                                                                    | Ídem                                         |
| `shipment_vehicles`, `customs_declaration_vehicles`                         | ídem                      | CASCADE      | Ídem: el vehículo sale del conteo del embarque/DUI                                                                           | Ídem; el embarque/DUI queda con los demás    |
| `vehicle_transport` (naviera, puertos, contenedor, booking, fechas)         | ídem                      | CASCADE      | Ídem                                                                                                                         | Se va con el padre                           |
| `vehicle_interests`                                                         | ídem (+ `lead_id`)        | CASCADE      | Ídem: el lead deja de ver el placeholder                                                                                     | Se va: es el **vínculo** (§2.4), no el lead  |
| `catalog_vehicle_images`, `office_vehicle_images`                           | → China/Oficina           | CASCADE      | **Sin política nueva, a propósito**: `SELECT USING (true)` (§4). Sólo se llega por el padre                                  | Ídem; URLs a la cola                         |
| `catalog_vehicle_files`                                                     | → `catalog_vehicles`      | CASCADE      | Sin política nueva: sólo se lee por id del padre                                                                             | Ídem; paths a la cola                        |
| `quote_revisions`, `quote_attachments`, `quote_comments`, `quote_favorites` | `quote_id` → `quotes`     | CASCADE      | Sin política nueva: siempre se leen con el `quote_id` en la mano (la de revisiones ya hace `EXISTS` a `quotes` como invoker) | Se van con la cotización; adjuntos a la cola |
| `quote_reports`                                                             | ídem                      | CASCADE      | `RESTRICTIVE` de padre (la tab de moderación los lista sin pasar por la cotización)                                          | Ídem                                         |
| `quote_invoices`                                                            | ídem                      | **RESTRICT** | **No llega**: bloquea la entrada (§7)                                                                                        | —                                            |
| `vehicle_leads`                                                             | `vehicle_id` → `vehicles` | CASCADE      | Sin política: es un vínculo (§2.4), se corta al entrar, y nadie lo lee sin pasar por el vehículo                             | Se va con el padre                           |

### 2.3 Lo que no es de la papelera y se queda donde está

| Tabla.columna                                                                                  | Hoy          | Qué es                                                   | Durante                                                        | En la purga                                 |
| ---------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------- |
| `sales.vehicle_id`                                                                             | SET NULL     | Dato del lead (`sales.lead_id` es CASCADE desde `leads`) | Intacta y visible: es una venta al cliente                     | `SET NULL`, la venta sobrevive              |
| `web_contact_requests.{vehicle_id,catalog_vehicle_id,office_vehicle_id}`                       | SET NULL     | Contacto entrante (lado del lead)                        | Intacta (el vehículo que miró el visitante es un hecho)        | `SET NULL`                                  |
| `office_vehicles.source_vehicle_id`                                                            | SET NULL     | Cruce Oficina → USA                                      | Intacto; la ficha muestra «Vehículo de origen» sin link        | `SET NULL`                                  |
| `part_projects.vehicle_id`                                                                     | SET NULL     | Proyecto de repuestos (repuestos-y-flujos §7)            | Intacto y visible, con su foto (`vehicle_label`, `vin`)        | `SET NULL`: queda como proyecto externo     |
| `quotes.{catalog_vehicle_id,office_vehicle_id}` de una cotización que **se quedó viva**        | SET NULL     | Ancla secundaria (§2.1)                                  | Intacta; el embed trae `null` (§1.4, punto 4)                  | `SET NULL`; el CHECK pasa por la otra ancla |
| `chat_messages.{vehicle_id,quote_id}`                                                          | **RESTRICT** | Ficha en una conversación                                | Intacta; la ficha queda inerte (`hydrate-messages` ya lo hace) | Ver §6.4                                    |
| `notifications.ref_id`, `audit_logs.target_id`, `visited_items.entity_id`, `web_events.ref_id` | sin FK       | Polimórficas                                             | Intactas                                                       | Intactas (historia)                         |

### 2.4 Los vínculos con el lead: se cortan y se anotan

"Los leads nunca se tocan: se desvinculan." Se cortan al **entrar** a la
papelera —así el lead queda libre durante los 30 días y la pregunta de §8.3
tiene sentido— y cada corte se anota en `trash_batches.links` con su estado
anterior. Ninguna fila de `leads` se escribe.

| Vínculo                                             | Hoy                 | Al entrar                                                                                                                                                                                                                                                   | Al restaurar |
| --------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `vehicle_leads` activo + `vehicles.current_lead_id` | CASCADE / NO ACTION | Igual que `unlink_vehicle_from_lead`: `is_active = false`, `unlinked_at`, `unlinked_by`, `current_lead_id = null`; `audit_logs` `vehicle_lead_unlinked` con `via: 'papelera'`. **Reemplaza** el rechazo actual de `delete_vehicle` («desvincúlalo primero») | §8.3         |
| `office_vehicles.reserved_for_lead_id`              | SET NULL            | `null` (el `status` no se toca: es espejo editable a mano)                                                                                                                                                                                                  | §8.3         |
| `opportunities.vehicle_id`                          | **NO ACTION**       | `null`. Es el único vínculo que vive en una fila del lead, y hay que cortarlo igual: NO ACTION bloquearía la purga                                                                                                                                          | §8.3         |

`quotes.lead_id` **no** se corta: la cotización viaja entera a la papelera con
su `lead_id`, y el lead deja de verla porque la cotización está escondida.

**La etapa 6 (adopción del legado, §11) trata estos dos vínculos distinto,
porque no arrancan en el mismo estado.** `delete_vehicle` —el borrado suave de
antes de la papelera— exigía desvincular el lead antes de borrar, así que un
`vehicle_leads` activo bajo un vehículo del legado es una sorpresa real: la
migración **aborta** para que se revise a mano, no lo corta. `delete_vehicle`
nunca tocaba `opportunities` — no tenía forma de saber que una oportunidad
apuntaba al vehículo — así que uno vivo ahí es un caso normal del legado, no
una sorpresa: la migración le aplica el mismo tratamiento de la tabla de
arriba (corta y anota en `trash_batches.links`, con el mismo mecanismo que usa
`trash_vehicles`), para que un lote `legacy` restaurado se comporte idéntico a
uno hecho por la RPC. El preflight de producción del 2026-09-18
(docs/DECISIONES.md) encontró exactamente este caso: el Kia Seltos (lote 53809166) tenía una oportunidad `open` con actividad de tres meses atrás.

---

## 3. Identidad del lote

**Decisión: tabla de lotes + columna `trash_batch_id` en las raíces.**

```sql
create table public.trash_batches (
  id              uuid primary key default extensions.uuid_generate_v4(),
  kind            text not null,                 -- 'single' | 'bulk' | 'legacy'
  note            text,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  purge_after     timestamptz not null,          -- created_at + 30 días (legacy: §11)
  status          text not null default 'trashed',
  restored_at     timestamptz,
  restored_by     uuid,
  purged_at       timestamptz,
  purged_by       uuid,                          -- null = el job
  purge_attempts  integer not null default 0,
  purge_error     text,
  links           jsonb not null default '[]',   -- vínculos cortados (§2.4)
  summary         jsonb not null default '{}',   -- identidad de raíces + conteos, sin costos
  constraint trash_batches_kind_chk   check (kind in ('single','bulk','legacy')),
  constraint trash_batches_status_chk check (status in ('trashed','restored','purged'))
);
```

Por qué no las otras dos:

- **Timestamp** (`deleted_at` igual para todo el lote) es la que falla justo en
  el caso del enunciado. Dos lotes en la misma transacción comparten `now()`;
  los 4 vehículos del legado tienen `deleted_at` sin lote; y "restaurar lo que
  tiene este `deleted_at`" no distingue la cotización que se llevó **este**
  borrado de la que había dejado otro un segundo antes en un proceso por lotes.
- **Sólo manifiesto** (la lista de ids en un `jsonb` del lote, sin columna)
  funciona para restaurar, pero pierde el hecho estructural que importa: "una
  fila está en **a lo sumo un** lote activo". Con manifiesto, una fila
  restaurada y vuelta a borrar aparece en dos manifiestos y hay que
  desempatar por estado; con la columna, la pertenencia es el valor de una
  celda, indexable (índice parcial `where trash_batch_id is not null`) y lo que
  la purga usa como clave.

La tabla existe igual, porque el lote tiene datos propios (quién, cuándo,
`purge_after`, vínculos cortados, estado) y porque **sobrevive a la purga**
como constancia de qué se borró (`summary`: origen, id, lote/VIN/placa/título
de cada raíz y conteos por tabla; nada de costos). Las filas de
`trash_batches` nunca se borran (`on delete restrict` desde las raíces).

**Cómo se garantiza "ni más ni menos":**

- **Ni más**: mandar a la papelera sólo marca filas con `trash_batch_id is null`.
  Una cotización que ya estaba en el lote B1 no se re-marca con B2; restaurar
  B2 no la trae. Los hijos con borrado suave propio nunca se tocaron (§2.2).
- **Ni menos**: restaurar desmarca `where trash_batch_id = :lote`. Todo lo que
  el lote marcó tiene ese valor, y nada más lo tiene.

**Restaurar dos veces.** `trash_restore(p_batch_id, …)` toma el lote con
`for update` y mira `status`:

| Estado al entrar           | Resultado                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `trashed`                  | Restaura, pasa a `restored` (o sigue `trashed` si fue parcial, abajo)                                  |
| `restored`                 | **No-op, sin error**: `{ restored: 0, alreadyRestored: true }`. Doble clic y reintento son inofensivos |
| `purged`                   | Error legible: «Este lote se purgó el …; no queda nada para restaurar»                                 |
| Concurrente (dos pestañas) | El `for update` serializa; la segunda llega y ve `restored`                                            |

Restaurar puede ser **parcial** (`p_roots`: sólo algunos vehículos del lote,
§8): los restaurados se desmarcan, los demás siguen en el lote con el mismo
`purge_after`, y el lote pasa a `restored` recién cuando no le queda ninguna
fila. Restaurar, volver a borrar y después "restaurar el lote viejo" no toca
nada: el vehículo ya pertenece al lote nuevo.

**Control optimista entre la confirmación y la escritura.** El modal muestra un
`trash_preview()` (qué cotizaciones se van, qué vínculos se cortan, qué
advertencias). La RPC lo recalcula adentro y compara una huella
(`p_expected_fingerprint`) con la que vio el usuario: si entre medio alguien
creó una cotización final, falla con «cambió algo desde que abriste la
confirmación». Es el mismo patrón que `expected_published_id` en fórmulas y
plantillas.

---

## 4. Storage

**Mandar a la papelera no toca storage. Restaurar tampoco. Sólo la purga.**

La razón no es sólo "un restore sin fotos no es restore": es que las fotos de
un vehículo en la papelera **siguen en uso**, en el sentido exacto del refcount
que ya existe. Con el dedupe por hash (`uploadImageByHash` nombra
`{sha256}.{ext}` en la raíz del bucket, `upsert: false`, y un 409 devuelve la
URL existente), dos vehículos que suben la misma foto comparten un objeto.

El escenario que decide el diseño:

1. Las unidades de Oficina A y B comparten la foto `ab12….webp`.
2. B va a la papelera. Su fila de `office_vehicle_images` sigue existiendo.
3. Un admin quita esa foto de A. `cleanupOrphanOfficeObjects`
   (`office-actions.ts:191`) cuenta `office_vehicle_images where url = …` con
   el cliente de sesión — **directo sobre la tabla hija, sin mirar al padre**.
4. Cuenta 1 (la fila de B) → el objeto se queda → B se restaura con su foto.

Si en el paso 3 la tabla de imágenes estuviera escondida por padre (como los
hijos de §2.2), contaría 0, borraría el objeto, y B volvería de la papelera con
un cuadro roto. Por eso las dos tablas de imágenes **no** llevan política
`RESTRICTIVE`, y la Red 3 lo fija. No necesitan esconderse: todos sus lectores
llegan por el id de un padre vivo, y las vistas de `web` las leen a través del
padre.

### 4.1 Las cuatro capas de CLAUDE.md, reconciliadas

| Capa                             | Qué cambia con la papelera                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Commit diferido               | Nada. Es de subida                                                                                                                                                                                                                                                                                                                                                    |
| 2. Rollback                      | Nada                                                                                                                                                                                                                                                                                                                                                                  |
| 3. Refcount al reemplazar/quitar | Sigue igual, y ahora **depende** de contar filas de la papelera (arriba). Se endurece: el conteo pasa a una sola función SQL `storage_object_refcount(bucket, path)` `SECURITY DEFINER` que usan tanto `cleanupOrphan*` como la purga. Así el refcount deja de depender de que una política de lectura siga abierta, y "quién referencia un objeto" se define una vez |
| 4. Cascada al borrar el registro | **Se muda del borrado a la purga.** "Leer las URLs antes del `DELETE`" pasa a ser: dentro de la transacción de purga, antes de borrar, encolar en `storage_gc_queue` cada objeto que referencian las filas del lote. El `DELETE` y el encolado son atómicos                                                                                                           |
| Red: `avatar-gc`                 | Su hermana `trash-storage-gc` (§6) procesa la cola                                                                                                                                                                                                                                                                                                                    |

### 4.2 El mapa de referencias (una sola vez)

```sql
-- Ilustrativo: quién puede referenciar un objeto de cada bucket.
create function public.storage_object_refcount(p_bucket text, p_path text)
returns integer language sql stable security definer set search_path = public as $$
  select case p_bucket
    when 'catalog'       then (select count(*) from catalog_vehicle_images where url = storage_public_url('catalog', p_path))
    when 'office'        then (select count(*) from office_vehicle_images  where url = storage_public_url('office',  p_path))
    when 'catalog-files' then (select count(*) from catalog_vehicle_files  where storage_path = p_path)
    when 'vehicle-files' then (select count(*) from vehicle_documents     where storage_path = p_path)
                            + (select count(*) from vehicle_expenses      where receipt_storage_path = p_path)
                            + (select count(*) from part_item_documents   where storage_path = p_path) -- B6: parts/…
    when 'quote-files'   then (select count(*) from quote_attachments     where storage_path = p_path)
                            + (select count(*) from quote_invoices        where storage_path = p_path)
  end::int
$$;
```

Cuenta **todas** las filas: las de otros lotes de la papelera (pueden
restaurarse) y las borradas suave (un `vehicle_documents` con `deleted_at` en
un vehículo vivo sigue apuntando a su archivo, y es evidencia). Conservador a
propósito: el costo de equivocarse para arriba es un objeto de más en un
bucket; para abajo, una foto rota o un DUI perdido.

Notas por bucket:

- **Privados** (`catalog-files`, `vehicle-files`, `quote-files`): paths con
  prefijo de dueño (`{id}/{ts}-{nombre}`). Son exclusivos **salvo**
  `vehicle-files`, donde un documento común de embarque tiene N filas de
  `vehicle_documents` apuntando al mismo archivo (vehiculos/README). El
  refcount uniforme cubre los dos casos sin rama especial.
- **Fotos de USA**: `vehicles.image_url…image_url_5` son URLs externas (Copart);
  `bucketPathFromPublicUrl` devuelve `null` y nunca se encolan.
- **Comprobantes**: nunca se encolan, porque una cotización con comprobantes
  no entra a la papelera (§7).
- **Guardarraíl**: un test enumera las columnas de `public` que guardan un path
  o URL de storage (`%storage_path%`, `url` de `*_images`) y exige que cada una
  esté en el mapa o declarada fuera (`web_articles`, `web_testimonials`,
  `profiles.avatar_url` viven en otros buckets). Una columna nueva sin decidir
  es rojo, no un objeto huérfano en seis meses.

**Riesgo residual, el mismo de hoy.** Entre que el GC cuenta 0 y borra, una
subida del mismo contenido puede recibir el 409 ("ya existe"), y la fila que
la referencia llega después del borrado. `cleanupOrphan*` tiene esta carrera
desde siempre. El GC la achica (sólo procesa entradas con más de una hora en
la cola y recuenta justo antes de borrar) pero no la cierra; cerrarla exige
tocar `uploadImageByHash`, y queda fuera (§13).

---

## 5. Los triggers

Marcar `deleted_at` en una cotización es un `UPDATE`. Las cuatro preguntas del
enunciado, contestadas contra el cuerpo real de cada función:

| Pregunta                                                | Hoy, sin cambiar nada                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ¿Pasa el gate de rol de `trg_quotes_enforce_final`?     | **No, para un asesor.** El diff sin ruido (`deleted_at`, `deleted_by`, `trash_batch_id`) no es vacío y `OLD.kind = 'final'` → `42501`. Para admin/owner pasa. **En una migración revienta** en la primera final: `auth.uid()` es `NULL`, `get_my_role()` también, `COALESCE(…, '')` no está en la lista — el mismo aborto que frenó el backfill de plantillas |
| ¿Escribe una revisión fantasma (`trg_quote_revisions`)? | **Sí.** Una fila con `{deleted_at: {from: null, to: …}, deleted_by: …, trash_batch_id: …}` y otra al restaurar. En la tab «Cambios» aparecen dos "ediciones" que nadie hizo; en una migración, con `changed_by = NULL`                                                                                                                                        |
| ¿Y `trg_quotes_upd`?                                    | Pisa `updated_at` al mandar a la papelera y otra vez al restaurar: una cotización de junio vuelve "editada hoy"                                                                                                                                                                                                                                               |
| ¿Y cuando corre el job de purga, sin usuario?           | **Nada**: la purga es `DELETE`, y los tres son `BEFORE/AFTER UPDATE`. El `DELETE` en cascada de `quote_favorites` dispara `trg_qfav_count`, que hace `UPDATE quotes … where id = old.quote_id` sobre una fila ya borrada → 0 filas. Verificado en el cuerpo                                                                                                   |

Y un cuarto que el enunciado no nombra pero muerde igual: **`trg_log_vehicles`**
(`log_vehicle_changes`, AFTER UPDATE en `vehicles`) escribe
`vehicle_updated` con `actor_id = new.updated_by` en **cada** `UPDATE`. Hoy
`delete_vehicle` ya produce dos filas de actividad por borrado
(`vehicle_updated` + `vehicle_deleted`); en la migración de adopción del
legado (§11), atribuiría el cambio a **la última persona que editó el
vehículo**, meses atrás.

**Decisión: las columnas de la papelera son de mantenimiento, no de contenido.**
Los triggers las ignoran por **qué** cambió, no por **quién** lo cambia:

```sql
-- enforce_final_quote_edit() y log_quote_revision(): sumar a v_ignored
v_ignored text[] := ARRAY[ …los de hoy…, 'deleted_at', 'deleted_by', 'trash_batch_id' ];

-- trg_quotes_upd: set_updated_at() es genérica y compartida; quotes pasa a una propia
create function public.quotes_set_updated_at() returns trigger language plpgsql as $$
begin
  if (to_jsonb(new) - array['deleted_at','deleted_by','trash_batch_id','updated_at'])
     = (to_jsonb(old) - array['deleted_at','deleted_by','trash_batch_id','updated_at']) then
    new.updated_at := old.updated_at;         -- sólo cambió la papelera
  else
    new.updated_at := now();
  end if;
  return new;
end $$;

-- log_vehicle_changes(): salir sin escribir si el diff, sin
-- {updated_at, updated_by, deleted_at, deleted_by, trash_batch_id}, es vacío.
-- La RPC de papelera escribe su propia fila (vehicle_deleted / vehicle_restored).
```

Por qué ésta y no las otras:

- **Un flag de transacción** (`set_config('app.trash', 'on', true)` y los
  triggers se callan) exime por **quién**. Cualquier función que lo prenda
  puede editar una final sin ser admin, y el mismo `UPDATE` que cambie
  `deleted_at` y `computed_total_usd` no dejaría revisión de ninguno. Es una
  llave maestra del gate de rol.
- **Eximir a `current_user = 'postgres'`** (la migración y el job corren así)
  exime también a **todas** las RPC `SECURITY DEFINER`, que corren como
  `postgres`: `set_quote_status` pasaría a editar finales sin mirar el rol.
- **`DISABLE TRIGGER`** toma `ACCESS EXCLUSIVE` sobre la tabla más caliente, y
  si el proceso muere entre el `DISABLE` y el `ENABLE` queda el gate apagado.

¿Queda un agujero por donde un asesor mande a la papelera una final saltando
la RPC? No: `authenticated` no puede escribir `deleted_at` (la política
`RESTRICTIVE` deja la fila nueva fuera de su propio `SELECT` → `42501`, la
trampa documentada en `docs/PLAN.md`), no puede restaurar (la fila escondida
no matchea el `WHERE` → 0 filas), y no puede tocar `trash_batch_id` solo (el
CHECK de par lo impide). La autorización de papelera vive **entera** en la RPC
(§10), que es la única puerta — el mismo reparto que `delete_vehicle` hoy.

En las tablas de vehículo `set_updated_at` **sí** pisa `updated_at` al
restaurar, a propósito: "alguien lo rescató" es un toque humano real, y es lo
que evita que el próximo borrado por lotes (§9, que mira `updated_at` en
Oficina) lo vuelva a proponer al día siguiente.

**Red**: `enforce_final_quote_edit`, `log_quote_revision`,
`quotes_set_updated_at` y `log_vehicle_changes` entran a `MANIFEST_FUNCTIONS`,
con un assert por función de que su cuerpo nombra las tres columnas. Un
`CREATE OR REPLACE` futuro que reescriba la lista `v_ignored` sin ellas —la
trampa exacta que la migración de revalidación documentó con
`web_article_categories`— es rojo.

---

## 6. Quién purga

### 6.1 Mecanismo: dos fases, porque storage no se borra por SQL

Borrar de `storage.objects` con SQL deja el archivo en el backend de storage
(huérfano y facturado); los objetos se borran por la API. Y la API no puede
hacer una transacción de varias sentencias sobre las tablas. Así que:

| Fase           | Qué                                                                                                                                          | Dónde                                                                                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Filas**   | `public.trash_purge_due(p_max_batches int default 20)`: por cada lote vencido, en su propia subtransacción, encola storage y borra las filas | SQL. Job de `pg_cron` `papelera-purgar` (`30 7 * * *`, 03:30 Bolivia, escalonado después de los dos de `web`). `GRANT` sólo a `service_role`, como `web_purge_old_events()` — el precedente vivo más cercano                                              |
| **B. Objetos** | `supabase/functions/trash-storage-gc`: toma la cola, recuenta con `storage_object_refcount`, borra por la API, saca la entrada               | Edge function hermana de `avatar-gc`. La dispara un segundo job de `pg_cron` (`45 7 * * *`) con `net.http_post` y un secreto de `vault` —el patrón de `notify_web_content_revalidate`—, así el horario queda versionado en una migración y no en el panel |

Es la misma división que `avatar-gc`: la verdad está en las filas, y el
barrido de objetos es posterior, idempotente y tolerante.

### 6.2 La purga de un lote, en orden

```sql
-- Ilustrativo: _trash_purge_one(p_batch_id, p_actor uuid)  — p_actor null = el job
select * into v_batch from trash_batches
 where id = p_batch_id and status = 'trashed'
 for update skip locked;                        -- 1. otro proceso lo tiene, o ya no está: salir
if not found then return; end if;
if p_actor is null and v_batch.purge_after > now() then return; end if;

-- 2. invariantes que no deberían poder fallar (si fallan, error y el lote queda)
--    · ninguna cotización del lote con quote_invoices
--    · ninguna cotización VIVA con vehicle_id (NO ACTION) hacia una raíz del lote

insert into storage_gc_queue (bucket, path, batch_id)   -- 3. §4, antes de borrar
  select … from catalog_vehicle_images / office_vehicle_images / catalog_vehicle_files
         / vehicle_documents / vehicle_expenses / quote_attachments
   where <pertenece a una raíz del lote>
  on conflict (bucket, path) do nothing;

insert into audit_logs (action, actor_id, target_table, target_id, old_data)  -- 4.
  select 'vehicle_purged', p_actor, <tabla>, id, <identidad mínima + batch_id + conteos>
    from <raíces del lote>;

delete from quotes where trash_batch_id = p_batch_id;            -- 5. PRIMERO las cotizaciones:
delete from vehicles         where trash_batch_id = p_batch_id;  --    quotes.vehicle_id es NO ACTION,
delete from catalog_vehicles where trash_batch_id = p_batch_id;  --    y un SET NULL sobre una final
delete from office_vehicles  where trash_batch_id = p_batch_id;  --    del lote reventaría el CHECK

update trash_batches set status = 'purged', purged_at = now(), purged_by = p_actor
 where id = p_batch_id;
```

La purga **sólo** conoce lotes. Nunca selecciona por `deleted_at < now() - 30
days`: eso barrería el legado de USA en la primera corrida, y —si alguien la
extendiera a hijos— los pagos, seguimientos, documentos y gastos borrados suave
a mano, que tienen su propio `deleted_at` y otra semántica. Los hijos se van
**sólo** por el `CASCADE` de su padre purgado.

### 6.3 Idempotencia y fallas

| Situación                                                            | Qué pasa                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Corre dos veces seguidas                                             | La segunda no encuentra lotes `trashed` vencidos. No-op                                                                                                                                                                                                                                         |
| Dos corridas a la vez (cron + dueño)                                 | `for update skip locked`: cada lote lo toma uno solo; el otro lo saltea y el `status` ya no es `trashed` cuando vuelve a mirar                                                                                                                                                                  |
| Se cae a la mitad de un lote                                         | El lote es una subtransacción (`begin … exception when others`): se revierte **entero** —ni filas borradas ni entradas en la cola—, `purge_attempts + 1`, `purge_error = sqlerrm`, y sigue con el siguiente. Los lotes anteriores ya quedaron. Al tercer intento fallido, notificación al dueño |
| Se cae el proceso entero                                             | Lo confirmado, confirmado; el resto se reintenta mañana. No hay estado intermedio que reparar                                                                                                                                                                                                   |
| El GC se cae después de borrar un objeto y antes de sacar la entrada | La próxima corrida vuelve a borrar un objeto que no existe (no-op en la API) y saca la entrada                                                                                                                                                                                                  |
| El GC encuentra refcount > 0                                         | Saca la entrada sin borrar: otra fila (viva, de otro lote, o subida recién) lo usa                                                                                                                                                                                                              |
| La API de storage falla                                              | La entrada queda con `attempts + 1` y `last_error`                                                                                                                                                                                                                                              |

### 6.4 Lo que la purga no puede borrar sin una decisión previa

- **`quote_invoices`** (`RESTRICT`): resuelto antes de llegar, porque no entra
  a la papelera (§7). El chequeo del paso 2 es un cinturón, no la regla.
- **`chat_messages.{vehicle_id, quote_id}`** (`RESTRICT` +
  `chat_messages_payload_chk`, que exige la referencia no nula para
  `kind = 'vehicle'/'quote'`). Un vehículo que alguien mandó una vez al chat
  —aunque el mensaje esté borrado suave: el FK mira todas las filas— no se
  podría purgar nunca. **Decisión: relajar el CHECK para esos dos `kind`**
  (la referencia puede ser `NULL`: "ficha de un registro que ya no existe") y
  pasar los dos FK a `SET NULL`. La entrada de DECISIONES del 2026-09-04 eligió
  `RESTRICT` por dos razones y ninguna aplica acá: `SET NULL` reventaba contra
  el CHECK (ya no, el CHECK lo admite) y `CASCADE` reescribía la conversación
  (esto no la reescribe: el mensaje queda, sin ficha). La alternativa —bloquear
  la entrada a la papelera de todo lo que alguna vez pasó por el chat— dejaría
  vehículos imborrables por una conversación, y la política no tiene esa
  excepción. `delete_quote` conserva su propio chequeo, así que su
  comportamiento no cambia. El render de la ficha huérfana («Vehículo
  eliminado») va con el mismo cambio, y el `INSERT` sigue exigiendo la
  referencia (`can_see_*_directly` es falso para `NULL`). `event_id`/`task_id`
  no se tocan.
- **`opportunities.vehicle_id`** (`NO ACTION`): ya viene en `null` desde la
  entrada (§2.4).

### 6.5 Qué queda en `audit_logs`

| Momento        | `action` (enum `log_action`)     | `target_table`                                      | Contenido                                                                                                                           |
| -------------- | -------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Entrar         | `vehicle_deleted` (existe)       | `vehicles` / `catalog_vehicles` / `office_vehicles` | `batch_id`, ids de cotizaciones que viajaron, conteos por hija. **Una** fila por raíz (§5 saca la duplicada de `trg_log_vehicles`)  |
| Cortar vínculo | `vehicle_lead_unlinked` (existe) | `vehicles`                                          | `lead_id`, `via: 'papelera'`, `batch_id`                                                                                            |
| Restaurar      | `vehicle_restored` (**nuevo**)   | ídem                                                | `batch_id`, qué vínculos se rehicieron y cuáles no (§8.3)                                                                           |
| Purgar         | `vehicle_purged` (**nuevo**)     | ídem                                                | `actor_id` `NULL` (job) o el dueño; `old_data` = identidad mínima (origen, título, lote/VIN/placa), `batch_id`, conteos. Sin costos |

Los conteos de `vehicle_purged` (claves de `old_data.counts`): USA — `quotes`, `payments`,
`expenses`, `documents`, `follow_ups`, `reservations`, `state_history`, `shipments`, `customs`,
`interests`, y desde `20261008210000` `notes` (todas las de `vehicle_notes`, también las borradas
suavemente) y `bodywork` (`vehicle_bodywork`, 0 o 1); China — `quotes`, `images`, `files`; Oficina —
`quotes`, `images`. Una fila de una purga anterior a esa migración no trae `notes` ni `bodywork`: no
significa «cero», significa «no se contaba». Hijas que se borran por CASCADE y siguen **sin** conteo:
`vehicle_transport` y `vehicle_leads` (y, un nivel más abajo, `vehicle_note_documents`); ver
DECISIONES 2026-10-09.

Los dos valores nuevos van en **su propia migración** (Postgres no deja usar un
valor de enum en la transacción que lo agrega — la misma nota de plantillas).
`actividad/lib/target-table-labels.tsx` hoy sólo tiene `vehicles` y `quotes`:
suma `catalog_vehicles` y `office_vehicles`. Las cotizaciones no llevan fila
propia: su historia es la del vehículo con el que viajaron, y el `summary` del
lote las lista.

---

## 7. Los gates existentes

**Decisión: el gate por cotización final se convierte en advertencia, con dos
condiciones que no son negociables — sólo admin/owner puede confirmarla, y el
borrado por lotes nunca la acepta. Lo único que sigue bloqueando es un
comprobante emitido.**

Primero, qué eran de verdad esos gates. Los dos docstrings lo dicen y
DECISIONES 2026-08-30 lo repite («deshabilitado porque **hoy falla en la
base**»): bloquean porque `quotes.{office,catalog}_vehicle_id` es `SET NULL`,
ese `SET NULL` re-evalúa `quotes_final_requires_vehicle` y el `DELETE` aborta
con un `23514`. Por eso bloquean también finales **invalidadas** (siguen
teniendo el FK aunque ya no sean venta), por eso el de China deja pasar una
final con unidad de Oficina (el CHECK se satisface por la otra ancla), y por eso
USA —donde el borrado ya era suave y el `SET NULL` nunca corría— **no tiene
gate por final**. Nunca fue una regla de negocio uniforme; fue la sombra de un
error de Postgres.

Con la papelera, la razón técnica desaparece: la cotización viaja con su
vehículo (regla de la ancla, §2.1), la purga borra cotizaciones antes que
vehículos (§6.2), y el único `SET NULL` que queda es sobre cotizaciones con
otra ancla propia viva, que es exactamente cuando el CHECK pasa. Los dos
archivos de gate mueren con el borrado duro.

Queda la pregunta de negocio que contestaban de rebote: **¿es un vehículo
vendido?** Y ahí la respuesta cambia, por tres motivos:

1. **Mandar a la papelera no es irreversible.** Son 30 días con restaurar
   exacto. El error que el bloqueo prevenía ahora se deshace.
2. **Bloquear empuja a la trampa.** Hoy el camino para borrar una unidad con
   una final cargada por error es... no hay: ni invalidándola (el gate de
   Oficina bloquea igual). Queda basura en el inventario o alguien escribe SQL.
3. **Uniformidad.** Hoy las tres reglas son distintas (USA no bloquea, China
   bloquea finales sin unidad, Oficina bloquea toda final). La papelera es una.

Pero una advertencia que un asesor descarta con un clic sacaría una venta de
`/finanzas` sin que nadie con responsabilidad sobre la plata se entere. De ahí
las dos condiciones.

| Situación                                                                                       | Resultado                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alguna cotización que viajaría tiene **`quote_invoices`** (incluso anulados)                    | **Bloqueo duro.** Un comprobante es un documento con número entregado (`delete_quote` ya se niega por lo mismo) y su FK `RESTRICT` haría que el lote nunca pudiera purgarse. La papelera no acepta lo que no puede cumplir                                                                                           |
| Cotización **final activa** (venta)                                                             | **Advertencia**, confirmación explícita, sólo admin/owner. Texto: «Este vehículo tiene N venta(s) registrada(s) (cotización final #…). Durante 30 días sale de Finanzas y de la ficha del cliente; después se borra definitivamente.» En un modelo de China, N puede ser diez clientes distintos, y el texto lo dice |
| Fila en `sales` (USA)                                                                           | Advertencia, ídem. La venta no viaja (§2.3), pero sus pagos sí: la cobranza sube durante la papelera y el texto lo avisa                                                                                                                                                                                             |
| Pagos vivos, reserva confirmada, embarque o DUI activos                                         | Advertencia, admin/owner. La política los manda a la papelera; la advertencia existe porque son evidencia de operación real                                                                                                                                                                                          |
| Final **invalidada** o **reportada**                                                            | Informativo: ya no es venta (`getSoldVehicleInfo` exige `status = 'active'`)                                                                                                                                                                                                                                         |
| **Repuestos en curso** (USA, B11): un ítem de su proyecto en una fase no final y fuera de stock | Advertencia, admin/owner. El asesor **no puede**: su vista previa trae un **bloqueo** que nombra los repuestos. Ver «Repuestos en curso» abajo                                                                                                                                                                       |
| Cualquiera de las advertencias, en **borrado por lotes**                                        | **Excluido del lote**, sin opción (§9)                                                                                                                                                                                                                                                                               |

La fuente es una sola: `trash_preview(p_roots)` en SQL devuelve
`{ blockers, warnings, quotes, links, allowed }` por raíz, y la RPC de papelera
lo recalcula adentro antes de escribir. `office-delete-gate.ts`,
`china-catalog-delete-gate.ts`, sus tests y sus tres lectores se borran; el
test que los reemplaza es de comportamiento contra la RPC (sonda del snapshot,
igual que la Red 1).

### Repuestos en curso (B11, 2026-10-03)

La sección Repuestos (`docs/repuestos-y-flujos.md`) cuelga proyectos de un
vehículo de USA (`part_projects.vehicle_id`, `queda` en `TRASH_FOREIGN_KEYS`).
Mandar ese vehículo a la papelera esconde su ficha pero **no** el proyecto, que
sigue en `/repuestos` como «Vehículo no disponible» con su foto; y si el vehículo
se purga, el proyecto queda como vehículo externo. Con piezas en camino y plata
pagada eso merece el mismo trato que un pago o un embarque: una advertencia.
Decisión #8 de `docs/repuestos-y-flujos.md` §14, respondida por el dueño el
2026-10-03.

- **Qué cuenta como «en curso».** El vehículo tiene un proyecto con al menos un
  ítem en una fase **no final** (`part_states.is_final`) y **fuera de stock**
  (`part_items.surplus_at` nulo). Es **derivado en cada llamada**, sin bandera
  guardada: cuando el último ítem llega a una fase final, o pasa a stock, el
  aviso desaparece solo. Con todos los ítems en fases finales o en stock no hay
  aviso ni bloqueo. **No mira `closed_at`**: cerrar un proyecto lo archiva y no
  exige terminar, así que un proyecto cerrado con un ítem en una fase no final
  sigue contando (lo fija la sonda).
- **Qué dice.** `_trash_preview` agrega la advertencia `repuestos_en_curso`
  `{code, count, summary, message}`. `summary` nombra hasta **tres** repuestos, en
  el orden en que se cargaron, cada uno con su fase («Parachoque (En tránsito)»), y
  cierra con «y N más»; la descripción se corta a 60 caracteres. Sólo se calcula
  en la rama de USA: China y Oficina no tienen proyectos.
- **Quién puede.** `trash_vehicles` ya rechazaba al **asesor** ante _cualquier_
  advertencia; B11 no agrega esa regla, le cambia el texto: el mensaje nombra los
  repuestos («Este vehículo tiene 2 repuesto(s) en curso: A y B. Un asesor no puede
  mandarlo a la papelera: pedile a un administrador o al dueño que lo haga»). El
  resto de los motivos del asesor conserva su mensaje exacto. **Owner y admin**
  pueden, confirmando el aviso (§10, como con cualquier advertencia).
  **La vista previa del asesor ya lo dice como bloqueo** (migración
  `20261003110000`): hasta entonces la vista previa era igual para todos los roles
  y el asesor veía una advertencia, la tildaba y recibía el rechazo de la base como
  un toast. Ahora el envoltorio público `trash_preview` le suma a `blockers`
  `solo_admin` (cualquier advertencia, con el mensaje de repuestos de arriba o el
  genérico «… solo admin/owner puede mandarlo a la papelera») o `solo_usa` (una raíz
  que no es de USA), la raíz pasa a `allowed = false` y el modal no ofrece confirmar
  (no hay botón ni casilla; queda «Entendido»). Las advertencias se conservan y la
  huella no cambia. Owner y admin reciben la vista previa tal cual. **Límite
  conocido:** el envoltorio no lee tablas, así que lo que sólo se decide mirándolas
  —que el vehículo sea del asesor (`created_by`) y que no tenga cotizaciones de otro
  asesor— lo sigue rechazando `trash_vehicles` al confirmar, con su mensaje. El
  escritor no se debilita: recalcula y rechaza por su cuenta; los dos mensajes están
  duplicados a propósito y una prueba los compara.
- **Por rol y no por clave.** Decidido así por lo que la papelera ya hace: todo
  su §10 se expresa con `get_my_role()` —mandar, confirmar, lotes, restaurar,
  extender— y se justificó entonces con que las escrituras de vehículos todavía no
  pasaron a RBAC y sembrar claves sólo para esto dejaría dos escrituras vecinas bajo
  dos mecanismos. Una clave para esta única regla rompería esa uniformidad (y un
  rol aditivo con `parts.project.read` no cambia quién puede borrar un vehículo).
  Si la papelera migra a claves (Fase 4 del RBAC), esta regla migra con las demás.
- **Borrado por lotes: excluido para todos los roles que pueden hacer lotes**
  (owner y admin; el asesor no puede hacerlos, §10). Como toda advertencia (§9):
  un lote no tiene confirmación por vehículo, que es justo lo que la advertencia
  pide. Dos capas: `trash_bulk_candidates` ya no lo propone (filtra con
  `_trash_preview`), y si entre que se armó la lista y se confirmó un vehículo
  ganó repuestos en curso, `trash_vehicles(…, 'bulk')` lo deja afuera y **lo dice**:
  el resultado trae `excluded` = `[{origin, id, code, label, message}]`, la UI lo
  muestra tras confirmar, y si el lote se queda sin ninguna raíz el error nombra a
  los excluidos. Las otras exclusiones (bloqueos, el resto de las advertencias)
  **siguen en silencio**; si se quiere ampliar `excluded` a todas es el mismo
  `continue` de `trash_vehicles`. `trash_vehicles` devuelve ahora siempre la clave
  `excluded` (vacía fuera de un lote): es la única diferencia de forma.
- **Los nombres salen por encima de `parts.project.read`.** `_trash_preview` y
  `trash_vehicles` son `SECURITY DEFINER` y el asesor no tiene esa clave por
  defecto: su mensaje le muestra la descripción y la fase de los repuestos de un
  vehículo que él mismo cargó, y nada más del proyecto (ni cliente, ni precio, ni
  costo). Es lo que pidió el dueño; queda escrito para que no se descubra después.
- **Cómo se fija.** `test/sql-parity/trash-parts-probe.ts` +
  `trash-parts.sql-parity.test.ts` miden lo nuevo con los actores reales, y lo que
  **no** cambió contra `trash-parts.pre-b11.json`, el comportamiento de los cuerpos
  de `20260918140000` capturado con la misma sonda _antes_ de la migración (hasta
  B11 ninguna prueba miraba las advertencias viejas). `e2e/repuestos-papelera.spec.ts`
  lo recorre por la UI. La migración (`20261002380000`) reemplaza los dos cuerpos
  con `CREATE OR REPLACE` desde el vigente, aditiva, y repite el `REVOKE … FROM anon`.

---

## 8. Conflictos al restaurar

**El principio: el presente gana sobre la papelera.** Lo que pasó mientras el
vehículo estaba escondido es una decisión humana posterior al borrado;
restaurar nunca la pisa. Lo que no se puede devolver, se reporta en la vista
previa de restaurar (`trash_restore_preview`), con la acción manual al lado.

### 8.1 Placa, VIN o lote reusado por un registro nuevo

| Identidad                        | ¿Constraint?                                                                                          | Conflicto                                              | Qué gana                                                                                                                                                                                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| USA `(platform, lot)`            | Único **parcial** `WHERE deleted_at IS NULL`: con el viejo en la papelera, el nuevo se crea sin error | Restaurar el viejo → `23505`                           | **El nuevo.** Ese vehículo no se restaura (bloqueante en la vista previa); el resto del lote sí (restauración parcial, §3). El viejo se purga con su lote. Unir las cotizaciones del viejo al nuevo sería una fusión, y no se hace (§13) |
| USA mismo listado (`source_key`) | No: índice parcial **no único** (`idx_vehicles_source_key`, 20261030150000)                           | Restaurar el viejo deja el listado repetido, sin error | **El nuevo**, igual que `(platform, lot)`: bloqueante en la vista previa desde `20261031120000` (P4); el resto del lote sí se restaura                                                                                                   |
| USA `vin`                        | No (índice trigram). Un mismo VIN puede volver a remate con otro lote, legítimamente                  | Duplicado posible                                      | Advertencia, restaura. Es el mismo aviso de `duplicate-detection` al crear                                                                                                                                                               |
| Oficina `plate` / `vin`          | No                                                                                                    | Dos unidades físicas iguales en plaza                  | **La nueva.** Bloqueante para esa unidad: una placa es una unidad física, dos filas vivas con la misma placa es un error de inventario, no un caso válido                                                                                |
| China                            | Un modelo no tiene identidad única                                                                    | —                                                      | Si hay otro modelo con la misma descripción, advertencia                                                                                                                                                                                 |
| `public_slug` (las tres)         | Único **global**, incluye la papelera                                                                 | Nunca: el slug queda reservado hasta la purga          | El restaurado vuelve a su misma URL pública; recién la purga libera el slug                                                                                                                                                              |

### 8.2 Cotización cuya versión de fórmula o de plantilla fue archivada

**No es un conflicto.** `quote_formula_versions` y
`quote_card_template_versions` son append-only: una versión archivada existe
para siempre y el FK compuesto `(id, import_source)` sigue válido. Una
cotización restaurada está exactamente en la situación de cualquier cotización
vieja viva: se muestra con su plantilla congelada (o el fallback a la v1 si es
`NULL`, `docs/plantillas-cotizacion.md` §6.3), y editarla carga su versión
archivada (el backfill de `archived` del 2026-09-17 existe justamente para
eso). **Gana lo congelado.** Restaurar no re-cotiza.

Lo que sí envejece es el **precio público materializado** del vehículo: el
sello (`public_price_version_id` + tipos de cambio) apunta a la fórmula de hace
semanas y la vista esconde el precio. Restaurar dispara el recálculo (§1.4,
punto 2).

### 8.3 Lead desvinculado que ahora está vinculado a otra cosa

Cada vínculo cortado ocupaba un **lugar**. Si el lugar sigue libre, se rehace;
si alguien lo ocupó después, gana ese alguien.

| Vínculo                                   | Se rehace si…                                                                                                                                                                                                                            | Si no                                                                                                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vehicle_leads` + `current_lead_id` (USA) | El lead no está borrado. El lugar es del vehículo (uno activo por vehículo) y el vehículo estaba escondido, así que nadie pudo ocuparlo — **siempre que** `link_vehicle_to_lead` rechace vehículos en la papelera (§1.2; hoy no lo hace) | Lead borrado: no se rehace, se reporta. Si el lead sumó **otro** vehículo mientras tanto, se rehace igual (un lead puede tener varios) y la vista previa lo informa: «L quedará con V y V2» |
| `office_vehicles.reserved_for_lead_id`    | El lead no está borrado **y** la unidad no se vendió ni se reservó a otro al restaurar (`status`)                                                                                                                                        | Queda sin reserva; la vista previa ofrece «reservar para L»                                                                                                                                 |
| `opportunities.vehicle_id`                | La oportunidad existe, no está borrada, y su `vehicle_id` **sigue en `null`**                                                                                                                                                            | Alguien le asignó otro vehículo: gana ese. Se reporta                                                                                                                                       |

Las cotizaciones no tienen este problema: nunca perdieron su `lead_id`.

### 8.4 Otros tres que conviene nombrar

- **Una cotización del vehículo está en otro lote.** Con dos anclas, la
  cotización pudo irse con el segundo vehículo borrado, no con éste (§2.1).
  Restaurar este lote **no la trae** —sería "más"—; la vista previa dice «la
  cotización #N está en la papelera en el lote de <otro vehículo>; restaurá ese
  lote si la querés».
- **La fase de USA se desactivó** mientras tanto: el vehículo vuelve a una
  fase inactiva; el inspector de fases ya muestra ese estado. Una fase **no se
  puede borrar** mientras un vehículo de la papelera la use (el FK lo impide;
  `delete_vehicle_state` cuenta todas las filas). Efecto lateral aceptado, con
  una arista: el conteo de `configuracion/queries/flujos.ts:183` corre con
  RLS y, tras la etapa 3b, no ve el historial de la papelera; la pantalla
  puede ofrecer borrar una fase que la RPC después rechaza. El mensaje de la
  RPC tiene que decir «la usa un vehículo en la papelera».
- **La categoría de China se desactivó**: vuelve sin verse en la web; el panel
  de vitrina ya explica por qué.

---

## 9. Criterios de selección por origen (para el borrado por lotes)

Los criterios producen **candidatos**, nunca borran. Un humano revisa la lista,
destilda lo que quiera y confirma; el resultado es **un** lote (una operación
de deshacer para todo el borrado). Tope de 200 raíces por lote. Los márgenes
viven como constantes al principio de `trash_bulk_candidates(p_origin)` y la UI
los muestra: si alguien pregunta "¿por qué no me propone éste?", la respuesta
está en la pantalla.

Regla general a los tres: **un dato faltante nunca habilita**. Cada criterio es
"hay evidencia de abandono", no "no hay evidencia de vida"; un `NULL` deja al
vehículo afuera. Y todo vehículo con algún bloqueo o advertencia de §7 (los repuestos en curso, B11,
incluidos) queda excluido, más todo lo restaurado en los últimos 90 días (del `summary` de los
lotes): si alguien lo rescató, no se lo vuelve a proponer.

### 9.1 USA

`auction-state.ts` es explícito: `sale_status` queda en `'UNKNOWN'` en todo
vehículo importado porque apibara no devuelve el desenlace; el único dato de
subasta que un scrape trae es `auction_end_at`. **`sale_status` no se usa**
(los valores `SOLD`/`LIVE` del seed local no existen en producción).

| #   | Criterio (todos a la vez)                                                                                                                    | De dónde sale                                                                                       | Margen / por qué                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| U1  | `auction_end_at is not null and auction_end_at < now() - interval '45 days'`                                                                 | `vehicles.auction_end_at` — el `isAuctionOver()` de `auction-state.ts`, con margen                  | **Sin fecha, nunca candidato**: es exactamente el caso de "se le olvidó cargarla". No se cae a `auction_date` (etiqueta de calendario, `docs/fechas-inventario.md`) ni a `auction_end_utc` |
| U2  | `created_at < now() - interval '60 days'`                                                                                                    | `vehicles.created_at`                                                                               | Una fecha mal tipeada (2025 por 2026) en un vehículo recién cargado no lo hace candidato                                                                                                   |
| U3  | Nunca entró a una fase de logística, y la actual es anterior a la primera fase de logística o es final                                       | `vehicle_state_history ⋈ vehicle_states.is_logistics_phase`; `is_initial`, `is_final`, `sort_order` | **Por banderas, no por nombres**: las fases las edita un admin. Un vehículo que alguna vez fue «Subasta ganada» es negocio real, esté donde esté hoy                                       |
| U4  | Sin cliente: `current_lead_id is null` y ningún `vehicle_leads` activo                                                                       | `vehicles`, `vehicle_leads`                                                                         | Un vehículo con cliente se está trabajando                                                                                                                                                 |
| U5  | Sin plata: ningún pago vivo, ningún gasto vivo, ninguna reserva `pending`/`confirmed`, ninguna fila en `sales`                               | `vehicle_payments`, `vehicle_expenses`, `vehicle_reservations`, `sales`                             | Cualquier movimiento de plata excluye                                                                                                                                                      |
| U6  | Ninguna cotización final (cualquier estado) y ninguna cotización creada en los últimos 45 días                                               | `quotes`                                                                                            | Alguien lo cotizó hace poco: está vivo                                                                                                                                                     |
| U7  | Sin huella logística: sin `shipment_vehicles`/`customs_declaration_vehicles` con `removed_at is null`, sin `vehicle_documents` vivos         | esas tablas                                                                                         |                                                                                                                                                                                            |
| U8  | Sin actividad reciente: ningún seguimiento ni interés ni ficha de chat en 45 días; `coalesce(last_scraped_at, created_at) < now() - 30 days` | `vehicle_follow_ups`, `vehicle_interests.updated_at`, `chat_messages`, `vehicles.last_scraped_at`   | Un re-scrape reciente es alguien mirando el lote                                                                                                                                           |

El candidato típico: un lote que se cargó para mostrarle a un cliente, se
perdió la subasta hace dos meses y nadie lo tocó más.

### 9.2 China (`catalog_vehicles` es un **modelo**, no una unidad)

| #   | Criterio                                           | De dónde sale                                          | Margen / por qué                                                                                                       |
| --- | -------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| C1  | `is_active = false`                                | `catalog_vehicles.is_active` («Activo en el catálogo») | La única señal humana explícita de "ya no se ofrece". **Un modelo activo nunca es candidato**, tenga la edad que tenga |
| C2  | `is_public = false`                                | ídem                                                   | No está en la vitrina                                                                                                  |
| C3  | Ninguna cotización final, nunca (cualquier estado) | `quotes.catalog_vehicle_id`, `kind`                    | Un modelo con ventas es historia, no basura                                                                            |
| C4  | Ninguna cotización creada en los últimos 180 días  | `quotes.created_at`                                    | Un modelo se cotiza a lo largo de meses; el margen es el doble que en USA a propósito                                  |
| C5  | Ningún contacto web en 90 días                     | `web_contact_requests.catalog_vehicle_id`              |                                                                                                                        |
| C6  | `created_at < now() - interval '180 days'`         | `catalog_vehicles.created_at`                          |                                                                                                                        |

**`updated_at` no se usa en China, y es deliberado**: el recálculo masivo de
precio público (`public-price-actions.ts:319`/`:332`) escribe **todas** las
filas, activas o no, cada vez que se publica una fórmula o cambia un tipo de
cambio. En China `updated_at` mide "cuándo se recalculó", no "cuándo lo tocó
una persona". Si ese recálculo pasa a saltear inactivos, se puede sumar.

### 9.3 Oficina (`office_vehicles` es una **unidad**)

| #   | Criterio                                                         | De dónde sale                            | Margen / por qué                                                                                                            |
| --- | ---------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| O1  | `status = 'withdrawn'`                                           | `office_vehicles.status`                 | Señal humana explícita («retirada»). `available`, `reserved` y `sold` **nunca**: una unidad vendida es un registro de venta |
| O2  | `is_active = false and is_public = false`                        | ídem                                     |                                                                                                                             |
| O3  | `reserved_for_lead_id is null and sold_at is null`               | ídem                                     |                                                                                                                             |
| O4  | Ninguna final (cualquier estado); ninguna cotización en 90 días  | `quotes.office_vehicle_id`               |                                                                                                                             |
| O5  | `updated_at < now() - interval '90 days'` y `created_at` también | `office_vehicles`                        | En Oficina sí sirve: no hay recálculo masivo que lo pise (el precio se recalcula por unidad, al guardarla)                  |
| O6  | Ningún contacto web en 90 días                                   | `web_contact_requests.office_vehicle_id` |                                                                                                                             |

---

## 10. Permisos

Tres acciones con distinto grado de reversibilidad no tienen por qué tener el
mismo rol. La regla que las ordena: **quien puede deshacer, puede hacer lo
propio; lo irreversible es del que responde por el negocio.** Se expresan con
`get_my_role()`, como `delete_vehicle` hoy: las escrituras de vehículos
todavía no pasaron a RBAC, y sembrar claves nuevas sólo para esto dejaría dos
escrituras vecinas bajo dos mecanismos (el mismo razonamiento que dejó a las
fórmulas sin clave nueva, DECISIONES 2026-08-27). Migran juntas si llega la
Fase 4.

| Acción                                      | owner                                | admin  | asesor                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------- | ------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ver la papelera                             | Todo                                 | Todo   | Sólo sus lotes                                                                                                                                                                                                                                                                                                                                                              |
| Mandar a la papelera (uno)                  | Sí                                   | Sí     | Sólo un USA propio (`created_by`) **cuyo lote no contenga nada que el asesor no pudiera editar él mismo**: sin pagos (tabla sólo owner), sin finales (edición sólo admin), sin cotizaciones de otros, sin cliente vinculado (vincular es sólo admin), sin repuestos en curso (§7, B11: es una advertencia, y confirmarlas es de admin/owner). China y Oficina: no, como hoy |
| Confirmar advertencias de §7                | Sí                                   | Sí     | No                                                                                                                                                                                                                                                                                                                                                                          |
| Borrado por lotes                           | Sí                                   | Sí     | No                                                                                                                                                                                                                                                                                                                                                                          |
| Restaurar                                   | Todo                                 | Todo   | Sus lotes (por construcción, nunca contienen vínculos ni finales)                                                                                                                                                                                                                                                                                                           |
| Extender la retención de un lote (+30 días) | Sí                                   | Sí     | No                                                                                                                                                                                                                                                                                                                                                                          |
| **Purgar antes de tiempo**                  | Sí                                   | **No** | No                                                                                                                                                                                                                                                                                                                                                                          |
| Purga automática a los 30 días              | El job (`service_role`), sin usuario |

**Desde el cotizador USA (P4, 2026-10-31)** se restaura con la misma puerta: el botón
«Sacar de la papelera y reintentar» lo ven admin, owner y quien creó el **lote** de la
papelera (`vehicle_trash_lookup` espeja `trash_restore`). El creador del vehículo cuando lo
borró un admin ve «Pedile a un admin que lo restaure», como cualquier asesor sin acceso:
ese lote puede llevar pagos, finales o vínculos que él no podría haber mandado. Restaura
sólo esa raíz (`p_roots`), nunca el lote entero.

Por qué el admin puede mandar doscientos vehículos a la papelera y no puede
vaciarla: los 30 días existen para cubrir el error de **quien borra**, y el
que más borra es el admin. Si el mismo rol pudiera saltearse la retención, la
retención no protegería del caso para el que existe. Restaurar es la dirección
segura; por eso es igual o más amplio que borrar, nunca más angosto.

**Esa regla vive en `trash_purge_batch`, y sólo se cumple si es la única puerta.**
`_trash_purge_one` no comprueba quién llama (`p_actor` es un parámetro), así que
hasta `20261008220000` cualquier usuario autenticado —el bloqueado también— la
llamaba por `/rest/v1/rpc/_trash_purge_one` y purgaba un lote al instante, sin los 30
días y sin ser el dueño. Hoy sólo la ejecuta `service_role`: se llega por
`trash_purge_batch` (dueño) y `trash_purge_due` (job), las dos `SECURITY DEFINER` de
`postgres`. Lo mismo vale para los dos ayudantes que no comprueban nada,
`_trash_preview` y `_trash_traveling_quote_ids`: sus envoltorios (`trash_preview`,
`trash_bulk_candidates`, `trash_vehicles`) llevan el gate de rol. Una función interna
nueva de la papelera nace sin `EXECUTE` para `authenticated`. Red: `verify:leaks` F48 y
`test/sql-parity/cerrar-purga-directa.sql-parity.test.ts`.

La restricción del asesor endurece lo de hoy (`delete_vehicle` le deja borrar
un USA propio con cualquier cosa salvo cliente vinculado), y es a propósito:
con la papelera, borrar un vehículo arrastra sus pagos y cotizaciones, y "el
vehículo es mío" no alcanza para esconder la plata que carga el dueño.

---

## 11. Plan de despliegue por etapas

Dos invariantes de corte, uno por cada falla que no puede ver producción:

- **Sin basura publicada**: todo lector (vistas, funciones, RLS) filtra
  **antes** de que exista un camino para marcar una fila de China, Oficina o
  cotización. Los lectores entran primero, los escritores después.
- **Sin vehículos invisibles**: ninguna etapa marca filas, salvo por acción
  explícita de un usuario (etapa 5) o la adopción de filas que **ya** eran
  invisibles (etapa 6). Agregar un filtro sobre una columna que está en `NULL`
  en todas las filas no cambia nada, y cada migración lo prueba con un conteo
  en su cabecera.

| Etapa  | Qué entra                                                                                                                                                                                                                                                                                                                                                                                            | Qué ve producción                                                                                                                                                                                                                     | Cómo se revierte                                                                                       |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **0**  | Sin código. Medición de solo lectura en producción: vehículos USA con `deleted_at`, y por cada uno sus pagos, gastos, reservas, documentos, embarques, DUIs, ventas, cotizaciones (por `kind`/`status`), comprobantes y fichas de chat. El resultado va a DECISIONES                                                                                                                                 | Nada                                                                                                                                                                                                                                  | —                                                                                                      |
| **1**  | Migración sola con los valores de enum `vehicle_restored`, `vehicle_purged`                                                                                                                                                                                                                                                                                                                          | Nada                                                                                                                                                                                                                                  | Trivial                                                                                                |
| **2**  | `trash_batches` (RLS: `SELECT` admin/owner todo, asesor lo suyo; ninguna escritura), `storage_gc_queue` (sin políticas), columnas en las cuatro raíces (todas `NULL`), índices parciales, CHECK de par (`NOT VALID` en `vehicles`). `pnpm gen:types`                                                                                                                                                 | Nada: nadie lee ni escribe las columnas                                                                                                                                                                                               | Tablas y columnas huérfanas                                                                            |
| **3a** | Lectores de raíces y de la web: `deleted_at` en `web.vehiculos_china`/`_oficina`; `solicitar_asesor` contra `web.vehiculos`; políticas `RESTRICTIVE` de las cuatro raíces; las funciones de §1.2; los triggers de §5; **las tres redes** + `MANIFEST_*` + `pnpm gen:sql-snapshot`                                                                                                                    | **Idéntico** para China/Oficina/cotizaciones (columnas en `NULL`). Para USA, una mejora invisible: `solicitar_asesor` deja de etiquetar contactos con vehículos borrados                                                              | Revertir la migración; las redes quedan en rojo hasta volver a generar                                 |
| **3b** | Lectores de hijos: las `RESTRICTIVE` de padre de §2.2 y el `JOIN` en los notificadores de cron                                                                                                                                                                                                                                                                                                       | **El único cambio visible antes de la papelera**: los hijos de los USA ya borrados salen de `/finanzas`, del dashboard, de logística. Magnitud conocida por la etapa 0, avisada antes                                                 | `drop policy`                                                                                          |
| **4**  | TS de §1.4 (filtro del recálculo masivo, `.select()` en los updates, mensajes de 0 filas, placeholders de embeds, espejo de `web-visibility`)                                                                                                                                                                                                                                                        | Idéntico                                                                                                                                                                                                                              | Un commit                                                                                              |
| **5**  | Escritores: `trash_preview`, `trash_vehicles`, `trash_restore_preview`, `trash_restore`. `delete_vehicle` pasa a ser un lote de una raíz (sus llamadores siguen andando). Mueren el borrado duro de China/Oficina y los dos gates. UI de la papelera (`/vehiculos/papelera`), etiquetas de actividad, regla nueva en CLAUDE.md                                                                       | «Eliminar» manda a la papelera en los tres orígenes; restaurar funciona. **Nada se borra físicamente**: no hay purga                                                                                                                  | Volver a la versión anterior de las actions; lo marcado sigue escondido y restaurable por SQL          |
| **6**  | Adopción del legado: un lote `legacy` por cada USA con `deleted_at` (`created_by = deleted_by`, `created_at = deleted_at`, `purge_after = greatest(deleted_at, now()) + 30 días`); sus cotizaciones se suman por la regla de ancla (posible gracias a §5, que por eso va en 3a); una `opportunities` viva se corta y se anota (§2.4, igual que `trash_vehicles`); `VALIDATE` del CHECK de `vehicles` | Los USA borrados aparecen en la papelera; **sus cotizaciones desaparecen de los listados** (avisado); una oportunidad vinculada pasa a "sin vehículo" (avisado, preflight 2026-09-18). Nada se purga antes de 30 días desde el deploy | Desmarcar las cotizaciones del lote `legacy`, reconectar las oportunidades cortadas y borrar los lotes |
| **7**  | Chat (CHECK + FK `SET NULL`, §6.4) + render de ficha huérfana; `storage_object_refcount` y `cleanupOrphan*` usándolo; `trash_purge_due`, `_trash_purge_one`, `trash_purge_batch` (dueño); `trash-storage-gc`; los dos jobs de `pg_cron` **creados inactivos**                                                                                                                                        | **Nada se purga.** La cabecera trae la consulta de lotes vencidos y el `cron.alter_job(…, active := true)`: prenderlo es decisión del dueño, como las subastas en `20260802130003`                                                    | Dejar los jobs inactivos                                                                               |
| **8**  | `trash_bulk_candidates` + UI de borrado por lotes                                                                                                                                                                                                                                                                                                                                                    | Capacidad nueva                                                                                                                                                                                                                       | Ocultar la entrada                                                                                     |

Notas de las etapas con trampa:

- **3a antes que 5, siempre.** Si la UI de papelera llegara antes que el filtro
  de las vistas, el primer vehículo de China que alguien borre queda publicado
  (§1.1). Por eso 3a no es "limpieza previa": es el precondicional.
- **3a y los triggers.** Van con los lectores, no con los escritores, porque la
  etapa 6 corre como migración (sin `auth.uid()`) y marca cotizaciones finales:
  sin §5 aplicado, aborta en la primera.
- **`quotes_reject_trashed_anchor` (etapa 5) sólo rechaza un re-anclaje real,
  no un touch.** El trigger original (`20260918140000`) comparaba solo `NEW`,
  así que cualquier `UPDATE` que incluyera `vehicle_id`/`catalog_vehicle_id`/
  `office_vehicle_id` en el `SET` —aunque no cambiara el valor— se rechazaba
  igual que un re-anclaje real a un vehículo en la papelera (así dispara un
  trigger `BEFORE UPDATE OF <cols>` en Postgres: por presencia en el `SET`,
  no por cambio de valor). Eso rompía `updateQuote()` (incluye siempre
  `vehicle_id`) para cualquier cotización viva cuyo ancla hubiera quedado en
  la papelera, y de paso tumbaba `rbac-smoke --check`. Corregido en
  `20261001110000` agregando `NEW.* IS DISTINCT FROM OLD.*` a cada chequeo —
  ver `docs/DECISIONES.md`, 2026-10-01.
- **3b es la única con cambio visible sin acción del usuario**, y es un
  arreglo, no una regresión — pero mueve números de meses cerrados. Por eso va
  separada y con la etapa 0 medida. **Medida el 2026-09-18: cero** hijos bajo
  los seis USA borrados de producción, así que la 3b entró sin cambio visible
  (`docs/DECISIONES.md`). Su migración aborta si en la base donde corre eso
  deja de ser cierto.
- **7 y el primer lote.** El primer lote en vencerse después de prender el job
  conviene que sea uno chico y conocido (un vehículo de prueba mandado a la
  papelera a propósito): es la prueba de punta a punta que ningún test da —
  filas borradas, objetos borrados, un objeto compartido **no** borrado,
  auditoría escrita. **Hecha el 2026-09-18 contra la base local**
  (`docs/DECISIONES.md`, «etapa 7»), con un lote fabricado a propósito: 21
  comprobaciones en verde, incluida la del objeto compartido que sobrevive y
  la de correr la purga dos veces. Falta repetirla en producción con el
  primer lote real, **antes** de prender el job.

Después de cada etapa: `pnpm typecheck` + `pnpm run lint` + `pnpm build` en
cero; en 2, 3a, 3b, 5, 6 y 7 además `pnpm gen:types` y `pnpm gen:sql-snapshot`.
`docs/rbac/baseline.csv` ya estaba desactualizado (`docs/PLAN.md`); las
políticas nuevas suman deriva y conviene regenerarlo en 3b.

---

## 12. La decisión más riesgosa, con su alternativa

De todo lo anterior, la que más compromete es **§2.2: cómo sabe el resto del
sistema que un hijo está en la papelera**. No es la más irreversible —ésa es
la purga, y la purga casi no tiene debate: por lote, en subtransacción, con el
job apagado hasta que el dueño lo prenda—. Es la que tiene contras reales de
los dos lados y la que, equivocada, falla **en silencio**: números de
`/finanzas` corridos, un documento que falta en una carpeta, un pago que vuelve
de la papelera cuando no debía. Toca las políticas de una docena de tablas y
el cuerpo de una docena de funciones.

### Alternativa A — Raíces marcadas, hijos derivados del padre (la recomendada)

Sólo las cuatro raíces llevan `deleted_at` + `trash_batch_id`. Los hijos no se
escriben; una política `RESTRICTIVE` con `EXISTS` al padre los esconde.

**Contras reales:**

- **Un `EXISTS` más por fila** en lecturas calientes (pagos del mes, gastos,
  documentos de logística). Es una búsqueda por PK, barata, pero hay que
  medirla a escala con un script tipo `verify:chain-scale`, no suponerla.
- **Las funciones `DEFINER` no lo heredan.** Cada una que lea un hijo sin pasar
  por el padre necesita su `JOIN` a mano. La Red 2 obliga a decidir, pero no
  prueba que la decisión sea correcta.
- **Es invisible en la fila.** Alguien que depura un pago ve `deleted_at` en
  `NULL` y no entiende por qué no aparece. El nombre de la política ayuda; no
  alcanza.
- **Cambia el pasado** (etapa 3b): los hijos del legado salen de los números de
  meses cerrados.
- **Tiene una excepción**: las tablas de imágenes quedan abiertas por el
  refcount. Una excepción es una regla que alguien puede romper; la Red 3 la
  fija, pero existe.

### Alternativa B — Todo marcado

Cada fila hija también recibe `trash_batch_id` al entrar, y cada política y
cada función filtra su columna local.

**Contras reales:**

- **Escrituras fantasma en tablas de plata.** Marcar pagos dispara
  `log_payment_changes`: una fila `vehicle_payment_updated` por pago en la
  bitácora del dueño, por algo que nadie editó. Habría que enseñarle §5 a cada
  trigger de cada hija, no a tres.
- **Dos "borrado" en la misma fila.** `vehicle_payments`, `vehicle_follow_ups`,
  `vehicle_documents` y `vehicle_expenses` ya tienen `deleted_at` con otra
  semántica (borrado suave a mano). Todo lector filtra dos columnas, y un
  restaurar que se equivoque de columna **resucita** un pago que el dueño había
  borrado — el caso exacto que el enunciado prohíbe.
- **Concurrencia.** Un pago que se registra en otra pestaña mientras corre la
  RPC no queda marcado: vivo, colgando de un padre invisible, contando en
  `/finanzas`.
- **Volumen.** Un lote de 200 vehículos son miles de `UPDATE` con lock de fila
  sobre las tablas de finanzas, en una transacción.
- **No arregla el legado** sin un backfill de hijos, con los mismos triggers.

**A favor de B, y es real**: depurar es obvio (la fila dice en qué lote está),
no hay `EXISTS`, y una función `DEFINER` filtra por una columna propia sin
`JOIN`.

### Recomendación: A, con tres guardarraíles

1. **La Red 3** fija por nombre cada política `RESTRICTIVE` de padre y la
   excepción de imágenes; unificarlas "por prolijidad" es rojo.
2. **La Red 2** convierte cada función `DEFINER` nueva que lea un hijo en una
   decisión escrita.
3. **La medición a escala** de la etapa 3b es condición para mergearla, no un
   después.

El argumento de fondo: en A, el estado "en la papelera" vive en **un** lugar
por vehículo, y todo lo demás se deduce. En B vive en cientos de filas que
tienen que coincidir entre sí, y la forma natural de que dejen de coincidir —un
`INSERT` concurrente, un restaurar que confunde las dos columnas— es
exactamente la falla que la papelera existe para no tener. Donde A no alcanza
(cotizaciones: sin padre único), se marca; en todo lo demás, se deduce.

---

## 13. Fuera de alcance, y hallazgos colaterales

**Fuera de alcance:**

- **Borrar una cotización suelta** sigue siendo `delete_quote`, duro, como
  hoy: la política decidida es de vehículos. Lo único que cambia es que
  `delete_quote` rechaza una cotización que está en un lote (§1.2).
- **Fusionar** un vehículo restaurado con el que ocupó su lote (§8.1).
- **Cerrar la carrera del dedupe** en `uploadImageByHash` (§4.2).
- **Notificaciones con destino escondido**: la campanita sigue enlazando a un
  404 durante 30 días. Resolverlo es un resolvedor de destinos en
  `notificaciones`, no parte de la papelera.
- **Aviso previo a la purga** («tu lote se purga en 3 días»): deseable, no
  necesario para ninguna etapa.

**Hallazgos colaterales** (existen hoy, sin la papelera):

- `web.solicitar_asesor` no filtra `vehicles.deleted_at`: una ficha USA
  cacheada de un vehículo ya borrado sigue generando contactos etiquetados con
  él. Lo cierra la etapa 3a.
- Los hijos de un USA borrado cuentan en `/finanzas`, el dashboard, embarques,
  el estado de tributos de una DUI (que marca «Vencido en aduana» a sus
  hermanos **vivos**) y el throughput (§1.5). Lo cierra la etapa 3b.
- `create_reservation`, `confirm_reservation` y `link_vehicle_to_lead` aceptan
  un vehículo borrado.
- `delete_quote` chequea fichas de chat con `deleted_at IS NULL`, pero el FK
  `RESTRICT` mira **todas** las filas: si la única ficha que la referencia fue
  borrada suave, el guard pasa y el `DELETE` devuelve un `23503` crudo. El
  comentario de ese mismo guard, sobre comprobantes, explica por qué no hay que
  filtrar; el de chat hace lo contrario. Con la etapa 7 (`SET NULL`) deja de
  importar.
- CLAUDE.md dice que hay cinco buckets; hay ocho.
- `supabase/migrations/` tenía un solo archivo con `cron.schedule`
  (`20260911100000`, los dos jobs de `web`), y la base local tenía sólo esos
  dos en `cron.job`; la etapa 7 suma los dos de la papelera, **inactivos**.
  Los jobs de logística y subastas que `logistica/README.md` atribuye a
  `20260802130003` siguen sin estar en las migraciones actuales. Antes de dar
  por hecho que `pg_cron` corre algo más en producción, verificarlo allá.

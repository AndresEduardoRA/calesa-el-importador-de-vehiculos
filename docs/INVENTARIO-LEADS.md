# Inventario — vista de lista de leads (pre-rediseño)

**Propósito**: mapa de solo-lectura de cómo está construida hoy la lista de
leads (`/leads`), levantado antes de un rediseño. No implica cambios; es
snapshot al 2026-08-28.

## 1. Componente de lista y componente de card

- **Página**: `src/features/leads/components/leads-list-view.tsx` —
  `LeadsListView` (líneas 25-70), Server Component `async`. Resuelve el
  primer lote de datos y se lo pasa a `LeadsListClient`.
- **Lista**: `src/features/leads/components/leads-list.tsx` — componente
  `LeadsListClient` (líneas 53-475), `'use client'`. Itera con
  `acc.leads.map(...)` en la línea 283, donde `acc` es el estado acumulado
  (interfaz `Accumulated`, líneas 43-51) que crece con scroll infinito.
- **Card individual**: **no es un componente separado**. Está inline dentro
  del mismo `.map()` de `leads-list.tsx`, líneas 307-415, envuelta en un
  `<Card>` de `@/components/ui/ui` (línea 7). Cada card vive dentro de un
  `<div role="button">` (líneas 289-306) que abre el drawer de detalle
  (`setSelectedId(lead.id)`) al hacer click/Enter.
- Sub-piezas delegadas a componentes propios dentro de la card:
  `LeadOriginBadge` (línea 323), `TagPill` (línea 331),
  `LeadCardFollowUpPreview` (línea 378), y los tres iconos de acción
  (`LeadFavoriteButton`, `LeadStrikethroughButton`, `AddFollowUp` — líneas
  389-412, ver §5).
- Carga incremental: `IntersectionObserver` sobre `sentinelRef` (líneas
  165-182) dispara `loadMore()` (líneas 119-160), que llama a la server
  action `loadMoreLeads` (`src/features/leads/actions.ts`) y agrega el lote
  a `acc.leads` sin duplicar por `id`.

## 2. Tipo/DTO de la card

**`LeadSafe`** — `src/types/database.ts:207-227`:

```ts
export type LeadSafe = Omit<
  Tables<'leads_safe'>,
  | 'id'
  | 'full_name'
  | 'type'
  | 'created_by'
  | 'created_at'
  | 'updated_at'
  | 'is_struck_by_me'
  | 'is_favorite_by_me'
> & {
  id: string
  full_name: string
  type: LeadType
  created_by: string
  created_at: string
  updated_at: string
  is_struck_by_me: boolean
  is_favorite_by_me: boolean
}
```

Es un `Omit` sobre `Tables<'leads_safe'>` (vista de Postgres, tipo generado
en `database.generated.ts:5072-5116`) que estrecha 8 campos nullable a su
tipo real no-nulo; el resto viene tal cual del generado.

| Campo                    | Tipo real                                                                                   | Naturaleza                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `id`                     | `string`                                                                                    | UUID plano                                                                                   |
| `full_name`              | `string`                                                                                    | string suelto                                                                                |
| `type`                   | `LeadType` = `'lead' \| 'prospect' \| 'client'`                                             | enum Postgres (texto, no numérico)                                                           |
| `created_by`             | `string`                                                                                    | UUID plano                                                                                   |
| `created_at`             | `string`                                                                                    | timestamp ISO crudo                                                                          |
| `updated_at`             | `string`                                                                                    | timestamp ISO crudo                                                                          |
| `is_struck_by_me`        | `boolean`                                                                                   | derivado (`EXISTS` correlacionado en la vista)                                               |
| `is_favorite_by_me`      | `boolean`                                                                                   | derivado (ídem)                                                                              |
| `address`                | `string \| null`                                                                            | string suelto                                                                                |
| `age`                    | `number \| null`                                                                            | numérico plano                                                                               |
| `city`                   | `string \| null`                                                                            | string suelto                                                                                |
| `country`                | `string \| null`                                                                            | string suelto                                                                                |
| `creator_seq`            | `number \| null`                                                                            | numérico plano (correlativo por asesor)                                                      |
| `gender`                 | `string \| null`                                                                            | string suelto (no enum tipado; `text` con CHECK en BD)                                       |
| `last_follow_up_at`      | `string \| null`                                                                            | timestamp ISO **crudo** — se formatea recién en el componente (§4a), NO viene pre-formateado |
| `last_follow_up_summary` | `string \| null`                                                                            | string libre                                                                                 |
| `last_follow_up_type`    | `FollowUpType \| null` = `'meeting'\|'call'\|'whatsapp'\|'email'\|'visit'\|'note'\|'other'` | enum Postgres                                                                                |
| `notes`                  | `string \| null`                                                                            | string suelto                                                                                |
| `origin`                 | `string \| null`                                                                            | string suelto (FK a `lead_origins.key`, ya no enum)                                          |
| `origin_color`           | `string \| null`                                                                            | string derivado (color para el badge)                                                        |
| `origin_icon_name`       | `string \| null`                                                                            | string derivado (nombre de ícono)                                                            |
| `origin_label`           | `string \| null`                                                                            | string derivado (label legible)                                                              |
| `phone_visible`          | `boolean \| null`                                                                           | booleano derivado (permiso de visibilidad)                                                   |
| `primary_phone`          | `string \| null`                                                                            | string suelto                                                                                |

No hay ningún campo de monto en este DTO, ni enums numéricos (los dos enums,
`type` y `last_follow_up_type`, son uniones de strings de Postgres).

## 3. Origen del objeto `lead`

- **Query**: `getLeadsList()` — `src/features/leads/queries/leads-list.ts:54-283`
  (`'server-only'`, no es mutación pese al nombre de sección).
- **Tablas/vistas/RPC consultadas**:
  - `leads_safe` (vista) — línea 146, rama sin búsqueda.
  - RPC `search_leads` — líneas 86-89, rama con búsqueda (`q` presente);
    `RETURNS SETOF public.leads_safe` (definido en
    `supabase/migrations/20260824040742_remote_schema.sql:4004`), hereda
    todos los campos calculados de la vista.
  - `opportunities` — líneas 228-233, batch fetch del conteo de
    oportunidades abiertas.
  - `profiles` — líneas 245-249, nombres de creador (solo si `isAdmin`).
  - `lead_tag_assignments` — línea 256-260 y en `getTagIdsByLead`
    (líneas 294-297).
- **Mapper en TypeScript**: no existe uno para el lead en sí — la fila de
  `leads_safe`/`search_leads` llega casi tal cual vía `.returns<LeadSafe[]>()`
  (línea 216) o cast `as LeadSafe[]` (línea 90). Lo que sí se ensambla en TS
  es `LeadsListResult`, que agrega los mapas auxiliares (`oppCountMap`,
  `creatorNames`, `tagsByLead`) que la card combina al renderizar.
- **Vista SQL `leads_safe`**: definida/actualizada en
  `supabase/migrations/20260827050000_leads_last_follow_up_preview.sql:70-101`.
  Ya precalcula en SQL: `primary_phone` (función `get_lead_phone(id)`,
  línea 73), `phone_visible` (`EXISTS` contra `lead_advisors`, líneas 74-76),
  `is_struck_by_me` (`EXISTS` contra `lead_strikethroughs` correlacionado con
  `auth.uid()`, líneas 90-92, introducido en
  `20260827040000_lead_strikethrough.sql:138-140`), `is_favorite_by_me`
  (`EXISTS` contra `lead_favorites`, líneas 93-95).
- **Paginación incremental**: server action `loadMoreLeads`
  (`src/features/leads/actions.ts`), invocada desde `leads-list.tsx:123`,
  reutiliza la misma `getLeadsList`.
- Nota aparte: el buscador global usa un RPC distinto, `search_leads_scoped`
  (`supabase/migrations/20260828100000_search_leads_scoped_identifier_floor.sql:43-96`),
  que también lee `leads_safe` pero proyecta un subset de columnas sin
  follow-up ni struck/favorite — no es el que alimenta esta lista.

## 4. Cálculo de los valores derivados

**a) "Hace X días" del último seguimiento**

- Dato crudo `last_follow_up_at`: columna denormalizada en `leads`,
  mantenida por triggers SQL — `update_last_follow_up()` (AFTER INSERT en
  `follow_ups`, `20260827050000_leads_last_follow_up_preview.sql:24-37`) y
  `resync_last_follow_up()` (AFTER UPDATE, líneas 43-63, resincroniza si se
  edita el resumen del seguimiento más reciente).
- El **texto relativo** ("hace 3 días") se formatea en **TypeScript**:
  `relativeTime()` en `src/lib/dates.ts:60-82` (usa `date-fns`
  `formatDistanceToNow`, locale `es`), invocada desde
  `src/features/leads/components/lead-card-follow-up-preview.tsx:41`.
- Base en SQL (trigger), formateo del texto en TypeScript.

**b) Estado visto/no visto**

- No viene de la BD — es 100% cliente, en `localStorage`, vía
  `src/lib/visited-store.ts`: `markVisited(kind, id)` (líneas 202-220) y el
  hook `useVisitedSnapshot()` (líneas 306-308).
- Uso: `leads-list.tsx:286-287` (`visited.at('lead', lead.id)`), pintado con
  `visitedCardClass`/`visitedTitleClass`/`VisitedDot`/`VisitedBadgeSlot`
  (`src/components/ui/visited.tsx`).

**c) Conteo de oportunidades asociadas**

- Se calcula en **TypeScript**, con una query por lote, no una subquery en
  `leads_safe`: `leads-list.ts:227-238` trae filas de `opportunities`
  filtradas por `lead_id IN (...)`, `status = 'open'`, `deleted_at IS NULL`,
  y arma un `Map<lead_id, count>` en un loop JS (líneas 235-237).
- Consumo: `leads-list.tsx:284` (`acc.oppCounts.get(lead.id) ?? 0`),
  renderizado en línea 336-338 (`{openOpps} oport.`) como badge neutro (el
  código lo marca explícitamente como "contador, no estado").

**d) Monto mostrado en la card**

- **No hay ningún monto en la card de la lista de leads** — confirmado por
  grep (`monto`, `amount`, `fmtUsd`, columnas de cotización: cero hits en
  `leads-list.tsx`).
- El único monto relacionado a un lead vive un nivel más adentro, en la
  pestaña de cotizaciones del drawer de detalle:
  `lead-quick-drawer/cotizaciones-tab.tsx:156` y
  `lead-detail-sections/quote-history-card.tsx:120`, ambos con
  `fmtUsd(quote.computed_total_usd_blue)` — columna ya calculada del lado de
  la cotización; TS solo formatea moneda.

## 5. Los tres iconos de acción

Ubicados en `leads-list.tsx:385-413`, dentro de un
`<div onClick={(e) => e.stopPropagation()}>` para no disparar la apertura
del drawer al hacer click en ellos.

### a) Estrella / favorito — `LeadFavoriteButton`

- Uso: `leads-list.tsx:389-392`.
- Componente: `src/features/leads/components/lead-favorite-button.tsx`.
- Handler `onClick` (líneas 53-70): update optimista de estado local, luego
  server action **`toggleLeadFavorite(leadId)`**
  (`src/features/leads/actions.ts:615-630`) → RPC `toggle_lead_favorite`
  (línea 619) → `revalidatePath('/leads/${leadId}')` (línea 628, **nunca**
  `/leads` — comentario explícito en líneas 608-613 para no romper el
  acumulador de scroll infinito). Si falla: revierte estado optimista +
  `toast.error`.

### b) Tachar / descartar — `LeadStrikethroughButton`

- Uso: `leads-list.tsx:393-397`.
- Componente: `src/features/leads/components/lead-strikethrough-button.tsx`.
- Handler `onClick` (líneas 34-48): update optimista, server action
  **`toggleLeadStrikethrough(leadId)`**
  (`src/features/leads/actions.ts:638-653`) → RPC
  `toggle_lead_strikethrough` (línea 642) → revalida solo
  `/leads/${leadId}`. Al confirmar, dispara `onToggled?.(resolved)` →
  `onStrikeToggled` en `leads-list.tsx:220-240`: si el filtro "ocultar
  tachados" está activo, saca el lead de la lista local; si no, reordena
  poniendo los tachados al final — todo sin `router.refresh()`.

### c) Tercer ícono — `AddFollowUp` (modo compacto)

- Uso: `leads-list.tsx:398-412`, con `compact`, `refresh={false}` y una
  prop `action` inline.
- Componente:
  `src/features/leads/components/lead-detail/add-follow-up.tsx`.
- Click abre un modal local (`setOpen(true)`, línea 94) — no llama al
  backend todavía.
- Al enviar el formulario del modal (`submit`, líneas 60-87) → llama a la
  prop `action(fd)` (línea 72), que en `leads-list.tsx:401` invoca la server
  action **`addFollowUp`** (`src/features/leads/actions.ts:292-326`) →
  `insert` en `follow_ups` → `revalidatePath('/leads/${leadId}')`. Como
  `refresh={false}`, no hay `router.refresh()`; en su lugar el callback
  parchea el estado local vía **`patchLead`**
  (`leads-list.tsx:207-212`), que actualiza in-place la fila en
  `acc.leads` sin releer del servidor.

## 6. Estilos

**Tailwind puro** (utility-first) + un puñado de clases de componente
(`.card`, `.badge`, `.badge-pine/copper/rust`) declaradas con `@apply` en
`src/app/globals.css`. No hay CSS Modules ni styled-components en esta
feature.

- Contenedor de grilla: `leads-list.tsx:282` — `<div className="grid gap-3">`.
- Card: usa `Card` de `src/components/ui/ui.tsx:5-13` (`cn('card', className)`).
  Ejemplo concreto (`leads-list.tsx:307-309`):
  ```
  className={`flex flex-col gap-3 p-4 transition-colors hover:border-(--color-copper) sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 ${struckCardClass(...) || visitedCardClass(...)}`}
  ```
  Usa la sintaxis Tailwind v4 `hover:border-(--var)` para tokens del tema
  inline.
- Tokens del tema (`src/app/globals.css`): bloque claro líneas 77-130
  (`--color-paper`, `--color-ink`, `--color-ink-soft`, `--color-ink-faint`,
  `--color-copper`, `--color-pine`, `--color-rust`, y los `-ink` para texto:
  `--color-pine-ink`/`--color-copper-ink`/`--color-rust-ink`, líneas
  108-110; también `--color-visited`/`-soft` líneas 115-116); overrides
  modo oscuro líneas 217-233; `.card` líneas 297-301; `.badge`/variantes
  líneas 501-523.
- Uso específico en la card: `hover:border-(--color-copper)` (línea 308,
  acento hover), `text-(--color-ink-faint)` (metadatos, líneas 340/346/367/
  375/425/434), `text-(--color-ink-soft)` (teléfono/ciudad, línea 354),
  `text-(--color-rust)` (mensaje de error de "cargar más", línea 429),
  `--color-visited`/`-soft` vía `visitedCardClass`/`visitedTitleClass`
  (`src/components/ui/visited.tsx:136-143`).
- **Importante**: la card de lista **no usa** `.badge-pine/copper/rust`. El
  badge de tipo (`LeadTypeBadge`, `ui.tsx:66-105`) y el de origen
  (`LeadOriginBadge`, líneas 32-45) pintan con `style` inline referenciando
  variables CSS directamente, no con esas clases. `.badge-pine/copper/rust`
  sí se usan en otras partes de la feature (`opportunities-panel.tsx:29-30`,
  `quote-history-card.tsx:108`, `cotizaciones-tab.tsx:131`), pero no acá. El
  contador de oportunidades abiertas (línea 336-338) es un `badge` genérico
  sin color, marcado en el código como "neutro, es un contador no un
  estado".

## 7. Reutilización de la card/tipo en otras vistas

- **Kanban de oportunidades** (`src/features/oportunidades/`): reutiliza el
  tipo `LeadSafe` (import en `opportunities-board.tsx:7`) y el subcomponente
  `LeadCardFollowUpPreview` (línea 30, uso 324-329), pero **arma su propia
  card** — no reutiliza la card de `leads-list.tsx`. Los datos llegan vía
  `src/features/oportunidades/queries/pipeline-board.ts:84-91`
  (`.from('opportunities').select('*, lead:leads_safe!inner(...), ...')`) y
  se remapean a un tipo propio `OppForBoard` (aplanado: `leadName`,
  `leadPhone`, `isStruckByMe`, `lastFollowUpAt`…), no es `LeadSafe`
  directamente.
- **Drawer de detalle**: `LeadQuickDrawer`
  (`src/features/leads/components/lead-quick-drawer/`) es compartido —
  importado tanto por `leads-list.tsx:20` como por
  `opportunities-board.tsx:12`.
- **Buscador global** (`src/features/buscador/`): **no reutiliza** nada de
  esto. Tipo propio `GlobalSearchLead`
  (`src/features/buscador/types.ts:24-32` — solo `id, full_name, city,
creator_seq, origin_label, origin_color, origin_icon_name`, sin
  follow-up/oportunidades/visto/tachado) y fila propia
  `global-search-lead-row.tsx:24-77`, que evita explícitamente reusar
  `LeadOriginBadge` (comentario líneas 16-23) por incompatibilidad de
  props. Fuente: RPC `search_leads_scoped`
  (`src/features/buscador/queries/global-search.ts:86`).
- **Otros imports de `LeadSafe`** (sin reusar la card):
  `src/features/logistica/components/vehicle-drawer/relaciones-tab.tsx:22` y
  `.../relations/lead-view.tsx:6` (panel de relaciones del vehículo);
  `src/features/vehiculos/components/vehicle-detail/vehicle-interests.tsx:9`,
  `vehicle-reservations.tsx:11`, `lead-linker.tsx:9`, y
  `src/features/vehiculos/queries/vehicle-detail.ts:9,95`;
  `src/features/cotizaciones/components/quote-client-tab.tsx:28` y
  `src/features/cotizaciones/queries/quote-leads.client.ts:3` (usa
  `Pick<LeadSafe, 'id'|'full_name'|'type'>`, no el objeto completo).
- **Vista mobile**: no hay una card ni tipo separado para mobile. El único
  hit es un comentario en `lead-quick-drawer-body.tsx:12` aclarando que el
  mismo `LeadQuickDrawer` se usa también desde el cotizador en mobile
  (maestro-detalle) — es el mismo drawer responsive, no otra card.

## 8. Estados no felices existentes

- **Carga (loading)**:
  - Inicial: `LeadsListView` es Server Component `async`
    (`leads-list-view.tsx:25-70`) — sin skeleton visible, sin
    `loading.tsx` en la ruta (`src/app/(dashboard)/leads/` solo tiene
    `page.tsx` y `[id]/page.tsx`) y sin `<Suspense>` envolviendo la vista.
  - Incremental (scroll infinito): estado `loading` (`leads-list.tsx:96`),
    spinner (líneas 433-437, `<Loader2 className="animate-spin">` +
    "Cargando…"), más botón "Cargar más" de respaldo (líneas 441-449).
- **Vacío**: sí, componente dedicado. `leads-list-view.tsx:41-55` — si
  `leads.length === 0`, retorna `<EmptyState>` (`src/components/ui/ui.tsx:
171-194`) con ícono `Users`, título "Sin leads", descripción y botón
  `NewLeadButton`.
- **Error**: solo para la paginación incremental, no para la carga inicial.
  No hay `error.tsx` en la ruta ni try/catch visible en `page.tsx` alrededor
  de la query inicial. Para "cargar más": estado `failed`
  (`leads-list.tsx:97`), seteado en el `.catch()` de `loadMore` (líneas
  149-154), mensaje visible en rojo (líneas 428-432, "No se pudieron cargar
  más leads.") y el botón cambia a "Reintentar" (línea 447).
- **Sin permiso**: no existe como estado visible — el control de acceso es
  silencioso, a nivel de datos. `src/features/leads/queries/lead-scope.ts:
134-148` (`getLeadsListScope`) determina `isAdmin`/`advisorScopeId`; si no
  es admin, el listado se acota a los leads propios (`getOwnedLeadIds`,
  líneas 80-116) sin ningún mensaje. El único "acceso denegado" real es a
  nivel de sesión, previo a esta vista: `requireProfile()`
  (`src/features/auth/lib/auth.ts:29-35`) redirige a `/auth/login` o
  `/bloqueado`. No hay texto de "permiso"/"acceso"/"403" dentro de
  `leads-list.tsx`, `leads-list-view.tsx` ni `page.tsx`.

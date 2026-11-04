# Leads

## Propósito

Gestión de clientes potenciales (leads): alta/edición, teléfonos, seguimientos
(follow-ups), etiquetas, vehículos de interés, oportunidades comerciales
asociadas, historial de cotizaciones, compartir un lead con otros asesores y
transferir su propiedad. Es el CRM central; se conecta con `vehiculos`,
`cotizaciones` y `oportunidades`.

## Estructura de carpetas

```
leads/
├── types.ts                         # LeadsView, ActionResult, OppWithPipelineStage, PipelineOption
├── actions.ts                       # todas las mutaciones ('use server'): createLead, updateLead, addFollowUp, createOpportunity, changeOpportunityState, tags, share/transfer + tres lecturas (searchLeads, loadMoreLeads, loadLeadsUpToPage)
├── queries/                         # lecturas server-only, salvo los *.client.ts (fetch on-demand desde el browser)
│   ├── leads-list.ts                #   getLeadsList (un lote de 50 + filtros; con `toPage`, el rango 1..N de un tirón) — la página (lote 1), loadMoreLeads (resto) y loadLeadsUpToPage (salto de restore)
│   ├── lead-detail.ts               #   getLeadDetail (lead + opps + interests + tags + leadPhones…; YA NO incluye follow-ups ni cotizaciones) → tipo LeadDetail
│   ├── lead-follow-ups.ts           #   getLeadFollowUps (paginado + búsqueda, server) — tab "Actividad" del detalle
│   ├── lead-follow-ups.client.ts    #   fetchLeadFollowUps (paginado + búsqueda, vía browser) — tab "Seguimientos" del drawer del listado
│   ├── lead-quote-history.ts        #   getLeadQuoteHistory (paginado + búsqueda, server) — tab "Cotizaciones" del detalle
│   ├── lead-quote-history.client.ts #   fetchLeadQuoteHistory (paginado + búsqueda, vía browser) — tab "Cotizaciones" del drawer del listado
│   ├── lead-phones.ts               #   getLeadPhones (server-only)
│   ├── lead-phones.client.ts        #   fetchLeadPhones (mismo RPC vía cliente browser; fetch on-demand desde el drawer del listado)
│   ├── lead-tags.ts                 #   getMyLeadTags, getLeadTagAssignments
│   ├── lead-favorites.ts            #   isLeadFavorite (detalle)
│   ├── lead-favorites.client.ts     #   fetchLeadFavoriteStatus (la estrella del drawer se autoabastece)
│   └── lead-scope.ts                #   ownedLeadsOrFilter (ámbito como predicado, listado y tablero); getOwnedLeadIds (UN lead: detalle/canWriteLead)
├── lib/                             # follow-up-format.tsx (FOLLOW_UP_ICON), latest-quote-amount.ts (el monto de la tarjeta: la cotización más reciente, con desempate), lead-origin.ts, leads-filters.ts (FilterBar compacto), leads-filter-schema.ts (panel del listado + buildLeadsFilterKey), leads-list-range.ts (rango de paginación/salto), list-scroll-restore.ts (posición guardada en sessionStorage), lead-draft.ts, gender-label.ts (puros)
├── stores/                          # lead-draft-store.ts (Zustand + persist en sessionStorage; borrador de crear)
└── components/
    ├── new-lead-button.tsx          # botón + Modal, alta (lead-form.tsx en modo create)
    ├── edit-lead-button.tsx         # botón + Modal, edición (lead-form.tsx en modo edit)
    ├── lead-favorite-button.tsx     # LeadFavoriteButton: estrella de favorito (privado por usuario); drawer y detalle
    ├── leads-view-tabs.tsx          # LeadsViewTabs: conmutador ?vista=lista|oportunidades (SegmentedControl)
    ├── leads-list-view.tsx          # LeadsListView: vista "lista" (sirve el primer lote), Server Component
    ├── leads-list.tsx               # LeadsListClient: grid de cards con carga progresiva + lead-quick-drawer/ (ver abajo)
    ├── lead-quick-drawer/           # drawer con tabs: lead-quick-drawer.tsx (dueño del estado) + resumen-tab, seguimientos-tab, cotizaciones-tab + index.ts (barrel)
    ├── lead-form.tsx + lead-form/   # form plano (entry delgado) + partes: use-lead-form (hook dueño del estado), contact-fields, aux-phones, details-fields, form-section, pill, types
    ├── lead-combobox.tsx            # LeadCombobox (botón + drawer buscable, API pública)
    ├── lead-origin-badge.tsx · lead-tags-panel.tsx
    ├── lead-detail/                 # 6 componentes interactivos ('use client') + follow-up-detail (render puro) + index.ts (barrel)
    │   ├── acquire-button · add-follow-up · edit-follow-up-button · follow-up-detail
    │   ├── opportunities-panel · vehicle-interests-panel
    │   ├── share-manager · transfer-ownership-button
    └── lead-detail-sections/        # 7 piezas server de solo lectura + index.ts (barrel) — página completa /leads/{id}
        ├── lead-contact-card        #   LeadContactCard — Card propia, siempre visible (nombre, badges, tags, teléfono, notas resumidas, último contacto)
        ├── lead-personal-data · lead-notes · lead-meta   # fragmentos SIN Card propia — pensados para ir dentro de AccordionSection
        ├── follow-ups-card          #   FollowUpsCard — renderer puro (sin paginación propia, ver Flujo de datos)
        ├── quote-history-card       #   QuoteHistoryCard — renderer puro (ídem)
        └── linked-vehicles-card
```

## Flujo de datos

Dos rutas bajo `src/app/(dashboard)/leads/`, ambas Server Components que
delegan en `queries/`. Alta y edición no son rutas propias: son modales
(`new-lead-button.tsx` / `edit-lead-button.tsx`) que envuelven `lead-form.tsx`.

- **`page.tsx`**: cascarón delgado con **dos vistas conmutables por
  `?vista=`** (`LeadsViewTabs`), `lista` por defecto:
  - `vista=lista` → `leads-list-view.tsx` (`LeadsListView`, Server Component
    de esta feature).
  - `vista=oportunidades` → `OpportunitiesView`
    (`@/features/oportunidades/components/opportunities-view`), el embudo
    kanban, que ya no tiene ruta propia. Lee su `?pipeline=` de la misma URL.

  `LeadsListView`: `getLeadsList({ page: 1, ... })` (filtros de
  `lib/leads-filter-schema.ts`) → `leads-list.tsx`. `getLeadsList` también
  devuelve `oppCountMap`, `creatorNames` y `tagsByLead` (usados en la card),
  acotados al lote. El botón "Nuevo lead" abre `new-lead-button.tsx`.

  **Carga progresiva (esta vista ya no tiene `?page=`).** La página sirve solo
  el primer lote de 50 (`LEADS_LIST_PAGE_SIZE`); `LeadsListClient` es el dueño del acumulado y pide los
  siguientes con la server action `loadMoreLeads(searchParams, page)`,
  disparada por un `IntersectionObserver` sobre un centinela con 600 px de
  margen (más un botón "Cargar más" de respaldo, para teclado y para cuando la
  lista no llega a llenar el viewport). Lo que hay que saber:

  - **El ámbito no viaja del cliente.** `loadMoreLeads` lo deriva con
    `getLeadsListScope()` (`queries/lead-scope.ts`), el mismo helper que usa la
    página. El browser manda un número de lote y los filtros, nada más — ver
    "Ámbito por asesor" abajo.
  - **Desempate por `id`** en el `.order()` de la query: ninguna de las cinco
    columnas de orden es única, y sin desempate el offset repite y saltea filas
    entre lotes. El cliente además deduplica por id al concatenar.
  - **Reset**: un `initialLeads` nuevo (cambio de filtro/orden/búsqueda, o el
    `router.refresh()` de una mutación) descarta el acumulado durante el
    render. El lote en vuelo que llegue después de ese reset se descarta
    comparando **la identidad de `initialLeads`** con la que tenía al salir
    (mismo propósito que el contador de generación de `SearchCombobox`, pero
    sin contador: un contador incrementado en un efecto también se mueve en el
    montaje, y con la doble invocación de StrictMode invalidaba el salto de
    restore contra sí mismo — dejando `loading` pegado en `true` y el scroll
    infinito muerto).
  - **Con `?q=`**: `search_leads` no acepta offset y recorta `p_limit` a 100,
    así que se pide ese techo de una vez y los lotes se cortan en memoria.
    Pasar de 100 coincidencias exige tocar el RPC en una migración. Con lotes
    de 50 eso son **dos** lotes de búsqueda como máximo: es el límite de
    siempre, sólo que ahora se llega antes.

  **Volver de "Ver página completa" (restaurar posición).** El drawer anota
  `{leadId, page, filterKey}` en `sessionStorage` (`lib/list-scroll-restore.ts`)
  antes de navegar al detalle. Al volver, `LeadsListClient` lo consume una sola
  vez y hace **una sola** consulta con `loadLeadsUpToPage(searchParams, page)`,
  que pasa `toPage` a `getLeadsList` y trae el rango `1..page` completo y
  fresco de la BD — en vez de N llamadas secuenciales de `loadMoreLeads`. Lo
  que hay que saber:

  - **El salto está capado** a `LEADS_LIST_MAX_JUMP_PAGES` (20 páginas = 1000
    filas). `getLeadsList` devuelve en `page` la última página **realmente**
    cubierta, y el listado sigue desde ahí con la paginación incremental
    normal.
  - **El ámbito tampoco viaja del cliente**: `loadLeadsUpToPage` lo deriva con
    `getLeadsListScope()`, igual que `loadMoreLeads`.
  - **`filterKey` se deriva sólo de los params de filtro**
    (`buildLeadsFilterKey`), en orden alfabético fijo. Serializar los
    `searchParams` crudos no funciona: arrastra `?lead=`/`?ltab=`, que nuqs
    escribe con `shallow: true` y por eso **no** están en el `searchParams` del
    servidor al guardar pero **sí** al volver — la clave nunca coincidía y el
    salto no corría nunca. Además dependería del orden de la URL.
  - **Al restaurar se cierra el drawer** (`setSelectedId(null)`), antes de
    disparar el salto y aunque éste falle. Se vuelve de la página completa de
    ese mismo lead con `?lead=` todavía en la URL, así que el drawer se reabre
    solo: además de mostrar dos veces lo mismo, `Drawer` bloquea el scroll del
    body y el centinela del scroll infinito no volvía a entrar en viewport.
  - **Casos no felices**: si el lead ya no está en el rango traído (se borró, o
    cambió el orden), no hay scroll al lead y listo — sin reintentos. Si falla
    la red, cae en el mismo estado `failed` del scroll infinito ("Reintentar")
    y lo ya renderizado por el SSR sigue en pantalla.

  `PaginationBar` ya **no** se usa en esta vista (sí en el detalle de lead).

- **`[id]/page.tsx` (detalle)**: tres fetches en paralelo vía `Promise.all`:
  `getLeadDetail({...})` (lead + relaciones, sin follow-ups/cotizaciones),
  `getLeadFollowUps({ leadId, page: pageSeg, q: q_seg })` y
  `getLeadQuoteHistory({ leadId, page: pageCot, q: q_cot })` — estas dos
  paginadas independientemente vía `searchParams` (`q_seg`/`page_seg` y
  `q_cot`/`page_cot`), compuestas con `FilterBar`/`PaginationBar`
  (`src/components/ui`, que soportan `searchParam`/`pageParam` propios para
  convivir dos pares filtro+paginación en una misma ruta). El botón "Editar"
  (en el header sticky) abre `edit-lead-button.tsx`, reutilizando
  `lead`/`leadPhones` ya cargados por `getLeadDetail`.

### Visibilidad cuando se simula el rol asesor

`getPerspective()` es **solo de UI**: la cookie de perspectiva no viaja a la
BD, y la RLS decide por el rol REAL (`get_my_role()` sobre `profiles.role`).
La policy `"leads: leer"` tiene un bypass `admin/owner`, así que un admin
simulando asesor recibía **todos** los leads — `leads_safe` es
`security_invoker` y hereda la policy, y `search_leads` también.

El filtro se aplica entonces en la capa de datos: `getLeadsListScope()`
(`queries/lead-scope.ts`) calcula `advisorScopeId` con
`resolveAdvisorScopeId(profileId, isAdmin, mineOnly)` y la página lo pasa a
`getLeadsList`, a `getLeadDetail` y (vía `OpportunitiesView`) a
`getPipelineBoardData`. Para un no-admin (real o con perspectiva simulada) es
siempre `profileId`, sin importar `mineOnly` — el param nunca puede ampliar
su ámbito. Para admin/owner es `null` (ve todo, el default) salvo que haya
pedido «solo los míos» (`?solo_mios=1`, toggle del grupo "Vista" del panel de
filtros, visible solo para admin/owner reales — ver `showMineOnlyToggle` en
`buildLeadFilterGroups`), en cuyo caso también vale `profileId`. Cuando
`advisorScopeId` no es `null`, el ámbito es lo que le pertenece —`created_by` ∪
`lead_advisors` con acceso vigente, el mismo predicado que la policy sin su
bypass, sin importar si quien pidió el ámbito es un asesor o un admin/owner con
el toggle activo— y **viaja como predicado, nunca como lista de ids**:
`queries/lead-scope.ts` (`ownedLeadsOrFilter`) arma
`phone_visible.is.true,created_by.eq.<id>`, de tamaño fijo, sobre `leads_safe`
(`phone_visible` es ahí `EXISTS lead_advisors` vigente para `auth.uid()`).

- **listado** → `.or(ownedLeadsOrFilter(…))`; «solo favoritos» es
  `.eq('is_favorite_by_me', true)`. Sólo las etiquetas siguen viajando como
  `.in('id', …)` (centinela de "sin coincidencias" si no hay ninguna). Con
  `?q=`, el ámbito y los favoritos se leen de la propia fila del RPC
  (devuelve `SETOF leads_safe`) y se filtra en memoria, antes de calcular
  `total`. Un fallo de la consulta **lanza** (la pantalla de error dice la
  verdad); un lote pedido más allá del total (`PGRST103`) es «no hay más».
- **listado, lotes 2+** → `loadMoreLeads` (y `loadLeadsUpToPage`, el salto de
  restore) vuelven a derivar el ámbito con `getLeadsListScope(searchParams)`
  en el servidor. Si `isAdmin`/`advisorScopeId` viajaran desde el browser,
  bastaría con editar la llamada para pedirse el listado completo: la RLS no
  lo frenaría, porque su bypass mira el rol REAL.
- **detalle** → mismo helper acotado a un solo lead; si no pertenece,
  `getLeadDetail` devuelve `null` y la ruta responde `notFound()` (sin
  distinguir "ajeno" de "inexistente").

🔴 **No armar un `.in('id', getOwnedLeadIds(…))`** para un listado: la URL crece
con los leads del asesor y, pasado cierto tamaño, el gateway la rechaza (414 en
local, 400 en prod) — el 2026-10-12 un admin con 628 leads veía «Sin leads».
Detalle en `docs/DECISIONES.md`. `getOwnedLeadIds` queda para UN lead.
`e2e/leads-ambito-volumen.spec.ts` lo fija con 700 leads.

Fuera de alcance a propósito: el mismo bypass existe en `/vehiculos`,
`/cotizaciones`, `/actividad` y otros módulos, y ahí **no** se tocó nada.

**`canWriteLead(profileId, leadId)`** (mismo archivo) es el espejo de
`can_write_lead()` para las server actions, que solo reciben un id y no
tienen la fila del lead a mano — wrapper de una línea sobre `getOwnedLeadIds`
acotado a un solo lead. Lo consumen `createOpportunity`,
`changeOpportunityState` y `transferLeadOwnership` de `actions.ts`, y las
cuatro actions de `oportunidades/actions/actions.ts` (import cruzado, mismo
sentido que ya usaba `getOwnedLeadIds` en `pipeline-board.ts`) — es el único
punto de verdad para "es mío" a nivel de action, para no reimplementar el
predicado en cada una (ver `docs/DECISIONES.md`, 2026-09-06).

### Adquirir un lead dormido (`acquire_inactive_lead`, `claim_lead_by_phone`)

Un asesor puede quedarse con un lead sin seguimiento vigente en 3 meses.
`acquire_inactive_lead(p_lead_id)` es `SECURITY DEFINER` y recibe un
`p_lead_id` arbitrario a propósito: **opera sobre una fila que el llamante
nombró por id**, que es el uso legítimo de `DEFINER` en este repo (la regla
completa está en el `COMMENT` de la función). Lo que agregó `20260828040000`
(F3 de los guardrails contra fugas del buscador global), porque era la ruta
más corta de "asesor cualquiera" a "teléfono completo de un lead ajeno":

- **La regla de los 3 meses vive en `is_lead_dormant(p_lead_id)`**
  (`20260909030000`), única fuente compartida con `check_lead_phone()` — ver
  más abajo —, fijada con `sql-parity`
  (`lib/lead-dormant-claim.sql-parity.test.ts`) para que las dos no puedan
  divergir. Se verifica contra `follow_ups`, no contra
  `leads.last_follow_up_at` (columna denormalizada, con staleness aceptada). Y
  **sin seguimientos la referencia es `leads.created_at`**: antes, un lead
  recién creado por otro asesor tenía `last_follow_up_at IS NULL` y era
  adquirible.
- **Avisa a todos los que lo tenían** (creador ∪ asesores vigentes) por
  `notifications` — antes no se enteraba nadie.
- **Techo de 5 adquisiciones por asesor en 24 h**, contadas sobre
  `lead_advisors` (`access_type = 'inactivity'`). Un intento rechazado por el
  techo no deja rastro: el `raise` aborta la transacción con cualquier `insert`
  adentro. Es estado del LLAMANTE, no del lead, así que no entra en el
  booleano `reclaimable` de `check_lead_phone()` — sólo puede saltar al
  reclamar de verdad, con su mensaje propio.
- **`audit_logs.new_data`** distingue una adquisición por inactividad de una
  transferencia deliberada sin agregar un valor al enum `log_action`.

**`claim_lead_by_phone(p_phone)`** es el punto de entrada real: reclama por
teléfono, sin recibir nunca un `p_lead_id` del cliente — resuelve el lead
ella misma, en el momento del reclamo, y delega TODO lo de arriba en
`acquire_inactive_lead()` sin reimplementarlo. Así, si el teléfono cambió de
dueño entre el chequeo y el clic, siempre opera sobre el lead que HOY tiene
ese número. `check_lead_phone()` (ver "Chequeo de duplicado" más abajo) suma
un booleano `reclaimable` en su rama fuera de alcance —`is_lead_dormant()` y
que el llamante no sea el creador original— para que el formulario de alta
(`contact-fields.tsx`) pueda ofrecer un botón «Reclamar lead» apenas se
escribe el teléfono, en vez de mandar a crear un duplicado. Al reclamar con
éxito, el flujo vuelve a llamar `checkLeadPhone` con el mismo número para
resolver el id (cae en la rama `is_mine`) y navegar — nunca inventa un id.
`AcquireButton` (el botón viejo, en el detalle del lead) se sacó: sólo se
renderizaba cuando el RPC no podía tener éxito nunca (ver
`docs/DECISIONES.md`, 2026-09-09); la vía real ahora es esta, desde el alta.

`createLead` devuelve `{ ok, id }` en éxito (no hace `redirect` server-side):
`new-lead-button.tsx` pasa `onSuccess(id)` a `lead-form.tsx` para limpiar el
borrador, cerrar el modal, `toast.success` y `router.push(/leads/{id})`.
`updateLead` devuelve `{ ok }` — `edit-lead-button.tsx` pasa `onSuccess` para
cerrar el modal + `toast.success` + `router.refresh()` (mismo patrón dual que el
resto del proyecto). Los follow-ups y oportunidades del detalle se editan inline
sin salir de la página.

### Favoritos (privados, por usuario)

Un favorito es del **usuario**, no del lead: vive en la tabla puente
`lead_favorites (lead_id, user_id)` (migración `20260821150000`), y sus tres
policies «propias» (`user_id = auth.uid()`) hacen que nadie más lo vea —
tampoco un admin. Es a propósito, y es el motivo por el que **no** es una
columna `leads.is_favorite`: los leads se comparten (`lead_advisors`), así que
una columna sería un flag común a todos los que ven el lead. Calca
`quote_favorites` de `cotizaciones`, sin el contador denormalizado (acá no se
muestra ningún total).

- **Toggle**: RPC `toggle_lead_favorite(p_lead_id)` → `{ favorited }`, envuelto
  en la server action `toggleLeadFavorite`. Es `SECURITY DEFINER` y por eso
  valida el acceso al lead replicando la policy `"leads: leer"`.
- **UI**: `LeadFavoriteButton`, en la cabecera del `Drawer` (vía el prop
  `headerExtra`, que se agregó al componente compartido para esto), en la
  cabecera fija de `[id]/page.tsx` y en las cards de `leads-list.tsx` /
  `opportunities-board.tsx`. `is_favorite_by_me` viaja en `leads_safe` (ver
  Tachado, abajo), así que todo llamador ya lo trae en el `LeadSafe` que tiene
  en mano y lo siembra vía `initialFavorite` — el botón solo se auto-resuelve
  vía `fetchLeadFavoriteStatus` si un llamador futuro no lo tuviera precargado.
- **No refresca la ruta.** `toggleLeadFavorite` revalida solo `/leads/{id}`, y
  quien use el botón no debe llamar a `router.refresh()`: `LeadsListClient`
  resetea su acumulador en cuanto cambia la identidad de `initialLeads`, así
  que refrescar tiraría los lotes cargados y el scroll.
- **Filtro «Solo favoritos»** (`?favoritos=1`): un `single` de una sola opción
  en el grupo «Vista» del panel. Solo se muestra en `?vista=lista` — el tablero
  de oportunidades no lo resuelve (ver `includeFavorites` en
  `buildLeadFilterGroups`). Igual que las etiquetas, **no** es un predicado de
  `buildLeadPredicates`, pero tampoco es una lista de ids: `getLeadsList` lo
  aplica como `.eq('is_favorite_by_me', true)` sobre `leads_safe`.

### Tachado (privado, por usuario)

Mismo criterio que Favoritos, tabla propia `lead_strikethroughs (lead_id,
user_id)` (migración `20260827040000`) con las mismas tres policies «propias»
— privado incluso de un admin. Un lead tachado **no** desaparece del listado:
se muestra tachado (`line-through` + opacidad) y hunde al final del orden; no
es excluyente con favorito, no hay regla entre los dos.

- **Toggle**: RPC `toggle_lead_strikethrough(p_lead_id)` → `{ struck }`,
  calco de `toggle_lead_favorite` (mismos chequeos de acceso), envuelto en
  `toggleLeadStrikethrough`. `auth.uid()` se resuelve del lado del servidor,
  así que el tachado se guarda contra el usuario REAL incluso si un admin está
  simulando otro rol con el switcher de perspectiva — mismo criterio que el
  "visto" (`visited-store.ts`).
- **A diferencia de favoritos, SÍ es una columna computada en `leads_safe`**
  (`is_struck_by_me`, `EXISTS` correlacionado a `auth.uid()`, mismo mecanismo
  que ya usa `phone_visible` ahí — igual que `is_favorite_by_me`, agregada al
  mismo tiempo). La razón es que "tachados al final" necesita ordenar de forma
  correcta a través de las páginas de `.range()` del listado, algo que el
  patrón id-list + centinela de favoritos no puede dar sin traer todos los ids
  primero: como columna de la vista, es una clave más del `ORDER BY` del
  propio `SELECT`. Por el mismo motivo, el filtro **«Tachados»**
  (`?ocultar_tachados=`, mismo param de siempre) SÍ es un predicado real de
  `buildLeadPredicates` (a diferencia de `favoritesOnly`) y por eso no
  necesita un gate como `includeFavorites` — se aplica igual en el listado y
  en el tablero. Es un `single` de **tres estados mutuamente excluyentes** en
  un mismo control («Vista» del panel): sin param = todos, `=1` = ocultar
  tachados, `=solo` = solo tachados (`LeadFilters.struck: 'hide' | 'only' |
null`, `LEAD_STRUCK_FILTER_VALUES` en `leads-filter-schema.ts`); cualquier
  otro valor cae a "todos". Deliberadamente el tablero de oportunidades NO
  reordena sus columnas por tachado (el orden ahí es `last_activity_at`,
  relevante para el drag-and-drop entre etapas); solo aplica la marca visual
  y respeta el filtro si el usuario lo activó desde `/leads`.
- **Último seguimiento sin N+1, y por lector**: `leads_safe`
  expone `last_follow_up_summary` / `last_follow_up_type` como **subconsulta
  correlacionada** al seguimiento vigente más reciente. La card lo pinta con
  `LeadCardFollowUpPreview` (compartido entre listado y tablero), sin ninguna
  consulta adicional por lead.

  Nacieron como columnas denormalizadas en `leads` (`20260827050000`, dos
  triggers `SECURITY DEFINER`), y eso era una fuga: `follow_ups.visibility`
  tiene default **`private`**, los triggers copiaban sin mirarla y cualquier
  co-asesor leía la nota privada del otro — en la card y, peor, con un
  `GET /rest/v1/leads?select=last_follow_up_summary` a pelo. `20260828050000`
  eliminó la copia (F2 de los guardrails contra fugas del buscador global).

  Lo que hay que saber para tocar esto:

  - **Cada lector ve el último seguimiento que puede leer**, no el último a
    secas: el autor ve el suyo aunque sea privado, un co-asesor el último
    público, admin/owner todos. Sale gratis porque `leads_safe` es
    `security_invoker` y la policy `"follow_ups: leer"` se evalúa **dentro** de
    la subconsulta. No hay una segunda copia de esa regla en ningún lado.
  - **No hay nada que resincronizar.** Editar o borrar suave un seguimiento se
    refleja en la próxima lectura; el trigger `resync_last_follow_up()` y su
    `trg_follow_up_updated` ya no existen.
  - **`last_follow_up_at` sigue siendo columna de `leads`** y sigue
    manteniéndola `update_last_follow_up()`: la necesitan el filtro de
    inactividad del panel y `acquire_inactive_lead()`, y no es dato privado (que
    hubo actividad y cuándo ya era público para todo el que ve el lead).
  - **Costo**: las dos subconsultas usan `idx_fu_lead_recent` y se evalúan
    sólo para las filas que se devuelven — verificado con `EXPLAIN ANALYZE`
    sobre la forma real de `getLeadsList` (`loops = 20`, medido cuando la
    página era de 20 filas).
    Una consulta de sólo `count` las poda enteras.

- **UI**: `LeadStrikethroughButton` (calco de `LeadFavoriteButton`, sin rama
  de self-fetch porque `is_struck_by_me` siempre viaja en `LeadSafe`) y
  `AddFollowUp` con los props nuevos `compact` (trigger ícono-solo) y
  `refresh` (`false` desde las cards del listado, mismo motivo que favoritos:
  no tirar el acumulador de `LeadsListClient`). Ambos botones y el alta de
  seguimiento están en las cards de `leads-list.tsx` y
  `opportunities-board.tsx`; el estado de tachado/seguimiento se parchea
  localmente (`patchLead`/`onStrikeToggled` en el listado,
  `patchOppStruck` en el tablero) para no depender de `router.refresh()`.
  `onStrikeToggled` también saca la fila de la vista —simétrico en los dos
  sentidos— cuando el cambio contradice el filtro «Tachados» activo: tachar
  con "ocultar tachados" activo, o destachar con "solo tachados" activo.

### Vista rápida en el listado (Drawer)

`leads-list.tsx` ya no es solo una tabla: cada lead es una card clicable que
abre `lead-quick-drawer/` (`Drawer`, `side="right" size="md"`), extraído a su
propia carpeta con el mismo patrón que `vehiculos/vehicle-list/vehicle-quick-drawer/`:
`lead-quick-drawer.tsx` es el dueño del estado (arma el array `tabs` para
`DetailTabs`), un archivo por tab, `index.ts` barrel. Footer: **solo** el link
"Ver página completa" (`/leads/{id}`) — nada de acciones sueltas ahí.

- **Resumen** (`resumen-tab.tsx`) — la ficha compacta del lead (nombre, tipo,
  origen, tags, número/creador, ID, teléfono, datos personales si existen,
  notas, último contacto) + `EditLeadButton`. Es una extracción 1:1 de lo que
  antes era la sección "Contacto" inline en `leads-list.tsx`, sin cambios de
  lógica. El botón de editar solo se renderiza una vez resuelto el fetch
  on-demand de teléfonos (`fetchLeadPhones`, `queries/lead-phones.client.ts`,
  mismo RPC `get_lead_phones` vía cliente browser, en un `useEffect` al montar
  el tab), para no perder los teléfonos adicionales reales al editar desde el
  drawer.
- **Seguimientos** (`seguimientos-tab.tsx`) — búsqueda (`ListSearch`) +
  paginación (`SimplePagination`) real vía `fetchLeadFollowUps({ leadId, page,
q })` (`queries/lead-follow-ups.client.ts`, fetch on-demand al abrir el tab,
  espeja `getLeadFollowUps`), botón **`AddFollowUp`** para crear y
  `EditFollowUpButton` por ítem si corresponde permiso. Muestra `summary` y,
  debajo, el `detail` vía `FollowUpDetail` (antes el detalle no se veía en este
  tab).
- **Cotizaciones** (`cotizaciones-tab.tsx`) — búsqueda + paginación real vía
  `fetchLeadQuoteHistory({ leadId, page, q })`
  (`queries/lead-quote-history.client.ts`, espeja `getLeadQuoteHistory`),
  botón "Nueva cotización" y "Cotizar de nuevo" por ítem (prefill con
  lead + vehículo vinculado si existe).

`ListSearch`/`SimplePagination` (`@/components/ui`) son las versiones sin URL
de `FilterBar`/`PaginationBar` — necesarias porque la paginación de estos tabs
vive en estado local del drawer, no en `searchParams` de la ruta.

### Detalle: tabs + acordeón

`[id]/page.tsx` arma un grid 2/3 (columna principal) + 1/3 (sidebar):

- **Columna principal** — `DetailTabs` (`@/components/ui/detail-tabs`, genérico
  y compartido con `vehiculos`) con 4 tabs: `actividad`
  (`FollowUpsCard` + `FilterBar`/`PaginationBar` propios), `cotizaciones`
  (`QuoteHistoryCard` + su propio filtro/paginación), `oportunidades`
  (`OpportunitiesPanel`), `intereses` (`VehicleInterestsPanel` +
  `LinkedVehiclesCard`). Cada tab muestra un badge con el conteo.
- **Sidebar** — `LeadContactCard` y `LeadTagsPanel` siempre visibles; luego
  `AccordionSection` (`@/components/ui/accordion-section`, genérico y
  compartido con `vehiculos`, colapsados por defecto) para "Datos personales"
  (`LeadPersonalData`, solo si hay algún dato), "Notas" (`LeadNotes`, solo si
  `lead.notes`), "Metadatos" (`LeadMeta`, siempre) y "Acciones"
  (`TransferOwnershipButton`/`ShareManager`/`LeadPortalAccessPanel`, solo si
  `canManageActions`).

### Cotizaciones del lead y la pareja dealer 20/40 pies

Una Compra dealer USA en pareja (`docs/dealer-pareja.md`) son **dos** cotizaciones del lead (cuenta 2). Dónde se nota:

- **Historial** (`getLeadQuoteHistory` y `fetchLeadQuoteHistory`, páginas de 10): ordena como `/cotizaciones`
  (`applyQuoteListOrder` de `cotizaciones/queries/quote-list-order`: la pareja queda contigua, la de 20 pies primero), lee una fila de
  cada lado de la página y `keepPairsTogether` (`cotizaciones/lib/quote-pairs`) mueve a lo sumo una: **una pareja no se parte entre
  dos páginas** (páginas de 9 a 11). `total` sigue contando filas. La búsqueda por título las empareja (el título es compartido).
- **`QuoteHistoryCard`** (la ficha): chip «20 pies»/«40 pies» en cada fila y el drawer con el selector «20 pies | 40 pies»; la hermana sale de
  `quoteHistory`, que por lo anterior siempre la trae. **La pestaña del drawer del lead** (`cotizaciones-tab.tsx`) es una lista propia
  sin `QuoteQuickDrawer`: sólo muestra el chip. «Cotizar de nuevo» sobre una pareja crea una pareja nueva (P4).
- **El monto de la tarjeta del lead** (`getLeadsList`) es el de la cotización más reciente por `created_at`. Una pareja empata en
  `created_at`: `latestQuoteAmountByLead` (`lib/latest-quote-amount.ts`, pura, con test) desempata con el contenedor ascendente (NULL
  al final) y el `id`, o sea que **muestra el de 20 pies**, sin depender del orden con que llegan las filas. La consulta sigue sin
  cota (deuda §6.7).

### Portal del cliente (`LeadPortalAccessPanel`)

Alta, reset de clave y revocación del acceso al portal de `elimportador-web`
sobre `grantLeadPortalAccess`/`revokeLeadPortalAccess` (RPC
`grant_lead_portal_access`/`revoke_lead_portal_access`, que ya exigen ser
asesor vigente del lead o admin/owner) y `getLeadPortalStatus`
(`queries/lead-portal-access.ts`, un `select` llano — la policy de
`lead_portal_access` ya scoped la lectura). El código `IPV-XXXXX` lo sortea
la función; la clave la escribe siempre el asesor (mínimo 8 caracteres,
validado por la RPC). Visible solo si `canManagePortalAccess` (`canWriteLead`

- admin/owner por rol real en `[id]/page.tsx`) — el mismo predicado que exige
  la RPC, no una reimplementación aparte. Ver `docs/DECISIONES.md`
  (2026-09-12).

`FollowUpsCard` y `QuoteHistoryCard` son renderers puros (reciben la página ya
resuelta); la paginación/búsqueda vive en `[id]/page.tsx` + las queries
paginadas (`getLeadFollowUps` 10/página, `getLeadQuoteHistory` 10/página).

### Borrador al crear (exclusivo de crear)

Todo el estado del formulario vive en el hook `use-lead-form.ts` como un único
objeto controlado. En **modo crear** ese estado se persiste con write-through en
`lead-draft-store.ts` (Zustand + `persist` sobre **sessionStorage**, clave
`lead-create-draft`) en cada cambio. Al reabrir el modal
de alta el hook rehidrata desde el store (init lazy); tras crear con éxito el
store se limpia. El botón **"Descartar borrador"** (visible solo si hay contenido)
llama `discardDraft()` y resetea todo. El **modo editar nunca lee ni escribe** el
store: se inicializa desde `initial`/`initialPhones` y al cerrar sin guardar
descarta los cambios (el `Modal` desmonta el formulario). Así ninguna secuencia
crear↔editar filtra datos entre modos.

### Detalle del seguimiento: texto enriquecido

`follow_ups.detail` puede contener **HTML saneado**. La columna
`follow_ups.detail_format` (`'text' | 'html'`, migración
`20260821140000_follow_up_detail_format.sql`) dice cuál de los dos es:

- **`'text'`** — todo lo escrito antes del editor rico, más cualquier writer que
  siga mandando texto plano (p. ej. `addOpportunityFollowUp` de
  `oportunidades`). El `DEFAULT` de la columna es `'text'`, así que esos writers
  siguen siendo correctos sin tocarlos y **no hubo que transformar ninguna fila
  existente**.
- **`'html'`** — lo que produce `RichTextEditor` (Tiptap) desde
  `add-follow-up.tsx` / `edit-follow-up-button.tsx`.

Reglas del flujo:

- **Sanear al guardar, en el servidor.** `sanitizeRichText`
  (`@/lib/rich-text.server.ts`, `import 'server-only'` + `sanitize-html`) corre
  dentro de `addFollowUp`/`updateFollowUp`. El HTML que manda el browser no es
  de fiar; el allowlist está alineado 1:1 con los botones del editor.
- **`@/lib/rich-text.ts` es puro y sin dependencias** a propósito
  (`plainTextToHtml`, `richTextToPlainText`, `isRichTextEmpty`): lo importan
  componentes de cliente y `sanitize-html` no debe entrar en el bundle del
  browser.
- **Abrir un seguimiento legacy no pierde contenido**: `plainTextToHtml` escapa
  el texto antes de meterlo en el editor, así que un detalle con `<` o con
  saltos de línea sobrevive literal. Al guardar pasa a `'html'`.
- **Mostrar**: `FollowUpDetail` (`lead-detail/follow-up-detail.tsx`) elige rama
  según `detail_format`. Es el único `dangerouslySetInnerHTML` con datos de
  usuario del repo.
- **Previews sin formato**: la tarjeta del dashboard (`AdvisorReminders` →
  `EventCard`, compartida con agenda y con `vehicle_follow_ups`) aplana el HTML
  con `richTextToPlainText` en vez de renderizarlo.
- **La búsqueda no cambió**: `getLeadFollowUps`/`fetchLeadFollowUps` hacen
  `ilike` sobre `summary`, que sigue siendo texto plano de una línea. Por eso
  `summary` **no** pasó a rico.
- ProseMirror pesa ~122 KB gz: el editor se importa con `next/dynamic` +
  `ssr: false` desde los modales, fuera del bundle inicial.

⚠️ Deuda: `vehicle_follow_ups` (feature `vehiculos`) sigue 100% en texto plano.

## Componentes/hooks principales

- **`lead-form.tsx` + `lead-form/`** — **formulario plano** (todo visible en una
  vista, sin pasos), organizado por secciones con encabezado (`form-section.tsx`
  = una tarjeta por grupo). El entry es delgado: llama al hook `use-lead-form.ts`
  (único dueño de todo el estado, validación, chequeo de duplicado, submit y
  borrador) y reparte props a hijos presentacionales (`contact-fields`,
  `aux-phones`, `details-fields`, `form-section`, `pill`; tipos en `types.ts`).
  Secciones: **Contacto** (obligatorios: nombre + teléfono principal en alta,
  más teléfonos adicionales) · **Clasificación** (tipo, origen, estado inicial) ·
  **Datos personales** (edad, ciudad, país, dirección, género) · **Notas**. Al
  enviar con campos obligatorios vacíos se enfoca/scrollea el primer inválido (no
  hay navegación por pasos que bloquee el guardado). Controles: **tipo** usa el
  `SegmentedControl` compartido (`@/components/ui`); **origen/género** usan pills
  (origen reutiliza icon/color de `lib/lead-origin.ts`). En modo crear el estado
  se persiste como borrador (ver "Borrador al crear").

  **Chequeo de duplicado, acotado por alcance** (`20260828030000`, F1 de
  los guardrails contra fugas del buscador global): `check_lead_phone()` y la
  respuesta de duplicado
  de `create_lead()` / `update_lead_phone()` devuelven el nombre del lead, su
  tipo y su id **sólo si el llamante ya podía leer ese lead** de `leads_safe`
  (`can_access_lead()`, que incluye admin/owner). Fuera de alcance queda que el
  número está tomado, el nombre del asesor a cargo, y —desde `20260909030000`—
  si el lead está inactivo y el llamante podría reclamarlo
  (`reclaimable`, ver "Adquirir un lead dormido" más arriba). Nada más: ni el
  id, ni el nombre, ni el tipo. Por eso `contact-fields.tsx` pinta **tres
  mensajes distintos**: el botón «Abrir lead» cuelga de que haya
  `existing_lead` (no de `is_mine`: sin id no hay lead que abrir), el botón
  «Reclamar lead» cuelga de `reclaimable`, y sin ninguno de los dos queda el
  mensaje genérico de "pedile acceso a...". Antes esto era un oráculo
  teléfono → identidad invocable por PostgREST.
  **Los dos caminos del duplicado terminan igual**: si el debounce no llegó a
  tiempo y `create_lead()` rechaza en el submit (sin `reclaimable`, ese RPC no
  lo calcula), `use-lead-form.ts` vuelve a llamar `checkLeadPhone` con el
  mismo número antes de mostrar nada, para que el submit tardío pinte el mismo
  CTA que el debounce — nunca el mensaje genérico del RPC de creación, salvo
  que esa segunda consulta también falle.

- **`leads-list.tsx` (`LeadsListClient`)** — grid de cards; delega el drawer a
  `lead-quick-drawer/` (ver "Vista rápida en el listado").
- **`lead-quick-drawer/`** — `lead-quick-drawer.tsx` (dueño del estado) +
  `resumen-tab`, `seguimientos-tab`, `cotizaciones-tab` (cada uno con su fetch
  on-demand, búsqueda y paginación propios) + `index.ts`.
- **`lead-detail/opportunities-panel.tsx`** — crea oportunidades y cambia su
  etapa (`createOpportunity`/`changeOpportunityState` vía RPC
  `change_opportunity_stage`); comparte la lógica `getTargets` con
  `oportunidades` (ver Dependencias).
- **`lead-detail/vehicle-interests-panel.tsx`** — vincula vehículos de interés
  con `VehicleCombobox` de `vehiculos`.
- **`lead-detail/share-manager.tsx` · `transfer-ownership-button.tsx`** —
  compartir el lead con asesores / transferir propiedad.
- **`lead-detail-sections/*`** — `LeadContactCard` (Card propia, siempre
  visible) + tres fragmentos sin Card propia pensados para `AccordionSection`
  (`LeadPersonalData`, `LeadNotes`, `LeadMeta`) + dos renderers puros
  paginados desde la página (`FollowUpsCard`, `QuoteHistoryCard`) +
  `LinkedVehiclesCard`.
- **`lead-combobox.tsx` (`LeadCombobox`)** — selector de leads reutilizado por
  `notificaciones` y `chat`: el botón abre el `Drawer` compartido con los
  leads accesibles ya listados y búsqueda incremental por nombre.
- **`queries/*`** — único punto de entrada de datos (server-only), salvo
  `lead-phones.client.ts` (fetch on-demand desde el browser).

## Dependencias

- **`@/features/vehiculos`** (solo lectura): `VehicleCombobox`
  (`subs/vehicle-combobox`) en los paneles de interés/oportunidad.
- **`@/features/perfil`** (solo lectura): `createMyTag` (crear etiqueta desde el
  panel de tags).
- **`@/features/oportunidades`** — relación bidireccional de dominio:
  `changeOpportunityState` (aquí) ≡ `changeOpportunityStage` (allá), mismo RPC;
  `OppWithPipelineStage` (aquí) ≡ `OppForBoard` (allá); `getTargets` duplicado.
  Duplicación conocida, no resuelta (tocaría 2 features).
- **`@/components/ui`**: `ColorPicker`/`TAG_PRESET_COLORS`, `TagPill`, `Modal`,
  `Drawer`, `SearchCombobox`, `country-dial-code-select`, `FilterBar`,
  `PaginationBar` (con `searchParam`/`pageParam` propios para convivir varios
  pares filtro+paginación en una misma ruta), `AccordionSection`, `DetailTabs`,
  `ListSearch`, `SimplePagination` (estos cuatro genéricos, compartidos con
  `vehiculos`; los dos últimos son las versiones sin URL de
  `FilterBar`/`PaginationBar` para listas paginadas en estado local).
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, dates, utils).
- Consumida por **`chat`** (`LeadCombobox` + `LeadQuickDrawer`, para
  referenciar un lead desde un mensaje — ver README de `chat`). El alcance de
  lectura sigue siendo el de `leads_safe`/`can_access_lead` de siempre: el
  chat no ensancha ninguna policy, ver esa sección para el porqué.

## Puntos de extensión

- **Nuevo campo del lead**: columna en `leads` (BD) → `pnpm gen:types` →
  `lead-form/use-lead-form.ts` (estado + submit) + `lead-form/contact-fields.tsx`
  o `details-fields.tsx` (input) + `lib/lead-draft.ts` (si debe persistirse en el
  borrador de crear) + `actions.ts` (`createLead`/`updateLead`) →
  `lead-detail-sections/lead-contact-card.tsx` o `lead-personal-data.tsx`/
  `lead-meta.tsx` según corresponda.
- **Nuevo tipo de follow-up**: enum en BD → `lib/follow-up-format.tsx`
  (`FOLLOW_UP_ICON`) → `lead-detail/add-follow-up.tsx`.
- **Nuevo formato en el detalle del seguimiento**: el allowlist del sanitizador
  (`src/lib/rich-text.server.ts`) y los botones del editor
  (`@/components/ui/rich-text-editor`) tienen que moverse juntos — un formato
  sin botón no se puede escribir, y uno sin entrada en el allowlist se descarta
  al guardar. Sumar también su estilo a `.rich-text` en `globals.css`.
- **Nuevo filtro del listado**: `lib/leads-filter-schema.ts` (grupo/campo del
  panel + `parseLeadFilters` + `matchesLeadFilters` para la rama de búsqueda) y,
  si necesita catálogo dinámico, `queries/lead-filter-options.ts`. La query
  (`queries/leads-list.ts`) consume `parseLeadFilters`.
  Si el filtro vive **fuera de `leads_safe`** (hoy sólo las etiquetas) no va en
  `buildLeadPredicates`: se resuelve a lista de ids (con el límite de tamaño de
  URL que eso trae) y se suma en `getLeadsList` — y, en la rama `?q=`, al
  `.filter()` en memoria **antes** de calcular `total`, no a
  `matchesLeadFilters` (que se mantiene puro). Si la columna ya está en
  `leads_safe` (como `is_favorite_by_me`), es un predicado de la consulta.
  Si además solo aplica a una de las dos vistas, condicionar el grupo como
  `includeFavorites`.
  `lib/leads-filters.ts` sigue siendo el del `FilterBar` compacto del dashboard
  y del drawer de lead — no se toca.
- **Nueva sección del detalle**: nuevo archivo en `lead-detail-sections/`
  (server, solo lectura — con Card propia o como fragmento para
  `AccordionSection`) o `lead-detail/` (interactivo), sumado a su tab en
  `DetailTabs` o a un `AccordionSection` del sidebar en `[id]/page.tsx`.
- **Nueva acción sobre el lead**: `actions.ts` + el componente cliente que la
  invoca; recordar `revalidatePath` + `router.refresh()`.
- **Nuevo tab del drawer del listado**: nuevo archivo en `lead-quick-drawer/` +
  sumarlo al array `tabs` en `lead-quick-drawer.tsx`. Si necesita datos
  paginados/buscables que hoy solo carga la página completa del detalle,
  agregar un `*.client.ts` en `queries/` que espeje la query `server-only`
  correspondiente (patrón `lead-follow-ups.client.ts` /
  `lead-quote-history.client.ts`), no cambiar la query de la página completa.

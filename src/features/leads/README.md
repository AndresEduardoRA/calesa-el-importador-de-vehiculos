# Leads

CRM de clientes potenciales: alta y edición, teléfonos, seguimientos, etiquetas, oportunidades, cotizaciones, compartir y transferir.

## Propósito

Es el centro comercial de la app y se conecta con `vehiculos`, `cotizaciones` y `oportunidades`. Las decisiones de fondo están en
[`DECISIONES.md`](../../../docs/DECISIONES.md) › «Leads, agenda, chat y avisos».

## Dónde está cada cosa

- `actions.ts`: las mutaciones del lead, más `searchLeads`, `loadMoreLeads` y `loadLeadsUpToPage`. `lead-origin-actions.ts`: el
  catálogo de orígenes.
- `queries/`: lecturas server-only; las `*.client.ts` son las que el drawer pide desde el navegador. `lead-scope.ts` es el ámbito.
- `lib/` (puro): filtros (`leads-filter-schema`), paginación y restauración del scroll, borrador, monto de la tarjeta, y los tests
  de paridad con el SQL (lead dormido y ámbito de escritura).
- `stores/lead-draft-store.ts`: borrador del alta.
- `components/`: `leads-list*`, `lead-list-card` (compartida con el tablero), `lead-quick-drawer/`, `lead-form*`, `lead-detail/`
  (interactivo), `lead-detail-sections/` (sólo lectura, para la ficha), `lead-combobox` (selector público).

## Rutas y vistas

- **`/leads`**: dos vistas por `?vista=`, `lista` (por defecto, `LeadsListView`) y `oportunidades` (el embudo, `OpportunitiesView` de
  `oportunidades`, que lee `?pipeline=`).
- **`/leads/[id]`**: la ficha. Seguimientos y cotizaciones se paginan (de a 10) y se buscan por separado (`?q_seg`/`page_seg`,
  `?q_cot`/`page_cot`); `?tab=` elige entre actividad, cotizaciones, oportunidades e intereses.
- Alta y edición son modales sobre `lead-form.tsx`, no rutas.

## Ámbito por asesor

`getPerspective()` es **sólo de UI**: la RLS decide por el rol real, y su policy de lectura deja pasar a admin/owner. Sin filtrar en
la capa de datos, un admin simulando asesor recibiría todos los leads (`leads_safe` es `security_invoker` y `search_leads` también).

- **Listado y tablero**: `getLeadsListScope(searchParams)` calcula `advisorScopeId`. Para un no-admin (real o simulado) es siempre
  su id; para admin/owner es `null` salvo que pida `?solo_mios=1`. El parámetro **sólo estrecha, nunca amplía**.
- El ámbito **viaja como predicado**, `ownedLeadsOrFilter` (`phone_visible.is.true,created_by.eq.<id>`; `phone_visible` se evalúa
  contra `auth.uid()`). **No armar un `.in('id', getOwnedLeadIds(…))`** para un listado: la URL crece con los leads y el gateway la
  rechaza. `getOwnedLeadIds` es para UN lead. Lo fija `e2e/leads-ambito-volumen.spec.ts`.
- **`loadMoreLeads` y `loadLeadsUpToPage` vuelven a derivar el ámbito en el servidor.** Si viajara desde el navegador, bastaría
  editar la llamada para pedir todo: la RLS no lo frena.
- **La ficha** calcula el suyo por perspectiva (no mira `solo_mios`); si el lead no pertenece, `getLeadDetail` da `null` y sale
  `notFound()`, sin distinguir «ajeno» de «inexistente».
- **`canWriteLead(profileId, leadId)`** espeja `can_write_lead()` (creador o asesor vigente, **sin bypass por rol**) para las actions
  que sólo reciben un id: oportunidades (aquí y en `oportunidades`), transferencia y portal. Es el único predicado de «es mío» a
  nivel de action; no reimplementarlo.
- En la ficha, compartir es sólo del dueño del lead; transferir, del dueño del lead o el rol real `owner`, siempre con
  `canWriteLead` (la base deja pasar al owner: la app gatea más a propósito).

El mismo bypass de perspectiva existe en otros módulos; este ámbito sólo cubre leads.

El teléfono completo lo ven sólo los asesores vigentes del lead; los demás, admin incluido, lo ven enmascarado (`get_lead_phone`).

## Listado

### Carga progresiva

La página sirve el primer lote de 50 (`LEADS_LIST_PAGE_SIZE`) y `LeadsListClient` es dueño del acumulado: pide más al acercarse al
final (`IntersectionObserver`) o con «Cargar más». No hay `?page=`.

- **Desempate por `id`** en el orden: ninguna columna de orden es única y el offset repetiría o saltearía filas. El cliente además
  deduplica por id.
- **Un `initialLeads` nuevo descarta el acumulado.** El lote en vuelo se descarta comparando la identidad de `initialLeads`, no con
  un contador en un efecto: la doble invocación de StrictMode lo invalidaba contra sí mismo y dejaba `loading` pegado.
- **No llamar `router.refresh()` desde las tarjetas.** Favorito, tachado y etapa se parchean en local (`patchLead`) y sus actions
  revalidan `/leads/{id}`. Ojo: cualquier `revalidatePath` re-renderiza la pantalla actual
  ([`datos.md`](../../../.claude/rules/datos.md)) y con eso cambia la identidad de `initialLeads`.
- **Con `?q=`**, `search_leads` (nombre, ciudad o `#número de creador`) no acepta offset y topa en 100: se piden de una vez y los
  lotes se cortan en memoria. Subir el tope exige migración.
- Un error de lectura **lanza**; pedir un lote más allá del total (`PGRST103`) es «no hay más».

### Volver de la ficha

El drawer guarda `{leadId, page, filterKey}` en `sessionStorage` antes de ir a la ficha; al volver se consume **una vez** y
`loadLeadsUpToPage` trae los lotes `1..page` en una consulta (tope 20 lotes).

- `filterKey` sale **sólo de los params de filtro** (`buildLeadsFilterKey`). Los `searchParams` crudos no sirven: `?lead=`/`?ltab=`
  los escribe nuqs en `shallow` y la clave nunca coincidiría.
- Al restaurar **primero se cierra el drawer**: se reabre solo por `?lead=` y bloquea el scroll del body, con lo que el centinela no
  carga más.
- Si el lead ya no está en el rango, no hay scroll ni reintentos.

### Filtros y orden

Panel en la URL (`lib/leads-filter-schema.ts`). Las condiciones sobre columnas de `leads_safe` salen de `buildLeadPredicates`;
`matchesLeadFilters` las espeja en memoria para la rama `?q=`, y ahí ámbito, favoritos y etiquetas se aplican **antes** de contar
`total`.

- **Etiquetas**: viven fuera de la vista, así que viajan como `.in('id', …)` (con un centinela si no hay ninguna).
- **«Solo favoritos»** (`?favoritos=1`): `is_favorite_by_me`; sólo en la lista, el tablero no lo resuelve (`includeFavorites`).
- **«Tachados»** (`?ocultar_tachados=`): sin valor, todos; `1`, ocultarlos; `solo`, sólo ellos. Vale también en el tablero.

El orden por defecto es `created_at` descendente.

### Favoritos y tachado

Son **del usuario, no del lead** (`lead_favorites`, `lead_strikethroughs`, con policies propias: ni un admin ve los ajenos), porque
un lead compartido no puede tener un flag común. Se conmutan con `toggle_lead_favorite` y `toggle_lead_strikethrough` (`DEFINER`,
validan el acceso al lead) contra el usuario **real**, aunque se esté simulando un rol. Tachar sólo cambia el estilo, no el orden;
la fila sale de la vista si contradice el filtro activo.

### Último seguimiento y monto

`leads_safe` calcula `last_follow_up_summary`/`_type` con subconsulta correlacionada: **cada lector ve el último que puede leer**,
porque la policy de `follow_ups` (visibilidad por defecto `private`) se evalúa adentro. **No denormalizarlo en `leads`**: filtraría
notas privadas. `last_follow_up_at` sí es columna (la mantiene un trigger) y la usa el filtro de inactividad.

El monto de la tarjeta es el de la cotización más reciente; en un empate (pareja dealer) gana el contenedor de 20 pies
(`latestQuoteAmountByLead`), sin depender del orden de llegada.

## Drawer del listado

`lead-quick-drawer/`: el padre tiene el estado (`?lead=`, `?ltab=`) y hay un archivo por tab (Resumen, Seguimientos, Cotizaciones).
El pie lleva favorito, tachado y «Ver página completa».

- Cada tab pide lo suyo desde el navegador con búsqueda y paginación en estado local (`ListSearch`, `SimplePagination`): no hay URL
  que paginar.
- En Resumen, «Editar» aparece sólo cuando ya llegaron los teléfonos (`fetchLeadPhones`), para no perder los adicionales al guardar.
- Los enlaces de Cotizaciones **no cierran el drawer en el click**: nuqs escribiendo la URL en el mismo tick descarta la navegación
  del `Link` (DECISIONES, 2026-11-05).

## Ficha

Columna principal con `DetailTabs`; lateral: «Información del lead» (abierta), «Acciones» y «Registro». No repite la cabecera
(tipo, número, origen). `FollowUpsCard` y `QuoteHistoryCard` sólo renderizan la página que les llega; la búsqueda y paginación son de
la ruta y sus queries.

## Alta y edición

- **Teléfono duplicado**: `check_lead_phone` y los RPC de alta y edición devuelven nombre, tipo e id **sólo si quien pregunta ya
  podía leer ese lead**; fuera de alcance, sólo que está tomado, el asesor a cargo y `reclaimable`. Sin id no hay «Abrir lead». Si el
  debounce no llegó antes del envío, el formulario repite `checkLeadPhone` para mostrar las mismas opciones.
- `createLead` devuelve el id y el cliente navega; no hace `redirect` al terminar.
- Los teléfonos adicionales van en un paso aparte, sin transacción con el lead.
- **Borrador** (sólo al crear): se persiste en `sessionStorage` (`lead-create-draft`). Editar **nunca** lee ni escribe ese store, así
  que no se filtran datos entre modos.
- **Orígenes**: catálogo `lead_origins` (admin/owner). La clave es inmutable, uno usado no se borra (se archiva) y uno archivado no
  se puede asignar.

### Reclamar un lead dormido

Un asesor puede quedarse con un lead sin seguimiento en 3 meses.

- La regla vive **sólo en `is_lead_dormant`**: mira `follow_ups` (no `last_follow_up_at`) y, sin seguimientos, `created_at`.
- La vía de la app es `claim_lead_by_phone`, desde el aviso de duplicado del alta: el cliente **nunca manda un `lead_id`**. Delega en
  `acquire_inactive_lead`, que avisa a quienes lo tenían, deja bitácora y topa en 5 por 24 h por asesor. El tope es de quien pide, no
  del lead: no entra en `reclaimable`.
- El porqué de estos límites: es la ruta más corta de «cualquier asesor» al teléfono completo de un lead ajeno.

## Seguimientos: texto enriquecido

`follow_ups.detail_format` es `'text'` (defecto; lo que escribe cualquier writer simple, p. ej. `oportunidades`) o `'html'`.

- **Se sanea en el servidor al guardar** (`@/lib/rich-text.server.ts`, en `addFollowUp`/`updateFollowUp`).
  `follow-up-detail.tsx` es el único `dangerouslySetInnerHTML` del repo con datos de usuario.
- `@/lib/rich-text.ts` es puro a propósito: el cliente no debe cargar `sanitize-html`. Al editar un detalle de texto,
  `plainTextToHtml` lo escapa.
- Las vistas previas aplanan con `richTextToPlainText`. La búsqueda es sólo sobre `summary`, que sigue plano.
- Un formato nuevo se agrega a la vez en el editor, en el allowlist del sanitizador y en `.rich-text` (`globals.css`).

## Cotizaciones del lead

Una compra dealer USA en pareja son **dos** cotizaciones (cuentan 2).

- El historial ordena como `/cotizaciones` y **no parte una pareja entre páginas** (`keepPairsTogether`: páginas de 9 a 11; `total`
  cuenta filas).
- La ficha muestra el chip de pies y abre `QuoteQuickDrawer` (`?cot=`, `?cottab=`) con la hermana. La pestaña del drawer del lead es
  una lista propia: sólo el chip.
- «Cotizar de nuevo» desde la ficha prellena la cotización entera (con su hermana: crea una pareja nueva); desde la pestaña del
  drawer sólo lleva el origen, el vehículo y, en dealer, el título y el vehículo dealer.

## Portal del cliente

`LeadPortalAccessPanel` da, resetea y revoca el acceso al portal (`grant_lead_portal_access`/`revoke_lead_portal_access`). Exige ser
asesor vigente o admin/owner **por rol real**, igual que la RPC. La función sortea el código `IPV-XXXXX` (se conserva al resetear);
la clave la escribe el asesor (mínimo 8). Ver DECISIONES, 2026-09-12.

## Dependencias

Usa:

- **`auth`** (sesión, permisos), **`configuracion`** (`lib/quote-settings`), **`perfil`** (`createMyTag`),
  **`vehiculos`** (`VehicleCombobox`).
- **`cotizaciones`**: `QuoteQuickDrawer`, `quote-config-header`, orden y parejas del listado, prefill y tipos.
- **`logistica`**: `useVehiclePhases` y `vehicle-phase-line`.

La consumen `oportunidades`, `cotizaciones`, `chat`, `logistica`, `notificaciones`, `repuestos`, `buscador`, `configuracion` y
`vehiculos`: sobre todo `LeadCombobox`, `LeadQuickDrawer`, `lead-detail.client`, `lead-scope` y las actions. El chat referencia leads
sin ensanchar ninguna policy (README de [`chat`](../chat/README.md)).

**Duplicación conocida con `oportunidades`**: `changeOpportunityState` (aquí) y `changeOpportunityStage` (allá) usan el mismo RPC
`change_opportunity_stage`, y `OppWithPipelineStage` equivale a `OppForBoard`.

## Puntos de extensión

- **Campo nuevo del lead**: migración y tipos → `lead-form/use-lead-form.ts` y su input → `lib/lead-draft.ts` si va al borrador →
  `createLead`/`updateLead` → `lead-detail-sections/`.
- **Tipo nuevo de seguimiento**: enum → `lib/follow-up-format.tsx` → `lead-detail/add-follow-up.tsx`.
- **Filtro nuevo**: en `leads-filter-schema.ts`, grupo, `parseLeadFilters`, predicado y `matchesLeadFilters`; catálogo dinámico en
  `queries/lead-filter-options.ts`. Si el dato no está en `leads_safe`, va como lista de ids en `getLeadsList` (con el límite de URL
  que eso trae) y también en el filtrado en memoria de `?q=`.
- **Tab nuevo del drawer**: archivo en `lead-quick-drawer/` y su entrada en `tabs`; si pagina, un `*.client.ts` que espeje la query
  del servidor.
- **Acción nueva**: `actions.ts` con `revalidatePath`; sin `router.refresh()` en quien la llama.

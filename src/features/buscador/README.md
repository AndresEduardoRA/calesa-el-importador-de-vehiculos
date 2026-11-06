# `buscador` — buscador global

## Propósito

Una sola pregunta —un término escrito en el header, Cmd/Ctrl+K— hecha contra
cinco entidades a la vez, **acotada a lo que el que busca puede ver**: leads,
vehículos de subasta, catálogo China, catálogo Oficina y catálogo dealer.

Este README documenta lo construido y por qué.

**Estado: capa de datos + UI completas.** El trigger vive en `topbar-app.tsx`
(cluster derecho, junto a la campanita). **Sin pantalla de resultados
completos ni enlace "ver todos"**: cada sección muestra como máximo los 5
resultados que ya limita el RPC — es una decisión más estricta que la del
documento original (§10.6 aceptaba `?q=` en un enlace "Ver todos en Leads →"),
tomada porque el término no puede tocar la URL bajo ninguna circunstancia.

## Estructura de carpetas

```
buscador/
├── types.ts                          # las 5 filas + la forma de la respuesta
├── lib/
│   ├── search-term.ts                # normalizeSearchTerm — puro, sin I/O
│   ├── result-href.ts                # hrefs por id (nunca por término)
│   ├── promote-exact-match.ts        # promoción de identificador exacto (§6.3)
│   └── flatten-navigable-rows.ts     # orden fijo para navegación por teclado
├── queries/global-search.ts          # 'server-only' — Promise.allSettled de los 5 RPC
├── actions.ts                        # 'use server' — searchGlobal(term)
└── components/
    ├── global-search-launcher.tsx    # trigger + atajo Cmd/Ctrl+K + cierre al navegar
    ├── global-search-panel.tsx       # estado, debounce, teclado — envuelto en <Modal>
    ├── global-search-simulating-banner.tsx
    ├── global-search-results-list.tsx
    ├── global-search-section.tsx     # genérica por tipo
    ├── global-search-row-shell.tsx   # wrapper de fila compartido
    └── global-search-{lead,vehicle,catalog-china,catalog-dealer,office}-row.tsx
```

## Flujo de datos

```
searchGlobal(rawTerm)                      actions.ts · 'use server' · POST
  ├─ normalizeSearchTerm(rawTerm)          lib/  → null si < 3 caracteres
  │    └─ null ⇒ EMPTY_GLOBAL_SEARCH       sin un solo viaje a la base
  ├─ getLeadsListScope()                   leads/queries/lead-scope.ts
  │    └─ ownOnly = advisorScopeId != null derivado SIEMPRE en el servidor
  └─ getGlobalSearchResults({term, ownOnly})
       └─ Promise.allSettled
            ├─ rpc search_leads_scoped(p_q, p_own_only, p_limit)
            ├─ rpc search_vehicles_global(p_q, p_limit)
            ├─ rpc search_catalog_vehicles(p_q, p_limit)
            ├─ rpc search_office_vehicles(p_q, p_limit)
            └─ rpc search_dealer_vehicles(p_q, 'active', p_limit)
```

Los cuatro primeros RPC son `LANGUAGE sql STABLE` y **`SECURITY INVOKER`**
(`supabase/migrations/20260828080000_search_global.sql`). No hay ninguna función
`SECURITY DEFINER` nueva, y no hace falta: cada consulta corre contra la RLS del
llamante, que ya sabe la respuesta.

### Catálogo dealer (D4)

La quinta sección es **«Catálogo dealer»** y usa la **misma RPC que la lista de `/vehiculos?origen=dealer`**
(`search_dealer_vehicles`, plpgsql `SECURITY INVOKER`, `catalogo/README.md`): una sola forma de buscar. Se pide con
`p_status = 'active'` y `p_limit = 5`, sin cursor, así que sólo salen **fichas activas** (una archivada se encuentra desde
`/vehiculos`: es un filtro de pantalla, no una frontera) y como máximo cinco. El piso de 3 letras lo imponen el panel, la
action y la RPC. La fila (`GlobalSearchCatalogDealerRow`) muestra título, marca, modelo, año y portada, y **`global-search.ts`
descarta del resultado todo lo demás** (la RPC también devuelve los precios sugeridos —nuevo y usado desde `20261105136000`— y el dealer, que son legibles por
cualquier autenticado pero no los muestra la fila): el resultado de un buscador no es un listado. Enlaza a
`/vehiculos?origen=dealer&dvid=<id>` (`catalogDealerHref`); la página lee la ficha **por id**, así que el drawer abre aunque
la ficha no esté en la primera página de la lista — justo lo que el `?cvid=` de China no hace. Si la consulta cae, las
otras cuatro secciones siguen (`Promise.allSettled`). `e2e/buscador-dealer.spec.ts` es el primer e2e del buscador global.

## Las tres capas, con roles no intercambiables

| Superficie                         | RLS                                           | Capa de consulta                  | Presentación |
| ---------------------------------- | --------------------------------------------- | --------------------------------- | ------------ |
| Existencia de un lead              | ✅ `"leads: leer"`                            | ✅ `p_own_only` (asesor simulado) | —            |
| Teléfono del lead                  | ✅ `get_lead_phone()`                         | ✅ no está en el `RETURNS TABLE`  | —            |
| Vehículo / catálogos               | ✅ `USING (true)` (+`deleted_at`/`is_active`) | ✅ columnas enumeradas            | —            |
| `purchase_price_china`             | ❌                                            | ✅ **fuera del `RETURNS TABLE`**  | —            |
| `min_price_usd` / `note` (Oficina) | ❌                                            | ✅ **fuera del `RETURNS TABLE`**  | —            |

**La presentación no filtra nada.** Lo que no se debe ver no llega al cliente.

## Decisiones que hay que conocer antes de tocar esto

### El teléfono no es buscable, para nadie

Ni completo, ni por sufijo, ni para admin, ni para owner. `get_lead_phone()`
enmascara para todo el que no esté en `lead_advisors` — admin y owner
incluidos—, así que si el teléfono participara del `WHERE`, escribir el número
entero y ver aparecer una ficha lo **confirma**. La regla dura: _un campo es
buscable sólo si el que busca puede VER ese campo en el resultado_. Un campo que
filtra pero no se muestra convierte el buscador en un oráculo.

El VIN sí es buscable, y no es contradictorio: identifica un bien, no una
persona, y ya se muestra hoy. La simetría no es «identificador ⇒ no buscable»,
es «campo enmascarado ⇒ no buscable».

### Nada de contadores, y un solo estado vacío

Ninguna consulta usa `{ count: 'exact' }` ni una window function de conteo — la
aserción `BG` del arnés lo fija leyendo la firma de los cuatro RPC. Una sección
vacía porque el ámbito recortó y una vacía porque no hay nada tienen que ser
**indistinguibles**, y lo son por construcción: el ámbito es un `AND` de la misma
consulta, así que los dos casos son el mismo plan devolviendo 0 filas. Medido
contra PostgREST con JWT de asesor: 5,86 ms el caso «existe pero es ajeno»
contra 5,68 ms el caso «no existe», sobre 40 corridas.

`GlobalSearchSection.failed` **no** es una excepción a esto: dice que la consulta
no se pudo hacer, no depende del término ni de quién busca, y **nunca** se
renderiza como «hay resultados que no podés ver».

### El ámbito se aplica antes del `limit`

Si se pidieran 5 leads y el ámbito descartara 3, la sección mostraría 2 y nadie
sabría si había más. Por eso el recorte es un **predicado del RPC** y no un
`.filter()` posterior — es el motivo por el que existe `search_leads_scoped` y
no se reusa `search_leads`.

### El término no viaja en la URL, y no se loguea nunca

Excepción explícita a la regla del repo de que el estado de filtros vive en la
URL con nuqs: esa regla existe para que un enlace reproduzca una pantalla, y acá
el «enlace» sería un nombre completo en el historial, en el `Referer` de cada
imagen de resultado y en el access log. El panel es un overlay sin ruta propia y
el término viaja en el cuerpo del POST de la server action.

Ningún `console.error` de esta feature incluye el término.

### El escapado de comodines vive en SQL, y sólo ahí

`search_pattern()` normaliza y escapa `%`, `_` y `\`. Son **tres** caracteres
acá y **cuatro** en `escapeLikePattern` de `features/leads/actions.ts`, y no es
una inconsistencia: el cuarto es el asterisco, que PostgREST traduce a `%` en
**su** sintaxis de filtros, así que aplica sólo a un `.ilike()`/`.or()`. Esta
feature no tiene ninguno: sus cuatro consultas son RPC con el término como
parámetro ligado.

Por lo mismo, **el buscador no construye ningún `.or()`, `.filter()` ni
`.textSearch()`** con el término del usuario: eso es sintaxis de PostgREST y una
coma alteraría el predicado.

### `anon` no puede ni ejecutar los RPC

Los cuatro llevan un `REVOKE ALL … FROM anon` explícito. Hoy es redundante —las
policies de lectura son `TO authenticated`, así que un anónimo obtiene 0 filas o
`permission denied`— pero esa redundancia se apoya en una policy que **en este
repo ya fue `TO public` una vez**: el `COMMENT` de `"vehicles: leer todos
autenticado"` documenta que antes dejaba a `anon` leer lote, VIN y precios sin
autenticarse. Si esa policy se volviera a aflojar, sin el `REVOKE` el buscador
la serviría por RPC.

El arnés lo fija con **dos** aserciones y no una: `11a` lee la ACL (es la que un
`GRANT` de vuelta pone en rojo) y `11b` verifica el comportamiento (que sigue
verde aunque vuelva el `GRANT`, porque la RLS aguanta). Cada una sobrevive a que
la otra se afloje.

### Las tres respuestas de costo

- **1 o 2 caracteres** → `normalizeSearchTerm` devuelve `null` y no hay viaje a
  la base. El piso está **además** en las cuatro funciones SQL, para que llamar
  al RPC directo tampoco sea un barrido barato.
- **500 caracteres** → recorte a 100 **por puntos de código**, no por unidades
  UTF-16 (un `slice` a la mitad de un par suplente deja un surrogate suelto que
  rompe el JSON antes de llegar a la base).
- **Tecleando rápido** → cada llamada es independiente y sin estado compartido.
  El debounce y el descarte de respuestas viejas son de la fase de UI (ver
  abajo).

## Dependencias

- **→ `leads`**: `queries/lead-scope#getLeadsListScope` (submódulo concreto, no
  el barrel). Es la dirección real: `buscador` depende de `leads`, nunca al
  revés. Se importa en vez de reimplementar para que el ámbito del asesor
  simulado tenga **una sola** definición del lado de la app. La UI también
  depende de `leads/lib/lead-origin-icons` (`LEAD_ORIGIN_ICONS`,
  `DEFAULT_LEAD_ORIGIN_ICON_NAME`) para el chip de origen de un lead — no de
  `leads/components/lead-origin-badge`, cuyo contrato de props no encaja (ver
  el comentario en `global-search-lead-row.tsx`).
- **→ `@/lib/supabase/server`**, `@/lib/layout/perspective` (indirecto, vía
  `getLeadsListScope`).
- **→ `@/components/ui/modal`**: el panel se envuelve en `<Modal>` para
  heredar gratis su pila de Escape (`Drawer.hasOpenModal()` la consulta antes
  de cerrarse, así que un `Drawer` debajo de un buscador abierto no se cierra
  con el mismo Escape).
- **← `topbar-app.tsx`** monta `<GlobalSearchLauncher>` en el cluster derecho
  del header. Es el único consumidor de `buscador/components`.

## Puntos de extensión

- **Enlace "ver todos" / pantalla de resultados completos**: deliberadamente
  fuera de esta versión (ver "Estado" arriba). Si el panel de 5 por sección se
  queda corto, el problema a resolver primero es cómo enlazar sin poner el
  término en la URL — no está resuelto, no es un olvido.
- **Promoción de identificador exacto** (§6.3, `lib/promote-exact-match.ts`):
  cubre `#creator_seq`, lote completo y VIN completo. VIN requirió agregar la
  columna `vin` al `RETURNS TABLE` de `search_vehicles_global`
  (`20260828090000_search_vehicles_global_vin.sql`) — antes participaba del
  `WHERE` pero no viajaba en la respuesta, así que el cliente no podía
  confirmar que un resultado matcheó por VIN y no por nombre/lote. La UI no
  muestra el VIN en la fila normal, solo lo usa para esa comparación.
- **Next encola las server actions concurrentes** de una misma página. Con el
  debounce de 250 ms (`global-search-panel.tsx`) alcanza; el descarte de
  respuestas viejas es por número de generación (`generationRef`), porque
  abortar del lado del cliente no cancela el trabajo ya iniciado en el
  servidor. Si la cola llegara a molestar, el reemplazo es un Route Handler
  POST, que da la misma garantía de que el término no toca la URL.
- **Cotizaciones**: fuera de la v1 a propósito, no por olvido. `"quotes: leer"`
  es `USING (true)` y el recorte de qué cotizaciones ve un asesor vive sólo en la
  consulta de la pantalla; un buscador que las incluyera serviría por otra puerta
  lo que esa pantalla recorta. Entran cuando esa regla esté en la base.
- **Seguimientos, logística, eventos, contactos**: v2 (§3.3 del documento).
- **Catálogos archivados** (`is_active = false`): hoy no aparecen para nadie, ni
  para un admin. Es el mínimo común y evita una perilla que un llamante por
  PostgREST pueda dar vuelta. Si se quiere paridad con `/vehiculos`, el cambio es
  un parámetro derivado en el servidor — con el costo que eso implica.
- **Índices**: sólo se creó `idx_vehicles_vin_trgm`, con medición. El `WHERE` de
  los dos catálogos ya está escrito con la expresión concatenada que sus índices
  necesitarían, así que crearlos el día que hagan falta es una migración de una
  línea y ningún cambio de consulta. Ver la cabecera de la migración.

## Verificación

`./scripts/leak-guardrails-smoke.sh` — el bloque `BG` tiene 18 aserciones sobre
esta feature (ámbito, comodines, piso, columnas prohibidas en la firma de los
RPC, contadores, archivados, y que las 7 funciones de búsqueda sigan siendo
`SECURITY INVOKER`). Están probadas en las dos direcciones: neutralizar el
predicado de ámbito o devolver `min_price_usd` las pone en rojo.

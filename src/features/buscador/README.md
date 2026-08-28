# `buscador` — buscador global (capa de datos)

## Propósito

Una sola pregunta —un término escrito en el header— hecha contra cuatro
entidades a la vez, **acotada a lo que el que busca puede ver**: leads,
vehículos de subasta, catálogo China y catálogo Oficina.

El diseño completo, con el inventario de visibilidad que lo justifica, está en
[`docs/buscador-global.md`](../../../docs/buscador-global.md). Este README
documenta lo construido; el documento explica por qué.

**Estado: sólo capa de datos.** No hay `components/`, el header no está tocado y
no existe la página de resultados. Lo que falta para la v1 está en
[Puntos de extensión](#puntos-de-extensión).

## Estructura de carpetas

```
buscador/
├── types.ts                    # las 4 filas + la forma de la respuesta
├── lib/search-term.ts          # normalizeSearchTerm — puro, sin I/O
├── queries/global-search.ts    # 'server-only' — Promise.allSettled de los 4 RPC
└── actions.ts                  # 'use server' — searchGlobal(term)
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
            └─ rpc search_office_vehicles(p_q, p_limit)
```

Los cuatro RPC son `LANGUAGE sql STABLE` y **`SECURITY INVOKER`**
(`supabase/migrations/20260828080000_search_global.sql`). No hay ninguna función
`SECURITY DEFINER` nueva, y no hace falta: cada consulta corre contra la RLS del
llamante, que ya sabe la respuesta.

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
  simulado tenga **una sola** definición del lado de la app.
- **→ `@/lib/supabase/server`**, `@/lib/layout/perspective` (indirecto, vía
  `getLeadsListScope`).
- Nadie depende de `buscador` todavía.

## Puntos de extensión

- **La UI de la v1** (§5.4, §6 y §8.4 del documento): overlay disparado desde
  `topbar-app.tsx`, secciones en orden fijo, máximo 5, sin contadores, la línea
  «Simulando Asesor — se ocultan resultados fuera de su alcance» **incondicional**
  mientras haya simulación, debounce de 250 ms y **descarte de respuestas viejas
  por id de petición** (abortar del lado del cliente no cancela el trabajo del
  servidor, y sin descarte el resultado de «toy» pisa al de «toyota»).
- **Promoción de identificador exacto** (§6.3): función pura sobre los
  resultados ya traídos — nunca una quinta consulta, que sería un canal de
  tiempo.
- **Next encola las server actions concurrentes** de una misma página. Con el
  debounce alcanza; si molestara, el reemplazo es un Route Handler POST, que da
  la misma garantía de que el término no toca la URL.
- **Cotizaciones**: fuera de la v1 a propósito, no por olvido. `"quotes: leer"`
  es `USING (true)` y el recorte de qué cotizaciones ve un asesor vive sólo en la
  consulta de la pantalla; un buscador que las incluyera serviría por otra puerta
  lo que esa pantalla recorta. Entran cuando esa regla esté en la base.
- **Seguimientos, logística, eventos, contactos**: v2 (§3.3 del documento).
- **Catálogos archivados** (`is_active = false`): hoy no aparecen para nadie, ni
  para un admin. Es el mínimo común y evita una perilla que un llamante por
  PostgREST pueda dar vuelta. Si se quiere paridad con `/catalogo`, el cambio es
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

# Plan de implementación — Configuración › Puertos (opción `1a`)

Reconocimiento contra el repo de `docs/rediseno/puertos-rediseno.md` y del
mockup `docs/rediseno/Puertos.html` (**solo `1a`**, markup líneas 522-944 y el
script compartido 1424-2910; `1b` ignorada). **No se escribió nada en `src/`**:
esto es el plan, con ruta y línea.

Mismo método que `docs/rediseno/contactos-plan.md`. El lenguaje visual ya está
resuelto en `docs/rediseno/TOKENS-claro.md` y no se vuelve a decidir: §7 sólo
dice qué filas de esa tabla ya alcanzan y cuáles faltan.

La pantalla es más acoplada que Contactos. `ports` la leen cinco lugares
además de esta pantalla —`logistica/queries/shipments.ts:226-231`
(`select('id, name')` filtrado por `is_available`),
`logistica/queries/setup-status.ts:34-37` (conteo de disponibles),
`vehiculos/queries/vehicle-filter-options.ts:34` (`select('id, name')`),
`configuracion/queries/config-hub-metadata.ts:98` (conteo)— pero **ninguno
importa nada de `components/`**: todos van directo a `supabase.from('ports')`.
El riesgo de este frente está adentro del componente, no en los bordes, igual
que en Contactos.

---

## 0. Lo que no puedo decidir solo

1. **La columna del predeterminado global no existe.** `app_settings` tiene 45
   columnas y ninguna sirve (`database.generated.ts:13-...`, listado completo
   en §3.a). **Bloqueante**: sin migración no hay capa global. La migración
   mínima está propuesta en §3.a — no la escribí.
2. **La preferencia personal no tiene dónde vivir.** No hay tabla de
   preferencias por usuario ni columna libre en `profiles`
   (`database.generated.ts`, §3.b). Hay dos salidas: **cookie** (precedente
   exacto: `PERSPECTIVE_COOKIE`) o **tabla nueva**. Recomiendo la cookie.
   ¿Se acepta que sea por dispositivo y no por cuenta?
3. **¿«El más cercano» es global o del país activo?** La especificación se
   contradice: §2.b dice que al pegar coordenadas «si ese puerto es de otro
   país, el país activo cambia solo» (global), y §3 tiene la fila «Clic en el
   mapa sin ningún puerto activo **en el país**» (por país). El mockup calcula
   global (`nearestPort`, `Puertos.html:1732-1741`, recorre `PORTS` entero).
   Recomiendo **global**. Ver §4.c.
4. **El país sale de una columna de texto libre.** `ports.country` es
   `text` nullable sin constraint (`remote_schema.sql:9896`). Hoy tiene dos
   valores exactos —`Chile` y `Estados Unidos`— pero nada impide que mañana
   convivan `Estados Unidos` y `EE.UU.` como dos pestañas distintas, ni que
   una fila quede en `NULL`. ¿Se normaliza al guardar (combobox con los
   países que ya existen), se deja libre, o entra en la misma migración de §3
   una columna de código ISO? Ver §2.d.
5. **La fila «Puerto sin coordenadas» de §3 describe un estado imposible.**
   `latitude`/`longitude` son `NOT NULL` con CHECK de rango
   (`remote_schema.sql:9899-9900`, `:9910-9911`). ¿Se borra esa fila de la
   tabla de estados, o la especificación anticipa hacerlas nullables (otra
   migración)?
6. **`NEXT_PUBLIC_MAP_STYLE_URL` queda sin uso.** Hoy vale
   `https://demotiles.maplibre.org/style.json` (`.env` y `.env.example`) y es
   el único consumidor `ports-map.tsx:37-39`. Con el mapa político la variable
   no la lee nadie. ¿Se borra de los dos `.env`, o se conserva como _override_
   opcional para un fondo satelital en «Ampliar mapa»?
7. **Nadie puede llegar a la pantalla sin permiso de escritura.**
   `page.tsx:10` hace `requireRole('admin','owner')` y la policy es
   `"ports: admin/owner gestionar"` (`remote_schema.sql:15170`): todo el que
   ve esta pantalla puede escribir en ella, así que la fila «Sin permiso de
   escritura» de §3 es inalcanzable. Es la misma conclusión que
   `contactos-plan.md` §0.8. ¿Cableo igual el `canWrite` (queda en `true`,
   listo para un rol de sólo lectura) o lo documento como inalcanzable?
8. **La modal «Ampliar mapa» no está dibujada con el editor adentro.** El
   mockup la dibuja (`Puertos.html:1300-1422`) pero su panel derecho es la
   lista de puertos por país (`render`, `:2700-2745`): del editor de áreas no
   hay un píxel. La especificación §2.f sí lo pide. Diseño el panel derecho de
   la modal como «lista de puertos + editor del puerto seleccionado» (§6.f);
   ¿alcanza o hace falta mockup?
9. **Ningún puerto tiene área dibujada.** `select count(*) from ports where
area is not null` devuelve **0** sobre la base local (que es exactamente el
   seed). El editor que la restricción protege nunca se usó en datos reales.
   Lo muevo intacto igual —es lo pedido— pero conviene saberlo: el commit que
   lo mueve es el primero que lo va a ejercitar de verdad.

---

## 1. La decisión grande: de dónde sale el mapa político

### 1.a Lo que hay hoy, medido

`ports-map.tsx` (1014 líneas) monta `maplibregl.Map` con
`style: MAP_STYLE` (`:263`), centro `[-63.5, -16.5]` y zoom 4 (`:40-41`) — o
sea **abre sobre Bolivia, que es el único país de la operación sin puertos**.
`MAP_STYLE` sale de `NEXT_PUBLIC_MAP_STYLE_URL`, que en `.env` vale
`https://demotiles.maplibre.org/style.json`.

Eso fija dos hechos que hay que tener a mano antes de comparar rutas:

- **Hoy el mapa no anda sin internet.** El estilo, los tiles y los glifos de
  las etiquetas son tres fetch a `demotiles.maplibre.org`.
- **Demotiles no tiene lo que `1a` necesita.** Es un teselado de contornos de
  país derivado de Natural Earth: no trae divisiones internas ni ciudades. Los
  estados de EE. UU., las regiones de Chile y las ciudades rotuladas **hay que
  ponerlos igual**, se cambie o no de motor.

> **Corolario que ordena todo lo que sigue:** la pregunta «de dónde sale la
> geometría» (§2) es **independiente** de la pregunta «qué motor la dibuja».
> Las dos rutas versionan exactamente los mismos archivos. Lo único que se
> decide acá es quién los pinta.

### 1.b Las dos rutas, contra los cuatro criterios

|                                                                                                 | **Ruta A — MapLibre alimentado con contornos**                                                                                                                                                                                                                                                                              | **Ruta B — proyección propia (d3-geo + SVG)**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Motor JS** (minificado / gzip, medido sobre `node_modules` y con `esbuild --bundle --minify`) | `maplibre-gl` 1 032 KB / **276 KB gz** + `terra-draw` 215 KB / **41 KB gz** + adaptador 8 KB + CSS 68 KB / **10 KB gz** → **≈ 327 KB gz**                                                                                                                                                                                   | `d3-geo` + `topojson-client` (mercator + albersUsa + path + transform + bounds + centroid + feature) 29 KB / **11,3 KB gz**; sólo mercator+path: 20 KB / **7,9 KB gz** → **≈ 11 KB gz**                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Geometría**                                                                                   | la misma de §2 (≈ 62 KB gz día 1)                                                                                                                                                                                                                                                                                           | la misma de §2 (≈ 62 KB gz día 1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **¿Anda sin internet?**                                                                         | **Sí, pero hay que cambiar algo**: el `style` pasa de URL a objeto local (`{version:8, sources:{}, layers:[{type:'background'}]}`) + fuentes `geojson` con datos de `public/`. Cero fetch remoto. Es _menos_ código que hoy, no más                                                                                         | **Sí por construcción**: no hay concepto de tile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Cuánto sobrevive de `ports-map.tsx`**                                                         | **≈ 1014 de 1014 líneas**, redistribuidas. Los 253 que son API de MapLibre (`:129-189` áreas, `:191-253` marcadores, `:256-314` init, `:326-364` click, `:556-563` resize) se conservan y se extienden; los ~760 restantes (formulario, modales, CRUD optimista) son agnósticos del motor y se mudan igual en las dos rutas | **≈ 760 de 1014**. Los 253 de MapLibre se borran y se re-derivan en SVG                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **¿El editor de terra-draw sigue funcionando sin reescribirse?**                                | **Sí, literalmente.** El bloque `:272-300` (`new TerraDraw({ adapter: new TerraDrawMapLibreGLAdapter({ map }), modes: […] })`, `draw.on('finish')`, `draw.setMode`) se mueve de archivo sin tocar una línea                                                                                                                 | **No.** `TerraDrawMapLibreGLAdapter` habla `maplibregl.Map`. Para un SVG hay que implementar `TerraDrawBaseAdapter` (`terra-draw/dist/extend.d.ts`): 8 métodos abstractos —`getMapEventElement`, `project`, `unproject`, `setCursor`, `getLngLatFromEvent`, `setDraggability`, `setDoubleClickToZoom`, `clear`— más **`render(changes, styling)`**, que es el pipeline de dibujo entero. El adaptador oficial de MapLibre mide **675 líneas de TypeScript** (su sourcemap: `src/terra-draw-maplibre-gl-adapter.ts`), y ése puede apoyarse en fuentes GeoJSON nativas; uno de SVG además tiene que resolver hit-testing a mano |

### 1.c El veredicto

**La ruta B obliga a reescribir el editor, así que queda descartada.**

No es una cuestión de esfuerzo: es exactamente la restricción dura del
enunciado. Escribir 675+ líneas de adaptador para que terra-draw dibuje sobre
un `<svg>` propio **es** reimplementar el editor, aunque el archivo
`area-editor.tsx` conserve las llamadas `draw.setMode('polygon')`. El editor
se muda, no se reimplementa.

Registro la variante que sí sortearía la restricción, para que quede
descartada con razón y no por omisión: **el híbrido** —SVG en la pantalla,
MapLibre sólo adentro de «Ampliar mapa»— deja el editor intacto y baja la
carga del camino común a 11 KB gz (MapLibre entra recién al abrir la modal,
con `next/dynamic`, igual que hoy entra con `ports-map-loader.tsx:8-17`). Lo
descarto por una razón concreta, no estética: **el mapa político quedaría
escrito dos veces**, una como paths de `d3.geoPath` y otra como capas
`fill`/`line` de MapLibre, con dos juegos de reglas de pintura sobre los
mismos archivos de §2. Y la modal dejaría de ser «el mismo mapa en grande»
(especificación §2.f) para ser un parecido que hay que mantener sincronizado a
mano. Dos motores para una pantalla de configuración que se abre una vez por
trimestre no se paga.

**Recomendación: ruta A.** Se banca así:

1. **Es la única que respeta la restricción dura sin costo.** Cero líneas del
   editor cambian.
2. **El costo de bundle ya está pagado y no crece.** `PortsMapLoader` ya carga
   MapLibre en un chunk aparte con `ssr:false` (`ports-map-loader.tsx:8-17`);
   ninguna otra pantalla lo importa (`grep maplibre|terra-draw src/` sólo
   devuelve `ports-map.tsx`). Los 327 KB gz son el precio de hoy, no un precio
   nuevo, y no los paga nadie que no entre a `/configuracion/puertos`.
3. **El «sin internet» se gana con menos código, no con más.** Reemplazar la
   URL del estilo por un objeto literal y colgar dos fuentes `geojson`
   elimina las tres dependencias de red que hay hoy.
4. **El mockup en d3 no se tira: es la especificación de qué dibujar.** Sus
   capas (vecinos → relleno base → divisiones con tinte → contorno → ciudades
   → línea punteada → puertos, `Puertos.html:1888-2059`) se traducen 1 a 1 a
   capas de MapLibre en el mismo orden.

### 1.d Lo que la ruta A cuesta, dicho de frente

Tres costos reales. Ninguno cambia la recomendación; los tres tienen que estar
en el plan porque son el trabajo de verdad del commit 4.

- **No hay Albers.** MapLibre 5.24 sólo proyecta `mercator`, `globe` y
  `vertical-perspective`
  (`@maplibre/maplibre-gl-style-spec@24.10.0/dist/index.d.ts:545-555`). El
  mockup encuadra EE. UU. con `d3.geoAlbersUsa()`
  (`Puertos.html:1917-1918`), que además mete Alaska y Hawái en _insets_.
  **Propuesta**: encuadrar EE. UU. en los 48 contiguos con
  `fitBounds([[-125,24],[-66,50]])`. Los tres puertos de EE. UU. de la base
  (Long Beach, Savannah, Houston) están todos ahí. Divergencia documentada en
  §9.
- **Las etiquetas no pueden ser capas `symbol`.** Una capa `symbol` necesita
  un servidor de glifos (hoy remoto, en demotiles), y sus `paint` son JSON:
  no leen variables CSS, así que el modo oscuro necesitaría una segunda
  paleta. **Propuesta**: las etiquetas son `maplibregl.Marker` con un `<div>`,
  que es **el patrón que el archivo ya usa** para los pines
  (`ports-map.tsx:219-244`): heredan tipografía y tokens del tema gratis. El
  volumen es chico — 16 regiones de Chile o ≤50 estados, ≤10 ciudades, ≤7
  códigos de puerto. Se pierde el _collision avoidance_ de las capas `symbol`;
  se compensa con el mismo filtro por área que usa el mockup
  (`ap.area(d) > 900`, `Puertos.html:1949`).
- **Los `paint` de MapLibre no leen `var(--token)`.** Es la única pieza donde
  la ruta B era más simple. **Propuesta**: los tokens de mapa se definen en
  `globals.css` (§7.c) y el componente los resuelve una vez con
  `getComputedStyle(document.documentElement).getPropertyValue('--map-water')`,
  re-aplicando `setPaintProperty` cuando cambia el tema. La suscripción ya
  existe: `useTheme()` de `@/components/layout/theme-provider` es un
  `useSyncExternalStore` sobre la clase `dark` de `<html>`.

---

## 2. Geometría y ciudades de referencia

### 2.a Qué países hacen falta **hoy**

Contra la base local (`docker exec supabase_db_ip psql`, que coincide fila por
fila con `supabase/seed/02_catalogos.sql:342-350`):

| `country`      | puertos | disponibles | sin coordenadas | con área |
| -------------- | ------- | ----------- | --------------- | -------- |
| Chile          | 4       | 3           | 0               | 0        |
| Estados Unidos | 3       | 3           | 0               | 0        |

**Dos países. Ni China ni Bolivia.** Los cinco puertos chinos del mockup
(`Puertos.html:1517-1608`) están marcados por su propio comentario como «la
propuesta nueva de esta pantalla», y **Bolivia no puede tener puertos nunca**:
es mediterránea, y es justamente el país al que la carga llega por tierra
desde Arica o Iquique. Que el mockup la dibuje como pestaña
(`COUNTRIES`, `:1616-1622`) contradice la propia regla de la especificación
§3 («País sin puertos → el país no aparece como pestaña»). Manda la
especificación: **las pestañas se derivan de los datos, nunca de una lista
fija**, y hoy son dos.

China entra al día siguiente de que alguien cargue un puerto chino. Por eso
mido también su geometría, pero **no se versiona hasta que haga falta**: el
mapa tiene que degradar solo (§2.d).

### 2.b Los archivos, con fuente, licencia y peso

Todos los tamaños son del archivo ya recortado a lo que se usa y cuantizado a
`1e4` con `topojson-client@3`, medidos en el scratchpad de esta sesión.

| Archivo propuesto                           | Qué trae                                                                                                              | Fuente                                                                                                | Licencia                                                                                                             | Crudo / gzip       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `public/geo/world.topo.json`                | Chile, EE. UU. y 15 vecinos (AR, BO, PE, BR, PY, UY, CA, MX, CU, BS, GT, BZ, HN, EC, CO)                              | `world-atlas@2.0.2/countries-50m.json` → Natural Earth 4.1.0 Admin 0, 1:50 m                          | paquete ISC; **datos de dominio público** (Natural Earth renuncia expresamente a todo reclamo y no exige atribución) | **174 KB / 40 KB** |
| `public/geo/adm1-US.topo.json`              | 51 estados + contorno de la nación                                                                                    | `us-atlas@3.0.1/states-10m.json` → _cartographic boundary shapefiles_ del Census Bureau, edición 2017 | paquete ISC; **datos de dominio público** (obra del gobierno federal de EE. UU., 17 U.S.C. §105)                     | **95 KB / 22 KB**  |
| `public/geo/adm1-CL.topo.json`              | 16 regiones con su nombre en español (_Arica y Parinacota, Tarapacá, Antofagasta, …, Magallanes y Antártica Chilena_) | `natural-earth-vector/geojson/ne_10m_admin_1_states_provinces.geojson`, filtrado `adm0_a3 = 'CHL'`    | **dominio público** (Natural Earth)                                                                                  | **131 KB / 31 KB** |
| _(diferido)_ `public/geo/adm1-CN.topo.json` | 32 provincias                                                                                                         | el mismo archivo NE 10 m, `adm0_a3 = 'CHN'`                                                           | dominio público                                                                                                      | 240 KB / 50 KB     |

**Día 1 = `world` + `adm1-US` + `adm1-CL` = 400 KB crudos / ≈ 93 KB gzip**, y
sólo se descarga el `adm1-*` del país activo: la primera pintura real pesa
**world (40 KB gz) + el adm1 del país (22 o 31 KB gz)**.

Tres notas que ahorran trabajo a quien implemente:

- **No usar `cn-atlas@0.1.2`**, que es lo que carga el mockup
  (`Puertos.html:1827-1834`). Pesa **1,79 MB crudos / 708 KB gzip** — 14×
  más que la misma capa sacada de Natural Earth — y su licencia ISC cubre el
  empaquetado, no la procedencia del dato, que el README no declara. Con NE
  10 m se obtiene lo mismo en 50 KB gz y con procedencia conocida.
- **No usar `countries-110m`** para el mapa del mundo, aunque tiente (20 KB
  crudos / 7 KB gz). Chile **es** su costa; a 1:110 m los fiordos y la costa
  se aplanan y a 520 px de alto se nota. 1:50 m es el mínimo honesto.
- **Natural Earth 50 m no trae Chile en admin-1.** Ese archivo sólo tiene 9
  países (AU, BR, CA, CN, IN, US y pocos más). Chile aparece recién en el de
  10 m, que pesa 40 MB sin filtrar — por eso el recorte es obligatorio y por
  eso va en un script, no a mano.

### 2.c Cómo se generan y dónde viven

Un `scripts/gen-map-geometry.ts` invocado por `pnpm gen:map-geometry`, con el
mismo contrato que `scripts/gen-sql-snapshot.ts`: **la salida se commitea y no
se edita a mano**, el script es la única forma de regenerarla, y el encabezado
del JSON lo dice. `world-atlas`, `us-atlas`, `topojson-client`,
`topojson-server` y `topojson-simplify` entran como **`devDependencies`** — el
runtime del navegador sólo necesita `topojson-client` (729 B gz) para
`feature()`, o ni eso si se decide commitear GeoJSON ya convertido.

Van a `public/geo/` y no a `src/`: son datos estáticos de decenas de KB que
deben poder cachearse por HTTP y cargarse **sólo cuando se abre el país**,
no incrustarse en el chunk de la pantalla.

### 2.d El puente entre `ports.country` (texto libre) y la geometría

Un módulo `features/configuracion/lib/map-geography.ts` con una tabla por
país: nombre(s) aceptados → `cc`, id numérico de Natural Earth, _bbox_ de
encuadre y archivo `adm1` (opcional). Es la traducción del trío
`COUNTRIES`/`BBOX`/`CITIES` del mockup (`Puertos.html:1616-1682`), pero
resuelto por **coincidencia laxa** (sin acentos, sin puntos, minúsculas) para
que `Estados Unidos`, `EE. UU.`, `EEUU` y `USA` caigan en la misma entrada.

**Degradación obligatoria, porque el país es texto libre**: si un valor de
`ports.country` no resuelve contra la tabla —o es `NULL`
(`remote_schema.sql:9896` lo permite)— la pestaña **igual aparece** con sus
puertos, y el mapa cae al encuadre por _bounding box_ de los puertos de esa
pestaña sobre la capa mundial, sin divisiones internas ni tintes. Nunca una
pestaña sin mapa, nunca un mapa vacío. Los `NULL` se agrupan en una pestaña
«Sin país» al final, para que la fila sea alcanzable y se pueda corregir.

### 2.e Las ciudades rotuladas

La lista del mockup (`CITIES`, `Puertos.html:1638-1682`): 10 ciudades para
EE. UU., 7 para Chile, 10 para China, 7 para Bolivia — nombre en español,
latitud y longitud. **Se transcribe tal cual** a `map-geography.ts`, quitando
Bolivia (no va a tener pestaña) y dejando China comentada hasta que haya un
puerto chino.

Vive en TypeScript, no en la base, por tres razones: la especificación §5 la
deja explícitamente fuera de alcance como dato editable («el reconocimiento
de lugares se resuelve con la lista acotada de ciudades/países de referencia
que ya necesita el mapa político»); son ~17 filas que cambian una vez cada
varios años; y ponerlas en la base cuesta una migración, una policy, una
pantalla de ABM y una query nueva — las cuatro cosas que este frente tiene
prohibido inventar. Se versiona **junto a la geometría** y el README de la
feature dice quién la mantiene.

Regla de dibujo que el mockup ya resuelve bien y conviene copiar: una ciudad
**no se rotula si tiene un puerto a menos de 70 km**
(`Puertos.html:2043-2047`). El pin y su código ganan; dos etiquetas en el
mismo píxel no se leen. Con los datos de hoy eso silencia Arica, Iquique,
Antofagasta y Houston.

---

## 3. El país predeterminado, en dos capas

### 3.a Capa global — `app_settings` · **BLOQUEANTE**

Las 45 columnas de `app_settings` son `company_*` (4), `quote_*` (34),
`logistics_*` (3), `registration_open`, `visited_ttl_hours`,
`importer_profile_id`, `rates_updated_at`, `id`, `updated_at`, `updated_by`.
**Ninguna sirve y no hay `jsonb` libre.**

**Migración mínima propuesta (no escrita):** agregar a `public.app_settings`
una columna `ports_default_country text` nullable, sin default y sin
constraint, con su `COMMENT ON COLUMN` explicando que guarda el valor tal cual
de `ports.country`. `text` y no enum ni FK porque `ports.country` **es** texto
libre (decisión 4): un enum obligaría a decidir antes qué países existen, y
una FK obligaría a inventar una tabla de países. **No hace falta policy
nueva**: `"app_settings: leer autenticado"`
(`remote_schema.sql:14558`) y `"app_settings: owner editar"` (`:14562`) ya
cubren SELECT y UPDATE, y la segunda deja la escritura en manos del dueño —
que es exactamente lo que pide la especificación §2.c.

**Patrón exacto de escritura — se calca `updateCompanyInfo`**
(`configuracion/actions/settings-actions.ts:240-286`), no
`updateDollarRates`: esa pasa por el RPC `update_quote_constants`, que lista
columna a columna sólo las `quote_*`. La pieza que hay que copiar sí o sí es
la de `:264-282`, con su comentario:

```ts
const { data, error } = await supabase
  .from('app_settings')
  .update({ ports_default_country: value, updated_by: user?.id ?? null })
  .eq('id', 1)
  .select('id') // ← no es decorativo
  .maybeSingle()
if (error) {
  return { error: error.message }
}
if (!data) {
  return { error: 'Sólo el dueño puede fijar el país global.' }
}
```

El `.select('id')` es lo que distingue «no tenía permiso» de «no había nada
que cambiar»: la policy es sólo-owner, un admin pasa el `checkAdminOrOwner()`
del principio pero la RLS le filtra la fila y el UPDATE termina con **cero
filas y sin error**. Sin eso, un admin ve «Guardado» y no se guardó nada. Está
documentado palabra por palabra en `settings-actions.ts:257-263`.

**Patrón de lectura — `getPanelThresholds`**
(`logistica/queries/logistics-metrics.ts:164-181`): `.select('<columna>')`
—sólo la que se usa, nunca `*`: son 45 columnas y varias con comentario de
«inerte»— `.eq('id', 1).maybeSingle()`, y el fallback resuelto en TypeScript.

**Consecuencia obligatoria de la migración:** `pnpm gen:types` →
ajustar alias en `database.ts` si hace falta → `pnpm typecheck` →
**`pnpm gen:sql-snapshot`**. Lo último no es opcional:
`test/sql-parity/snapshot-freshness.test.ts:53` compara el sha256 de
`supabase/migrations/*.sql` y queda en **rojo** hasta que se regenere
(`test/sql-parity/catalog.ts:157-162`). Es el único test del repo que este
frente puede romper (§8.b).

### 3.b Capa personal — sin lugar donde vivir · **BLOQUEANTE si tiene que ser por cuenta**

No hay tabla de preferencias por usuario y `profiles` no tiene columna libre
(sus 29 columnas son identidad, perfil público, redes y bloqueo).

**Recomendación: cookie, sin migración.** El precedente es exacto y está a
tres archivos de distancia:

| Pieza     | Perspectiva (existe)                                                                                                                       | Puertos (propuesta)                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Constante | `PERSPECTIVE_COOKIE = 'perspective'` (`lib/layout/perspective-shared.ts:5`)                                                                | `PORTS_COUNTRY_COOKIE` en `configuracion/lib/ports-default-shared.ts`       |
| Escritura | `setPerspective()` (`lib/layout/perspective-actions.ts:20-35`), `'use server'`, valida antes de escribir, `maxAge` 1 año, `sameSite:'lax'` | `setPortsDefaultCountry()`, valida contra los países que hoy tienen puertos |
| Lectura   | `getPerspective()` (`lib/layout/perspective.ts:35`), `server-only`, `cookies()` + `React.cache()`                                          | idem, leída por `page.tsx`                                                  |

Lo que compra: **cero migración**, y sobre todo que la resuelve el Server
Component — la página ya renderiza con el país correcto, sin parpadeo de «se
abrió EE. UU. y saltó a Chile». `localStorage` (el otro precedente del repo,
`lib/layout/sidebar-collapsed.ts:1-30`) no sirve acá justamente por eso: el
servidor no lo ve.

Lo que cuesta, y por eso es decisión 2: **es por navegador, no por cuenta**.
El mismo usuario en el teléfono abre en el global.

**Si la respuesta es que tiene que ser por cuenta, es bloqueante.** Migración
mínima propuesta (no escrita): tabla `public.user_settings` con
`user_id uuid primary key references public.profiles(id) on delete cascade`,
`ports_default_country text`, `updated_at timestamptz not null default now()`,
RLS activa y una sola policy de «fila propia» (`user_id = auth.uid()`) para
SELECT/INSERT/UPDATE. Es la puerta de entrada de cualquier preferencia
personal futura, así que conviene que el nombre no diga «ports».

### 3.c Precedencia y caída

Se resuelve en el servidor, en `page.tsx`, en este orden:

```
?pais= en la URL  →  cookie personal  →  app_settings  →  primer país con puertos
```

y después, **siempre**, una validación: gane quien gane, si ese país no tiene
ninguna fila en `ports`, se cae al primer país con puertos (orden alfabético
del `country`), **sin error y sin toast** (especificación §2.c). Si no hay
ningún puerto en toda la base, no hay pestañas: la pantalla arranca en el
vacío grande con «Nuevo puerto» (§3 de la especificación, primera fila).

El `?pais=` al frente es una divergencia mía respecto de la especificación,
que no menciona la URL. Lo agrego por la misma regla que ya rige los filtros
del proyecto —«un enlace con filtros siempre gana» (`CLAUDE.md`, §
`useFilterMemory`)— y con la misma pieza que usa Contactos para `?empresa=`
(`useUrlState`, `contactos/components/empresas-screen.tsx:101`,
`history:'replace'` porque cambiar de pestaña no es algo que se deshaga con
Back). Queda anotado en §9 para revertirlo de una línea.

**Cómo se dice en la UI.** La etiqueta del botón distingue las dos capas, que
es el «nada silencioso» de la especificación §2.c: `Predeterminado: Chile`
cuando viene del global, `Predeterminado: Chile · solo para vos` cuando lo
pisa la cookie. El panel muestra «Fijar global: <país activo>» sólo si el
perfil es `owner` (la policy es sólo-owner, mostrárselo a un admin es
prometer algo que la base va a rechazar) y «Solo para mí: <país activo>»
siempre.

---

## 4. El cálculo del más cercano

### 4.a El volumen real

**7 puertos hoy.** 4 en Chile (3 disponibles), 3 en EE. UU. (3 disponibles).
Cero sin coordenadas.

**En tres años**: el mockup propone 5 puertos chinos; sumando una alternativa
por costa y algún puerto de destino más, el techo realista es **20 a 30
puertos**. Para que el número doliera en el cliente habría que pasar los
~50 000, que es tres órdenes de magnitud más de lo que esta empresa va a tener
jamás — hay ~4 900 puertos marítimos en el mundo entero.

### 4.b Cliente, sin dudarlo

Haversine (`distKm`, `Puertos.html:1722-1731`: radio 6371 km,
`2·R·asin(√…)`) sobre 7 filas son 7 `Math.asin`. A 30 filas, 30. Es ruido
frente a un repintado del mapa.

Tres razones más, todas del repo y no de la teoría:

1. **El dato ya está en el cliente.** `getPortsData()`
   (`configuracion/queries/ports.ts:5-9`) hace `select('*')` sin filtro y baja
   las 7 filas por props (`page.tsx:22`). Calcular en la base sería pedir de
   vuelta algo que ya se tiene.
2. **Meterlo en la base exige una query nueva**, que las restricciones de este
   frente prohíben.
3. **La interacción no lo tolera.** El clic tiene que dibujar el punto, la
   línea punteada y los km en el mismo _frame_. Un round-trip por clic
   convierte un gesto de exploración en un formulario.

Va a `features/configuracion/lib/geo-distance.ts`: funciones puras, sin I/O ni
React (es lo que la convención de `lib/` pide), con test propio — el primer
test que va a tener esta pantalla.

### 4.c Qué entra al cálculo

```
is_available === true   AND   Number.isFinite(lat) && Number.isFinite(lng)
```

- **`is_available` es la regla dura de la especificación §3**: «recomendar un
  puerto que no se puede usar es peor que no recomendar nada». **El mockup no
  la cumple** — `nearestPort` (`Puertos.html:1732-1741`) recorre `PORTS`
  entero, disponibles y deshabilitados. Manda la especificación. Con los datos
  de hoy la diferencia es visible: San Antonio (`CLSAI`, deshabilitado) es el
  puerto más cercano a Santiago, y sin la regla sería lo que la tarjeta
  recomienda.
- **El guard de coordenadas es defensivo, no funcional.** `latitude` y
  `longitude` son `NOT NULL` con CHECK de rango
  (`remote_schema.sql:9899-9900`, `:9910-9911`): el estado que la
  especificación §3 llama «Puerto sin coordenadas» **no puede existir**
  (decisión 5). Dejo el `isFinite` igual porque cuesta dos comparaciones y
  cubre el `0,0` que la especificación quiere evitar explícitamente, pero
  **no** construyo el affordance de «completá las coordenadas» en la tabla
  hasta que ese estado sea posible.
- **Ámbito: global**, no acotado al país activo (decisión 3). La pregunta que
  la pantalla contesta —«¿qué puerto le queda más cerca a esta subasta?»— no
  sabe de pestañas, y la propia especificación §2.b describe el caso de que la
  respuesta esté en otro país y la pestaña cambie sola. Con ámbito global, la
  fila «sin ningún puerto activo» de §3 pasa a leerse: _no hay ningún puerto
  disponible en toda la base_, que es el estado real de arranque de una
  instalación nueva, y el panel ofrece «Crear acá».
- **Encuadre cuando la respuesta se va del país** (hueco del mockup, que
  encuadra sólo por _bbox_ del país, `Puertos.html:1925-1934`): el mapa encuadra
  la **unión** de (bbox del país activo, punto clicado, puerto más cercano).
  Sin eso, pegar una coordenada de La Paz deja el pin fuera de cuadro.

---

## 5. El buscador de tres comportamientos

Un solo campo, `ports-search-field.tsx`, con la lógica pura en
`configuracion/lib/port-search.ts` (testeable sin DOM). Debounce 220 ms, como
el mockup (`Puertos.html:2771`). El resultado del reconocimiento se dice en
texto chico al lado del campo, **nunca en un toast** (especificación §2.b).

### 5.a El orden en que se prueba, y por qué ése

Es el del mockup (`hookSearch`, `Puertos.html:2766-2834`) y está bien: va de
lo **inequívoco** a lo **ambiguo**.

| #   | Se prueba           | Reconoce                                                                                                                    | Qué hace                                                                                                                                      | Texto del _hint_                               |
| --- | ------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 1   | **Coordenadas**     | `^(-?\d{1,3}(\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(\.\d+)?)$` — coma, punto y coma o espacio; signo opcional; decimales opcionales | Mueve el mapa al punto, dibuja el pin, calcula el más cercano y **cambia de pestaña si el puerto es de otro país**. Limpia el filtro de texto | `Coordenadas reconocidas · -20.2087, -70.1526` |
| 2   | **Puerto conocido** | subcadena sobre `name + code + city`                                                                                        | Selecciona el puerto, cambia a su pestaña, lo resalta en mapa y tabla                                                                         | `Coincide con CLIQQ`                           |
| 3   | **Lugar conocido**  | la lista de §2.e: ciudades de referencia + nombres de país                                                                  | Ciudad → mueve el mapa y calcula el más cercano. País → sólo cambia de pestaña, sin pin                                                       | `Lugar: Santiago` / `País: Chile`              |
| 4   | **Texto libre**     | lo que quede                                                                                                                | Filtra la tabla por nombre, código, ciudad y país. El mapa no se mueve                                                                        | `Sin coincidencias` si no hay filas            |

Por qué las coordenadas van primero: `-20.2087, -70.1526` no es el nombre de
ningún puerto ni de ninguna ciudad, así que probarlo primero no le quita nada
a nadie y evita que el filtro de texto vacíe la tabla mientras el usuario
pega. Por qué los puertos van antes que los lugares: «Iquique» es a la vez
ciudad de referencia y ciudad de un puerto, y lo que el usuario quiere cuando
escribe el nombre de un puerto es el puerto.

**Ambigüedad lat/lng resuelta como el mockup** (`parseCoords`,
`Puertos.html:1742-1758`): si el primer número cabe en ±90 y el segundo en
±180, es `lat,lng`; si sólo funciona al revés, se acepta invertido. Sólo
decimales — sin grados/minutos/segundos, que es lo que el _placeholder_ ya
promete: «…o pegá coordenadas: -20.2087, -70.1526».

### 5.b Cuando las coordenadas caen en otro país

Es el caso interesante y el que la especificación §2.b decide: **la pestaña
cambia sola, a la del puerto más cercano** (no a la del país donde cayó el
punto: ese país puede no tener ni pestaña). Tres consecuencias que hay que
implementar juntas o el resultado es confuso:

1. **El encuadre es la unión** de país activo + punto + puerto (§4.c). Pegar
   una coordenada de La Paz cambia a Chile y encuadra Chile **más** el punto
   boliviano y la línea hasta Arica.
2. **El _hint_ dice el salto**, no sólo las coordenadas:
   `Coordenadas reconocidas · -16.5000, -68.1500 · el más cercano está en
Chile`. Es el mismo criterio de «nada silencioso» de §2.c.
3. **Si no hay ningún puerto disponible en toda la base**, no hay a dónde
   saltar: el pin se dibuja igual sobre la capa mundial, la tarjeta dice que
   no hay puerto con el que comparar y ofrece «Crear acá» (especificación §3).

---

## 6. Mapa archivo por archivo

### 6.a Qué se parte de `ports-map.tsx` (1014 líneas), con línea

| Líneas de hoy                      | Qué es                                                                                                                               | Destino                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `:37-41`                           | `MAP_STYLE` desde `NEXT_PUBLIC_MAP_STYLE_URL`, `DEFAULT_CENTER` `[-63.5,-16.5]`, `DEFAULT_ZOOM` 4                                    | **Mueren.** El estilo pasa a ser un objeto local en `political-map.tsx`; el centro/zoom, a `fitBounds` del país activo (decisión 6 sobre la variable de entorno)                                                             |
| `:43-56`                           | `PRESET_COLORS` (12 hexes)                                                                                                           | **Se muda** a `port-form-modal.tsx`. Es dato configurable, no token (§7.d)                                                                                                                                                   |
| `:58-80`                           | `PortFeature` + `parseArea()`                                                                                                        | **Se muda** a `lib/port-area.ts`: lo necesitan el mapa (para pintar) y el editor (para precargar)                                                                                                                            |
| `:82-84`, `:129-189`               | `AREAS_SOURCE/FILL/LINE` + `syncPolygons()`                                                                                          | **Se mudan tal cual** a `political-map.tsx`                                                                                                                                                                                  |
| `:96`, `:191-253`                  | `syncMarkers()` — pin gota de 26 px                                                                                                  | **Se parte.** El ciclo alta/baja/actualización se conserva; el pin gota (`:220-231`) pasa a punto redondo con el código al lado (mockup `:2027-2060`), y nace un segundo ciclo igual para las etiquetas de división y ciudad |
| `:256-271`, `:301-314`             | `new maplibregl.Map` + `NavigationControl` + cleanup                                                                                 | **Se mudan** a `political-map.tsx`                                                                                                                                                                                           |
| **`:272-300`**                     | **`new TerraDraw({ adapter: new TerraDrawMapLibreGLAdapter({ map }), modes: […] })`, `draw.on('finish')`, `draw.setMode('static')`** | **Se muda a `area-editor.tsx` sin tocar una línea.** Es la restricción dura                                                                                                                                                  |
| `:316-323`                         | efecto de sync tras `mapReady`                                                                                                       | **Se muda** a `political-map.tsx`                                                                                                                                                                                            |
| `:326-364`                         | clic en modo `placing` (`map.once('click')`)                                                                                         | **Se generaliza.** El clic del mapa ahora siempre calcula el más cercano; «colocar» pasa a ser «Crear acá» desde la tarjeta, que ya tiene el punto                                                                           |
| `:366-381`, `:383-398`, `:411-418` | abrir/cerrar formulario                                                                                                              | **Se mudan** a `puertos-screen.tsx`                                                                                                                                                                                          |
| `:400-409`                         | `startDrawingZone()`                                                                                                                 | **Se muda** con el editor a `area-editor.tsx`                                                                                                                                                                                |
| `:420-490`                         | `handleSave()` + actualización optimista                                                                                             | **Se muda** a `puertos-screen.tsx`, sin cambios de lógica                                                                                                                                                                    |
| `:492-510`                         | `handleToggle()`                                                                                                                     | idem                                                                                                                                                                                                                         |
| `:512-554`                         | `handleDelete()` + `handleDisableInstead()` + `closeDeleteConfirm()`                                                                 | idem                                                                                                                                                                                                                         |
| `:556-563`                         | `map.resize()` diferido                                                                                                              | **Se muda** a `political-map.tsx`. Recién ahí sirve de verdad: su comentario («cuando el padre estuvo oculto — modal/tab») describe exactamente la modal que nace                                                            |
| `:565-620`                         | barra de herramientas («Puertos (7 registros)» + estados `placing`/`drawing`)                                                        | **Muere.** La reemplazan el encabezado (§2.a de la especificación) y la barra de control (§2.b)                                                                                                                              |
| `:622-627`                         | grilla `lg:grid-cols-3` + contenedor de 420 px                                                                                       | **Muere.** La reemplaza `minmax(0,1fr) 340px` con el mapa de 520 px                                                                                                                                                          |
| `:629-722`                         | panel lateral con el detalle del puerto seleccionado                                                                                 | **Se reescribe.** Su contenido se reparte entre la fila de la tabla (§2.e) y `nearest-port-card.tsx` (§2.d)                                                                                                                  |
| `:724-745`                         | leyenda de 3 filas                                                                                                                   | **Se muda** a `map-legend.tsx` y pasa a 4 filas (mockup `legendCard`, `:2750-2764`): disponible, deshabilitado, línea punteada, ciudad de referencia                                                                         |
| `:749-906`                         | modal de alta/edición                                                                                                                | **Se muda** a `port-form-modal.tsx`, casi tal cual                                                                                                                                                                           |
| `:908-1011`                        | modal de borrado con conteo de impacto y `force`                                                                                     | **Se muda** a `port-delete-modal.tsx`, tal cual                                                                                                                                                                              |

### 6.b Qué nace

```
src/features/configuracion/
├── lib/
│   ├── geo-distance.ts            # distanceKm (haversine) + nearestPort(point, ports)   + test
│   ├── map-geography.ts           # países aceptados → cc/bbox/adm1 + CITIES (§2.d, §2.e)
│   ├── port-search.ts             # parseCoords() + resolveSearch() (§5)                 + test
│   ├── ports-country.ts           # agrupar por country, conteos, precedencia (§3.c)     + test
│   ├── port-area.ts               # PortFeature + parseArea()      ← ports-map.tsx:58-80
│   └── ports-default-shared.ts    # PORTS_COUNTRY_COOKIE (client-safe)
├── queries/ports.ts               # SIN CAMBIOS
├── actions/
│   ├── port-actions.ts            # SIN CAMBIOS (las 4 actions y deletePort con force)
│   ├── ports-default-actions.ts   # 'use server': cookie personal  ← calco de perspective-actions.ts
│   └── settings-actions.ts        # + updatePortsDefaultCountry()  ← BLOQUEADO por §3.a
└── components/puertos/
    ├── index.ts                   # barrel de la subcarpeta (convención del repo)
    ├── puertos-screen.tsx         # orquestador: país, selección, clic, más cercano, formularios
    ├── country-tabs.tsx           # pestañas con conteo         ← renderCountries, mockup :2110-2142
    ├── ports-search-field.tsx     # el campo + el hint          ← §5
    ├── default-country-panel.tsx  # el panel colapsable         ← mockup :799-850
    ├── political-map.tsx          # MapLibre en modo político   ← §1.d
    ├── nearest-port-card.tsx      # tarjeta «Puerto más cercano»← nearCard, mockup :2143-2198
    ├── map-legend.tsx             # 4 filas                     ← legendCard, mockup :2750-2764
    ├── ports-table.tsx            # tabla del país              ← renderTable, mockup :2396-2476
    ├── port-form-modal.tsx        # ← ports-map.tsx:749-906
    ├── port-delete-modal.tsx      # ← ports-map.tsx:908-1011
    ├── expand-map-modal.tsx       # «Ampliar mapa»              ← mockup :1300-1422
    └── area-editor.tsx            # ← ports-map.tsx:272-300 + :400-409 + el bloque :862-885
public/geo/{world,adm1-US,adm1-CL}.topo.json     # generados, no editar a mano
scripts/gen-map-geometry.ts                      # pnpm gen:map-geometry
```

`components/puertos/` con `index.ts` sigue la convención del repo (`equipo/`,
`roles/`, `flujos/`, `cola-web/` ya son así) y la regla de `CLAUDE.md`: el
criterio del corte es **responsabilidad**, no tamaño. `ports-map.tsx` hoy es
un solo archivo porque era un solo concern («un mapa que además hace su CRUD»);
`1a` le mete tres concerns nuevos —pestañas de país, cálculo de cercanía,
buscador de tres modos— y ahí es donde se parte.

### 6.c Qué se borra

- `components/ports-map.tsx` — queda vacío al final del commit 6. Se borra ahí,
  no antes.
- `components/ports-map-loader.tsx` — **no se borra, se renombra** a
  `components/puertos-loader.tsx` y apunta al nuevo `puertos-screen`. Su razón
  de existir sigue intacta y sigue siendo la misma: MapLibre toca `window` al
  importarse, `'use client'` no evita el render de servidor del HTML inicial, y
  por eso hace falta `dynamic(..., { ssr:false })` (`:7-17`, calco de
  `share/editor/components/share-editor.tsx`).
- `NEXT_PUBLIC_MAP_STYLE_URL` de `.env` y `.env.example` — sujeto a la
  decisión 6.

### 6.d Qué cambia fuera de la feature

`src/app/(dashboard)/configuracion/puertos/page.tsx` (29 líneas) es lo único.
Hoy hace `requireRole` + `getPortsData()` + monta el loader. Pasa a resolver
también el país inicial: leer la cookie personal, leer
`app_settings.ports_default_country`, aplicar la precedencia de §3.c y bajar el
resultado por props. El `PageHeader` (`:16-19`) **se muda al cliente**, igual
que en Contactos y por la misma razón: los dos botones del encabezado
(«Ampliar mapa» y «Nuevo puerto») son estado de cliente. El `BackLink`
(`:14`) se queda donde está.

### 6.e Cómo conviven el clic de «más cercano» y terra-draw

Vale anotarlo porque es el punto donde las dos cosas podrían pelearse.
`TerraDrawRenderMode({ modeName: 'static' })` —el modo al que el código vuelve
siempre tras terminar un polígono (`:293-297`)— **no intercepta eventos del
mapa**. El clic de «más cercano» vive en la pantalla, donde terra-draw está
siempre en `static`; el modo `polygon` sólo se activa adentro de
«Ampliar mapa» y mientras dura, el clic de cercanía se suspende. Es la misma
exclusión que hoy existe entre `mode === 'placing'` y `mode === 'drawing'`
(`:578-618`), sólo que repartida en dos superficies.

### 6.f El panel derecho de «Ampliar mapa» (decisión 8)

El mockup lo dibuja como lista de puertos agrupada por país
(`Puertos.html:2700-2745`). La especificación §2.f pide el editor. Propongo
las dos cosas, apiladas: arriba la tarjeta de más cercano (ya está en el
mockup), en el medio la lista agrupada, y al seleccionar un puerto, abajo el
editor de área de **ese** puerto, con los tres botones que hoy viven en el
formulario (`ports-map.tsx:862-885`: «Dibujar/Re-dibujar zona», «Zona
guardada», «Quitar zona»). El formulario de alta/edición pierde ese bloque:
el área deja de editarse ahí y pasa a ser exclusiva de la modal.

---

## 7. Traducción de color de `1a` contra `TOKENS-claro.md`

Método: el de `TOKENS-claro.md`, sin re-decidir nada. Distancia RGB contra los
valores **claros** de `globals.css` (`:77-96`, `:141-145`), y el desempate no
es la distancia sino **cuál de los dos candidatos conmuta con el tema**: la
escala `gray-*`/`brand-*` no tiene override en `.dark` (`:231-271` sólo
redefine los semánticos), así que un exacto que no conmuta pierde contra un
semántico un poco más lejos.

Los hexes se extrajeron del markup de `1a` (`:522-944`) más las funciones del
script que `1a` monta: `makeMap` (`:1842-2069`), `renderCountries`,
`nearCard`, `portFormCard`, `delCard`, `renderTable` y `legendCard`. Las de
`1b` (`renderList`, `detailCard`) quedan afuera.

### 7.a Filas que **ya están** en `TOKENS-claro.md` — no se toca nada

`#e7e9ee` → `--color-line` · `#48526b` → `--color-ink-soft` ·
`#1c2333` → `--color-ink` · `#717c93` → `--color-ink-faint` ·
`#465fff` → `--color-copper` · `#fdfdfe` → `--color-surface` ·
`#3641f5` → `--color-copper-dark` / `--color-copper-ink` como texto ·
`#f2f4f7` → `--color-surface-3` · `#d3d7e0` → `--color-line-strong` ·
`#f7f8fa` → `--color-paper` · `rgba(70,95,255,.12)` → `--color-copper-soft` ·
`#344054` → `--color-ink-soft` · `#98a2b3` → `--color-ink-faint` ·
`#e4e7ec` → `--color-line` · `#ecf3ff` → `--color-copper-soft` ·
`#c3c9d4` → `--color-ink-faint` · `#a15d05` → `--color-amber-ink` ·
`rgba(70,95,255,.05)` → `bg-(--color-copper)/5` ·
`rgba(70,95,255,.3)` → `border-(--color-copper)/30`.

Son 19 de los 27 hexes no-cartográficos de `1a`. **La tabla de Contactos
cubre el 70 % de esta pantalla sin agregar una fila.**

### 7.b Filas nuevas de chrome — y casi todas colapsan a una clase que ya existe

| Hex de `1a`                                         | Dónde                                                              | Propuesta                                                                                                                                                                                                                               | Distancia |
| --------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `#027a48` · `#ecfdf3` · `rgba(2,122,72,.4)`         | chip «Disponible» de la tabla (`renderTable`, mockup `:2396-2476`) | **`badge badge-pine`, y nada más.** Los tres valores son _exactamente_ lo que esa clase renderiza: `border-(--color-pine-ink)/40 bg-(--color-pine-soft) text-(--color-pine-ink)` (`globals.css:631-633`). `ports-map.tsx:672` ya la usa | 0 / 0 / — |
| `#b42318` · `#fef3f2` · `rgba(180,35,24,.3/.35/.4)` | tarjeta y acciones de borrado (`delCard`, `:2359-2380`)            | **`badge badge-rust`** para el chip (`globals.css:639-641`); para el botón destructivo, `text-(--color-rust-ink)` + `bg-(--color-rust-soft)`. Los exactos ya existen: `--color-rust-ink` (`:110`) y `--color-rust-soft` (`:96`)         | 0 / 0 / — |
| `#d0d5dd`                                           | anillo del punto de color (`box-shadow: 0 0 0 1px`), 8 usos        | `--color-gray-300` es **exacto** pero no conmuta → **`--color-line-strong`** (`#d3d7e0`, `:86`)                                                                                                                                         | 0 / 4,7   |
| `#475467`                                           | código del puerto no seleccionado, en el mapa                      | `--color-gray-600` es **exacto** pero no conmuta → **`--color-ink-soft`**                                                                                                                                                               | 0 / 4,6   |
| `#2a31d8`                                           | etiqueta de km sobre la línea punteada                             | `--color-brand-700` es **exacto** pero no conmuta → **`--color-copper-ink`** (`#3641f5`), que es el token que la tabla de Contactos ya eligió para texto sobre acento                                                                   | 0 / 35,2  |

Que tres exactos pierdan contra un semántico más lejano no es una excepción:
es literalmente la regla que `TOKENS-claro.md` escribe en su encabezado, y la
misma por la que ahí `#ecf3ff` (exacto a `--color-brand-50`) terminó en
`--color-copper-soft`.

### 7.c Filas nuevas de **mapa** — bloque propio `--map-*`, con el precedente de `--viz-*`

Trece valores de `1a` no son chrome: son pintura cartográfica. Ninguno tiene
vecino semántico defendible (el más cercano a `#d9e4f1` es
`--color-last-visited-chip-bg` a 7,0 — el fondo del chip de «último visto»,
que es una coincidencia numérica, no un rol).

| Hex                                               | Rol en el mapa                                                                      | Token propuesto  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------- |
| `#d9e4f1`                                         | agua / fondo del lienzo                                                             | `--map-water`    |
| `#e2e6ed`                                         | países vecinos                                                                      | `--map-neighbor` |
| `#f5f7fa`                                         | relleno base del país en foco                                                       | `--map-focus`    |
| `#cbd3de`                                         | trazo de las divisiones internas                                                    | `--map-adm-line` |
| `#7d8798`                                         | contorno del país en foco                                                           | `--map-outline`  |
| `#8f99ab`                                         | círculo de ciudad de referencia                                                     | `--map-city`     |
| `#94a3b8`                                         | punto de puerto **deshabilitado** (hoy hardcodeado en `ports-map.tsx:214` y `:225`) | `--map-port-off` |
| `#eef2fb #eef6f1 #fdf5ec #f4f1fa #edf5f8 #f7f1f1` | los 6 tintes que alternan entre estados/provincias (`TINTS`, mockup `:1683-1692`)   | `--map-tint-1…6` |

Van a `globals.css` con su bloque `.dark`, **exactamente en la forma del
bloque `--viz-*`** (`:174-228` y `:262-270`), que existe por el mismo motivo:
tokens de **dato** separados de los de UI, fuera de `@theme` porque Tailwind 4
tree-shakea las variables de tema que ningún archivo referencia — y estas las
va a leer JavaScript con `getComputedStyle`, no una clase de Tailwind, así que
desde `@theme` desaparecerían del scope claro. El comentario del bloque debe
decir eso y decir también que la leyenda del mapa declara que los tintes **no
significan nada** (mockup `:2762`), para que nadie los reutilice como escala.

### 7.d Los colores de puerto: dato, no tokens

Los del mapa y la tabla salen de `ports.color` —hoy `#0ea5e9 #38bdf8 #7dd3fc
#f97316 #fb923c #fdba74 #94a3b8`, con default `'#3b82f6'`
(`remote_schema.sql:9903`)— y los 12 de la paleta del formulario son
`PRESET_COLORS` (`ports-map.tsx:43-56`). **No se traducen.** Es el mismo
criterio que `TOKENS-claro.md` ya aplicó a `category-colors.ts` y que
`TOKENS.md` aplica a `vehicle_states`, con el mismo matiz: acá el color **sí**
sale de una fila de la base, así que el argumento es todavía más directo.

Dos consecuencias que sí hay que atender, porque son reglas de `CLAUDE.md`:

- **El color del puerto pinta rellenos y puntos, nunca texto.** El código del
  puerto al lado del pin va en `--color-ink-soft`/`--color-ink`, no en el hue
  del puerto. Es la regla `-ink`, y un color arbitrario de la base no tiene
  variante `-ink` que lo salve.
- **El chip de disponibilidad es un enum de dos valores** y mapea limpio al
  semántico: disponible = `badge badge-pine`, deshabilitado = `badge` **sin
  color** (el estado por defecto va sin color). Es lo que ya hace
  `ports-map.tsx:670-676`.

---

## 8. Orden de commits

Cada commit deja la pantalla **usable**. El verificador de base es siempre el
mismo —`pnpm typecheck`, `pnpm run lint`, `pnpm test` y `pnpm build` en 0
errores y 0 warnings antes de commitear, como manda `CLAUDE.md`—; la columna
dice lo que **además** hay que mirar.

| #   | Commit                                                                                                                                                                                                  | Verificación extra                                                                                                                                         | Qué queda usable                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | `docs(rediseno): plan de implementación de Puertos (opción 1a)` — este archivo                                                                                                                          | `pnpm format`                                                                                                                                              | Nada de UI cambia                                                                       |
| 2   | `feat(configuracion): distancia en línea recta y puerto más cercano` — `lib/geo-distance.ts` + test                                                                                                     | `pnpm test src/features/configuracion`                                                                                                                     | Invisible. Primer test de esta pantalla                                                 |
| 3   | `feat(configuracion): geografía de referencia del mapa político` — `scripts/gen-map-geometry.ts`, `public/geo/*.topo.json`, `lib/map-geography.ts` + test de que todo `ports.country` distinto resuelve | `pnpm gen:map-geometry` reproduce byte a byte lo commiteado; pesos de §2.b                                                                                 | Invisible                                                                               |
| 4   | `feat(configuracion): el mapa de puertos se dibuja político y sin tiles` — `political-map.tsx`, estilo local, capas geojson, marcadores de etiqueta, tokens `--map-*`                                   | `pnpm dev` → `/configuracion/puertos`; alternar claro/oscuro; **cortar la red en DevTools y confirmar que sigue dibujando**                                | La pantalla de hoy, con el mapa nuevo adentro. Se puede probar antes de mover el layout |
| 5   | `feat(configuracion): el editor de áreas se muda a «Ampliar mapa»` — `area-editor.tsx` + `expand-map-modal.tsx`; el bloque `:272-300` se mueve verbatim                                                 | `pnpm dev`: dibujar un polígono, guardarlo, reabrir y verlo. **Es el primer ejercicio real del editor** (hoy 0 filas con `area`)                           | Se edita el área desde la modal; el resto sigue igual                                   |
| 6   | `feat(configuracion): pestañas de país, tabla y «lo más cercano»` — el layout de `1a` completo; muere `ports-map.tsx`                                                                                   | Las filas alcanzables de §3 de la especificación (§9.b lista las que no lo son)                                                                            | **La pantalla `1a` en escritorio**                                                      |
| 7   | `feat(configuracion): el buscador de tres comportamientos` — `port-search.ts` + campo + hint                                                                                                            | Test de `resolveSearch`; en `pnpm dev`: pegar `-20.2087, -70.1526`; escribir `LGB`; `Santiago`; `-16.5, -68.15` (cae en Bolivia → salta a Chile); `xyz`    | El buscador completo                                                                    |
| 8   | `feat(configuracion): país predeterminado global y por persona` — panel, cookie personal, columna global                                                                                                | **`pnpm gen:types` + `pnpm gen:sql-snapshot` obligatorios**; probar con un `admin` que no es `owner` que «Fijar global» falla con mensaje y no en silencio | Las dos capas. **Bloqueado por las decisiones 1 y 2**                                   |
| 9   | `docs(configuracion): README de la feature + DECISIONES`                                                                                                                                                | `pnpm format`                                                                                                                                              | La documentación describe lo construido (patrón del commit `05f19101`)                  |

Si la decisión 2 se resuelve por la cookie, el commit 8 se puede partir: la
capa personal no necesita migración y puede ir antes, sola.
Si `1a` necesita camino propio de teléfono (el mockup sólo tiene escritorio: la
grilla es `minmax(0,1fr) 340px` y el preview mide 1760 px), es un commit 6-bis
entre el 6 y el 7, no un remiendo adentro del 6 — igual que en Contactos.

### 8.a Qué tests existentes tocan puertos o embarques

**Ninguno toca la tabla `ports`.** Los busqué por nombre y por contenido; los
dos únicos archivos con la palabra son falsos positivos:

- `logistica/lib/next-phase.test.ts:37,42,52,63,70,72` — su `puerto` es una
  **fase** de la cadena logística (`state('puerto', 38)`), no un puerto.
- `cotizaciones/lib/quote-appraisal-amounts.test.ts:378,393` — asserts sobre
  la etiqueta `'Gastos de puerto'` de una cotización.
- `logistica/actions/shipments-actions.test.ts` (137 líneas) **no menciona
  puertos**: prueba el resto de la action.

Los cuatro consumidores de `ports` fuera de esta feature piden
`select('id, name')` (dos) o un `count` (dos) — ninguna forma cambia, así que
tampoco rompen por tipos.

### 8.b El único test que este frente puede romper

`test/sql-parity/snapshot-freshness.test.ts:53`. **`ports` no está en
`test/sql-parity/manifest.ts` y aparece 0 veces en
`test/sql-parity/schema-snapshot.json`**, así que ninguna paridad lo vigila.
Pero la capa 1 del guard compara el sha256 de `supabase/migrations/*.sql`
(`catalog.ts:157-162`) y **corre siempre, con base o sin ella**: la migración
de §3.a lo deja en rojo hasta que se corra `pnpm gen:sql-snapshot`. Es a
propósito, y el arreglo es el comando, nunca editar el JSON a mano.

---

## 9. Divergencias que resolví sin preguntar

Las anoto para que se puedan revertir de una línea si el criterio no es el
esperado.

1. **EE. UU. se encuadra en los 48 contiguos**, sin _insets_ de Alaska y
   Hawái. MapLibre no tiene Albers (§1.d) y los tres puertos de EE. UU. de la
   base están en los 48.
2. **El más cercano excluye los deshabilitados**, aunque el mockup no lo haga
   (`nearestPort`, `Puertos.html:1732-1741`). Manda la especificación §3.
3. **El más cercano es global, no del país activo** (decisión 3 —lo dejo
   anotado ahí porque prefiero que se confirme, pero lo implemento así).
4. **Bolivia no tiene pestaña.** El mockup la lista (`COUNTRIES`, `:1616`);
   es mediterránea y la regla de la especificación §3 es que un país sin
   puertos no aparece. Las pestañas se derivan de `ports`, siempre.
5. **China queda fuera del día 1.** Su geometría está medida (§2.b) pero no se
   versiona hasta que exista un puerto chino; el mapa degrada solo mientras
   tanto (§2.d).
6. **El país activo va a `?pais=` en la URL** y gana sobre las dos capas de
   predeterminado (§3.c). La especificación no lo pide.
7. **Los `NULL` de `country` se agrupan en una pestaña «Sin país»** al final,
   en vez de desaparecer: una fila invisible no se puede arreglar.
8. **Las etiquetas del mapa son `Marker` de DOM, no capas `symbol`** (§1.d).
   Se pierde el _collision avoidance_; se compensa con el filtro por área que
   el propio mockup ya usa.
9. **El bloque de área sale del formulario de alta/edición**
   (`ports-map.tsx:862-885`) y pasa a ser exclusivo de «Ampliar mapa» (§6.f).
   Es lo que la especificación §2.f implica, pero conviene decirlo: crear un
   puerto ya no ofrece dibujarle la zona en el mismo paso.
10. **No construyo el affordance de «completá las coordenadas»** en la tabla,
    porque el estado es imposible (§4.c, decisión 5). El guard defensivo del
    cálculo sí queda.

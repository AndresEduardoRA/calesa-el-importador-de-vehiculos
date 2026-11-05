# Share

## Propósito

Todo lo necesario para "compartir" una cotización o un vehículo: texto para
WhatsApp/redes (con reescritura por IA), imagen exportable de la cotización,
copiar/descargar fotos del vehículo, y un **editor de lienzo tipo Canva**
(Konva) para componer la imagen a mano.

Dos puntos de entrada:

- **`ShareModal`** — rápido, sin salir de donde estés. Tab texto + tab imagen
  con 2 modos: cotización (rasteriza la tarjeta) y fotos.
- **`editor/`** — la página `/compartir/[quoteId]`, a pantalla completa. Ahí se
  edita de verdad: mover, escribir, recomponer y exportar. Sustituyó al viejo
  "arte social", que era un PNG pre-hecho sin nada editable.

El modal enlaza al editor, pero **no le pasa estado**: la página abre la misma
cotización por su ID y se empieza limpio. Toda mejora de UI va al editor, nunca
al modal.

## Estructura de carpetas

```
share/
├── types.ts                        # ArtFormat
├── constants.ts                    # ART_FORMATS, MONTHS_LONG_ES
├── utils.ts                        # formatAuctionDate
├── social.ts                       # Network, CopyMode, BRAND (iconos/colores por red), AI_CHIPS
├── share.ts                        # SHARE_ZONES, buildVehicleText, formatForNetwork, buildShareUrl
├── quote-share.ts                  # ShareableQuote (tipo de entrada de ShareModal y del editor) + ShareLinkedVehicle + ShareSummary + SharePair
├── quote-export.ts                 # QuoteExportData/QuoteGroup/QuoteLineItem (tipo de export a imagen)
├── lib/
│   ├── quote-appraisal.ts          # QuoteAppraisalData y tipos afines (ver Dependencias)
│   └── quote-appraisal-amounts.ts  # tabla única de montos del informe de avalúo (ver Dependencias)
├── hooks/
│   └── useCopyVehicle.ts           # copiar imagen/fotos al portapapeles (html-to-image)
├── components/
│   ├── ShareModal.tsx              # ShareModal: punto de entrada, dueño de TODO su estado
│   ├── share-modal/                # tabs/modos de ShareModal, solo presentación
│   │   ├── text-tab.tsx            # tab "texto": raw/IA por red, editor, asistente
│   │   ├── image-mode-switcher.tsx # selector cotización/fotos
│   │   ├── image-quote-tab.tsx     # modo "cotización": las tarjetas + copiar/descargar
│   │   ├── export-cards.tsx        # las tarjetas apiladas que se rasterizan (nodo visible y nodo de la copia)
│   │   └── image-photos-tab.tsx    # modo "fotos": grid + copiar todas
│   ├── quote-appraisal-card.tsx    # tarjeta de tasación/desglose (detalle de cotización)
│   ├── quote-appraisal-modal.tsx   # QuoteAppraisalButton: botón que abre la tarjeta en modal
│   └── brand-glyph.tsx             # ícono SVG de red social (text-tab y text-composer)
└── editor/                         # el editor de lienzo (ver sección propia)
    ├── types.ts                    # EditorDoc, EditorNode, BackgroundSpec, EditorQuote, ShareTemplate
    ├── lib/                        # doc.ts, base-template.ts, assets.ts, canvas-src.ts,
    │                               # fit-image.ts, auction-text.ts, zoom.ts, keyboard.ts,
    │                               # template-name.ts — puros, sin React ni I/O
    ├── hooks/                      # use-editor-doc, use-stage-size, use-canvas-image,
    │                               # use-logo-data-url, use-share-text
    ├── queries/                    # templates.ts (server-only)
    ├── actions/                    # template-actions.ts ('use server')
    └── components/
        ├── share-editor.tsx        # raíz 'use client': dueño de TODO el estado del editor
        ├── editor-canvas.tsx       # Stage/Layer/Transformer (se carga con ssr:false)
        ├── zoom-controls.tsx       # pill de cámara: zoom/Ajustar/100% (sin la mano, ver canvas-toolbar)
        ├── canvas-toolbar.tsx      # barra sobre el lienzo: mover/mano + accesos directos + alinear
        ├── canvas-overlays.tsx     # overlays HTML sobre el lienzo: lectura de selección + cartel de ayuda
        ├── canvas-nodes/           # un componente de Konva por tipo de nodo + barrel
        ├── add-panel.tsx           # añadir texto/subasta/logo/tarjeta/forma/foto + efectos
        ├── inspector-panel.tsx     # editar el nodo seleccionado (X/Y/W/H, swatches, campos por tipo)
        ├── document-panel.tsx      # formato, fondo, plantilla, JSON — solo sin selección
        ├── layers-panel.tsx        # orden de capas + ocultar/bloquear por fila
        ├── editor-mobile-sheet.tsx # hoja inferior con los paneles, en pantallas estrechas
        ├── templates-panel.tsx     # pestaña "Plantillas" del riel: guardar/listar/del sistema
        ├── template-row.tsx        # una fila de "Mis plantillas": miniatura, nombre, menú ⋮
        ├── save-template-modal.tsx # modal "Guardar como plantilla": miniatura real + alcance
        ├── quote-card-rasterizer.tsx # tarjeta de cotización → dataURL (portal off-screen)
        └── text-composer.tsx       # redactor de texto de la página (re-skin del text-tab)
```

## Flujo de datos

`ShareModal` no tiene `actions/`/`queries/` propios: todo corre client-side más
3 rutas API delgadas. El editor sí necesita datos de servidor, que vienen de
`cotizaciones` (la capa de datos no vive aquí):

- `src/app/(editor)/layout.tsx` — `requireProfile()`, sin sidebar ni topbar.
- `src/app/(editor)/compartir/[quoteId]/page.tsx` — llama a
  `getQuoteForShare(id)` (`cotizaciones/queries/`), `editor/queries/
templates.ts#listTemplates()` (propias las de cualquier usuario, RLS ya
  acota qué se ve) y renderiza el puente `QuoteShareEditor`, que reenvía
  `templates`/`currentUserId` (`profile.id`) tal cual al editor — el puente
  no le agrega lógica propia, solo cruza la frontera servidor/cliente.
- `src/app/api/share/generate/route.ts` — genera el texto por red social.
- `src/app/api/share/rewrite/route.ts` — reescribe el texto con una instrucción.
- `src/app/api/share/image/route.ts` — proxy de imagen. **Es carga estructural
  del editor**, no una comodidad: ver "Por qué el proxy" abajo. Las 3 rutas
  exigen sesión (`getCurrentProfile()` → 401) y el proxy además filtra por
  rangos de IP privados (anti-SSRF).

`ShareModal` recibe `quote` (`ShareableQuote`), `exportData`
(`QuoteExportData`) y `exportTemplate` (el componente de tarjeta concreto —uno de
los tres orígenes—, inyectado por quien lo abre — `cotizaciones`/`vehiculos` —
porque el diseño de la tarjeta vive en el dominio que la usa, no aquí). Todo el estado vive en
`ShareModal`; los 4 archivos de `components/share-modal/` son de solo
presentación (mismo patrón que `oportunidades/pipeline-config`).

**La pareja dealer 20/40 pies (`pair`, docs/dealer-pareja.md §7).** Prop opcional
de `ShareModal`: un `SharePair` —`versions` (las dos, en el orden en que se
apilan: la de 20 arriba), `bothSummary` (el texto de «Las dos») y `bothLabel`
(«20 y 40 pies», para el nombre del archivo)—, armado por `cotizaciones`
(`buildShareDealerPair`) con la hermana que el punto de entrada ya tiene; `share/`
sigue sin saber qué es un contenedor. Con `pair` aparece el selector «Las dos ·
20 pies · 40 pies», que **arranca en «Las dos» cada vez que se abre**. La opción manda:

- **Imagen**: `ExportCards` apila las tarjetas elegidas. Lo usan **los dos
  caminos** —el nodo visible (`imageRef`, descargar) y el portal fuera de pantalla
  (`exportRef`, copiar)—, así que no pueden divergir. Los nodos llevan
  `data-share-export` / `data-share-card`: es lo que cuentan los e2e. El PNG
  descargado se llama «`<título> · 20 y 40 pies.png`» / «`· 20 pies.png`»…
- **Texto**: `buildVehicleText` de la cotización de la opción (o la abierta con
  `bothSummary` en «Las dos»; `ShareSummary.sections` = un bloque por contenedor).
  El texto con IA reescribe ese texto base, igual que siempre; al cambiar de
  opción se vuelve al texto base (el de IA cacheado era de la anterior).
- **No cambia**: `quote`/`exportData` siguen siendo la cotización abierta, y el
  enlace «Abrir editor de imagen» (`/compartir/<id>`) abre esa. Sin `pair` —USA,
  China, Oficina, una dealer suelta, o una pareja sin hermana cargada— el modal es
  el de siempre, sin selector: nunca un «Las dos» roto.

**Vehículo de catálogo (China/Oficina, y las fotos de una ficha dealer).** `ShareableQuote.vehicle` es el de
subasta (USA). Para los otros dos orígenes la cotización trae además
`linkedVehicle?: ShareLinkedVehicle` —`{ name, photos, facts }`, ya aplanado: las
fotos en orden y las características como pares `{ label, value }` ya
rotulados—, que arma `cotizaciones` por origen (`toShareLinkedVehicle`) y pide
recién al abrir el modal (`useShareLinkedVehicle`); `share/` no sabe de qué tabla
salió. Se usa **sólo cuando `vehicle` es `null`**, así que USA no cambia:

- **Texto** (`buildVehicleText`): título, `Vehículo: <modelo>` si el título no lo
  repite, una línea `Etiqueta: valor` por característica y el asesor. Sin URL,
  lote ni subasta — no son datos de ese origen. Con `linkedVehicle` en
  `null`/`undefined` (sin vehículo, en la papelera o aún sin cargar) cae al
  título solo, como antes.
- **Fotos** (`vehicleImages`): `linkedVehicle.photos`. Mientras se piden, el prop
  `linkedVehiclePending` hace que `ImagePhotosTab` diga «Cargando fotos…» en vez
  de «no tiene fotos».
- **El resumen manda sobre la ficha** (`ShareableQuote.summary`). Una Compra dealer USA con ficha del catálogo
  dealer vinculada (D4) trae `linkedVehicle` **y** `summary`: `buildVehicleText` usa el resumen y la ficha aporta
  **sólo las fotos** (`facts: []`, `name: ''`). La lectura pide una columna y nada más, así que el dealer, la
  ubicación, el enlace, el VIN, la nota y el precio sugerido ni siquiera llegan al navegador
  (`cotizaciones/queries/share-linked-vehicle.client.ts`; lo fija `e2e/cotizaciones-dealer-fotos.spec.ts` en el DOM, en
  la red y en el payload de `/compartir/[id]`). Con «Las dos», la hermana comparte las fotos de la abierta.
- Lo que **no** cubre: el redactor de texto del editor (`/compartir/[id]`,
  `use-share-text`) todavía arma su texto con `vehicle` solo — queda como estaba.

## El editor

### Por qué el proxy (`toCanvasSrc`)

Un `Konva.Image` que carga `https://cs.copart.com/...` sin CORS **tiñe el
stage** y `stage.toDataURL()` lanza: se cae el export entero, no solo esa foto.
Por eso ninguna URL remota entra al lienzo directamente — `lib/canvas-src.ts`
las manda a `/api/share/image`, que responde same-origin. Deliberadamente **no**
se pone `crossOrigin` en la imagen: convertiría una petición same-origin en una
CORS innecesaria que puede fallar. Las URLs que empiezan por `/`, `data:` o
`blob:` pasan tal cual.

### Por qué un `EditorDoc` propio y no `stage.toJSON()`

Konva no sabe serializar un `HTMLImageElement`, así que un documento que pasara
por `toJSON()` perdería todas las fotos; además hornearía nombres de clase de
Konva en lo que se persista, y un major de Konva rompería las plantillas
guardadas. El editor es dueño de un `EditorDoc` plano (JSON puro) que
react-konva pinta de forma declarativa. Eso es lo que hace posible guardar
plantillas en BD (`share_templates`, ver "Plantillas guardadas" más abajo):
`createTemplate` inserta `doc` directo en la columna `jsonb` (Supabase lo
serializa solo, sin `JSON.stringify` manual) y `listTemplates` devuelve
`doc: EditorDoc` ya parseado — el mismo botón Copiar/Pegar JSON del panel
Diseño usa `serializeDoc`/`parseDoc` para el caso portapapeles.

Reglas duras del doc: coordenadas y tamaños **siempre en px lógicos del
formato** (el Stage escala, el doc no); la `PhotoNode` guarda la URL **remota**
original, no la proxeada; y `QuoteCardNode` **no guarda** qué tarjeta usar — se
resuelve por `import_source` en runtime (uno de los tres orígenes), que es donde
murió el bug de que China exportaba con la tarjeta de USA.

### Konva + React Compiler

El compilador está activo y el repo exige 0 warnings, así que hay dos patrones
que no se pueden tocar sin romperlo:

- `use-stage-size.ts` recibe el contenedor como **nodo** (`useState`), no como
  `ref`, y devuelve solo números. Si devolviera algo llamado `ref`, el
  compilador daría por contaminado el objeto entero y marcaría leer
  `fitScale`/`containerWidth` durante el render.
- `editor-canvas.tsx` adjunta el `Transformer` buscando el nodo por id
  (`stage.findOne('#'+id)`) desde un efecto, no leyendo refs en render.

El `Transformer` vive en una capa propia y con nombre (`UI_LAYER_NAME`) para
poder ocultarla justo antes de `toDataURL`: si no, las manijas de selección
saldrían horneadas en el PNG.

### Zoom y pan

El `Stage` mide siempre el contenedor **crudo** (`containerWidth`/`Height` de
`use-stage-size.ts`), nunca el doc ya ajustado — `share-editor.tsx` arma
`scale`/`x`/`y` combinando su propio estado de cámara (`viewMode: 'fit' |
'manual'`, `zoom`, `panOffset` — cámara, no contenido, mismo criterio que
`selectedId`) con ese tamaño. Fit y manual comparten una sola fórmula de
centrado (`editor/lib/zoom.ts#centeredPosition`), así que el zoom por rueda es
continuo cruzando fit→manual a mitad de gesto, sin salto que resolver como
caso especial.

Se implementó con las props nativas de Konva (`x`/`y`/`scaleX`/`scaleY` del
`Stage`), no con un `transform` CSS sobre un wrapper: el lienzo es un
`<canvas>` rasterizado, y un `scale()` CSS solo estiraría el bitmap ya
dibujado (borroso al acercar más allá del ajuste automático). El paneo con la
herramienta "mano" reusa el mismo patrón que ya usa el arrastre de nodos
(`node-shared.ts`): `Stage draggable`, sin sincronizar en `onDragMove`, commit
del `panOffset` recién en `onDragEnd` — así React nunca pelea con el drag
interno de Konva.

**Trampa real que esto destapó en `renderPng`**: `toDataURL({x,y,width,
height,pixelRatio})` recorta en el espacio de pantalla del propio `Stage`
(donde viven `stage.x()`/`stage.y()`), no en px lógicos del doc. Antes
funcionaba sin pasar nada porque el Stage medía justo la caja del doc y su
posición era siempre `0,0` — el recorte implícito ya era "todo el doc". Con el
Stage midiendo el contenedor y con offset de centrado+pan, un simple
`pixelRatio: 1/scale` ya no alcanza (arregla el escalar, no el recorte
faltante — exportaría el contenedor entero, con el espacio en blanco
alrededor y lo que esté paneado a la vista en ese momento). La solución no fue
calcular un rect de recorte: `renderPng` resetea el `Stage` en vivo a
identidad (posición `0,0`, escala `1`, tamaño = doc) justo antes de
`toDataURL()`, y lo restaura en el `finally` — mismo idioma que ya usaba para
ocultar el `UI_LAYER_NAME`. Cualquier cambio futuro a cómo se posiciona el
Stage tiene que revisar esta función.

**Bug real: arrastrar un nodo paneaba la cámara.** Los eventos
`dragstart`/`dragend` de Konva burbujean desde el nodo arrastrado hacia arriba
por el árbol (nodo → layer → Stage) — el mismo mecanismo de bubbling que ya
usa `onMouseDown`/`onTouchStart` para deseleccionar
(`e.target === e.target.getStage()`, ver más abajo), solo que
`handlePanDragStart`/`handlePanDragEnd` (`share-editor.tsx`) no lo filtraban:
leían `e.target.x()`/`e.target.y()` sin comprobar que `e.target` fuera
realmente el `Stage`, así que un arrastre de nodo llegaba con `e.target` =
ese nodo, y su posición en px del doc se escribía directo como `panOffset`
de cámara. Las manijas del `Transformer` (redimensionar) son también nodos
`draggable` del mismo árbol, así que redimensionar disparaba el mismo bug.
Fix: el mismo guard `e.target !== e.target.getStage()` al principio de
ambos handlers — no dejar de escuchar en el `Stage`, distinguir si el evento
originó ahí. Con `panMode`/`isHandActive` (ver abajo) manteniendo
`Stage.draggable` y `node.draggable` mutuamente excluyentes, un paneo real
siempre tiene `e.target === Stage`.

### Modelo de herramientas y atajos de teclado

`tool: 'mover' | 'mano'` (`share-editor.tsx`) es la herramienta elegida,
persistente. Mantener apretado el espacio activa `spacePanning`
(`useState`, transitorio) sin tocar `tool` — `isHandActive = tool === 'mano'
|| spacePanning` es la única derivación que el resto del lienzo lee (cursor,
`panMode` de `EditorCanvas`, anulación de `onSelect` mientras se panea). Por
construcción, soltar el espacio nunca puede pisar la herramienta persistente
que ya estaba elegida: no hay ningún código que escriba `tool` desde
`spacePanning`. Los botones Mover/Mano (`canvas-toolbar.tsx` — se movieron
ahí desde `zoom-controls.tsx` para que el pill de cámara quede solo con
zoom, como en el prototipo) reflejan **solo** `tool`, no `isHandActive` —
mantener espacio no ilumina el ícono de la herramienta persistente, igual
que Photoshop.

Todo el mapeo tecla→acción vive en `editor/lib/keyboard.ts`
(`isEditableTarget`/`resolveKeydownAction`), puro y testeado
(`keyboard.test.ts`) — mismo criterio que `zoom.ts`: el repo corre sus tests
con `environment: 'node'` (sin jsdom/RTL), así que la lógica de decisión
tiene que poder llamarse con objetos planos, no con `KeyboardEvent`/DOM real.
`share-editor.tsx` consolida un único listener de `keydown`/`keyup`/`blur`
en `window` que solo ejecuta la acción resuelta, filtrando antes cuándo NO
debe correr ninguna: `isEditableTarget(e.target)` (INPUT/TEXTAREA/SELECT/
contentEditable) o el modal de guardar plantilla abierto.

| Tecla                     | Acción                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `V`                       | Herramienta mover/seleccionar                                                                                     |
| `H`                       | Herramienta mano (fija, no transitoria)                                                                           |
| Espacio (mantenido)       | Mano transitoria — vuelve a la herramienta anterior al soltar                                                     |
| `T`                       | Inserta un nodo de texto (acción directa, igual que el botón "Texto" de la barra — no es una tercera herramienta) |
| `R`                       | Inserta un rectángulo (acción directa, mismo patrón que `T`)                                                      |
| `E`                       | Inserta una elipse (acción directa, mismo patrón que `T`)                                                         |
| `Esc`                     | Deselecciona                                                                                                      |
| `Supr`/`Backspace`        | Borra el nodo seleccionado                                                                                        |
| `Ctrl/Cmd+Z` / `+Shift+Z` | Deshacer/rehacer (historial de `use-editor-doc.ts`, ya existía)                                                   |
| `Ctrl/Cmd+D`              | Duplica el nodo seleccionado, offset +16px x/y                                                                    |
| Flechas / `+Shift`        | Mueve el nodo seleccionado 1px / 10px (no aplica a un nodo `locked`)                                              |
| `Ctrl/Cmd+0`              | Encuadrar (fit)                                                                                                   |
| `Ctrl/Cmd +`/`-`          | Zoom in/out                                                                                                       |

`R`/`E` (rectángulo/elipse) del prototipo aparecían literalmente en
`canvas-toolbar.tsx` (los
botones Rectángulo/Elipse ya muestran el hint `(R)`/`(E)`), así que se
sumaron con el mismo patrón que `T`: una rama más en `resolveKeydownAction`
(`lib/keyboard.ts`) y un `case` más en el switch de `share-editor.tsx` que
llama al mismo `handleAdd` que ya usan los botones — sin tercera herramienta
ni lógica de creación duplicada.

### Alinear y snap al centro

`canvas-toolbar.tsx` (accesos directos de texto/rectángulo/elipse — el mismo
`AddRequest`/`handleAdd` que ya usa `AddPanel`, sin segunda inserción — y los
seis botones de alinear) vive como fila propia arriba del lienzo, **sibling**
del `div` que mide `use-stage-size.ts`, nunca su ancestro: así el alto medido
ya excluye la barra sin tocar el hook.

Alinear (`handleAlign` en `share-editor.tsx`) usa `EditorNode.width` siempre
(las 5 variantes lo declaran, incluida la elipse — el doc guarda
x/y/width/height en semántica esquina-superior-izquierda para todos los
tipos; que `shape-canvas-node.tsx` lo traduzca a centro+radios para Konva es
un detalle de render) y `EditorNode.height` salvo en texto, que no lo guarda
porque Konva lo autocalcula del contenido — ahí se lee una vez, en vivo, del
`Stage` (`stageRef`, el mismo que ya usa `renderPng`).

El snap al centro (`dragBoundFunc` de Konva, 26px lógicos de umbral,
`SNAP_THRESHOLD` en `node-shared.ts`) intercepta la posición durante el
arrastre sin pasar por React en cada pixel; el commit sigue siendo solo en
`onDragEnd` (una política que no cambió). `node-shared.ts#toDocPoint`/
`toScreenPoint` factorizan la conversión entre el espacio de pantalla del
`Stage` (donde vive el `pos` que Konva pasa a `dragBoundFunc`, con el
`x`/`y`/`scaleX` del zoom/pan ya aplicados) y los px lógicos del doc — la
única parte igual para todos los nodos. El offset de ancla NO es igual para
todos: la elipse de Konva se arrastra por su **centro** (`radiusX`/`radiusY`,
sin atributo `width`/`height` propio), a diferencia del resto de nodos
(esquina superior izquierda, como `x`/`y` del documento) — por eso
`shape-canvas-node.tsx` sobreescribe `dragBoundFunc` en su rama elipse, igual
que ya sobreescribía `x`/`y`/`onDragEnd` por la misma razón de fondo. Las dos
guías visuales son estado local a `editor-canvas.tsx` (no suben a
`share-editor.tsx`: son cámara transitoria, no documento) — **dos** booleans
separados (`guideV`/`guideH`), no un objeto combinado, para no perder el
bail-out de React sobre `Object.is` cuando `dragBoundFunc` llama a
`onGuideChange` en cada tick del arrastre sin que el valor haya cambiado.

Un nodo `locked` no dispara `dragBoundFunc`: Konva solo lo llama durante un
drag en curso, y sin `draggable` nunca se registran los listeners que lo
inician. Verificado con Playwright contra el drag real, no solo leído en el
código.

### Plantillas guardadas (`share_templates`)

Mismo vocabulario que `contact_companies` (`contactos`: `visibility`
`private`/`shared`, `owner_id`, RLS por dueño), pero **sin** su gate de rol
admin/owner: cualquier usuario autenticado puede guardar y compartir una
plantilla. Las 4 políticas (leer/insertar/editar/eliminar) se verificaron
contra Postgres real (no solo leídas) — simulando `auth.uid()` vía
`request.jwt.claim.sub` para dos usuarios distintos y uno bloqueado,
confirmando en particular que INSERT exige el mismo chequeo de
`profiles.is_blocked` que ya llevan las demás tablas de este schema que
fijan `owner_id` (`contact_companies`/`quote_attachments`/
`quote_reports`/`vehicles`) — es una bandera de la app, no de auth, así que
RLS es el único punto real de aplicación.

`editor/queries/templates.ts#listTemplates` no acota visibilidad en
TypeScript (mismo criterio que `contactos/queries/empresas.ts`: eso es
responsabilidad de la policy) y descarta en silencio cualquier fila cuyo
`doc` no pase `parseDoc` (versión vieja/corrupta) en vez de romper el
listado entero — la columna `jsonb` vuelve como objeto, no como string, así
que la query hace `parseDoc(JSON.stringify(row.doc))` para reusar esa
validación sin reescribirla. `editor/actions/template-actions.ts`
(`createTemplate`/`renameTemplate`/`deleteTemplate`) valida el nombre con
`editor/lib/template-name.ts` (puro, testeado) antes de tocar la BD, para
nunca dejar pasar el `CHECK` crudo de Postgres como mensaje de error.

**UI** — pestaña "Plantillas" en el riel izquierdo de escritorio (junto a
"Añadir", antes un panel suelto sin pestañas) y una quinta entrada en la
hoja móvil (`editor-mobile-sheet.tsx`). `templates`/`currentUserId` bajan
por props desde `page.tsx` (Server Component: `listTemplates()` en el mismo
`Promise.all` que ya traía `quote`); tras cada mutación (`share-editor.tsx`)
llama `router.refresh()`, que re-ejecuta `page.tsx` y entrega `templates`
fresco por props sin remontar el editor — no hay estado local duplicado ni
una action-wrapper de solo lectura. Sin `revalidatePath`: no hay un path
canónico único para una lista global por usuario expuesta desde una ruta
por-cotización, y `router.refresh()` ya alcanza para esta sesión.

**"Del sistema"** (`createBaseTemplate`/`createBlankDoc`,
`editor/lib/base-template.ts`) no son filas de BD — son los mismos dos
puntos de partida que ya vivían detrás de "Empezar de" en
`document-panel.tsx`, extraídos a `handleResetTemplate`/`handleBlankCanvas`
en `share-editor.tsx` y reusados tal cual en las dos ubicaciones.

**Miniatura real**: mismo mecanismo que `renderPng` (reset del `Stage` a
identidad → `toDataURL` → restaurar), parametrizado (`pixelRatio` chico,
`image/jpeg` calidad 0.72 — no `image/webp`: Safari/Firefox no lo soportan
por `toDataURL` y el fallback a PNG es silencioso, mismo caveat que ya
documenta `compressImage()` en `@/lib/images/compress`). Se genera una sola
vez, al abrir el modal de guardar — no en cada tecla.

**Menú "⋮" de cada plantilla propia** (`template-row.tsx`) — sin componente
reusable en `components/ui/` para esto, calco de
`agenda/components/event-quick-drawer/event-actions-row.tsx`
(`useClickOutside` + `registerOpenModal`/`unregisterOpenModal`). **No se
renderiza el trigger** para una plantilla ajena (`ownerId !== currentUserId`)
— más honesto que mostrarlo deshabilitado y dejar que RLS rechace el
intento. Eliminar confirma con `useConfirm()` (`@/components/ui/
use-confirm`) llamado en `share-editor.tsx`, no en la fila — el patrón que
ya documenta el propio `event-actions-row.tsx`.

### Responsive

El layout se elige en JS (`@/hooks/use-media-query` con `useSyncExternalStore`), no
con clases: en `lg` hay riel de añadir + lienzo + inspector; por debajo, el
lienzo se queda con la pantalla y los paneles bajan a `editor-mobile-sheet.tsx`,
que se pliega. Pintar los dos árboles y ocultar uno duplicaría inspectores y
miniaturas, así que solo se monta el que toca.

## Componentes/hooks principales

- **`components/ShareModal.tsx`** — punto de entrada del flujo rápido; dueño de
  todo su estado y sus handlers. Antes de tocarlo, releerlo completo (mucho
  estado interdependiente).
- **`editor/components/share-editor.tsx`** — raíz del editor y dueña de todo su
  estado (documento + historial, selección, pestaña, hoja móvil). El resto de
  `editor/components/` es presentación.
- **`hooks/useCopyVehicle.ts`** — copiar/descargar la imagen de cotización y las
  fotos sueltas del vehículo al portapapeles.
- **`editor/hooks/use-editor-doc.ts`** — reducer del documento con historial
  (`{past, present, future}`). La selección **no** vive en el documento: no es
  contenido, y deshacer no debería moverla.
- **`editor/hooks/use-share-text.ts`** — estado del redactor de texto (texto
  base por zona, copy por red con IA, reescritura), cacheado por selección.
- **`quote-appraisal-card.tsx`** / **`quote-appraisal-modal.tsx`** — tarjeta de
  desglose/tasación, independiente de este flujo (se usa en el detalle de
  cotización).

## Dependencias

- Consumida por **`cotizaciones`** (`quote-attachments-section`,
  `quote-quick-drawer`, `quote-card-template/quote-card.tsx` (el renderer
  único de la tarjeta, docs/plantillas-cotizacion.md §5),
  `build-quote-*-export-data`, `lib/quote-appraisal.ts`, y el puente
  `quote-share-editor.tsx`) y por **`vehiculos`**
  (`vehicle-list/vehicles-list-client.tsx`).
- La dirección es siempre **`cotizaciones` → `share`**, nunca al revés: las
  tarjetas de export viven en `cotizaciones` y entran aquí **inyectadas por
  props**. `cotizaciones/components/quote-export-template.ts`
  (`resolveExportTemplate`) decide **cuál de las tres** tarjetas se usa
  (`usa`/`china`/`office`), y lo usan los 3 sitios que exportan.
- Ojo: `resolveExportTemplate` **no es el único punto de decisión por origen**.
  Su hermano `cotizaciones/lib/export-data.ts` (`buildAccordionExportData`) elige
  el **builder de datos**. Uno decide con qué se pinta y el otro qué se pinta, y
  los dos tienen que estar de acuerdo — si divergen, sale una tarjeta correcta
  rellena con los datos de otro origen. Están documentados juntos en el README de
  `cotizaciones`.
- **`share/lib/quote-appraisal.ts`** define el tipo `QuoteAppraisalData` (y
  afines) que **`cotizaciones/lib/quote-appraisal.ts`** implementa: productor en
  `cotizaciones`, definidor de tipo/consumidor de render aquí. Dos archivos con
  nombre parecido en dos features distintas a propósito, no duplicación.
  Detalle del contrato: **no hay un flag por origen**. `QuoteAppraisalData` tuvo
  un `isChina: boolean` que solo servía para decidir qué totales pinta la
  tarjeta; se borró al aparecer un tercer origen que también carecía de total
  oficial. La señal es **`totalUsdOfficial == null`** — "este origen no tiene un
  total al cambio oficial separado", cierto sólo para Oficina (precio cerrado,
  sin un USD oficial distinto del acordado). China lo tiene desde
  `20260914130000`: se deriva de `china_snapshot`
  (`chinaNominalTotalUsd`, `cotizaciones/china/lib/build-quote-china.ts`) en vez
  de salir de una columna, así que sigue sin filtrar vocabulario de
  `cotizaciones` dentro de `share` — el productor resuelve el número, acá sólo
  se lee el campo ya resuelto.
- **`share/lib/quote-appraisal-amounts.ts`** es el mismo reparto una segunda
  vez, para el **informe de avalúo**: define `AppraisalTramo` /
  `AppraisalAmounts` / `AppraisalTaxBase` / `AppraisalAside` y las dos sumas
  puras `sumTramosUsd`/`sumTramosBob`, y
  **`cotizaciones/lib/quote-appraisal-amounts.ts`** los produce. Es la **tabla
  única de montos**: la barra apilada, los porcentajes, los subtotales y los dos
  totales salen todos de ahí, así el gráfico no puede contradecir a la tabla.
  Dos cosas del contrato valen la pena acá:
  - **La conversión mixta viaja en el dato, no en el render.** Cada tramo
    declara su `rateBasis` (`parallel` para lo de afuera, `official` para
    impuestos y póliza), que es la misma conversión que ya hace el motor.
  - **La garantía de participación es imposible de sumar por accidente, por
    tipos.** `AppraisalAside` vive fuera de `tramos` (que es `readonly`) y su
    monto se llama **`asideUsd`, no `amountUsd`**: meterla en el arreglo deja de
    compilar en vez de sumar de más en silencio.
  - `usdBasis` es la misma idea que la señal `totalUsdOfficial == null` del
    párrafo anterior, pero puede variar **por cotización**, no sólo por
    origen: dice **cómo** se expresa el dólar de la barra apilada — siempre
    `nominal` en USA/Oficina; en China, `nominal` cuando el modo resuelto de
    ESA cotización es `'official'` (el total oficial derivado) y
    `parallel-equivalent` en los otros tres (el motor arma `total_bob` y
    recién después divide por el paralelo, así que ahí los montos nominales
    de los tramos no sumarían ese total).
- **`@/components/ui/`**: `modal` (y `use-confirm`, que se apoya en él —
  confirmar antes de eliminar una plantilla), `date-time-picker`,
  `color-picker`, `segmented-control`.
- `konva` + `react-konva`, `html-to-image`, `date-fns-tz` — únicas dependencias
  externas propias de esta feature.

## Puntos de extensión

- **Modo dibujo por arrastre** (texto/rectángulo/elipse "click y arrastrá
  para crear", en vez de los accesos directos actuales que insertan a
  tamaño fijo): el `tool` de `share-editor.tsx` hoy es binario
  (`'mover' | 'mano'`) a propósito — se agrega ampliando ese union, no
  rediseñándolo. `panMode` en `node-shared.ts`/`editor-canvas.tsx` es el
  precedente de cómo una herramienta distinta a "mover" cambia el
  comportamiento del lienzo sin tocar los componentes de nodo individuales.
  Alinear y snap al centro **ya están hechos** (ver esa sección más arriba)
  — no son parte de este punto de extensión.
- **Fidelidad visual al prototipo,
  cerrada (2026-09-05)**: los tres elementos que habían quedado anotados en el
  cierre anterior — atajos `R`/`E`, la lectura flotante de la selección
  (`selInfo`) y el cartel de ayuda flotante, y mostrar/ocultar+bloquear una
  capa desde `layers-panel.tsx` — aparecían los tres literalmente en el
  prototipo, así que se construyeron. `R`/`E` siguen el mismo patrón que `T`
  (ver la tabla de atajos más arriba). `SelectionInfoPill`/
  `KeyboardHintBanner` (`editor/components/canvas-overlays.tsx`, nuevo) son
  overlays HTML **hermanos** de `EditorCanvas` dentro del mismo contenedor
  `relative` que ya usa `ZoomControls` — nunca dentro del `Stage` de Konva.
  `EditorNode.locked` ya existía y ya lo respetaban drag/nudge desde el
  cierre anterior; solo le faltaba el ícono de candado en `layers-panel.tsx`.
  `EditorNode.hidden` (nuevo, `editor/types.ts`) sí exigió tocar el lienzo —
  único punto de esta ronda donde se hizo, confirmado con el usuario antes:
  `editor-canvas.tsx` salta el render (`if (node.hidden) return null`) del
  nodo dentro del `.map()` que ya recorría `doc.nodes`, sin tocar
  hit-testing/drag/transform. Una capa oculta sigue seleccionable desde el
  panel (para editar X/Y/W/H aunque no se vea), pero no dibuja sus manijas de
  selección. De paso se replicó la separación del prototipo entre "Efectos"
  (se movió de `document-panel.tsx` a `add-panel.tsx`, bajo "Añadir") y
  "Documento" (Formato/Fondo, condicionado ahora a `selectedNode == null` en
  el riel de escritorio — en mobile la pestaña "Diseño" del sheet sigue
  siempre alcanzable, no se le aplicó la misma condición para no regresionar
  esa navegación por pestañas), y se corrigió `handleApplyTemplate`
  (`share-editor.tsx`): aplicaba una plantilla con `replaceDoc(templateDoc)`
  literal, sin reformatear — a diferencia de `handleResetTemplate`/
  `handleBlankCanvas`, que sí pasan el formato actual —, así que una
  plantilla guardada en otro tamaño quedaba recortada o flotando fuera del
  lienzo nuevo; ahora usa `reformatDoc(templateDoc, format)`, la misma
  función que ya reescala al cambiar de formato a mano.
- **Nuevo tipo de elemento en el lienzo**: añadir la variante a `EditorNode`
  (`editor/types.ts`), su `create*Node` en `editor/lib/doc.ts` (y su rama en
  `reformatDoc`), un componente en `editor/components/canvas-nodes/`, y las
  entradas de `AddPanel`/`InspectorPanel`/`LayersPanel`.
- **Nuevo fondo o efecto**: `editor/lib/assets.ts` (`BACKGROUND_PRESETS`,
  `EFFECT_PRESETS`) — los paneles ya iteran las listas.
- **Nuevo formato**: `constants.ts` (`ART_FORMATS`) — se propaga solo;
  `reformatDoc` reescala los nodos proporcionalmente.
- **Nuevo modo de imagen en el modal**: valor nuevo en el union de `imageMode`
  (`ShareModal.tsx`), archivo en `components/share-modal/`, entrada en
  `ImageModeSwitcher`.
- **Nueva red social para compartir texto**: `social.ts` (`BRAND`,
  `NETWORK_ORDER`), `share.ts` (`buildShareUrl`); se propaga a `text-tab.tsx` y
  `text-composer.tsx`, que iteran `NETWORK_ORDER`.
- **Cambiar qué genera la IA**: rutas API en `src/app/api/share/generate` y
  `.../rewrite`.

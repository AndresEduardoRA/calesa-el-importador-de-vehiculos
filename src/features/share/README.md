# Share

Compartir una cotización o un vehículo: texto por red social (con reescritura por IA), imagen exportable, fotos, informe de
avalúo y un editor de lienzo (Konva) para componer la imagen a mano.

## Puntos de entrada

- **`components/ShareModal.tsx`**: el camino rápido, sin salir de la pantalla. Tab texto y tab imagen (`cotizacion` o `fotos`).
  Es dueño de todo su estado; `components/share-modal/` es sólo presentación. Releerlo entero antes de tocarlo.
- **`editor/`**: la página `/compartir/[quoteId]`, a pantalla completa (route group `(editor)`, sin sidebar). El modal la enlaza
  pero **no le pasa estado**: abre la misma cotización por id y empieza limpio. Las mejoras de edición van al editor, no al modal.
- **`components/quote-appraisal-modal.tsx`** (`QuoteAppraisalButton`): el informe de avalúo (`components/appraisal-page/`), en
  PNG y PDF carta, con las páginas capturadas de a una.

## Contrato con `cotizaciones`

La dirección es **`cotizaciones` → `share`**, nunca al revés: `share/` no importa otra feature y no sabe de tablas. Los tipos
neutros se definen aquí y los implementa `cotizaciones`:

| Aquí                             | Qué es                                                 |
| -------------------------------- | ------------------------------------------------------ |
| `quote-share.ts`                 | `ShareableQuote`, vehículo enlazado, resumen y pareja  |
| `quote-export.ts`                | `QuoteExportData`, los datos de la imagen              |
| `quote-card-definition.ts`       | contrato de plantilla de la tarjeta (`cardDefinition`) |
| `lib/quote-appraisal.ts`         | `QuoteAppraisalData` (lo produce `cotizaciones/lib`)   |
| `lib/quote-appraisal-amounts.ts` | tipos y sumas de los montos del informe                |
| `editor/types.ts`                | `EditorQuote`, `EditorDoc`                             |

- El componente de la tarjeta entra **inyectado** (`exportTemplate`): hay un solo renderer, manejado por la plantilla
  (`cotizaciones/components/quote-export-template.ts`); sin definición o contexto muestra `CardTemplateUnavailable`. El
  **builder de datos** sí se elige por origen (`cotizaciones/lib/export-data.ts`).
- La página del editor la arma `app/(editor)/compartir/[quoteId]/page.tsx` con `queries/` de `cotizaciones` y el puente
  `quote-share-editor.tsx`. El «asesor» del texto y la tarjeta es quien está usando el editor, no quien cotizó.
- `cotizaciones` reutiliza además `editor/lib/keyboard.ts` (`isEditableTarget`) y `editor/hooks/use-logo-data-url.ts`.

### Informe de avalúo

- **Una sola tabla de montos**: barra, porcentajes, subtotales y totales salen de ella; el gráfico no puede contradecirla.
- La conversión mixta viaja en el dato (`rateBasis`: `parallel` lo de afuera, `official` impuestos y póliza), no en el render.
- La garantía de participación no se puede sumar por tipos: `AppraisalAside` vive fuera de `tramos` y su monto es `asideUsd`.
- No hay flag por origen: `totalUsdOfficial == null` significa «sin total oficial aparte» (Oficina). `usdBasis` puede variar por
  cotización (en China, `nominal` sólo con modo `official`; si no, `parallel-equivalent`).
- Lo comprueba `pnpm verify:appraisal-report`.

## Texto e imagen en el modal

- **Precedencia del texto** (`buildVehicleText`): `vehicle` (subasta USA); si falta, `summary` (Compra dealer USA); si no,
  `linkedVehicle` (China/Oficina: nombre, fotos y pares rotulados, sin URL, lote ni subasta); si no, el título.
- **El resumen manda sobre la ficha**: de una ficha del catálogo dealer llegan **sólo las fotos**. Nombre del dealer, ubicación,
  URL, VIN, nota y precio sugerido no deben llegar al navegador (`e2e/cotizaciones-dealer-fotos.spec.ts`).
- `linkedVehicle` se pide recién al abrir el modal; mientras tanto, `linkedVehiclePending` evita el falso «no tiene fotos».
- **Pareja dealer 20/40 pies** (`pair`): selector «Las dos · 20 pies · 40 pies», que arranca en «Las dos» cada vez que se abre.
  Imagen, texto y nombre del archivo siguen la opción; `share/` no sabe qué es un contenedor. `ExportCards` apila las tarjetas y
  alimenta **los dos** caminos (descargar y copiar), para que no diverjan; los e2e cuentan `data-share-export` /
  `data-share-card`. El enlace al editor abre la cotización abierta. Sin `pair` no hay selector: nunca un «Las dos» roto.
- El redactor del editor (`use-share-text`) usa `vehicle` o `summary`, **no** `linkedVehicle`: en China y Oficina sólo pone el
  título.

## Rutas API

`app/api/share/{generate,rewrite,image}`. Las tres exigen sesión y rechazan al bloqueado. `generate` y `rewrite` llaman a
DeepSeek (`DEEPSEEK_API_KEY`) con topes de entrada: sin ellos son un LLM gratis. `image` es el proxy same-origin: sólo `https`,
sólo `image/*`, con tope de tamaño, sin seguir redirects y rechazando IPs privadas (anti-SSRF). No hay allowlist de hosts a
propósito: las fichas aceptan cualquier URL.

## El editor

### Invariantes

- **Ninguna URL remota entra al lienzo**: sin CORS tiñe el canvas y `toDataURL()` lanza (se cae el export entero).
  `editor/lib/canvas-src.ts` la manda al proxy; `/`, `data:` y `blob:` pasan. No se pone `crossOrigin`: volvería CORS una
  petición same-origin.
- **El documento es `EditorDoc`** (JSON puro), no `stage.toJSON()`: Konva no serializa imágenes y ataría lo guardado a sus
  nombres de clase. Coordenadas en **px lógicos del formato**; `PhotoNode` guarda la URL remota original y `QuoteCardNode` no
  guarda qué tarjeta usar (se rasteriza la de la cotización abierta).
- Historial en `hooks/use-editor-doc.ts`. Selección, cámara (zoom/pan) y guías **no** son documento: deshacer no las mueve.
- **React Compiler**: `use-stage-size.ts` recibe el contenedor como nodo (`useState`), no como `ref`, y devuelve números;
  `editor-canvas.tsx` engancha el `Transformer` con `stage.findOne('#'+id)` en un efecto. Cambiarlo genera warnings.
- El `Transformer` va en su capa (`UI_LAYER_NAME`), que se oculta antes de exportar.

### Trampas de Konva

- **`renderPng` recorta en el espacio de pantalla del `Stage`**: antes de `toDataURL()` resetea el stage a identidad (posición 0,
  escala 1, tamaño del doc) y lo restaura en `finally`. Cambiar cómo se posiciona el stage obliga a revisarla. La miniatura de
  plantilla usa lo mismo (JPEG: Safari y Firefox caen en silencio a PNG con WebP).
- El zoom usa props del `Stage`, no `transform` CSS (saldría borroso). Fit y manual comparten `lib/zoom.ts#centeredPosition`.
- `dragstart`/`dragend` **burbujean desde los nodos** (y las manijas): los handlers de paneo salen si `e.target` no es el
  `Stage`, o la posición de un nodo se escribe como offset de cámara.
- La elipse se arrastra por su **centro**, el resto por la esquina: `shape-canvas-node.tsx` sobreescribe `x`/`y`,
  `dragBoundFunc` y `onDragEnd`. El texto no guarda `height`: se lee en vivo del stage para alinear.
- Las guías de snap son **dos** booleans, no un objeto: `dragBoundFunc` las informa en cada tick y así React descarta el repetido.

### Herramientas y teclado

`tool: 'mover' | 'mano'` es persistente; mantener espacio activa una mano transitoria que nunca escribe `tool`. El mapa
tecla→acción es puro (`lib/keyboard.ts`, testeado) y no corre con el foco en un campo ni con el modal de guardar abierto.

Las capas `hidden` no se dibujan pero se editan desde el panel; `locked` no se arrastra ni se mueve con flechas. En escritorio y
móvil el layout se elige en JS (`use-media-query`) y sólo se monta un árbol: dos duplicarían inspectores y miniaturas.

### Plantillas guardadas (`share_templates`)

- `private`/`shared` con `owner_id`, como `contactos`, pero **sin gate de rol**: cualquiera guarda y comparte. La visibilidad y
  «sólo el dueño borra» los hace cumplir la RLS; la query no filtra y no se muestra el menú en plantillas ajenas.
- `listTemplates` descarta en silencio un `doc` que no pase `parseDoc`, sin romper el listado.
- Tras mutar, el editor llama `router.refresh()`: las actions no revalidan (es una lista por usuario en una ruta por cotización).
- Las «Del sistema» no son filas: salen de `lib/base-template.ts`. Aplicar una guardada pasa por `reformatDoc` al formato actual,
  o queda recortada.

## Puntos de extensión

- **Tipo de nodo**: variante en `EditorNode`, `create*Node` y rama en `reformatDoc` (`lib/doc.ts`), componente en
  `canvas-nodes/` y entradas en los paneles de añadir, inspector y capas.
- **Fondo o efecto**: `lib/assets.ts`. **Formato**: `constants.ts` (`ART_FORMATS`). **Red social**: `social.ts` y `share.ts`.
- **Modo dibujo por arrastre**: ampliar el union `tool`; `panMode` es el precedente.

## Dependencias

- La consume `cotizaciones` (tarjetas, drawer, página del editor y editor de plantillas de tarjeta).
- `@/components/ui/`: `modal`, `use-confirm`, `date-time-picker`, `color-picker`, `segmented-control`.
- Externas: `konva`, `react-konva`, `html-to-image`, `jspdf`, `date-fns-tz`.
- Tabla propia: `share_templates`.

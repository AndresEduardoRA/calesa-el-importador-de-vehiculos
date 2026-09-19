# Plan de implementación — Configuración › Cotización › Plantillas de la tarjeta: manipulación directa

Reconocimiento contra `docs/plantillas-cotizacion.md` (1451 líneas, el diseño
del modelo vigente — sobre todo §3, el esquema del jsonb `definition`, ya
**implementado**: ver §1) y el mockup `docs/rediseno/Plantillastarjeta.dc.html`
(1127 líneas: markup `:1-401`, script `:402-1125`), con `card-defs.js` (406
líneas) de datos de muestra. **No se escribió nada en `src/`**: esto es el
plan, con ruta y línea. Mismo método que `docs/rediseno/guias-plan.md`,
`contactos-plan.md` y `puertos-plan.md`.

El mockup es un dibujo del destino, no una instrucción de implementación. Su
script (`Component extends DCLogic`, `:403-1123`) simula todo en JS de
demo — `build()` (`:501-634`) rearma la grilla a mano, `node()`/`select()`
(`:636-664`) resuelven la selección sobre un clon de `card-defs.js` — porque
el mockup no tiene acceso al esquema real ni al renderer real. La
implementación **no copia esa simulación**: reusa el renderer, el validador y
la lógica de dominio que ya existen y que se detallan en §1 y §2.

**Qué rediseña, y por qué es más que un restyle.** Hoy el editor son ocho
paneles de formulario en
`src/features/cotizaciones/components/card-templates/` (13 archivos, 2558
líneas), orquestados por `card-template-editor.tsx:32-100` en este orden fijo:
columnas → encabezado → grupos de pago → totales → pie → paleta. El mockup
propone manipulación directa sobre la tarjeta misma — clic para seleccionar,
doble clic para escribir encima, clic derecho para el menú, arrastrar «⠿»
para reordenar, arrastrar el borde de columna para el ancho — con un
inspector contextual que muestra sólo lo del elemento seleccionado. Cambia
**cómo se edita**, no cómo se ve ni qué se puede expresar: el jsonb
`definition` no cambia (§2). La alternativa de sólo reestilizar los ocho
paneles ya la descartó quien encargó este frente.

**Bordes.** `index.ts:1` es el único archivo de la carpeta que se importa
desde afuera (`export { CardTemplatesAdmin } from './card-templates-admin'`),
y lo consume un solo sitio:
`src/app/(dashboard)/configuracion/cotizacion/plantillas/page.tsx:65-77`. Los
otros 12 archivos son implementación interna, libres de reestructurar. El
riesgo real no está en los bordes de la feature — está en no romper el
contrato con la capa de datos (§1) mientras se reconstruye todo lo de adentro.

> **Antes de empezar: el estado de `docs/rediseno/`.** `git status --short
docs/rediseno/` muestra `support.js` modificado (el harness común a todos
> los mockups `.dc.html`, no tocado por este frente) y sin trackear:
> `Plantillastarjeta.dc.html`, `card-defs.js`, `img/logo-text.png` (el logo
> que pinta el mockup en `:95`), `uploads/*.png` (capturas de pantalla del
> autor, no referenciadas por el mockup) y `.thumbnail`. A diferencia del
> frente de Guías, acá `TOKENS.md`, los planes anteriores y los demás mockups
> **no** están borrados — el árbol está limpio salvo estos seis. El commit 0
> (§8) trackea el mockup, `card-defs.js` y `img/logo-text.png`; `uploads/` y
> `.thumbnail` quedan como están, por la misma razón que `contactos-plan.md`
> no tocó archivos que no entendía que estuvieran ahí a propósito.

---

## 0. Lo que no puedo decidir solo

1. **¿Se promueve `useFlowDragGroup` a un hook compartido, o se duplica su
   patrón dentro de `cotizaciones`?** Es el mejor precedente del repo para
   "arrastrar para reordenar, con teclado y sin librería":
   `src/features/configuracion/components/flujos/use-flow-drag-group.ts`
   (176 líneas) resuelve mouse+touch (`usePointerGesture`, `@/hooks/
use-pointer-gesture.ts`, sin dependencia nueva), teclado (flecha
   arriba/abajo mueve un lugar, Home/End a los extremos, `:124-153`), reorden
   a **cualquier posición** (no sólo un paso, `hitTestRow` + `splice`,
   `:73-85`, `:97-111`) y anuncio de accesibilidad (`announceMove`,
   `:58-65`, consumido con `aria-live="polite"` en
   `flow-list.tsx:163-165`). Es genérico de verdad — no importa nada de
   `configuracion` salvo el hook ya compartido de `@/hooks/` — salvo por un
   detalle: su restricción de tipo es `T extends {id: string; name:
string}` (`:41`) y la usa sólo para el anuncio (`item.name`, `:59-63`);
   las filas de ítem de una plantilla (`ItemRow`, `quote-card-definition.ts:
219-224`) no tienen `name`. **Pregunta**: ¿se mueve el archivo a `src/hooks/
use-drag-reorder.ts` generalizando `name` a un `getLabel: (item) =>
string` que le pasa cada consumidor (cambio de una línea en
   `flow-list.tsx`, cero cambio de comportamiento ahí), o se copia el patrón
   dentro de `cotizaciones/lib/card-templates/` para no tocar `configuracion`?
   **Mi recomendación**: promoverlo. No es el caso de
   `MAX_FILE_BYTES`/`ALLOWED_MIME_TYPES` que `CLAUDE.md` cita como ejemplo de
   "mejor duplicar" (un puñado de líneas triviales): acá son 176 líneas con
   mouse+touch+teclado+aria-live ya verificadas, y `src/hooks/` es
   exactamente el lugar que `CLAUDE.md` reserva para "hooks genéricos
   compartidos".

2. **¿El guardado de un borrador reinicia la pila de deshacer, o el
   historial sigue cruzando el punto de guardado?** No hay precedente de
   deshacer/rehacer en `cotizaciones` ni en `formulas` (verificado,
   `grep -rniE "undo|redo|useReducer" src/features/cotizaciones/components/
{card-templates,formulas}` no da nada); el único precedente del repo es
   `src/features/share/editor/hooks/use-editor-doc.ts` (`{past, present,
future}`, `useReducer`, `HISTORY_LIMIT = 50`). Ahí el documento nunca se
   reemplaza por una resincronización de servidor a mitad de sesión. Acá sí:
   `card-templates-admin.tsx:81-91` resincroniza `definition` con
   `baseDefinition` cada vez que cambia una `signature` (`` `${active}:
${draftRow?.id ?? 'none'}:${JSON.stringify(baseDefinition)}` ``, `:85`),
   y un "Guardar borrador" exitoso llama `router.refresh()` (`run()`,
   `:131-143`) — lo que cambia esa `signature`. Si el historial de deshacer
   sigue vivo después, apretar Ctrl+Z tras guardar podría "deshacer" hacia un
   estado que ya no es el que hay en el servidor. **Pregunta**: ¿guardar
   reinicia el historial (Ctrl+Z después de guardar no hace nada, "guardar es
   un punto de control") o el historial sobrevive (Ctrl+Z después de guardar
   vuelve al estado de antes de guardar, y un segundo "Guardar borrador"
   reescribe el servidor con eso)? **Mi recomendación**: reiniciar. Es el
   modelo mental de "guardar = checkpoint" que ya usan Google Docs/Figma para
   autoguardado, evita la sorpresa de deshacer "a través" de una escritura a
   servidor, y es más simple de implementar (basta con inicializar el
   `useReducer` del historial con `key={signature}` para que React lo
   remonte en cada resincronización, sin lógica de reset a mano).

3. **Modelo de teclado: ¿navegación 2D de grilla desde cero, o extender el
   patrón ya probado de una dimensión?** No hay ningún precedente de
   `role="grid"`/`role="gridcell"` ni de flechas moviendo el foco entre
   celdas de una tabla en todo el repo (verificado,
   `grep -rn 'role="grid"' src` vacío). Construirlo bien —foco 2D,
   `aria-rowindex`/`aria-colindex`, wrap de fila, Home/End por fila y por
   grilla entera— es trabajo nuevo con su propio testeo de accesibilidad.
   **Pregunta**: ¿el editor nuevo construye esa navegación 2D, o cada celda
   seleccionable es un elemento con `tabIndex={0}` en el orden natural del
   DOM (fila por fila, como ya lee la tarjeta un lector de pantalla) y el
   único movimiento con flechas que existe es el de reordenar filas/grupos
   (patrón del punto 1, ya con Home/End)? **Mi recomendación**: la segunda.
   Tab/Shift+Tab en orden de lectura + Enter/Espacio para seleccionar + un
   segundo Enter o F2 para editar (mismo par que abre con doble clic, §4.b)
   cubre el requisito de "operable sin mouse" sin inventar semántica ARIA
   nueva; si más adelante hace falta saltar directo de una columna a la de al
   lado, se agrega como mejora, no como bloqueante de este frente.

4. **Redimensionar columnas en teléfono: ¿arrastrar el borde a escala
   reducida, o sólo el control numérico del inspector?** El mecanismo de
   arrastre (`usePointerGesture`, nuevo hook `useColumnResize` de §4.e) sí
   funciona con touch — no es una limitación técnica. Pero a 390 px el
   lienzo se ve escaleado a un ~35-42 % (la misma fórmula del mockup,
   `:812-814`: `Math.min(1, Math.max(0.42, (avail-20)/(d.width+54)))`), así
   que un borde entre dos columnas de 70-90 px reales mide 25-35 px en
   pantalla — un blanco de precisión que un dedo no acierta con margen.
   **Pregunta**: ¿se conserva arrastrar el borde también en teléfono (mismo
   código, sin rama especial) o se oculta el borde arrastrable por debajo de
   `lg` y el único camino para cambiar un ancho es el `<input type="range">`
   del inspector (que el mockup ya dibuja para escritorio, `:318`, y que
   funciona igual de bien a cualquier tamaño)? **Mi recomendación**: ocultar
   el arrastre de borde por debajo de `lg` (mismo corte que ya usa
   `FilterShell`, `filter-shell.tsx:242`, citado por `guias-plan.md §7`) y
   dejar sólo el control numérico — es el mismo affordance, sin la trampa de
   una interacción que "casi" funciona con el dedo.

5. **El "⋯"/clic derecho: ¿dos puertas al mismo menú, o una sola?** El
   mockup dispara el menú con clic derecho (`onContextMenu`, `:90`) sobre
   cualquier celda que no sea un gutter de bloque. El clic derecho no existe
   en touch, y en una app de gestión (no un editor tipo Photoshop) es un
   affordance que la mayoría de los usuarios no prueba por su cuenta. El
   precedente ya construido del repo (`ficha-header.tsx:95-102`) es un botón
   visible («⋯», 44×44, `min-h-11` en los ítems `:111`, `:123`) con
   `useClickOutside` (`use-click-outside.ts:52-60`, con `escape: true`).
   **Pregunta**: ¿el «⋯» visible (que aparece junto al inspector en cuanto
   algo está seleccionado) es la única puerta, con el clic derecho como
   atajo adicional de escritorio que abre exactamente el mismo menú (nunca
   una segunda implementación), o el clic derecho es la puerta principal y
   en touch se sustituye por mantener presionado (sin precedente en el
   repo — habría que construir la detección de long-press desde cero)?
   **Mi recomendación**: el «⋯» visible como puerta principal (descubrible,
   funciona igual con mouse/touch/teclado con Enter) y el clic derecho como
   atajo de escritorio sobre el mismo handler — nunca long-press.

6. **¿Se arregla ahora que "dos pestañas editando el mismo borrador" se
   pisan en silencio, o queda documentado como límite preexistente?**
   Confirmado en el código de hoy, no es hipotético:
   `saveCardTemplateDraft` (`card-template-actions.ts:50-100`) sólo compara
   la **publicada** vigente contra `expectedPublishedId` (`:69-83`) antes de
   llamar a la RPC; la RPC `quote_card_template_save_draft`
   (`20260917190000_quote_card_template_versions.sql:392-414`) hace un
   `UPDATE` incondicional del borrador existente, sin comparar ningún
   timestamp/hash de lo que el cliente cree que es el estado actual del
   borrador. Dos pestañas con el mismo borrador abierto: la segunda que
   guarda pisa completo lo que escribió la primera, sin aviso. El propio
   comentario de la action (`:18-23`) lo admite como hueco conocido.
   Arreglarlo de verdad exige tocar la RPC de guardar borrador (comparar
   también un `updated_at`/hash del borrador mismo), y ese archivo es
   justamente uno de los que §1 congela. **Pregunta**: ¿entra un candado
   optimista nuevo sobre el borrador en este frente, o se deja exactamente
   como está hoy (con el caso documentado en §6, fila 5, sin arreglo)? **Mi
   recomendación**: fuera de alcance. No lo introduce la manipulación
   directa —es un hueco del modelo de borrador único por origen que ya
   existe con el editor de formulario—, y el frente ya tiene bastante
   superficie nueva (selección, deshacer, teclado) sin sumarle una migración
   de RPC.

---

## 1. Lo que no cambia, y cómo se demuestra en cada commit

| Invariante                                                 | Dónde vive hoy                                                                                                                                                                                                                                                                                                                                         | Qué hace el plan                                                                                                                                                           | Prueba en cada commit                                                                                                                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **El esquema del jsonb `definition`**                      | `src/features/share/quote-card-definition.ts` (254 líneas): `QuoteCardDefinition` (`:48-82`), `Cell` sin `colSpan` numérico (`:163-171`, comentario explícito `:159-162`), `CellStyle` de vocabulario cerrado (`:97-117`)                                                                                                                              | §2 demuestra que la manipulación directa no necesita ni un campo nuevo. Cero cambios en este archivo                                                                       | `git diff --exit-code <base> -- src/features/share/quote-card-definition.ts`                                                                                                                     |
| **El validador TS y el SQL**                               | `card-template-validate.ts` (369 líneas, `validateCardDefinition`, simulación de grilla en `checkRowCoverage`/`checkBlockCoverage`, `:326-369`); `validate_quote_card_definition` en la migración (`:167-357`)                                                                                                                                         | Sin cambios — el editor nuevo sigue llamando al mismo `validateCardDefinition` antes de habilitar «Guardar borrador»                                                       | `git diff --exit-code <base> -- src/features/cotizaciones/lib/card-template-validate.ts supabase/migrations/20260917190000_quote_card_template_versions.sql`                                     |
| **Las tres RPC y el control optimista sobre la publicada** | `quote_card_template_save_draft`/`_publish`/`_discard_draft` (`:361-574`); `test/sql-parity/manifest.ts:59-61` las congela                                                                                                                                                                                                                             | Sin cambios. El editor nuevo llama las mismas 4 server actions con la misma firma (`card-template-actions.ts:50-223`)                                                      | `git diff --exit-code <base> -- supabase/ src/features/configuracion/actions/card-template-actions.ts`; `pnpm test/sql-parity` en verde sin regenerar                                            |
| **El congelado por cotización**                            | `quotes.card_template_version_id` (FK compuesta con `import_source`, `:157-158`); escrito al guardar en `usa/actions/quotes.ts:59-61,136-138`, `china/actions.ts:65-68,142-145`, `office/actions.ts:64-67,140-142`; resuelto en lectura por `resolveCardTemplate` (`card-template-versions.ts:103-134`, fallback a v1 nunca a la publicada, `:96-101`) | Sin cambios — el editor nuevo no toca ni la escritura ni la lectura de esta columna                                                                                        | `git diff --exit-code <base> -- src/features/cotizaciones/{usa,china,office}/actions*.ts src/features/cotizaciones/queries/card-template-versions.ts`; `card-template-versions.test.ts` en verde |
| **Publicar promueve in-place (mismo id)**                  | `quote_card_template_publish` (`:439-521`): archiva la publicada vigente sin tocar su id (`:488-492`), promueve el borrador en su propia fila (`:494-501`)                                                                                                                                                                                             | Sin cambios. Es lo que garantiza que un `card_template_version_id` viejo siga resolviendo el jsonb correcto después de publicar una v2                                     | Lectura del SQL sin diff; prueba manual del commit 8 (§8)                                                                                                                                        |
| **El renderer único, compartido con el export**            | `quote-card-template/quote-card.tsx` (`QuoteCard`, `:274-321`) + `grid.ts` (`resolveColSpan`), `hide-rules.ts`, `format.ts`, `interpolate.ts`, `style.ts`                                                                                                                                                                                              | Sin cambios. El lienzo de manipulación directa **reusa el mismo renderer para pintar la tarjeta** (§3.d) — no dibuja su propia tabla a mano como hace el script del mockup | `git diff --exit-code <base> -- src/features/cotizaciones/components/quote-card-template/`; `card-template-golden.test.ts` en verde sin regenerar                                                |
| **La cadena de export/compartir**                          | `resolveExportTemplate` (`quote-export-template.ts:31-42`) → `QuoteCardRasterizer` (`share/editor/components/quote-card-rasterizer.tsx:15-101`, `toPng` con `pixelRatio:2`, `:52-56`) → `QuoteCardCanvasNode` (Konva)                                                                                                                                  | Sin cambios en ningún punto de esta cadena — el editor de plantillas nunca la toca, sólo escribe la `definition` que ella consume                                          | `git diff --exit-code <base> -- src/features/share/editor/components/quote-card-rasterizer.tsx src/features/cotizaciones/components/quote-export-template.ts`                                    |

**Nota sobre nombres, para no confundir dos componentes homónimos.** Hay dos
`QuoteCard` en el repo: `cotizaciones/components/quote-card.tsx:98` es la
tarjeta de **UI del listado** (consume `QuoteCardVM` de `lib/
quote-card-vm.ts`, reglas de negocio de precio/permisos — nada que ver con
esto); `cotizaciones/components/quote-card-template/quote-card.tsx:282` es
**el renderer de plantilla** del que trata todo este documento. El editor
nuevo importa el segundo, nunca el primero.

---

## 2. Inventario: la manipulación directa no necesita ni un campo nuevo

Antes de tocar una sola línea de UI, la pregunta que manda (planteada en el
encargo): ¿el mockup necesita algún dato que `QuoteCardDefinition` no tenga?
**No.** Cada gesto del mockup mapea a una operación que el esquema y la
lógica de dominio ya soportan:

| Gesto del mockup                                                                          | Dato/operación que usa                                                                                                                | ¿Existe ya?                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arrastrar el borde de una columna (`:79-84`, `onRulerDown`)                               | `QuoteCardColumn.width: number` (`quote-card-definition.ts:87`, comentario: "La suma de todas es `definition.width`, exacta, entera") | **Sí, campo exacto**. No hace falta ni un campo nuevo ni una derivación — el drag escribe directo sobre `width` de las dos columnas vecinas, igual que ya hace el `<input type="number">` de `card-template-columns-panel.tsx:112-118`               |
| Arrastrar «⠿» para reordenar un grupo o una fila de ítem (`:100-105`)                     | Reordenar el array `definition.groups[]` o `group.rows[]`                                                                             | **Sí, con matiz**: `moveGroup`/`moveItemRow` (`lib/card-templates/groups.ts`) sólo mueven un paso (`'up'                                                                                                                                             | 'down'`, ya usados por los botones ↑↓ de `card-template-groups-panel.tsx:187-224,266-295`). Un drag suelta en cualquier posición, no un paso — hace falta sumar `moveGroupToIndex`/`moveItemRowToIndex`(arreglo`splice`, igual que ya hace `useFlowDragGroup`, §0.1). Es una función nueva de ~10 líneas cada una, no un cambio de esquema |
| Insertar/quitar una columna, decidiendo de qué columna sale/a qué columna vuelve el ancho | `addColumnToDefinition`/`removeColumnFromDefinition` (`lib/card-templates/columns.ts`, 111 líneas)                                    | **Sí, tal cual**. Hoy los invoca el mini-formulario de `card-template-columns-panel.tsx:61-84`; en el rediseño los invoca el menú contextual de la columna (§4.c) — mismas funciones, otro disparador                                                |
| Cambiar contenido/color/formato de una celda (clic → inspector)                           | `Content`, `StyleOverride`, `ColorTokenSelect`, `ContentEditor` (`card-template-field-controls.tsx`)                                  | **Sí, tal cual**. `CellEditor` (`:443-497`) ya compone exactamente lo que un inspector por-celda necesita — sólo cambia el contenedor que lo monta (hoy un panel de formulario fijo; en el rediseño, el inspector cuando hay una celda seleccionada) |
| Doble clic para escribir el texto de una celda encima                                     | `Content.text` cuando `kind:'text'`                                                                                                   | **Sí**. El editor nuevo no inventa un campo — el `<textarea>`/`<input>` inline escribe al mismo `content.text` que hoy escribe el `<textarea>` de `ContentEditor` (`field-controls.tsx:313-378`)                                                     |
| «Ocultar el grupo si queda sin filas visibles», condiciones de fila                       | `Group.hideWhenEmpty`, `HideRule[]`                                                                                                   | **Sí, tal cual** (`HideRulesEditor`, `field-controls.tsx:380-439`)                                                                                                                                                                                   |
| Vista previa contra una cotización de referencia real                                     | `CardContext` resuelto por origen                                                                                                     | **Sí, tal cual** — `getPreviewQuote`/`previewContextOf` (`plantillas/page.tsx:44-54`), sin cambios                                                                                                                                                   |

**Consecuencia para el resto del plan**: no hay §3 de "migración de datos"
porque no hay migración de datos. Lo único que se agrega al lado del jsonb es
**lógica de dominio pura y nueva** (dos funciones de reordenar a índice
arbitrario, un tipo de "clave de nodo seleccionable" — §4.a) y **estado de UI
que nunca se persiste** (selección, historial de deshacer, qué pestaña del
inspector está abierta) — exactamente la separación que ya documenta
`use-editor-doc.ts:114-116`: "la selección no vive en el documento: no es
contenido, y deshacer no debería moverla".

---

## 3. Mapa archivo por archivo

### 3.a Zona del mockup → qué la cumple hoy

| Zona del mockup (línea)                                                                             | Hoy lo cumple                                                                                                                                                             | Veredicto                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Encabezado con pestañas de origen, Guardar/Publicar/Descartar (`:31-57`)                            | `card-templates-admin.tsx:264-311` (botonera) + `OriginTabs` (reusado de `formulas/origin-tabs.tsx`, `:209`)                                                              | **Se muda** a un encabezado de pantalla completa (§3.d), misma lógica                                                                                                                                        |
| Lienzo con regla de columnas + grilla de celdas (`:73-118`)                                         | No existe — hoy la tarjeta sólo se ve en `CardTemplatePreview` de solo lectura (`card-template-preview.tsx:39-43`)                                                        | **Nace** (`card-template-canvas/`, §3.c), reusando el renderer real                                                                                                                                          |
| Clic para seleccionar / doble clic para escribir / clic derecho para menú (`:90`)                   | No existe (formulario siempre expandido)                                                                                                                                  | **Nace** (§4.a-c)                                                                                                                                                                                            |
| Arrastrar «⠿» para reordenar (`:100-105`)                                                           | Botones ↑↓ en `card-template-groups-panel.tsx:187-224,266-295` y `card-template-fixed-rows-panel.tsx:46-54`                                                               | **Se reemplaza** por drag+teclado (§4.d), reusando/promoviendo `useFlowDragGroup` (§0.1). Los botones ↑↓ no se pierden como _capacidad_ — quedan cubiertos por el teclado del mismo hook (Home/End, flechas) |
| Inspector contextual, una sección a la vez (`:124-386`)                                             | Cinco paneles simultáneos siempre visibles (`card-template-editor.tsx:66-98`)                                                                                             | **Nace** (`card-template-inspector.tsx`, §4.a), absorbiendo el contenido de los cinco paneles retirados                                                                                                      |
| Sección «Resumen» del inspector sin selección: columnas, paleta, validación, versiones (`:258-311`) | `CardTemplateColumnsPanel` + `CardTemplatePalettePanel` + el resumen de validación de `card-template-editor.tsx:34-64` + `CardTemplateHistoryList` (panel aparte, `:354`) | **Se funden** en el estado "nada seleccionado" del mismo inspector — es la sección que el mockup llama «Resumen» y que documenta exactamente esta fusión (`ins.showOverview`, `:258`)                        |
| Ver filas ocultas / zoom (`:64-70`)                                                                 | No existe (el formulario no oculta nada, muestra todas las filas con o sin condición)                                                                                     | **Nace**, como un afinamiento del lienzo — no cambia ningún dato                                                                                                                                             |
| Modal de publicar con antes/después (`:—`, no está en el mockup)                                    | `card-template-publish-modal.tsx` (169 líneas), ya construido según §11 del diseño (guardarraíl 2)                                                                        | **Sin cambios** — el mockup no lo dibuja porque asume que ya existe; sigue siendo la única puerta de publicar                                                                                                |

### 3.b Archivo por archivo

| Archivo                                                                    | Líneas              | Qué le pasa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `card-templates-admin.tsx`                                                 | 381                 | **Se queda como dueño del estado** (patrón "padre dueño del estado + hijos de presentación"). Conserva tal cual: las 4 props de server actions (`:35-67`), el estado de origen/`busy`/`publishOpen` (`:71-73`), la resincronización por `signature` (`:81-91`, ver decisión 2 de §0 sobre cómo interactúa con el historial de deshacer nuevo), `run()`/`saveDraft()`/`loadIntoDraft()`/`discardDraft()`/`selectVersion()` (`:127-205`), la botonera (`:264-311`). **Cambia**: en vez de montar `<CardTemplateEditor>` (`:324`), monta `<CardTemplateCanvas>` + `<CardTemplateInspector>` (§3.c), y agrega un `useCardTemplateSelection` propio (nuevo hook, §4.a) para saber qué está seleccionado |
| `card-template-editor.tsx`                                                 | 101                 | **Se retira** (commit, §8). Era pura composición de los cinco paneles de abajo; deja de tener sentido cuando esos paneles se disuelven en el inspector                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `card-template-columns-panel.tsx`                                          | 226                 | **Se retira**. Su lógica (`updateWidth`, `addColumn`, `removeColumn`, `:43-84`) se reparte entre `useColumnResize` (drag del borde, §4.e) y el menú contextual de una columna (insertar/quitar, §4.c) — llamando a las mismas `addColumnToDefinition`/`removeColumnFromDefinition`                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `card-template-field-controls.tsx`                                         | 497                 | **Se queda, cambia quién lo consume**. Sus 11 exports (`normalizeHexColor`, `VariableSelect`, `FormatSelect`, `ColumnSelect`, `SpanEditor`, `ColorTokenSelect`, `StyleSelect`, `OverrideEditor`, `ContentEditor`, `HideRulesEditor`, `CellEditor`) pasan a ser piezas del inspector nuevo en vez de piezas de los cinco paneles retirados — es exactamente el archivo que el comentario de cabecera (`:19-24`) ya describe como "controles chicos, reusables, que no conocen `groups`/`header`/`totals`": ese desacople es lo que hace posible este rediseño sin reescribir la edición de una celda                                                                                                |
| `card-template-fixed-rows-panel.tsx`                                       | 191                 | **Se retira**. `moveRow` (`:46-54`) se reemplaza por el drag+teclado de filas fijas (encabezado/pie no reordenan hoy con drag porque son fijas por diseño — ver nota en §4.d); `addRow`/`removeRow`/`addCell` pasan al menú contextual                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `card-template-groups-panel.tsx`                                           | 380                 | **Se retira**. `GroupEditor` interno (`:94-380`) se parte: la edición de una celda de `aside` va al inspector (`CellEditor`, ya reusado), `moveGroup`/`moveItemRow` (`:187-224`, `:266-295`) se reemplazan por drag+teclado, `setBand` (`:141-153`) pasa a ser la sección «Banda del grupo» del inspector (el mockup la dibuja igual, `:232-256`)                                                                                                                                                                                                                                                                                                                                                  |
| `card-template-totals-panel.tsx`                                           | 91                  | **Se retira**. Reusa `FixedRowsPanel`→(nada, se retira también) para las filas y `CellEditor` para el `aside` — ambos ya cubiertos por el inspector                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `card-template-palette-panel.tsx`                                          | 242                 | **Se retira**. La edición de un color de paleta (`setColor`, `:47-52`) pasa a la sección «Paleta» del resumen del inspector (mockup `:278-288`, swatch + `<input type="color">`, mismo patrón que `ColorPicker` de `@/components/ui/color-picker.tsx`); la edición de un estilo (`updateStyle`, `:60-71`) pasa a la sección «Avanzado» del inspector cuando una celda con ese `styleId` está seleccionada (mockup `:346-369`)                                                                                                                                                                                                                                                                      |
| `card-template-preview.tsx`                                                | 46                  | **Se retira como panel de solo-lectura separado** — su función la absorbe el lienzo nuevo, que YA es interactivo sobre el renderer real. Su lógica de "sin cotización de referencia" (`:27-35`) se traslada tal cual al lienzo                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `card-template-history-list.tsx`                                           | 136                 | **Sin cambios de lógica**, se muda de posición: hoy vive al final de la pantalla (`admin.tsx:354`); en el rediseño lo monta la sección «Versiones» del resumen del inspector (mockup `:298-309`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `card-template-draft-notice.tsx` / `card-template-viewing-notice.tsx`      | 46 / 51             | **Sin cambios**. Banners derivados de `diffCardDefinition`, ortogonales al modelo de edición — se quedan arriba del lienzo, igual que hoy arriba del editor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `card-template-publish-modal.tsx`                                          | 169                 | **Sin cambios**. Ya renderiza antes/después con `CardTemplatePreview` real (`:120-137`) y ya detecta el conflicto optimista por substring (`:70-73`) — cumple el guardarraíl del diseño sin tocarlo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `index.ts`                                                                 | 1                   | **Sin cambios de contrato**: sigue exportando sólo `CardTemplatesAdmin`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lib/card-templates/{columns,groups,ids,diff,diagnostics,set-optional}.ts` | 111+191+28+63+39+20 | **Sin cambios**, salvo `groups.ts` que **suma** `moveGroupToIndex`/`moveItemRowToIndex` (§2). El resto de la mutación de dominio ya estaba desacoplada de la UI — la razón de fondo por la que este rediseño es viable sin reescribir reglas de negocio                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `card-template-validate.ts`, queries, actions, migración                   | —                   | **Sin cambios** (§1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

### 3.c Qué nace

```
src/hooks/
└── use-drag-reorder.ts             # ← promovido desde configuracion/components/flujos/use-flow-drag-group.ts (§0.1)
src/features/configuracion/components/flujos/
├── flow-list.tsx                   # pasa `getLabel={(i) => i.name}` al hook promovido — única línea que cambia
└── use-flow-drag-group.ts          # ← se borra, reemplazado por el import del hook promovido
src/features/cotizaciones/
├── lib/card-templates/
│   ├── groups.ts                   # + moveGroupToIndex, moveItemRowToIndex          + test
│   └── selection.ts                # NACE: NodeKey, resolveNode(definition, key), tipos de selección — puro, testeado (espejo tipado de node()/select() del mockup, contra QuoteCardDefinition real)
└── components/card-templates/
    ├── card-templates-admin.tsx    # dueño del estado; contrato de props intacto
    ├── card-template-history-list.tsx / -draft-notice.tsx / -viewing-notice.tsx / -publish-modal.tsx / -field-controls.tsx   # sin cambios de lógica
    └── card-template-canvas/       # NACE, presentación pura, barrel index.ts
        ├── index.ts
        ├── card-template-canvas.tsx      # el lienzo: gutters + grilla, reusa QuoteCard/grid.ts para resolver span→posición
        ├── card-template-node.tsx        # una celda/gutter: onClick/onDoubleClick/onContextMenu, tabIndex
        ├── card-template-ruler.tsx       # regla de columnas + resize handles
        ├── use-column-resize.ts          # hook sobre usePointerGesture (§4.e)
        ├── card-template-inspector.tsx   # panel contextual: switch por NodeKey.type, compone field-controls.tsx
        ├── card-template-context-menu.tsx  # menú «⋯»/clic derecho (patrón de ficha-header.tsx)
        ├── card-template-mobile-sheet.tsx  # Drawer side="bottom" handle con el inspector, < lg
        ├── card-template-editor-history.ts # useReducer {past,present,future}, mismo esqueleto que use-editor-doc.ts (duplicado a propósito, §0.1 no aplica acá: ver nota abajo)
        ├── card-template-keyboard.ts       # resolveKeydownAction puro y testeado, mismo idioma que share/editor/lib/keyboard.ts
        └── use-card-template-editor.ts     # compone selección + historial + teclado; único hook que monta card-templates-admin.tsx
```

**Por qué `card-template-editor-history.ts` y `card-template-keyboard.ts` se
duplican en vez de importar `share/editor/lib/keyboard.ts`/`use-editor-doc.ts`
directo, a diferencia de `useFlowDragGroup` (§0.1).** La diferencia es la
misma que ya traza `CLAUDE.md` para `MAX_FILE_BYTES`: `share/editor/` no
expone esas dos piezas a propósito — ni `share/README.md:377-399` (la
sección "Dependencias") ni el propio código las lista entre lo que
`cotizaciones` consume de `share` (que es únicamente el renderer y los tipos
de avalúo). Importarlas invertiría/ensancharía esa frontera para dos módulos
que son, además, **específicos del vocabulario de cada editor** (`ShortcutAction`
de `keyboard.ts:26-41` tiene `insert-rect`/`insert-ellipse`, que no existen
acá; `Action` de `use-editor-doc.ts:16-24` tiene `background`, que tampoco).
`useFlowDragGroup` es distinto: no tiene ni un import de `configuracion` y su
único acoplamiento (`.name`) se generaliza en una línea — es infraestructura
genuina, no una pieza del editor de imágenes con nombre disfrazado.

### 3.d La mudanza a `(editor)`

El mockup dibuja pantalla completa (`height:100vh`, sin sidebar ni topbar,
`:29`) — igual que el precedente que ya existe para esto:
`src/app/(editor)/layout.tsx:3-5` ("pantalla completa, sin sidebar ni
topbar — el lienzo se queda con todo el viewport"), hoy con
`/compartir/[quoteId]` adentro. `plantillas/page.tsx` se muda con `git mv` de
`(dashboard)` a `(editor)`; **la URL no cambia** (un route group no aparece en
la ruta). Verificado contra el mismo precedente que documentó `guias-plan.md
§3.d`:

- **Auth**: `(editor)/layout.tsx:15` hace `requireProfile()`; la página
  sigue con su propio `requireRole('admin','owner')` (`plantillas/
page.tsx:37`). Sin cambios.
- **Lo que se pierde a propósito**: sidebar, topbar, `ChatWidgetLauncher` —
  ninguno lo usa esta pantalla.
- `revalidateCardTemplates()` (`card-template-actions.ts:31-35`) es por
  path, no por grupo de rutas: sin cambios.
- `cotizacion/page.tsx` (el editor de fórmulas) **se queda en
  `(dashboard)`** — sólo se muda la sub-ruta de plantillas, que ya vive
  aparte (`plantillas/page.tsx:30-35`: "meter la plantilla ahí volvería
  ilegible" la pantalla de fórmulas). Los dos enlaces «Plantillas de la
  tarjeta» de `cotizacion/page.tsx:51-57,63-68` siguen apuntando a la misma
  URL, ahora resuelta por el grupo `(editor)`.

---

## 4. El modelo de interacción completo

### 4.a Selección: qué es seleccionable y qué muestra el inspector

Una **clave de nodo** (`NodeKey`, nace en `lib/card-templates/
selection.ts`) identifica cada elemento seleccionable, en el mismo
vocabulario del esquema real (no el `key.split(':')` a mano del mockup,
`:636-664` — acá tipado y verificado contra `QuoteCardDefinition`):

| Tipo de `NodeKey`                   | Qué señala                          | Qué muestra el inspector                                                                                                                                                                                 |
| ----------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `column`                            | Un `QuoteCardColumn`                | Etiqueta, ancho (número + control equivalente al drag), botón «Insertar columna» / «Eliminar columna»                                                                                                    |
| `cell` (header/footer/totals/aside) | Una `Cell` suelta                   | `ContentEditor` + `SpanEditor` + `StyleSelect`/`OverrideEditor` (todo de `field-controls.tsx`, reusado tal cual)                                                                                         |
| `item`                              | Una celda de `ItemRow.cells[colId]` | `ContentEditor` + `OverrideEditor` (sin `SpanEditor`/`StyleSelect` — una celda de ítem no tiene `style` propio, por diseño: `ItemCell` en `quote-card-definition.ts:209-212`, el rol lo fija la columna) |
| `row` (una fila de ítem)            | Un `ItemRow`                        | `HideRulesEditor`, botones mover/duplicar/eliminar                                                                                                                                                       |
| `group`                             | Un `Group`                          | «Banda del grupo» (paleta), `hideWhenEmpty`, celdas de `aside`, botón «+ Fila»                                                                                                                           |
| **Nada seleccionado**               | —                                   | El «Resumen»: validación (`validateCardDefinition`), lista de columnas, paleta completa, historial de versiones (`CardTemplateHistoryList`, reubicado tal cual)                                          |

**Un elemento que quedó fuera del lienzo** (columna insertada fuera de todo
`span`, §8.3 del diseño): el validador ya lo detecta como "columna
descubierta" (`checkRowCoverage`, `card-template-validate.ts:326-350`). El
lienzo nuevo pinta esa columna con el mismo aviso que el mockup ya dibuja
para filas ocultas (`OCULTA`, `:107`, adaptado a `SIN CUBRIR`) y el botón
«Guardar borrador» se queda deshabilitado mientras el error exista — mismo
gate que ya usa `card-templates-admin.tsx` (`errors.length>0`, `:—` en la
botonera `:264-311`).

**Una definición guardada con un tipo de elemento que el editor nuevo no
conoce**: no puede pasar por el camino normal — `Content['kind']` es una
unión cerrada de 4 valores (`quote-card-definition.ts:136-140`) y
`validate_quote_card_definition` la exige en SQL (`:309-345`). El único
camino real es alguien llamando a la RPC a mano, el "riesgo residual"
declarado del diseño (§9.2). El nodo se pinta con el mismo estilo neutro
defensivo que ya usa el renderer (`style.ts:22-31`, fallback `#ffffff`/
`#1a1a1a`) y el inspector, al seleccionarlo, sólo ofrece «Vaciar celda»
(`content: {kind:'blank'}`) — nunca intenta adivinar qué editor mostrar para
un `kind` que no reconoce.

### 4.b Edición inline (doble clic)

No hay precedente en el repo (`grep -rn "contentEditable\|onDoubleClick"
src` no da nada — el patrón más cercano, `pipeline-config/stages-tab.tsx:
39-45`, reemplaza la fila entera por un formulario aparte, no el texto en
sitio). Se construye así: un doble clic sobre una celda con
`content.kind==='text'` monta un `<input>`/`<textarea>` posicionado sobre la
celda (mismo truco que el mockup, `:92`, `inputBox` transparente salvo un
tinte `--color-copper-soft`), con foco y selección de todo el texto al
montar. `Enter` o `Escape` (o el blur) cierran la edición — `Escape`
**descarta** el cambio en curso (relee `content.text` antes de escribir),
`Enter`/blur lo confirma. El mismo par de teclas (Enter/F2) desde el nodo
seleccionado con foco (sin mouse) abre la misma edición — la decisión 3 de
§0. Para `content.kind==='value'`/`'logo'`/`'blank'` el doble clic no hace
nada (no hay texto que escribir encima): la selección simple ya abre el
inspector con el `ContentEditor` correspondiente.

**Texto largo que desborda su celda**: mientras se edita, el `<input>` no
tiene el `wrap` del estilo del rol — se deja crecer/scrollear
horizontalmente como cualquier input, para no perder lo que se está
tipeando. Al confirmar, el lienzo vuelve a pintar la celda con su `overflow:
hidden` real (igual que el renderer de verdad, que es lo que se está
editando) y, si el texto supera el umbral blando del validador (~200
caracteres sin `wrap`, `MAX_CELL_TEXT_SOFT`, `card-template-validate.ts:33`,
chequeo en `:97-101`), el inspector muestra el aviso amarillo de siempre —
no bloquea guardar, igual que hoy.

### 4.c Menú contextual («⋯» / clic derecho)

Patrón de `ficha-header.tsx:95-127`: disparador de 44×44 junto al inspector,
`useClickOutside(ref, close, {escape:true})`
(`use-click-outside.ts:52-60`), ítems `min-h-11`. Contenido según el tipo de
`NodeKey` seleccionado (mapea 1:1 a lo que hoy son botones sueltos en los
paneles retirados):

| Selección     | Ítems del menú                                                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `column`      | Insertar columna a la izquierda/derecha (pide de qué columna sale el ancho — mismo diálogo que hoy en miniatura, `columns-panel.tsx:61-75`) · Eliminar (pide a qué columna vuelve el ancho, `:77-84`) |
| `group`       | Mover arriba/abajo (redundante con el drag, para quien no puede arrastrar) · Duplicar · Eliminar                                                                                                      |
| `row` (ítem)  | Mover arriba/abajo · Duplicar · Eliminar                                                                                                                                                              |
| `cell`/`item` | Vaciar celda (`content:{kind:'blank'}`)                                                                                                                                                               |

El clic derecho sobre el mismo nodo abre el mismo menú (decisión 5 de §0) —
un solo handler, dos disparadores.

### 4.d Arrastrar para reordenar (grupos y filas de ítem)

Usa el hook promovido de §0.1/§3.c (`use-drag-reorder.ts`), instanciado dos
veces: una para `definition.groups` (agarradera en el gutter de grupo,
mockup `:100-102`) y una por grupo para sus `rows` (agarradera en el gutter
de fila, `:103-105`). El `onCommit` de cada instancia llama a
`moveGroupToIndex`/`moveItemRowToIndex` (§2) — nunca escribe el array a
mano. El anuncio de accesibilidad (`announceMove`) se adapta al vocabulario
de la tarjeta: `` `Fila «${label}» ahora en la posición ${i+1} de ${n}.` ``.

**El encabezado y el pie no se reordenan con drag** — son `FixedRow[]`
posicionalmente fijos por diseño del esquema (cabecera de fecha/asesor,
título, disclaimer, garantía): el mockup tampoco les dibuja una agarradera
«⠿» distinta de las de grupo/fila de ítem, y agregar reorden ahí sería
inventar una capacidad que el esquema no necesita.

### 4.e Arrastrar el borde de columna

`use-column-resize.ts`, construido sobre `usePointerGesture`
(`@/hooks/use-pointer-gesture.ts:35-70`), mismo idioma que
`useDragPosition` (`:103-134`) pero sobre un par de anchos en vez de una
posición x/y: `onStart` guarda `{colId, neighborId, widthA, widthB}`;
`onMove` calcula `delta = Math.round((clientX - startX) / scale)` (el mismo
`scale` que ya usa el lienzo para caber en pantalla, mockup `:1050`) y
clampea cada ancho a un mínimo de 40 px (igual que el mockup, `:1051`);
`onEnd` compromete una sola vez los dos anchos nuevos — un arrastre completo
es un solo paso de deshacer (mismo principio que documenta
`use-editor-doc.ts:110-112`). El cursor del borde es `col-resize` (no hay
precedente en el repo — primer uso). Oculto por debajo de `lg` (decisión 4
de §0); el control numérico del inspector (`<input type="range" min="40"
max="480">`, igual al mockup `:318`) sigue disponible en todos los tamaños.

### 4.f Deshacer/rehacer

`card-template-editor-history.ts` — mismo esqueleto que
`use-editor-doc.ts:54-91`: `useReducer` con `{past, present, future}`,
`HISTORY_LIMIT = 50`, no gasta un paso si la acción no cambió nada
(comparación referencial). La selección (`NodeKey | null`) vive **fuera**
del reducer, en `useCardTemplateSelection` — mismo principio que
`use-editor-doc.ts:114-116`. Se remonta con `key={signature}` (la misma
`signature` de `card-templates-admin.tsx:85`) para que cambiar de origen,
cargar una versión en el borrador o que el guardado resincronice
`baseDefinition` reinicien la pila (decisión 2 de §0) sin lógica de reset a
mano — es gratis con cómo React trata un `key` distinto.

`card-templates-admin.tsx` pierde el botón «Descartar cambios» tal como está
hoy (`setDefinition(baseDefinition)`, `:267`) — pasa a ser, simplemente,
deshacer repetidamente hasta `canUndo === false`, o un atajo «Volver al
guardado» que hace lo mismo en un solo paso (llamando `replace` con
`baseDefinition`, que sigue empujando un paso de historial, así que un
«rehacer» después de eso vuelve a lo que había).

### 4.g Teclado

`card-template-keyboard.ts` — función pura `resolveKeydownAction`, mismo
patrón que `share/editor/lib/keyboard.ts:59-121` (probada con objetos
planos, sin DOM, porque el repo corre sus tests en `environment: 'node'`) y
el mismo guardia `isEditableTarget` (`:14-24`) para no robarle teclas a un
`<input>`/`<textarea>` con foco:

| Tecla                                                          | Acción                                                                                               |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Tab / Shift+Tab                                                | Mueve el foco entre nodos seleccionables, en orden de lectura (decisión 3 de §0 — sin navegación 2D) |
| Enter / Espacio (sobre un nodo con foco, no seleccionado)      | Selecciona (abre el inspector)                                                                       |
| Enter / F2 (sobre un nodo ya seleccionado, de texto)           | Abre la edición inline — mismo efecto que doble clic                                                 |
| Escape                                                         | Cierra la edición inline sin guardar, o deselecciona si no había edición en curso                    |
| Flecha arriba/abajo, Home/End (con foco en una agarradera «⠿») | Reordena — de `use-drag-reorder.ts` (§4.d), sin cambios                                              |
| Supr / Backspace (con un `row`/`group`/`cell` seleccionado)    | Igual que «Eliminar» del menú contextual                                                             |
| Ctrl/Cmd+Z / +Shift+Z                                          | Deshacer/rehacer                                                                                     |
| Ctrl/Cmd+D                                                     | Duplica el nodo seleccionado (grupo o fila)                                                          |

### 4.h Selección al deshacer, al cambiar de versión y al recargar

- **Deshacer/rehacer**: la selección no es parte del historial (§4.f); si el
  `NodeKey` seleccionado deja de existir en el `present` nuevo (por ejemplo,
  se deshace la creación de la fila que estaba seleccionada), la selección
  cae a `null` — nunca apunta a un nodo inexistente.
- **Cambiar de versión** (`selectVersion`, `card-templates-admin.tsx:
127-129`) o de origen (`OriginTabs`): la selección se limpia siempre — es
  un documento distinto, no tiene sentido intentar preservar "la misma
  celda".
- **Recargar la página**: la selección y el historial de deshacer son
  estado de React, no se persisten (igual que `share/editor`, que tampoco
  guarda su historial entre recargas) — recargar equivale a abrir el editor
  de nuevo contra `baseDefinition`.

### 4.i Guardado

**Sin cambios respecto de hoy**: el mockup no propone autoguardado — dibuja
exactamente los mismos tres controles que ya existen
(`card-templates-admin.tsx:264-311`): «Guardar borrador» (`saveDraft`),
«Publicar» (abre `CardTemplatePublishModal`) y «Descartar borrador»
(`discardDraft`, RPC). El chip `{{dirtyChipText}}` del mockup (`:40`) es
sólo una lectura de si `changed` (`:93-96`, diff estructural contra
`baseDefinition`) es verdadero — nada nuevo que guardar, nada que cambie el
contrato de las 4 server actions.

**Una plantilla en borrador con cotizaciones emitidas contra una versión
anterior**: no es un caso nuevo — ya lo resuelven `CardTemplateDraftNotice`
(banner "lo que se exporta hoy es la vN publicada, este borrador difiere en
X campos", `:38-43`) y el hecho de que el congelado por cotización (§1) hace
que ninguna cotización ya emitida lea nunca el borrador. El rediseño no
toca esa garantía.

---

## 5. Traducción de color

**21 hexes únicos, 224 usos, más 22 literales `rgba`, 27 usos** en el
mockup — bastante menos que los 42/1620 de los cuatro mockups originales de
`TOKENS.md`, porque esta pantalla comparte el mismo lenguaje visual oscuro
que ya construyó el frente de Guías el 2026-09-18. Medido con el mismo
método (distancia RGB euclidiana contra los valores **oscuros** de
`globals.css:258-285`, porque toda la pantalla es oscura — no hay una zona
clara como la pestaña «Sitio» de Guías).

### 5.a Hexes — 17 de 21 ya tienen fila en `TOKENS.md`

| Hex              | Usos | Rol en el mockup                                                                                  | Token                         | Nota                                                                                                                                                                                                                                                               |
| ---------------- | ---- | ------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `#313847`        | 37   | Bordes y filetes                                                                                  | `--color-line`                | Exacto · ya (general + Guías)                                                                                                                                                                                                                                      |
| `#9099ab`        | 37   | Texto secundario, kickers, placeholders                                                           | `--color-ink-faint`           | Exacto · ya                                                                                                                                                                                                                                                        |
| `#1b202b`        | 26   | Encabezado, tabs, fondo de campos                                                                 | `--color-paper-soft`          | Exacto · ya                                                                                                                                                                                                                                                        |
| `#465fff`        | 25   | Publicar, foco, activo, borde de gutter seleccionado                                              | `--color-copper`              | Exacto · ya                                                                                                                                                                                                                                                        |
| `#c8cfdb`        | 22   | Texto de botones secundarios, valores                                                             | `--color-ink-soft`            | Exacto · ya                                                                                                                                                                                                                                                        |
| `#f5f7fa`        | 17   | Texto principal                                                                                   | `--color-ink`                 | Exacto · ya                                                                                                                                                                                                                                                        |
| `#3e4658`        | 10   | Bordes fuertes, agarradera «⠿», línea de «auto»                                                   | `--color-line-strong`         | Exacto · ya                                                                                                                                                                                                                                                        |
| `#232936`        | 10   | ←, chips, fondo de fila de gutter                                                                 | `--color-surface`             | Exacto · ya                                                                                                                                                                                                                                                        |
| `#9cb9ff`        | 8    | Kicker, tokens `{{…}}`, activo                                                                    | `--color-copper-ink` (oscuro) | Exacto · ya                                                                                                                                                                                                                                                        |
| `#151922`        | 6    | Fondo general                                                                                     | `--color-paper`               | Exacto · ya                                                                                                                                                                                                                                                        |
| `#ffb95e`        | 6    | Punto de origen sucio, contador cerca del límite, «OCULTA»                                        | `--color-amber-ink` (oscuro)  | Exacto · ya                                                                                                                                                                                                                                                        |
| `#32d583`        | 5    | Chip «v1 publicada», punto de estado                                                              | `--color-pine-ink` (oscuro)   | Exacto · ya                                                                                                                                                                                                                                                        |
| `#fda29b`        | 4    | Botones destructivos («✕» de condición, «Eliminar»)                                               | `--color-rust-ink` (oscuro)   | Exacto · ya (fila de Guías)                                                                                                                                                                                                                                        |
| `#2b3240`        | 3    | Fondo del botón «Guardar borrador» (secundario)                                                   | `--color-surface-2`           | Exacto · ya                                                                                                                                                                                                                                                        |
| `#ffffff`/`#fff` | 2    | Texto sobre `--color-copper` (Publicar, tabs/segmentados activos)                                 | `--color-white`               | Exacto · ya, «sobre copper»                                                                                                                                                                                                                                        |
| `#c2d6ff`        | 1    | `a:hover` genérico del harness del mockup                                                         | —                             | **N/A** — sólo toca el ←, que ya resuelve su hover con `--color-surface-2` (mismo hallazgo que Guías)                                                                                                                                                              |
| `#3641f5`        | 1    | Hover de «Publicar»                                                                               | `--color-copper-dark`         | Exacto · ya (lo pone `.btn-primary`/hover de botones copper)                                                                                                                                                                                                       |
| `#333c4d`        | 1    | Hover de «Guardar borrador»                                                                       | `--color-surface-3`           | **Exacto, fila nueva** (`globals.css:263`, `--color-surface-3` oscuro = `#333c4d`; no tenía fila en `TOKENS.md` porque ningún mockup anterior lo usaba con este rol)                                                                                               |
| `#10141f`        | 1    | Fondo de la columna del lienzo (`section`, `:61`)                                                 | `--color-paper-dim`           | **Exacto, fila nueva** — `globals.css:260`, `--color-paper-dim` oscuro = `#10141f` dígito por dígito (la fila de Guías para este token usaba `#0d1017`, dist. 9.4: acá el mockup escribió el hex exacto — se agrega como fila propia, no se reemplaza la de Guías) |
| `#cccccc`        | 1    | Color de relleno cuando un token de paleta no existe (`hex()`, `:480`, lógica de demo del mockup) | —                             | **N/A** — no es un color de UI del editor: es el fallback de la SIMULACIÓN del mockup para un token ausente. La implementación real ya tiene su propio fallback defensivo (`style.ts:22-31`, resuelve a `#ffffff`/`#1a1a1a`) — no se replica el gris del mockup    |
| `#ffffff00`      | 1    | Fondo transparente de la grilla (`gridBox`, `:851`)                                               | `transparent`                 | **N/A** — es el keyword `transparent`, no una decisión de color                                                                                                                                                                                                    |

### 5.b `rgba` — todos resuelven a tokens/clases existentes o a N/A

| `rgba`                                                       | Línea(s)                    | Rol                                                            | Resuelto                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------ | --------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rgba(50,213,131,0.35)` + `rgba(2,122,72,0.15)`              | `:41` (chip «v1 publicada») | Borde + fondo de un chip de estado positivo                    | `badge badge-pine` (`globals.css:714-716`: `border-(--color-pine-ink)/40 bg-(--color-pine-soft)`) — `--color-pine-soft` oscuro **es** `rgba(2,122,72,0.15)` exacto (`globals.css:270`); el 35% del mockup vs. el 40% real de la clase es la misma aproximación que ya aceptó `guias-plan.md §5.d`                     |
| `rgba(70,95,255,0.12)`/`0.14`/`0.16`/`0.22`                  | `:544,600,751,872,555`      | Tinte de edición inline, chip activo, gutter seleccionado      | `--color-copper-soft` — oscuro es `rgba(70,95,255,0.2)` (`globals.css:269`); las cuatro variantes del mockup son la misma intención con alfa distinto, ya resuelta como fila de Guías (`rgba(70,95,255,.16)` → copper-soft)                                                                                           |
| `rgba(70,95,255,0.45)`                                       | `:83`                       | Hover del borde de columna (resize)                            | `--color-copper` al 45 % — idioma `bg-(--color-copper)/45`, igual que `TOKENS-claro.md` usa `/N` para `bg-(--color-copper)/5`                                                                                                                                                                                         |
| `rgba(21,25,34,0.82)`                                        | `:107`                      | Fondo del tag «OCULTA»                                         | **Exacto**: `rgb(21,25,34)` = `#151922` = `--color-paper` dígito por dígito → `bg-(--color-paper)/82`                                                                                                                                                                                                                 |
| `rgba(10,13,20,0.55)`                                        | `:121`                      | Fondo detrás de la hoja móvil                                  | N/A — es el mismo fondo que ya pone `Drawer` (`bg-black/50`, mismo hallazgo que Guías)                                                                                                                                                                                                                                |
| `rgba(70,95,255,0.18)`                                       | `:150`                      | Foco de un `<textarea>`                                        | N/A — reusar `var(--shadow-focus-ring)` (`globals.css:154`, ya aplicado por la clase `.textarea:focus`, `:441-447`) en vez de un box-shadow a mano                                                                                                                                                                    |
| `rgba(240,68,56,0.14)`/`0.4`                                 | `:219,380`                  | Hover/borde de botones destructivos                            | `--color-rust-soft` oscuro es `rgba(240,68,68,0.15)` (`globals.css:271`, aproximado al 0.14 del mockup); el borde al 40% es `--color-rust` en un borde decorativo — permitido por `CLAUDE.md` (hue base en bordes)                                                                                                    |
| `rgba(255,255,255,0.14)`                                     | `:819`                      | Borde de un swatch de color sin seleccionar                    | `--color-white` al 14 % — nueva combinación, sin fila previa                                                                                                                                                                                                                                                          |
| `rgba(255,185,94,0.4)`/`0.35` + `rgba(247,144,9,0.12)`/`0.1` | `:867,926`                  | Chip de «N cambios sin guardar» y borde/fondo de la validación | **N/A, se reemplaza**: no hay `--color-amber-soft` en el tema y `CLAUDE.md` no autoriza inventar una variante de badge nueva para un caso único — se sigue el patrón que ya resolvió exactamente esto en Guías (`guias-plan.md §4.e`): texto en `--color-amber-ink` + punto `--color-amber`, **sin** píldora de fondo |
| `rgba(50,213,131,0.3)`/`rgba(2,122,72,0.12)`                 | `:926`                      | Borde/fondo de "sin errores"                                   | Mismo caso que la primera fila de esta tabla — `badge badge-pine`/`--color-pine-soft`, alfa aproximado                                                                                                                                                                                                                |
| `rgba(0,0,0,0.45)`/`0.5`                                     | `:876,936`                  | Sombras (menú, hoja)                                           | N/A, no son color — `shadow-lg`/`shadow-2xl` (precedente `ficha-header.tsx:104`, `Drawer`)                                                                                                                                                                                                                            |

### 5.c Resumen

- **Tokens nuevos en `globals.css`: cero.**
- **Filas nuevas en `TOKENS.md`** (sección «Plantillas de tarjeta», después
  de la de «Guías»): `#333c4d` (exacto, `--color-surface-3`), `#10141f`
  (exacto, `--color-paper-dim`, complementa la fila de Guías con `#0d1017`),
  `rgba(70,95,255,0.45)` (`--color-copper`/45), `rgba(21,25,34,0.82)`
  (`--color-paper`/82), `rgba(255,255,255,0.14)` (`--color-white`/14).
- **`#cccccc` y `#ffffff00` quedan fuera de la tabla**, documentados como
  N/A por ser lógica de demo del mockup, no color de UI (mismo criterio que
  `TOKENS.md` usa para los colores de estado dinámico de `vehicle_states`).
- **El chip de "cambios sin guardar" del mockup no se construye tal cual**:
  se reemplaza por el patrón texto+punto que ya validó Guías, para no
  inventar `--color-amber-soft`.

---

## 6. Casos no felices, uno por uno

| #   | Caso                                                                                                                                                                   | En el rediseño                                                                                                                                                                                                                                                                                                                                              | Cómo se verifica                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Plantilla sin elementos** (hipotético: todos los grupos vacíos y sin filas fijas — hoy inalcanzable desde el editor, que siempre parte de una semilla con contenido) | El lienzo pinta sólo los tres gutters de bloque (encabezado/totales/pie) sin filas — igual que el mockup con `showHidden=false` y todo oculto. El «Resumen» del inspector (sin selección) sigue disponible para agregar el primer grupo. No hay pantalla en blanco sin salida                                                                               | Vaciar `groups`/`header`/`footer` a mano en un fixture de test; el lienzo sigue montado y `validateCardDefinition` no explota                                             |
| 2   | **Un elemento que quedó fuera del lienzo** (columna insertada fuera de todo `span`, §8.3 del diseño)                                                                   | §4.a: aviso "SIN CUBRIR" sobre la columna, «Guardar borrador» deshabilitado hasta corregir                                                                                                                                                                                                                                                                  | Insertar una columna entre dos que ningún `span` cubre; el botón de guardar queda gris con el motivo                                                                      |
| 3   | **Una definición guardada con un tipo de elemento que el editor nuevo no conoce**                                                                                      | §4.a: sólo alcanzable llamando la RPC a mano (riesgo residual ya declarado en el diseño, §9.2); el nodo se pinta con estilo neutro y el inspector sólo ofrece «Vaciar celda»                                                                                                                                                                                | No reproducible desde la UI — se deja como comentario en el código que apunta a esta fila                                                                                 |
| 4   | **Dos pestañas editando la misma plantilla**                                                                                                                           | **Sin arreglo, documentado** (decisión 6 de §0): la segunda que guarda pisa a la primera en silencio, igual que hoy con el editor de formulario — el rediseño no lo introduce ni lo empeora                                                                                                                                                                 | Abrir el mismo borrador en dos pestañas, editar campos distintos en cada una, guardar la primera y luego la segunda: gana la segunda, sin aviso — mismo resultado que hoy |
| 5   | **Texto largo que desborda su celda**                                                                                                                                  | §4.b: durante la edición el input no trunca; al confirmar, el lienzo respeta `overflow:hidden`/`wrap` real; el validador avisa (no bloquea) sobre 200 caracteres sin `wrap`                                                                                                                                                                                 | Escribir 250 caracteres en una celda `itemDescription` sin `wrap`; el inspector muestra el aviso amarillo, guardar sigue funcionando                                      |
| 6   | **Una versión publicada con cotizaciones vivas que alguien intenta "modificar"**                                                                                       | No existe ese camino: sólo el único borrador por origen es editable (`viewMode !== 'draft'` = modo lectura, §1). Seleccionar un nodo en modo lectura abre el inspector para **inspeccionar** (mismo `NodeKey`), pero doble clic/drag/menú contextual no hacen nada — el banner `CardTemplateViewingNotice` explica por qué y ofrece «Cargar en el borrador» | Abrir una versión archivada desde `CardTemplateHistoryList`; doble clic sobre una celda no abre edición; el banner de sólo-lectura está visible                           |
| 7   | **Teléfono a 390 px**                                                                                                                                                  | §7                                                                                                                                                                                                                                                                                                                                                          | §7                                                                                                                                                                        |

---

## 7. Teléfono a 390 px

**Responsive por CSS/JS de layout, no reinventando el mecanismo**: por
encima de `lg` (1024, corte de `FilterShell`), lienzo + inspector conviven
en columnas; por debajo, el inspector baja a
`card-template-mobile-sheet.tsx` con `<Drawer side="bottom" handle>`
(`drawer.tsx`: agarradera decorativa `:219-223`, `max-h-[85dvh]` `:187-190`,
foco+bloqueo de scroll `:134-148`, Escape `:150-168`) — mismo patrón que
`guias-plan.md §7` ya adoptó para su panel de ajustes.

- **Lo que se conserva igual**: seleccionar con tap, doble tap para editar
  texto (el equivalente táctil de doble clic — los navegadores móviles ya
  disparan `dblclick` en un doble tap), el menú «⋯» (el clic derecho no
  existe en touch, pero ya era un atajo adicional, no la única puerta —
  decisión 5 de §0), reordenar con la agarradera «⠿» (el mismo
  `usePointerGesture` responde a touch sin rama especial).
- **Lo que se recorta**: arrastrar el borde de una columna se **oculta**
  por debajo de `lg` (decisión 4 de §0) — el único camino para cambiar un
  ancho en teléfono es el control numérico/`range` del inspector, dentro de
  la hoja inferior.
- **Áreas táctiles**: 44×44 en agarraderas, disparador del «⋯» y botones del
  inspector — mismo criterio que `guias-plan.md §7` y `ficha-header.tsx:
91,99`.
- **El lienzo se ve escalado** (`Math.min(1, Math.max(0.42, (avail-20)/
(d.width+54)))`, misma fórmula que el mockup `:812-814`) — a esa escala,
  seleccionar una celda chica con el dedo puede fallar; por eso el «⋯»
  (accesible sin precisión de tap, aparece tras seleccionar el elemento más
  cercano) y el inspector completo en la hoja son el camino principal en
  teléfono, no la precisión sobre el lienzo miniatura.

---

## 8. Orden de commits

Cada commit deja la pantalla usable. Verificador de base en todos:
`pnpm typecheck && pnpm run lint && pnpm test && pnpm build` en 0
errores/0 warnings, más `git diff --exit-code` sobre los archivos
congelados de §1.

| #   | Commit                                                                                                                                                                                                                                                                                                                                                                                                                                         | Verificación                                                                                                                                                                          | Qué queda usable de punta a punta                                                                                                                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0   | `docs(rediseno): plan de implementación de las plantillas de tarjeta` — este archivo                                                                                                                                                                                                                                                                                                                                                           | `pnpm exec prettier --check docs/rediseno/plantillas-tarjeta-plan.md`                                                                                                                 | Nada de UI cambia                                                                                                                                                                                            |
| 1   | `docs(rediseno): mockup y tokens de las plantillas de tarjeta` — commitea `Plantillastarjeta.dc.html`, `card-defs.js`, `img/logo-text.png`; suma a `TOKENS.md` la sección «Plantillas de tarjeta» de §5                                                                                                                                                                                                                                        | El script de extracción de §5 re-corrido sobre el mockup: los 21 hex + 22 `rgba` aparecen en una fila o marcados N/A, cero faltantes                                                  | Nada de UI cambia; queda la tabla que citan los commits siguientes                                                                                                                                           |
| 2   | `refactor(hooks): promueve useFlowDragGroup a src/hooks/use-drag-reorder` — según decisión 1 de §0; `flow-list.tsx` pasa `getLabel`                                                                                                                                                                                                                                                                                                            | `pnpm test src/features/configuracion/components/flujos` sigue verde sin un solo cambio de comportamiento; `git diff` muestra sólo el `git mv` + una línea de `getLabel`              | El editor de flujos, intacto                                                                                                                                                                                 |
| 3   | `feat(cotizaciones): lógica de dominio para manipulación directa` — `moveGroupToIndex`/`moveItemRowToIndex` en `lib/card-templates/groups.ts` (+ test); nace `lib/card-templates/selection.ts` (+ test)                                                                                                                                                                                                                                        | `pnpm test src/features/cotizaciones/lib/card-templates`                                                                                                                              | Invisible — el editor de formulario sigue funcionando igual                                                                                                                                                  |
| 4   | `feat(cotizaciones): lienzo de manipulación directa de la tarjeta (sólo lectura)` — nace `card-template-canvas/` montando `card-template-canvas.tsx` + `card-template-node.tsx` **al lado** de `CardTemplateEditor`, sin selección ni edición todavía — sólo pinta la tarjeta real con el gutter/regla del mockup                                                                                                                              | `pnpm dev`: el lienzo nuevo se ve idéntico a `CardTemplatePreview` de hoy, sin interacción                                                                                            | El editor de formulario sigue siendo el único que edita; el lienzo nuevo es un espejo visual                                                                                                                 |
| 5   | `feat(cotizaciones): selección e inspector contextual` — `card-template-inspector.tsx`, `use-card-template-editor.ts` (selección), clic monta el inspector con el contenido de §4.a; **el editor de formulario sigue siendo el que escribe** — el inspector nuevo todavía no tiene `onChange` conectado (modo "ver qué se seleccionó")                                                                                                         | Clic en cualquier celda del lienzo abre el inspector correcto para su tipo, de solo lectura                                                                                           | Los dos conviven: formulario para editar, lienzo+inspector para ubicar. Es el punto medio explícitamente permitido, con un cartel "en construcción" visible — nunca los dos editando el mismo campo a la vez |
| 6   | `feat(cotizaciones): edición desde el inspector y doble clic` — el inspector pasa a llamar `onChange`; nace la edición inline (§4.b); **se retiran** `card-template-editor.tsx`, `card-template-columns-panel.tsx`, `card-template-fixed-rows-panel.tsx`, `card-template-groups-panel.tsx`, `card-template-totals-panel.tsx`, `card-template-palette-panel.tsx`, `card-template-preview.tsx` — el lienzo+inspector pasan a ser el único editor | Editar cada tipo de nodo (columna, celda, fila, grupo) desde el inspector reproduce exactamente lo que el formulario viejo permitía — probado campo por campo contra la lista de §3.b | **La pantalla completa del mockup en escritorio, editando de verdad**. Punto de no retorno: no puede quedar mitad formulario mitad lienzo después de este commit                                             |
| 7   | `feat(cotizaciones): arrastrar para reordenar y redimensionar columnas` — `use-drag-reorder` conectado a grupos/filas, `use-column-resize.ts` con el borde de columna                                                                                                                                                                                                                                                                          | Arrastrar un grupo a otra posición, una fila dentro de su grupo, y el borde de una columna — los tres con `onCommit` como un solo paso de historial                                   | El lienzo del mockup, completo, en escritorio                                                                                                                                                                |
| 8   | `feat(cotizaciones): deshacer/rehacer y atajos de teclado` — `card-template-editor-history.ts`, `card-template-keyboard.ts`                                                                                                                                                                                                                                                                                                                    | Ctrl+Z/Ctrl+Shift+Z tras cada tipo de edición; Tab recorre los nodos; Enter/F2 edita; flechas reordenan con foco en una agarradera; guardar reinicia la pila (decisión 2 de §0)       | Editable sin mouse de principio a fin                                                                                                                                                                        |
| 9   | `feat(cotizaciones): menú contextual («⋯»/clic derecho)` — `card-template-context-menu.tsx`                                                                                                                                                                                                                                                                                                                                                    | Cada ítem de §4.c, en mouse y con Enter sobre el disparador                                                                                                                           | El modelo de interacción completo, en escritorio                                                                                                                                                             |
| 10  | `feat(cotizaciones): las plantillas de tarjeta a pantalla completa` — `git mv` a `(editor)` (§3.d)                                                                                                                                                                                                                                                                                                                                             | `pnpm build` lista la ruta una vez; auth intacta                                                                                                                                      | La pantalla completa del mockup, sin chrome del dashboard                                                                                                                                                    |
| 11  | `feat(cotizaciones): las plantillas de tarjeta en teléfono` — hoja inferior, ocultar el drag de columna, 44 px (§7)                                                                                                                                                                                                                                                                                                                            | El snippet de áreas táctiles a 390×844; la hoja abre/cierra con handle/Escape/backdrop                                                                                                | El editor completo en teléfono                                                                                                                                                                               |
| 12  | `feat(cotizaciones): estados no felices de las plantillas de tarjeta` — filas de §6 que no cayeron antes (1, 2, 3, 6)                                                                                                                                                                                                                                                                                                                          | Reproducir cada fila de §6 en su orden                                                                                                                                                | Ninguna ruta del editor cae en un vacío feo ni en una trampa                                                                                                                                                 |
| 13  | `docs(cotizaciones): plantillas de tarjeta — README, DECISIONES` — actualiza `cotizaciones/README.md` (la sección de `card-templates/` cambia de "8 paneles" a "lienzo + inspector"), entrada nueva en `DECISIONES.md` que cierra la de `2026-09-17` citando este plan                                                                                                                                                                         | `pnpm format`                                                                                                                                                                         | La documentación describe lo construido                                                                                                                                                                      |

### Criterio de terminado de cada commit

Además del verificador de base: (a) `git diff --exit-code` vacío sobre cada
archivo listado en §1 salvo el propio commit que lo toca a propósito (ninguno
lo hace en este plan); (b) ningún commit deja la pantalla en un estado
"mitad formulario, mitad lienzo" salvo el 5, que lo declara explícitamente
como transición de un solo commit (formulario sigue escribiendo, lienzo sólo
ubica) — el commit 6 cierra esa ventana en el mismo PR/rama, nunca se
mergea el 5 solo a `main` sin el 6 detrás.

---

## 9. Fuera de alcance, anotado

- **El candado optimista sobre el contenido del borrador** (decisión 6 de
  §0, caso 4 de §6): documentado, no arreglado. Tocaría
  `quote_card_template_save_draft`, que este frente congela.
- **Navegación 2D de teclado sobre la grilla** (decisión 3 de §0): se
  resuelve con Tab en orden de lectura; si más adelante hace falta saltar
  directo entre columnas de la misma fila, es una mejora incremental sobre
  `card-template-keyboard.ts`, no un bloqueante de este frente.
- **Aviso en vivo de "otro admin tiene este borrador abierto"**: no hay
  infraestructura de realtime en `cotizaciones` para plantillas (a
  diferencia de `chat`/`notificaciones`, que sí usan canales de Supabase);
  construirla es un frente propio, no parte de este rediseño de interacción.
- **Cambiar `definition.width` de 960**: sigue siendo, como dice el diseño
  (§8.3, fin), una decisión de producto que afecta el encuadre del editor
  Konva de `share` — no la habilita este frente.

# Plan de implementación — Configuración › Cotización › Plantillas de la tarjeta: edición directa sobre la tarjeta

Reconocimiento contra el repo del mockup `docs/rediseno/Plantillastarjeta.dc.html`
(1127 líneas: markup `:29-399`, script `:403-1123`) y de sus datos de muestra,
`docs/rediseno/card-defs.js` (406 líneas). **No se escribió nada en `src/`**:
esto es el plan, con ruta y línea. Mismo método que `guias-plan.md`.

El mockup es un dibujo del destino, no una instrucción de implementación. La
diferencia más grande con lo que se va a construir es ésta: **el mockup dibuja
su propia tarjeta** con una grilla CSS de `<div>` (`cellBox` `:483-498`,
`build()` `:501-634`, `grid-template-columns` `:850-851`), con su propio
`line-height` por defecto (`:492`) y su propio manejo de `wrap` (`:496`). La
implementación **no**: el lienzo monta el `QuoteCard` real, el mismo que
rasteriza el PNG que recibe el cliente (§4.a). Donde el lienzo y el mockup se
vean distintos, el lienzo va a estar mostrando la verdad.

**Qué se rediseña**: la página
`src/app/(dashboard)/configuracion/cotizacion/plantillas/page.tsx` (80 líneas)
y `src/features/cotizaciones/components/card-templates/` (14 archivos, 2558
líneas). Hoy la pantalla apila ocho paneles de formulario
(`card-template-editor.tsx:33-99`, detalle en §3.a) debajo de una vista previa
de solo lectura (`card-templates-admin.tsx:314-322`). El rediseño cambia
**cómo se edita**: se selecciona sobre la tarjeta y un inspector muestra sólo lo
de ese elemento. **No** cambia qué se puede editar (§11), ni el esquema, ni el
render.

**Bordes**: `components/card-templates/` lo importa sólo esa página, por el
barrel (`card-templates/index.ts:1`). El resto del sistema consume la
definición por otro camino (§2), que este frente no toca.

> **Antes de empezar: el estado de `docs/rediseno/`.** (1) El mockup no se
> llama `PlantillasTarjeta.dc.html` sino `Plantillastarjeta.dc.html` (t
> minúscula) y está **sin trackear**, igual que `card-defs.js` (que el mockup
> carga en `:26`), `img/logo-text.png` (que carga en `:95`; no es el mismo
> archivo que `assets/logo-text.png`: sha256 distinto), `uploads/` (13
> capturas de pantalla de la app de hoy) y `.thumbnail` (una miniatura WebP).
> (2) `support.js` figura modificado: el diff es el runtime regenerado sin
> formatear contra la versión que prettier dejó en `HEAD`. Estaban así al
> abrir la sesión y no toqué ninguno (decisión 10). Este plan cita las líneas
> del mockup con el nombre que tiene hoy; renombrarlo no cambia ninguna.

---

## 0. Lo que no puedo decidir solo

Cada punto trae mi recomendación. Los que están marcados como hallazgo no son
de este frente, pero cambian lo que significa «no cambia».

1. **Cómo sabe el lienzo qué celda es qué.** El `QuoteCard` emite
   `<td>` sin ninguna marca (`quote-card.tsx:107-109`, `:182-190`): no hay forma
   de saber, desde el DOM, qué nodo de la definición pintó cada celda.
   (a) **Capa encima + modelo de layout**: una función pura
   `layoutOf(definition, context)` recorre la definición en el mismo orden que
   el renderer (`quote-card.tsx:300-318`), reusando **sus** helpers
   (`shouldHideRow`, `hide-rules.ts:17-25`; `resolveColSpan`, `grid.ts:12-26`),
   y devuelve fila por fila qué nodo va en cada `<td>`. La capa lee los
   rectángulos de `table.rows[r].cells[c]` y los aparea con esa lista. El
   renderer no se toca. El riesgo es que el orden de recorrido quede duplicado;
   lo ata un test contra los 61 fixtures del golden (§14, commit 3) y un control
   en tiempo de ejecución (si los conteos no coinciden, la capa se apaga y lo
   dice). (b) **Prop opcional en `QuoteCard`** (`annotate?: (dirección) =>
atributos`) que agrega `data-*` a cada `<td>` sólo cuando la pasa el editor;
   el golden no cambia porque el export no la pasa, pero es tocar el componente
   que dibuja cada PNG que se manda. **Recomendación: (a).** Con (a),
   `git diff --exit-code` sobre `components/quote-card-template/` queda vacío
   durante todo el frente, que es la demostración más fuerte posible de que el
   editor y el export dibujan igual. `layoutOf` hace falta de todas formas para
   la navegación con flechas (§6).

2. **«Ver filas ocultas».** El mockup redibuja la tarjeta con las filas ocultas
   al 42 % de opacidad y una etiqueta «OCULTA» (`:575`, `:592`, `:106-108`).
   Eso exige que el renderer emita filas que el export no emite, o sea otra
   tarjeta. (a) **Franja debajo de la tarjeta**: «Ocultas con esta referencia
   (3)», una entrada por fila oculta y por grupo sin filas, con el motivo
   («`crane` vale 0») y clic para seleccionarla; la tarjeta sigue siendo
   exactamente la del export. (b) **Modo estructura en el renderer**, con un
   aviso de que en ese modo el lienzo no es el export. **Recomendación: (a).**
   Con (b) el lienzo miente en uno de sus dos modos, y el botón que lo
   activa queda a un clic de cualquier captura de pantalla.

3. **Guardado explícito o automático.** Hoy es explícito («Guardar borrador»,
   `card-templates-admin.tsx:283-291`), como Guías. La manipulación directa
   invita a autoguardar, pero acá tres cosas lo hacen mala idea:
   `quote_card_template_save_draft` escribe una fila en `audit_logs` por cada
   llamada (`20260917190000_…sql:419-425`); una definición con errores no se
   puede guardar (la action la rechaza, `card-template-actions.ts:62-65`), y
   agregar una columna deja huecos a propósito (`columns.ts:9-12`), así que el
   autoguardado se trabaría en silencio justo en los estados intermedios de la
   edición directa; y el borrador es **uno por origen, compartido**
   (`qctv_one_draft_uq`, `:118`): autoguardar empuja trabajo a medias a lo que
   otro admin ve y puede publicar. **Recomendación: explícito**, con lo que la
   manipulación directa sí obliga: `Ctrl/⌘+S`, aviso de `beforeunload`, memoria
   por origen al cambiar de pestaña (hoy se pierde, §7.a) y confirmación antes
   de toda operación del servidor que reemplace el borrador. Detalle en §7.

4. **Dos pestañas sobre la misma plantilla.** Hoy la segunda pestaña que
   guarda **pisa en silencio** a la primera: la RPC actualiza el borrador que
   haya (`20260917190000_…sql:392-402`) y la action sólo compara la **publicada**
   (`card-template-actions.ts:69-83`). (a) **Huella del borrador en la
   action**: el cliente manda el id y un sha256 canónico del borrador del que
   partió; la action lee el borrador vigente y rechaza si difiere. Más un
   `BroadcastChannel` que avisa a las otras pestañas del mismo navegador apenas
   una guarda, publica o descarta. Sin migración; no es atómico (queda una
   ventana de milisegundos entre la lectura y la RPC), igual que el control de
   la publicada que ya existe. (b) **Parámetro `p_expected_draft_digest` en la
   RPC**: atómico, pero es una migración de función, regenerar tipos y el
   snapshot, y tocar una RPC que está en el manifiesto de `sql-parity`
   (`test/sql-parity/manifest.ts:59-62`). (c) Nada, como hoy.
   **Recomendación: (a)**, con «Guardar igual» explícito (y confirmado) para
   cuando sí se quiere pisar. §7.c.

5. **Cuántas cotizaciones «vivas» se le muestran al admin.** Para que un
   borrador sobre una plantilla con cotizaciones emitidas no asuste ni engañe,
   el editor tiene que decir qué protege publicar. Hoy no hay ningún conteo.
   (a) **Total del origen + las que están clavadas a la publicada**: dos
   `count: 'exact', head: true` por origen (seis en la página), acotados por
   construcción (no traen filas). (b) Un conteo por versión (una consulta por
   versión, crece con el historial). (c) Sin números, sólo el texto.
   **Recomendación: (a).** Los números van en la línea del borrador y en el
   modal de publicar (§7.b). Es una query nueva en `queries/`; no hay que
   agregar nada en SQL.

6. **«Ocultar siempre» del menú contextual.** El mockup lo ofrece
   (`:958`) y lo implementa con `flagTrue` sobre la **primera variable del
   catálogo** (`:1095`): en USA esa variable es `date`, un texto, y
   `flagTrue` exige `=== true` (`hide-rules.ts:39-42`), así que la fila **no se
   oculta nunca**. El esquema no tiene una regla «siempre» (`HideRule`,
   `quote-card-definition.ts:238-242`). (a) **Fuera**: para no mostrar una fila
   se la elimina (y se deshace si hacía falta). (b) Una quinta `HideRule`,
   que es cambiar el esquema de §3 y el validador SQL. **Recomendación: (a).**

7. **Teléfono.** A 390 px la tarjeta de 960 entra al 37 %: cada fila mide unos
   13 px, ningún blanco llega a 44. (a) **Versión reducida**: la tarjeta queda
   como vista previa y localizador, se navega por una lista «Estructura» de
   44 px por fila, y el inspector va en la hoja inferior; se puede todo lo que
   hace el inspector y nada de lo que es gesto (§8). (b) «Sólo escritorio»,
   con un aviso. **Recomendación: (a).** No cuesta un modelo nuevo: la lista
   recorre las mismas direcciones (§4.b) y la hoja muestra el mismo inspector.

8. **Cuándo se retiran los ocho paneles.** (a) **Todos en un mismo commit**, el
   que conmuta la pantalla, después de construir la vista nueva **en solo
   lectura en una ruta aparte** que nadie enlaza. (b) Uno por commit, a
   medida que cada tipo de elemento pasa al inspector. **Recomendación: (a).**
   (b) es exactamente la pantalla mitad formulario y mitad lienzo: los
   paneles editan la definición entera en una sola columna larga, y sacar
   «Grupos» antes que «Encabezado» deja dos formas de editar conviviendo.
   §11 muestra por qué (a) no pierde nada: el inspector del commit de
   conmutación compone los **mismos** controles que componen los paneles.

9. **Las pestañas de origen son compartidas con Fórmulas.** `OriginTabs`
   (`formulas/origin-tabs.tsx`) pinta el origen activo con
   `text-(--color-copper)` (`:33`): un hue base como texto, que la regla `-ink`
   de `CLAUDE.md` prohíbe (3.64:1 sobre `--color-paper` oscuro). El mockup lo
   pinta en tinta con el subrayado copper (`:841`) y el punto de «sin
   guardar» en ámbar (`:54`). Lo usa también `formulas-admin.tsx`.
   **Recomendación**: commit propio `fix(cotizaciones)` en el componente
   compartido (activo `--color-ink`, subrayado `--color-copper`, punto
   `--color-amber`), antes del editor. Cambia Fórmulas también, a mejor.

10. **Qué se commitea de `docs/rediseno/`.** Este plan cita el mockup; si
    nunca se commitea, las citas apuntan a nada. **Recomendación**: en el
    commit de tokens, commitear el mockup renombrado a
    `PlantillasTarjeta.dc.html` (el nombre que usaste; precedente: `b61893f0`
    con Guías), `card-defs.js` e `img/logo-text.png`, que el mockup necesita
    para abrirse. `uploads/` y `.thumbnail` **no**: no son parte del mockup y
    no los cita nada. `support.js` se deja como está (mismo criterio que
    `guias-plan.md`).

11. **Hallazgo: la v1 de producción no es la semilla TypeScript.** Las
    semillas TS fijan `wrap: false` en diez roles (`seed/usa.ts:51`, `:70`,
    `:79`, `:122`; `seed/china.ts:52`, `:71`, `:115`; `seed/office.ts:45`,
    `:64`, `:108`); el literal de la migración, que es lo que sembró las v1
    reales, no tiene ninguno (`20260917190000_…sql:590`, `:599`, `:608`), y el
    `WHERE NOT EXISTS` del seed (`supabase/seed/01_base.sql:279`, `:288`,
    `:297`) hace que el literal generado desde TS no entre nunca. El comentario
    que dice que «los dos coinciden en contenido» (`01_base.sql:247-252`) es
    falso. Consecuencia: el golden (61 fixtures,
    `card-template-golden.test.ts:42-43`) fija el HTML de la semilla TS, no el
    de la v1 que ven las cotizaciones; en esos diez roles la v1 real no emite
    `white-space: nowrap`. No lo causa ni lo cambia este frente, y una versión
    publicada no se corrige: se publica otra. **Recomendación**: no tocarlo
    acá; en el commit de docs, corregir el comentario y anotar la tarea
    (publicar una v2 con los `wrap` si se quiere el `nowrap`, o sacarlos de la
    semilla TS si no).

12. **Hallazgo: volver a guardar una cotización la re-clava a la publicada
    vigente.** Las seis actions escriben `card_template_version_id` con la
    publicada **también al editar** (`usa/actions/quotes.ts:130-137`,
    `china/actions.ts:120-142`, `office/actions.ts:118-140`), a diferencia de
    la fórmula, que conserva la de la cotización
    (`usa/actions/quotes.ts:122-124`). O sea: una cotización emitida no cambia de aspecto porque alguien
    publique, **pero sí si alguien la vuelve a guardar**. Es el diseño de la
    etapa 5 (`docs/plantillas-cotizacion.md:1343`) y este frente no lo toca.
    **Recomendación**: mantenerlo y decirlo en pantalla, en el modal de
    publicar (§7.b). Si no es lo deseado, es otro frente (las seis actions).

---

## 1. Lo que no cambia, y cómo se demuestra en cada commit

`<base>` es el commit 0 de §14 (este plan). La columna «Prueba» se corre en
**cada** commit del frente, además de `typecheck`/`lint`/`test`/`build` en cero.

| Invariante                                                | Dónde vive hoy                                                                                                                                                                                                                                                                                                                                                     | Qué hace el plan                                                                                                                                                                                                                                                          | Prueba en cada commit                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Una versión publicada o archivada no se modifica**      | RLS: una sola política, `SELECT` (`20260917190000_…sql:131`), y `REVOKE` a `anon` (`:142`); ninguna de escritura. Las tres RPC: `save_draft` sólo actualiza la fila `status = 'draft'` (`:392-405`); `publish` archiva la vigente y promueve el borrador in-place (`:486-500`); `discard` borra sólo el borrador (`:539-557`)                                      | Nada de eso se toca. El editor sigue escribiendo **sólo** por las cuatro actions de `card-template-actions.ts`, que llaman a esas tres RPC. Ver una versión archivada o publicada es solo lectura en la UI (§10.6), y aunque no lo fuera no hay camino de escritura       | `git diff --exit-code <base> -- supabase/ test/sql-parity/`. `test/sql-parity/snapshot-freshness.test.ts` en verde **sin** `pnpm gen:sql-snapshot`. `grep -rn "\.rpc(\|from('quote_card" src/features/cotizaciones/components` → vacío                                                                                                                   |
| **Una cotización rinde con la versión que tiene clavada** | `quotes.card_template_version_id` + FK compuesta `ON DELETE RESTRICT` (`20260917190000_…sql:151-158`). `resolveCardTemplate` la busca por `id` **sin filtrar `status`** (`queries/card-template-versions.ts:103-134`); nulo cae a la v1 del origen, nunca a la publicada (`:121-126`, test `card-template-versions.test.ts:99`). La escriben las seis actions (§2) | No se toca la resolución, ni el hook, ni el puntero, ni las actions de cotización                                                                                                                                                                                         | `git diff --exit-code <base> -- src/features/cotizaciones/queries/card-template-versions.ts src/features/cotizaciones/hooks/use-resolved-card-template.ts src/features/cotizaciones/usa/actions/quotes.ts src/features/cotizaciones/china/actions.ts src/features/cotizaciones/office/actions.ts`; `card-template-versions.test.ts` en verde sin tocarlo |
| **Pixel por pixel**                                       | El HTML de `QuoteCard(definition, context)` (`quote-card.tsx:282-321`) está fijado por el golden: 61 fixtures (`card-template-golden.test.ts:42-43`)                                                                                                                                                                                                               | El lienzo **monta ese mismo componente** con la definición en edición y el contexto de referencia, como ya hace la vista previa de hoy (`card-template-preview.tsx:37-45`). Encima va una capa hermana, fuera de la `<table>` (decisión 1)                                | `git diff --exit-code <base> -- src/features/cotizaciones/components/quote-card-template/`; el golden en verde **sin** `pnpm gen:card-template-golden`; el test de `layoutOf` (commit 3) en verde                                                                                                                                                        |
| **El esquema de §3**                                      | `share/quote-card-definition.ts` (254 líneas)                                                                                                                                                                                                                                                                                                                      | **Cero campos nuevos.** Todo lo que el lienzo necesita ya está en el esquema o se deriva (§4.b)                                                                                                                                                                           | `git diff --exit-code <base> -- src/features/share/`                                                                                                                                                                                                                                                                                                     |
| **La validación**                                         | TS: `validateCardDefinition` (`lib/card-template-validate.ts:43-182`). SQL: `validate_quote_card_definition` (`:167-347`), llamada desde las tres RPC                                                                                                                                                                                                              | No cambia ninguna de las dos. El editor suma **diagnósticos propios** (`lib/card-templates/editor-diagnostics.ts`), que avisan y en un solo caso deshabilitan el botón Publicar de la pantalla (§10.1); no reemplazan, no relajan y no se ejecutan en la action ni en SQL | `git diff --exit-code <base> -- src/features/cotizaciones/lib/card-template-validate.ts src/features/cotizaciones/lib/card-variables/`; `seed-validate.test.ts` y `card-variables.test.ts` en verde sin tocarlos                                                                                                                                         |
| **El render compartido y sus consumidores**               | §2: 29 puntos entre contrato, resolución, render, export, cotizador y escritura                                                                                                                                                                                                                                                                                    | Sólo cambian las filas 25-29 de §2 (el editor). La 29 (las actions de plantilla) cambia en un único commit, el 11, y sólo si se elige la decisión 4 (a)                                                                                                                   | `git diff --exit-code <base> --` sobre los archivos de las filas 1-24 de §2                                                                                                                                                                                                                                                                              |

Tres precisiones que conviene tener escritas, porque «pixel por pixel» dice más
de lo que el código garantiza:

- **La versión congela la definición, no todo lo que entra al PNG.** El PNG
  sale de definición × renderer × builders de contexto × logo. El renderer lo
  congela el golden; los builders (`lib/card-context/*`) son código; el logo
  **no está congelado** a propósito (`docs/plantillas-cotizacion.md:1014-1016`).
  Este frente no toca ninguno de los cuatro.
- **Volver a guardar una cotización la re-clava** (decisión 12).
- **La v1 real no es la semilla TS** (decisión 11): el golden cubre la segunda.

---

## 2. Todos los consumidores de la definición

No hay un tercer render «del cliente»: el cliente recibe el PNG que produce
`QuoteCardRasterizer` (`share/editor/components/quote-card-rasterizer.tsx:52-57`,
`toPng` con `pixelRatio: 2`) o el que descarga `ShareModal`, y los dos montan
`resolveExportTemplate()`, que monta `QuoteCard`. Lista completa:

| #   | Consumidor                                                                                                                                   | Qué hace con la definición                                                 | ¿Lo toca el plan?                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------- |
| 1   | `share/quote-card-definition.ts:48-82`                                                                                                       | El tipo: el contrato de presentación                                       | No                                      |
| 2   | `share/quote-export.ts:97-101`                                                                                                               | `QuoteExportData.cardDefinition` / `cardContext`                           | No                                      |
| 3   | `cotizaciones/queries/card-template-versions.ts:103-134`                                                                                     | `resolveCardTemplate`: la versión de la cotización; nulo → v1              | No                                      |
| 4   | `:143-155`                                                                                                                                   | `resolvePublishedCardTemplate`: la publicada, para el cotizador            | No                                      |
| 5   | `:165-184`                                                                                                                                   | `getPublishedCardTemplateVersionId`: el id que escriben las actions        | No                                      |
| 6   | `cotizaciones/hooks/use-resolved-card-template.ts:22-55`, `:67-88`                                                                           | Los dos anteriores desde un componente cliente                             | No                                      |
| 7   | `cotizaciones/components/quote-card-template/quote-card.tsx:282-321` + `grid.ts`, `hide-rules.ts`, `style.ts`, `format.ts`, `interpolate.ts` | **El renderer único**                                                      | No (el lienzo lo monta tal cual)        |
| 8   | `quote-card-template/card-template-unavailable.tsx:16-39`                                                                                    | Lo que se ve si no hay definición                                          | No                                      |
| 9   | `cotizaciones/components/quote-export-template.ts:31-41`                                                                                     | `resolveExportTemplate`: `QuoteCard` o `CardTemplateUnavailable`           | No                                      |
| 10  | `app/(editor)/compartir/[quoteId]/page.tsx:44`, `:54` → `quote-share-editor.tsx:42` → `share-editor.tsx:83-84`, `:950-952`                   | Resuelve en el servidor y rasteriza en el editor de imágenes               | No                                      |
| 11  | `cotizaciones/components/quote-card.tsx:151`, `:196`, `:535`                                                                                 | Listado y acordeón → `ShareModal`                                          | No                                      |
| 12  | `cotizaciones/components/quote-item-actions-panel.tsx:125`, `:182`, `:221`                                                                   | Panel de acciones de una cotización                                        | No                                      |
| 13  | `cotizaciones/components/quote-quick-drawer/quote-quick-drawer-body.tsx:227`, `:233`, `:467`                                                 | Drawer rápido                                                              | No                                      |
| 14  | `share/components/ShareModal.tsx:360`, `:410`; `share/components/share-modal/image-quote-tab.tsx:34`                                         | Montan el `ExportTemplate` para la imagen                                  | No                                      |
| 15  | `cotizaciones/lib/export-data.ts:57` (`buildAccordionExportData`)                                                                            | Arma el `cardContext` y enhebra `cardDefinition`                           | No                                      |
| 16  | `usa/components/quote/index.tsx:246`, `:1103-1121`; `china/…:117`, `:824-831`; `office/…:99`, `:419-426`                                     | Vista previa del cotizador con la **publicada**                            | No                                      |
| 17  | `usa/actions/quotes.ts:53-59`, `:130-137`; `china/actions.ts:51-65`, `:120-142`; `office/actions.ts:51-64`, `:118-140`                       | Escriben `card_template_version_id` al crear **y al editar** (decisión 12) | No                                      |
| 18  | `cotizaciones/lib/card-template-validate.ts:43-182`                                                                                          | Capa 1 de validación                                                       | No                                      |
| 19  | `validate_quote_card_definition` + las tres RPC (`20260917190000_…sql:167-585`)                                                              | Capa 2 y único camino de escritura                                         | No                                      |
| 20  | `lib/card-templates/seed/*.ts`, `scripts/gen-card-seed.ts`, `seed/card-seed-freshness.test.ts`                                               | Semillas v1 y su frescura                                                  | No                                      |
| 21  | `scripts/verify-card-templates.ts`                                                                                                           | Recorre toda la tabla buscando variables fuera del catálogo                | No                                      |
| 22  | `quote-card-template/card-template-fixtures.ts:278`, `card-template-golden.test.ts`                                                          | La red del renderer                                                        | No (el commit 3 **reusa** los fixtures) |
| 23  | `lib/card-variables/*` + `card-variables.test.ts`                                                                                            | Catálogo de variables por origen                                           | No (lo lee el inspector)                |
| 24  | `test/sql-parity/manifest.ts:59-62`                                                                                                          | Las tres RPC y el validador SQL, en la red de paridad                      | No                                      |
| 25  | `app/(dashboard)/configuracion/cotizacion/plantillas/page.tsx`                                                                               | Monta el editor                                                            | **Se muda** (§3.d)                      |
| 26  | `cotizaciones/components/card-templates/*`                                                                                                   | El editor                                                                  | **Se rediseña**                         |
| 27  | `lib/card-templates/{columns,groups,ids,set-optional,diff,diagnostics,preview-quote}.ts`                                                     | Mutaciones, ids, diff, diagnóstico y cotización de referencia del editor   | Se reusan; nacen hermanos (§3.c)        |
| 28  | `queries/card-template-version-history.ts`                                                                                                   | Historial para la pantalla                                                 | No                                      |
| 29  | `configuracion/actions/card-template-actions.ts`                                                                                             | Las cuatro actions de la pantalla                                          | Sólo el commit 11 (decisión 4)          |

---

## 3. Lo que hay hoy y adónde va

### 3.a Los ocho paneles

`CardTemplateEditor` (`card-template-editor.tsx:33-99`) apila, en este orden:

| #   | Panel                 | Dónde                                                              | Qué edita                                                                                                                                                              |
| --- | --------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Errores de validación | `card-template-editor.tsx:34-50`                                   | Nada: lista `validation.errors`                                                                                                                                        |
| 2   | Avisos                | `:51-64`                                                           | Nada: lista `validation.warnings`                                                                                                                                      |
| 3   | Columnas              | `card-template-columns-panel.tsx` (226)                            | Etiqueta, ancho numérico, quitar (con «ancho va a…»), agregar (etiqueta, ancho, de qué columna sale, posición)                                                         |
| 4   | Encabezado            | `card-template-fixed-rows-panel.tsx` (191) con `definition.header` | Filas: subir/bajar, quitar, reglas de ocultar, agregar con texto. Celdas: `CellEditor` (span, estilo, colores, contenido), agregar, quitar                             |
| 5   | Grupos                | `card-template-groups-panel.tsx` (380)                             | Grupo: agregar con nombre, banda, `hideWhenEmpty`, subir/bajar, quitar, celdas laterales. Filas: agregar, subir/bajar, quitar, reglas, contenido y colores por columna |
| 6   | Totales               | `card-template-totals-panel.tsx` (91)                              | Filas (el mismo `FixedRowsPanel`) y las celdas laterales con `rowSpan: 'block'`                                                                                        |
| 7   | Pie                   | `FixedRowsPanel` con `definition.footer`                           | Igual que Encabezado                                                                                                                                                   |
| 8   | Colores               | `card-template-palette-panel.tsx` (242)                            | Paleta: hex, agregar, quitar, color de las líneas (`grid`). Estilos: fondo, texto, tamaño, peso, alineación                                                            |

Los cinco `*-panel.tsx` componen los controles chicos de
`card-template-field-controls.tsx` (497): `VariableSelect` (`:56-80`),
`FormatSelect` (`:82-102`), `SpanEditor` (`:130-172`), `ColorTokenSelect`
(`:174-206`), `StyleSelect` (`:208-244`), `OverrideEditor` (`:248-309`),
`ContentEditor` (`:313-378`), `HideRulesEditor` (`:380-439`) y `CellEditor`
(`:443-497`). **Esos controles son los que heredan los inspectores** (§11).

Alrededor, en `card-templates-admin.tsx` (381): pestañas de origen (`:209`),
avisos de borrador y de versión vista (`:211-223`), barra de estado y botones
(`:231-312`), vista previa (`:314-322`), los paneles (`:324-329`), modo lectura
de una versión (`:331-351`), historial (`:354-360`) y modal de publicar
(`:363-378`).

Tres cosas de hoy que el rediseño tiene que corregir, no heredar:

- **Cambiar de origen tira los cambios sin preguntar.** La firma que resincroniza
  el estado incluye el origen activo (`card-templates-admin.tsx:85-91`): al
  cambiar de pestaña, `definition` vuelve a la base del otro origen y, al
  volver, a la base de éste. Tampoco hay `beforeunload` (el único del árbol es
  el de Guías, `article-form.tsx:161-162`).
- **El punto de las pestañas miente a medias**: en el origen activo marca
  «hay borrador o cambios», en los demás sólo «hay borrador guardado»
  (`:98-104`), con el título «Cambios sin guardar» (`origin-tabs.tsx:40`).
- **El checkbox «Ocultar el grupo si queda sin filas visibles»** (`groups-panel.tsx:172-185`)
  no hace nada: el renderer no lee `hideWhenEmpty` (lo único que lo lee en
  todo `src/` es ese panel) y descarta **siempre** un grupo sin filas
  visibles (`quote-card.tsx:219-221`).

### 3.b Archivo por archivo

| Archivo                                                                                                                    | Líneas                   | Qué le pasa                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/(dashboard)/configuracion/cotizacion/plantillas/page.tsx`                                                             | 80                       | **Se muda** a `app/(editor)/…` en el commit 6 (§3.d). Queries, `requireRole` (`:37`) y actions por props (`:73-76`), sin cambios                                                                                                                                       |
| `card-templates/index.ts`                                                                                                  | 1                        | **Sin cambios**                                                                                                                                                                                                                                                        |
| `card-templates/card-templates-admin.tsx`                                                                                  | 381                      | **Se queda como dueño del estado** («padre dueño + hijos de presentación», el patrón de `ShareModal`). Su estado pasa a un hook por origen (§5); su JSX pasa a componer encabezado, lienzo e inspector. `run()` (`:131-143`) y las cuatro llamadas a actions se quedan |
| `card-templates/card-template-editor.tsx`                                                                                  | 101                      | **Se borra** (commit 6): era el contenedor de los ocho paneles                                                                                                                                                                                                         |
| `card-template-columns-panel.tsx`, `-fixed-rows-panel.tsx`, `-groups-panel.tsx`, `-totals-panel.tsx`, `-palette-panel.tsx` | 226, 191, 380, 91, 242   | **Se borran** (commit 6). Cada capacidad tiene destino en §11                                                                                                                                                                                                          |
| `card-templates/card-template-field-controls.tsx`                                                                          | 497                      | **Se queda**: lo componen los inspectores. Pierde sus hex de dato (`:53`, `:188`, `:225`) hacia `lib/card-templates/palette-defaults.ts` y sus `text-(--color-rust)` (`:421`, `:467`) pasan a `-ink` (§9.e)                                                            |
| `card-templates/card-template-history-list.tsx`                                                                            | 136                      | **Se mueve** (`git mv`) a `inspector/versions-section.tsx` en el commit 6, como sección Versiones del resumen: mismas dos acciones, «Ver esta versión» (`:114`) y «Cargar en el borrador» (`:123`)                                                                     |
| `card-templates/card-template-publish-modal.tsx`                                                                           | 169                      | **Se queda**: es el guardarraíl de «publicar exige haber visto el resultado» (`docs/plantillas-cotizacion.md:1429-1433`). Suma la línea de §7.b y pasa sus colores a tokens (`:86`, `:141`)                                                                            |
| `card-templates/card-template-preview.tsx`                                                                                 | 46                       | **Se queda** para el modal. El lienzo hace lo mismo que su `:37-45` con otra envoltura                                                                                                                                                                                 |
| `card-template-draft-notice.tsx`, `card-template-viewing-notice.tsx`                                                       | 46, 51                   | **Se quedan**, arriba del lienzo, con tokens en vez de `color-mix` inline y `--viz-status-warn`                                                                                                                                                                        |
| `lib/card-templates/columns.ts`, `groups.ts`, `ids.ts`, `set-optional.ts`, `diff.ts`, `diagnostics.ts`                     | 111, 191, 28, 20, 63, 39 | **Sin cambios de semántica**. Los usa `edit-ops.ts`; ganan tests (hoy no tienen)                                                                                                                                                                                       |
| `lib/card-templates/preview-quote.ts`                                                                                      | 47                       | **Sin cambios**                                                                                                                                                                                                                                                        |
| `formulas/origin-tabs.tsx`                                                                                                 | 48                       | Commit 2, según la decisión 9                                                                                                                                                                                                                                          |
| `configuracion/actions/card-template-actions.ts`                                                                           | 223                      | Commit 11, según la decisión 4: parámetro opcional `expectedDraft` en tres actions                                                                                                                                                                                     |

### 3.c Qué nace

```
src/app/(editor)/configuracion/cotizacion/plantillas/
├── lienzo/page.tsx                   # commit 5: la vista nueva, solo lectura, sin enlaces
└── page.tsx                          # commit 6: lienzo/page.tsx pasa acá; se borra la de (dashboard)
src/features/cotizaciones/
├── lib/card-templates/
│   ├── address.ts                    # NodeAddress: armar, leer, resolver, padre, rótulo      + test
│   ├── layout.ts                     # layoutOf(definition, context), orden del renderer      + test (61 fixtures)
│   ├── edit-ops.ts                   # toda mutación, pura; compone columns.ts/groups.ts      + test
│   ├── history.ts                    # reducer: pasado/presente/futuro, selección, coalescer  + test
│   ├── keyboard.ts                   # resolveCardEditorKey(e, nivel)                         + test
│   ├── editor-diagnostics.ts         # sin filas, huérfanas, desconocidos, ids, tokens        + test
│   ├── draft-digest.ts               # huella canónica del borrador (decisión 4)              + test
│   └── palette-defaults.ts           # los hex de DATO que hoy están sueltos en componentes
├── hooks/use-card-template-editor.ts # estado por origen sobre history.ts
├── queries/card-template-usage.ts    # decisión 5 ('server-only')
└── components/card-templates/
    ├── editor-header.tsx             # ←, kicker, título, chips, ↶ ↷, Descartar, Guardar, Publicar
    ├── canvas/                       # barrel index.ts
    │   ├── card-canvas.tsx           # mesa + escala + QuoteCard + capa
    │   ├── canvas-overlay.tsx        # rectángulos, selección, hover, marcas, grid ARIA
    │   ├── canvas-toolbar.tsx        # referencia, ocultas, ajustar/100 %, 960 × alto, atajos
    │   ├── column-ruler.tsx          # nombres, anchos, bordes arrastrables
    │   ├── row-gutter.tsx            # barra de bloque/grupo + ⠿ por fila
    │   ├── inline-cell-editor.tsx    # textarea sobre la celda (§4.e)
    │   ├── canvas-context-menu.tsx   # role="menu" (§4.d)
    │   └── hidden-rows-strip.tsx     # decisión 2
    ├── inspector/                    # barrel index.ts
    │   ├── inspector.tsx             # elige por tipo de nodo
    │   ├── overview-inspector.tsx    # columnas · paleta · roles · validación · versiones
    │   ├── column-inspector.tsx · section-inspector.tsx · fixed-row-inspector.tsx
    │   ├── group-inspector.tsx · item-row-inspector.tsx · cell-inspector.tsx
    │   ├── role-inspector.tsx · unknown-node-inspector.tsx
    │   ├── content-section.tsx · colors-section.tsx · hide-rules-section.tsx
    │   ├── advanced-section.tsx · node-actions.tsx · versions-section.tsx
    └── structure-outline.tsx         # teléfono (commit 12)
```

**Nada de esto es un split por tamaño.** `CardTemplatesAdmin` sigue siendo el
único dueño del estado; lo que nace son zonas con responsabilidad propia que el
rediseño separa en pantalla. `lib/` concentra todo lo que se puede probar en el
`environment: 'node'` del repo (`vitest.config.ts`): direcciones, layout,
mutaciones, historial, teclado y diagnósticos. Importar
`share/editor/lib/keyboard#isEditableTarget` (`keyboard.ts:14-24`) desde
`cotizaciones` respeta la dirección de dependencia (`cotizaciones → share`) y va
por submódulo, no por barrel.

### 3.d Pantalla completa: la mudanza a `(editor)`

El mockup es pantalla completa, con su propio ← y sin el chrome del dashboard
(`:29-48`). El precedente existe y es el mismo que usó Guías: «Route group del
editor: pantalla completa, sin sidebar ni topbar» (`app/(editor)/layout.tsx:3-5`).

- **URL**: no cambia (un route group no aparece en la ruta). Los dos enlaces que
  llegan (`app/(dashboard)/configuracion/cotizacion/page.tsx:52`, `:65`) siguen
  andando.
- **Auth**: `(editor)/layout.tsx:15` hace `requireProfile()` y la página sigue
  con `requireRole('admin', 'owner')` (`page.tsx:37`).
- **`revalidatePath`** de las actions es por path (`card-template-actions.ts:31-35`):
  sin cambios.
- **Se pierde a propósito**: sidebar, topbar y widget de chat. El `BackLink`
  (`page.tsx:58`) lo reemplaza el ← del encabezado, que pasa por la
  confirmación de salida si hay cambios.
- **Orden**: el commit 5 crea `(editor)/…/plantillas/lienzo/page.tsx` (URL
  distinta, `/plantillas/lienzo`, sin enlaces). El commit 6 borra la página de
  `(dashboard)` y mueve la de `lienzo/` a `(editor)/…/plantillas/page.tsx`.
  Nunca conviven dos páginas en la misma URL.

---

## 4. El modelo de interacción

### 4.a El lienzo es la tarjeta de exportar, con una capa encima

```
mesa (--color-paper-dim)
└── escala (transform: scale, "Ajustar" o "100 %")
    ├── column-ruler        encima de la tarjeta, alineada al <colgroup>
    ├── row-gutter          a la izquierda: 28 px de barra + 22 px de ⠿ (mockup :508, :850)
    ├── <QuoteCard definition={presente} context={referencia} logoUrl={logo} />
    └── canvas-overlay      hermana de la <table>, position: absolute
```

- **La tarjeta es el `QuoteCard` de siempre**, con el logo de siempre
  (`useLogoDataUrl`, como `card-template-preview.tsx:25`). Ni un atributo, ni
  una clase, ni un estilo distinto: la selección y los tiradores viven en la
  capa, nunca en la `<table>`.
- **La capa sabe qué es cada `<td>` por `layoutOf`** (decisión 1): para cada
  fila visible, en orden de DOM, la lista de celdas emitidas con su dirección,
  columna inicial, `colSpan` y `rowSpan`. Reproduce el recorrido del renderer:
  encabezado (`quote-card.tsx:301-310`), grupos con las celdas laterales al
  final de la **primera** fila visible (`:193-204`), totales con las suyas al
  final de la primera fila (`:257-269`) y pie (`:315-317`). Las reglas de
  ocultar y los spans los resuelven **los mismos helpers del renderer**, no una
  copia.
- **Los rectángulos se leen de `table.rows[r].cells[c]`** con
  `offsetLeft/Top/Width/Height`, que no se ven afectados por el `transform` de
  la escala. Se recalculan al cambiar la definición y con un `ResizeObserver`
  sobre la tabla (el logo carga async y cambia el alto de su fila).
- **Si `layoutOf` y el DOM no coinciden** (cantidad de filas o de celdas por
  fila), la capa se apaga, loguea con `console.error` y el lienzo muestra
  «No pude ubicar las celdas de esta tarjeta; editala desde el resumen». Nunca
  selecciona una celda equivocada.
- **Escala**: «Ajustar» (el ancho disponible, como el mockup `:811-815`) y
  «100 %». La tarjeta escalada es la misma DOM; a 100 % es píxel a píxel la
  fuente del PNG (que después se rasteriza a `pixelRatio: 2`). La barra muestra
  además `960 × {alto} px` medido, porque el alto es lo que el admin cambia sin
  darse cuenta (§10.5).

### 4.b Qué es seleccionable

Direcciones **por id**, no por índice como el mockup (`:584`, `node()`
`:637-652`): con índices, después de reordenar o deshacer, la selección apunta a
otro elemento. Las celdas de una `FixedRow` y las laterales no tienen id en el
esquema (`Cell`, `quote-card-definition.ts:163-171`), así que ahí va el índice
dentro de su fila; el historial guarda la selección con cada paso (§5), que es
lo que la mantiene correcta cuando esos índices se corren.

| Dirección                        | Qué es                                        | Ratón                                                  | Padre            |
| -------------------------------- | --------------------------------------------- | ------------------------------------------------------ | ---------------- |
| `card`                           | Nada seleccionado: el resumen                 | Clic en la mesa, fuera de la tarjeta                   | —                |
| `column:<id>`                    | Una columna                                   | Clic en su nombre en la regla, o en Resumen › Columnas | `card`           |
| `section:header\|totals\|footer` | Un bloque fijo                                | Clic en la barra de bloque del gutter                  | `card`           |
| `fixed-row:<sección>/<id>`       | Una fila de encabezado, totales o pie         | Clic en su ⠿                                           | `section`        |
| `fixed-cell:<sección>/<id>/<i>`  | Una celda de esa fila                         | Clic en la celda                                       | `fixed-row`      |
| `totals-aside:<i>`               | Celda lateral de totales (nota, logo)         | Clic en la celda                                       | `section:totals` |
| `group:<id>`                     | Un grupo de pago                              | Clic en su barra de banda del gutter                   | `card`           |
| `group-aside:<id>/<i>`           | Celda lateral de un grupo (cambio, TC, plazo) | Clic en la celda                                       | `group`          |
| `item-row:<grupo>/<id>`          | Una fila de ítem                              | Clic en su ⠿, o en la franja de ocultas                | `group`          |
| `item-cell:<grupo>/<fila>/<col>` | Una celda de ítem                             | Clic en la celda                                       | `item-row`       |
| `role:<styleId>`                 | Un estilo con nombre                          | Resumen › Roles, o «Editar rol» desde una celda        | `card`           |

Las filas fijas **sí** son seleccionables. En el mockup no lo son
(`select()` descarta `hrow`/`trow`/`frow`, `:662`), y eso haría imposible
reordenar, borrar o ponerle reglas a una fila de encabezado, totales o pie, que
hoy sí se puede (`fixed-rows-panel.tsx:105-137`).

**Cero campos nuevos en el esquema.** Lo que el lienzo necesita y de dónde sale:

| Lo que necesita                      | Sale de                                                                                                                                                                                                      | ¿Campo nuevo? |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| El ancho de columna arrastrado       | `columns[].width` (`quote-card-definition.ts:84-90`). Arrastrar el borde entre A y B cambia los dos, en enteros, y Σ sigue en 960 — la regla que el validador ya exige (`card-template-validate.ts:207-212`) | No            |
| El nombre de un grupo para las migas | Derivado: el id humanizado («segundo-pago» → «Segundo pago»). **El mockup inventa `Group.label`** (`card-defs.js:67`, `:90`, `:117`, `:198`, `:207`, `:219`, `:291`), que el esquema no tiene (`:181-196`)   | No            |
| El nombre de una fila                | Derivado: el texto de su celda `label` si es texto, si no el id                                                                                                                                              | No            |
| La etiqueta de una columna           | `columns[].label`, que ya existe y «no se renderiza» (`:88-89`)                                                                                                                                              | No            |
| Cuántas celdas comparten un rol      | Derivado: recuento de `style` + los `item<Columna>` (el mockup lo hace igual, `:753-760`)                                                                                                                    | No            |
| Dónde está cada celda                | `layoutOf`                                                                                                                                                                                                   | No            |
| Selección, zoom, historial, ocultas  | Estado de la pantalla; no se guarda                                                                                                                                                                          | No            |
| El mínimo de ancho al arrastrar      | Constante del editor (20 px: el `padding` horizontal por defecto es 10 + 10). Una columna guardada más angosta no se toca al abrir                                                                           | No            |
| «Ocultar siempre»                    | No existe regla (decisión 6)                                                                                                                                                                                 | Sería una     |

Como no hay nada nuevo, **no hay definiciones guardadas que «no lo traigan»**:
las v1 y cualquier borrador de hoy se abren tal cual. Las derivaciones tienen
caída: un grupo con un id que no se humaniza bien se rotula «Grupo 3»; una fila
sin celda de texto en `label`, con su id.

### 4.c Qué muestra el inspector para cada tipo

Las líneas sueltas de esta sección son del mockup. Encabezado del inspector: miga + título + ✕ (el del mockup, `:129-137`). Debajo,
sólo las secciones del tipo. Las acciones son las mismas que el menú
contextual (§4.d).

| Tipo                                        | Secciones                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Acciones                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `card` (resumen)                            | **Columnas**: lista con ancho y Σ (mockup `:264-276`), clic selecciona. **Paleta**: hex con `ColorPicker`, agregar, quitar, **color de líneas** (`grid`; el mockup no lo tiene, hoy sí: `palette-panel.tsx:124-139`). **Roles**: lista de estilos con muestra. **Validación**: errores y avisos de `validateCardDefinition` + diagnósticos del editor, cada uno clicable si su ruta resuelve a una dirección. **Versiones**: publicada, borrador y archivadas, con «Ver», «Cargar en el borrador» y «Descartar borrador» | + Grupo, + Columna                                                                                              |
| `column`                                    | Etiqueta; ancho (número + −/+, la vecina de la derecha compensa, la última toma de la izquierda; el mockup usa un deslizador 40–480, `:318`); las filas que quedarían con hueco si se inserta al lado                                                                                                                                                                                                                                                                                                                    | + Columna a la izquierda / derecha (de qué columna sale el ancho), Quitar columna (a qué columna pasa el ancho) |
| `section`                                   | Filas del bloque (lista); en Totales, además, sus celdas laterales                                                                                                                                                                                                                                                                                                                                                                                                                                                       | + Fila; en Totales + Celda lateral                                                                              |
| `fixed-row`                                 | **Cuándo se muestra**: reglas + «con esta referencia, la fila se ve / no se ve» (mockup `:207-230`, `:709`). **Celdas**: lista, clic selecciona                                                                                                                                                                                                                                                                                                                                                                          | Subir, Bajar, Duplicar, Eliminar, + Celda                                                                       |
| `group`                                     | **Banda** (muestras + «sin banda», `:232-240`). **Cambio y plazo**: sus celdas laterales, clic selecciona (`:245-253`). **Filas** con + Fila                                                                                                                                                                                                                                                                                                                                                                             | Subir, Bajar, Duplicar, Eliminar, + Grupo debajo                                                                |
| `item-row`                                  | **Cuándo se muestra**, igual que la fila fija                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Subir, Bajar, Duplicar, Eliminar, + Fila debajo                                                                 |
| `item-cell`                                 | **Contenido**: Texto / Variable / Logo / Vacío (`:144-148`); con Texto, el campo y las fichas `{{lookup}}`, `{{date}}`, `{{title}}`, `{{asesor}}` (`:151-155`); con Variable, variable, formato y de dónde sale (`:157-169`); siempre, «En la tarjeta» con el texto ya resuelto (`:170-173`). **Color**: fondo y texto, «auto» dice qué hereda («banda «cream»» / «rol «itemLabel»», `:740-741`). **Avanzado**: el rol de la columna (`itemValue`…), con «lo comparten N celdas»                                         | Vaciar, Escribir, Seleccionar su fila / su columna                                                              |
| `fixed-cell`, `group-aside`, `totals-aside` | Contenido y Color, como arriba. **Avanzado**: columnas que ocupa (`SpanEditor`, con «todas»), rol (`StyleSelect` + editar el rol)                                                                                                                                                                                                                                                                                                                                                                                        | Vaciar, Escribir, Quitar celda (si la fila tiene más de una)                                                    |
| `role`                                      | Fondo, texto (de la paleta), tamaño 10–28, peso (400/700/800/900), alineación, **ajuste de línea** (sin fijar / ajusta / no ajusta; §12.8) y «lo usan N celdas», clic recorre                                                                                                                                                                                                                                                                                                                                            | —                                                                                                               |
| Nodo desconocido                            | Qué es, por qué no se edita y el fragmento de JSON, en solo lectura (§10.3)                                                                                                                                                                                                                                                                                                                                                                                                                                              | Quitar                                                                                                          |

Viendo una versión que no es el borrador, **todo el inspector es de solo
lectura**: los mismos valores, sin controles (§10.6).

### 4.d Menú contextual

Clic derecho sobre la capa (`preventDefault`), o `Shift+F10` / tecla Menú con
el lienzo enfocado, abre un `role="menu"` junto a la selección, con las
acciones de su tipo (la columna «Acciones» de §4.c) y los atajos a la derecha.
Flechas recorren, `Enter` ejecuta, `Escape` cierra y devuelve el foco al
lienzo. En una celda de ítem, las acciones de fila se ofrecen agrupadas bajo
«Fila «GRUA»», como en el mockup (`:956-959`). Es un atajo: nada de lo que
ofrece falta en el inspector.

### 4.e Escribir en la celda

Doble clic, `Enter` o `F2` sobre una celda de **texto** abre un `<textarea>`
posicionado en la capa exactamente sobre el `<td>`, con la tipografía que
`resolveCellStyle` (`style.ts:79`) le daría a esa celda. Muestra el **texto
crudo** con sus `{{tokens}}`; la tarjeta de abajo se actualiza en vivo (el alto
de la fila puede cambiar y la capa se reubica).

- `Enter` confirma; **`Escape` cancela** y restaura el texto de antes (el mockup
  confirma con los dos, `:978`); `Tab`/`Shift+Tab` confirman y pasan a la celda
  siguiente/anterior.
- Una sesión de escritura es **un solo paso** de deshacer (§5).
- Sobre una celda de variable, `Enter` enfoca el selector de variable del
  inspector; sobre logo o vacía, el selector de contenido.

### 4.f Arrastrar: filas, grupos y bordes de columna

- **⠿ de fila**: `usePointerGesture` (`@/hooks/use-pointer-gesture.ts:35`), el
  mismo que ya usa el arrastre de fases (`use-flow-drag-group.ts:87-122`), con
  hit-test contra los rectángulos de la capa. Una fila de ítem sólo se mueve
  dentro de su grupo (como el mockup, `:1116`): otro grupo puede tener otras
  celdas laterales y la fila no le encajaría. Una fila fija, dentro de su
  bloque.
- **Barra de grupo**: reordena grupos entre sí.
- **Borde de columna** en la regla (mockup `:83`, `:1043-1056`): cambia el ancho
  de las dos columnas vecinas, redondeado al píxel en coordenadas de la tarjeta
  (divide por la escala), con el mínimo de 20 px.
- **Mientras dura el gesto**, la tarjeta se redibuja con una definición de
  vista previa que **no entra al historial**; al soltar se despacha una sola
  acción (el criterio de `use-editor-doc.ts:110-113`: «un arrastre es UN paso»).
  Soltar en el mismo lugar no gasta paso (`:79-84`).

### 4.g Qué le pasa a la selección

| Evento                                             | Selección                                                                                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deshacer / rehacer                                 | Vuelve la que había **cuando se hizo ese paso** (`selectionBefore` al deshacer, `selectionAfter` al rehacer). Si no resuelve, el ancestro más cercano que exista |
| Eliminar lo seleccionado                           | Hermano siguiente → anterior → padre                                                                                                                             |
| Duplicar                                           | La copia                                                                                                                                                         |
| Mover (arrastre o `Alt+↑/↓`)                       | Sigue sobre lo movido (la dirección es por id)                                                                                                                   |
| Cambiar de pestaña de origen                       | Cada origen recuerda la suya; al volver, se restaura                                                                                                             |
| Ver una versión (solo lectura)                     | Se vacía al entrar; «Volver a editar el borrador» restaura la del borrador                                                                                       |
| Guardar borrador                                   | Se conserva                                                                                                                                                      |
| Publicar · Descartar borrador · Cargar versión     | Se vacía: el documento lo reemplazó una operación del servidor (y el historial también se vacía, §5)                                                             |
| Recargar la página                                 | Se pierde. El origen sí vuelve, por la URL (`?origen=`, §12.10)                                                                                                  |
| La fila seleccionada se oculta al editar una regla | Se conserva; el lienzo ya no la puede marcar y la franja de ocultas la resalta                                                                                   |

La selección se muestra con un anillo doble en la capa (afuera
`--color-copper`, adentro `--color-white`): tiene que verse sobre cualquier
color de la paleta de la tarjeta, que es dato y puede ser azul.

---

## 5. Deshacer y rehacer

Hoy no hay. El precedente del repo es el editor de imágenes de compartir:
`useEditorDoc` (`share/editor/hooks/use-editor-doc.ts`), un reducer con
pasado/presente/futuro, 50 pasos (`:8`) y la selección **fuera** del documento
(`:114-116`). Este plan lo sigue, en `lib/card-templates/history.ts` (puro, con
test), con tres diferencias: **uno por origen** (un `Map`, para que cambiar de
pestaña no pierda nada), **la selección viaja con cada paso** (§4.g) y
**coalescencia** explícita.

```ts
interface HistoryEntry {
  definition: QuoteCardDefinition
  selectionBefore: NodeAddress
  selectionAfter: NodeAddress
  label: string // «mover «GRUA»», para el tooltip y el anuncio
  coalesceKey?: string // «text:item-cell:segundo-pago/grua/label»
}
```

**Entra al historial**: toda mutación de la definición. Un paso por gesto:

| Gesto                                                                       | Pasos                                                                                                                                  |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Clic en una muestra de color, un segmento, un checkbox; elegir en un select | 1                                                                                                                                      |
| Agregar, quitar, duplicar, mover (botón, menú o `Alt+↑/↓`)                  | 1                                                                                                                                      |
| Arrastrar ⠿, barra de grupo o borde de columna                              | 1, al soltar                                                                                                                           |
| Escribir (en la celda o en un campo del inspector)                          | 1 por sesión: se coalescen los cambios con la misma `coalesceKey` hasta que el campo pierde el foco, se confirma o cambia la selección |
| `+`/`−` sobre una columna                                                   | 1 por pulsación; las repeticiones de tecla mantenida (`e.repeat`) se coalescen                                                         |
| «Descartar» (volver al último guardado)                                     | 1: **se puede deshacer**, así que no pide confirmación                                                                                 |

**No entra**: selección, hover, escala, «ocultas», secciones abiertas del
inspector, la pestaña de origen, ver una versión. Tampoco las operaciones del
servidor, que tienen su propia regla:

| Operación                         | Historial                                                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Guardar borrador                  | Se conserva; la marca de «guardado» pasa al presente. Deshacer después de guardar vuelve a dejar cambios sin guardar |
| Publicar                          | Se vacía (el borrador pasó a ser una versión)                                                                        |
| Descartar borrador (servidor)     | Se vacía, después de la confirmación de hoy (`card-templates-admin.tsx:189-199`)                                     |
| Cargar una versión en el borrador | Se vacía, después de la confirmación de hoy (`:161-176`)                                                             |
| Recargar                          | Se pierde (con el aviso de `beforeunload` si había cambios)                                                          |

Reglas del reducer, todas con test: una acción que no cambia nada no gasta paso
(como `use-editor-doc.ts:79-84`); cualquier acción nueva vacía el futuro
(`:86-90`); tope de **100** pasos por origen (las mutaciones son inmutables y
comparten las ramas que no tocan, así que el costo es proporcional a lo
cambiado, no al tamaño de la definición). «Hay cambios sin guardar» es
`diffCardDefinition(guardado, presente).length > 0` (`diff.ts:56-63`), el mismo
cálculo de hoy (`card-templates-admin.tsx:93-96`): deshacer hasta lo guardado
deja la pantalla limpia.

En la UI: ↶ y ↷ en el encabezado (el mockup no los tiene), con tooltip
«Deshacer: mover «GRUA» (Ctrl+Z)», deshabilitados cuando no hay paso, y el
anuncio «Deshecho: mover «GRUA»» en la región `aria-live` (§6).

---

## 6. Teclado

No es opcional: todo lo que hace el ratón tiene equivalente, y la pantalla es
operable de punta a punta sin ratón **desde el commit que retira los paneles**
(el 6), no desde el último.

**Modelo de foco.** El lienzo es **una sola parada de `Tab`**: un contenedor
`role="grid"` con `aria-activedescendant` apuntando al elemento de la capa que
representa la selección (el patrón del buscador global,
`global-search-panel.tsx:181`, `:197`). Cada elemento de la capa tiene
`role="gridcell"`/`"row"`, `aria-colindex`, `aria-colspan`/`aria-rowspan`
(salen de `layoutOf`) y un nombre accesible completo: «Monto, fila GRUA, grupo
Segundo pago: 350 $». Las instrucciones van en un `sr-only` con
`aria-describedby` y los cambios en una región `aria-live="polite"`, como el
arrastre de fases (`flow-list.tsx:156-165`). Orden de tabulación: encabezado →
pestañas de origen → barra del lienzo → lienzo → inspector → franja de ocultas.

**Niveles.** Las flechas se mueven en el nivel de lo seleccionado; `Enter` baja
un nivel, `Escape` sube uno:

| Nivel          | ↑ ↓                                                                                           | ← →                        | `Enter` / baja               | `Escape` / sube   |
| -------------- | --------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------- | ----------------- |
| Celda          | Espacial, por la matriz de `layoutOf`                                                         | Espacial                   | Escribir (texto) o inspector | Su fila           |
| Fila           | Fila anterior/siguiente, **incluidas las ocultas** (se anuncian «oculta con esta referencia») | —                          | Primera celda                | Su grupo o bloque |
| Grupo / bloque | Anterior/siguiente, **incluidos los grupos sin filas**                                        | —                          | Primera fila                 | Resumen           |
| Columna        | —                                                                                             | Columna anterior/siguiente | Primera celda de la columna  | Resumen           |
| Resumen        | —                                                                                             | —                          | Primera celda                | —                 |

**Atajos** (resueltos por una función pura, `resolveCardEditorKey`, como
`share/editor/lib/keyboard.ts:59-121`, con test):

| Tecla                                        | Hace                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Shift+Espacio` / `Ctrl+Espacio`             | Desde una celda: selecciona su fila / su columna (la convención de planilla)                                          |
| `Enter`, `F2`                                | Escribir en la celda de texto (§4.e)                                                                                  |
| `Alt+↑` / `Alt+↓` (`Alt+Inicio` / `Alt+Fin`) | Mover la fila o el grupo seleccionado (desde una celda, mueve su fila) un lugar (al extremo)                          |
| `+` / `−` (con `Mayús`, de a 10)             | Columna seleccionada: ancho ±1 px, la vecina compensa. Por `e.code` (`Equal`, `Minus`, `NumpadAdd`, `NumpadSubtract`) |
| `Supr` / `Retroceso`                         | Celda: vaciar. Fila o grupo: eliminar. Columna: quitar (el ancho a la vecina). Sin confirmación: se deshace           |
| `Ctrl/⌘+D`                                   | Duplicar fila o grupo                                                                                                 |
| `Shift+F10`, tecla Menú                      | Menú contextual (§4.d)                                                                                                |
| `Ctrl/⌘+Z`, `Ctrl/⌘+Mayús+Z`, `Ctrl+Y`       | Deshacer, rehacer                                                                                                     |
| `Ctrl/⌘+S`                                   | Guardar borrador (también con el foco en un campo del inspector)                                                      |
| `Inicio` / `Fin`, `Ctrl+Inicio` / `Ctrl+Fin` | Primera/última celda de la fila / de la tarjeta                                                                       |
| `?`                                          | Lista de atajos (reemplaza la línea de ayuda del mockup, `:116`)                                                      |

**Del ratón al teclado**, uno por uno:

| Ratón                         | Teclado                   | Teléfono (§8)                 |
| ----------------------------- | ------------------------- | ----------------------------- |
| Clic en una celda             | Flechas                   | Tocar la tarjeta o Estructura |
| Clic en ⠿ o en la barra       | `Shift+Espacio`, `Escape` | Estructura                    |
| Clic en la regla              | `Ctrl+Espacio`            | Resumen › Columnas            |
| Doble clic                    | `Enter`, `F2`             | Campo Texto de la hoja        |
| Clic derecho                  | `Shift+F10`, tecla Menú   | Acciones de la hoja           |
| Arrastrar ⠿ o la barra        | `Alt+↑/↓`                 | Subir / Bajar                 |
| Arrastrar el borde de columna | `+` / `−`                 | −/+ del inspector de columna  |
| Clic fuera de la tarjeta      | `Escape` hasta el resumen | ✕ de la hoja                  |

**Anuncios** (`aria-live`): los movimientos con la forma de
`use-flow-drag-group.ts:58-65` (««GRUA» ahora en la posición 2 de 6 de Segundo
pago»); los anchos («Monto 118 px, Descripción 282 px»); deshacer y rehacer;
«Solo lectura: cargá esta versión en el borrador para editarla» cuando se
intenta mutar viendo una versión.

**Guardas y conflictos.** Los atajos no corren con el foco en un campo
(`isEditableTarget`, `share/editor/lib/keyboard.ts:14-24`), salvo `Ctrl/⌘+S` y
`Escape`, ni con un modal abierto. `Ctrl+D` es el favorito del navegador: el
editor de compartir ya lo toma (`:77-79`). **No se usa `Alt+←/→`**: en Chrome
de Windows y Linux es «atrás/adelante», y un `preventDefault` que falle se lleva
al admin de la pantalla; por eso el ancho va con `+`/`−`.

---

## 7. Guardado

### 7.a Explícito, y qué lo protege

Según la decisión 3. Lo que cambia respecto de hoy:

- **Encabezado**: ↶ ↷ · «Descartar» (vuelve al último guardado; se deshace) ·
  «Guardar borrador» · «Publicar». Las reglas de habilitado de hoy se quedan:
  Guardar pide cambios, sin errores y sin trabajo en curso (`:286`); Publicar
  pide borrador guardado, sin cambios locales y sin errores (`:295-306`), con
  el mismo motivo en el tooltip.
- **«Descartar borrador»** (el del servidor, `:273-282`) se muda a Resumen ›
  Versiones, junto al borrador, con su confirmación de hoy.
- **Memoria por origen**: el hook guarda un historial por origen, así que
  cambiar de pestaña no pierde nada, y el punto de la pestaña pasa a decir la
  verdad: «este origen tiene cambios sin guardar en esta pestaña».
- **`beforeunload`** con cambios sin guardar en **cualquier** origen, y el ←
  pasa por `useConfirm` («Tenés cambios sin guardar en USA y China…»).
- **`Ctrl/⌘+S`**.
- **Después de guardar bien**, `router.refresh()` como hoy (`:141`). La
  resincronización con el servidor distingue dos casos que hoy son uno
  (`:85-91`): si lo que volvió es lo mismo que el presente, sólo se mueve la
  marca de guardado y el historial sigue; si es otra cosa (otra pestaña, otro
  admin), no pisa el trabajo local y muestra el aviso de §7.c.

### 7.b Qué ve el usuario con un borrador y cotizaciones ya emitidas

- **Chips del encabezado**: «v3 publicada · 40 cotizaciones» (`badge
badge-pine`) y, si hay, «Borrador guardado» (`badge` sin color) o «N cambios
  sin guardar» (ámbar). El conteo sale de la decisión 5.
- **La línea del borrador** (`card-template-draft-notice.tsx`, arriba del
  lienzo) deja de ser sólo un conteo de campos: «Lo que se exporta hoy es la
  v3. Este borrador no cambia ninguna cotización mientras no lo publiques.»
- **El modal de publicar** agrega, arriba del antes/después: «Las 214
  cotizaciones de USA que existen hoy **no cambian** al publicar: cada una
  conserva la versión con la que se guardó por última vez (40 con la v3).
  Desde que publiques, las nuevas —y las existentes cuando alguien las vuelva a
  guardar— salen con la v4.» La segunda mitad es la decisión 12 dicha en voz
  alta.
- Los conteos cuentan lo que el admin puede leer por RLS, o sea sin la
  papelera. Para la publicada v1, suma las de `card_template_version_id` nulo,
  que resuelven a la v1 (`card-template-versions.ts:121-126`).

### 7.c Dos pestañas

Según la decisión 4 (a). Tres piezas:

1. **La huella**: `draft-digest.ts` calcula un sha256 de la definición
   serializada con claves ordenadas (canónica: no depende del orden en que
   `jsonb` las devuelva). El cliente la calcula sobre el borrador que bajó
   del servidor; la action, sobre el que lee al guardar.
2. **La action**: `saveCardTemplateDraft`, `loadCardTemplateVersionIntoDraft` y
   `discardCardTemplateDraft` reciben `expectedDraft?: { id: string | null;
digest: string | null; force?: boolean }`. Si el borrador vigente no es el
   esperado —otro contenido, apareció uno donde no había, o desapareció—
   devuelven «El borrador de USA cambió desde que abriste esta pestaña
   (guardado por Ana hace 3 min).» El control de la publicada que ya existe
   (`:69-83`) queda igual y va primero.
3. **El aviso temprano**: después de cada operación exitosa, la pestaña
   publica `{ origen, huella, publicada }` en un
   `BroadcastChannel('ip:card-templates')`; las otras pestañas del mismo
   navegador comparan con su base y muestran una banda persistente (`role="status"`)
   sin esperar a que el admin intente guardar.

Qué ve el que llega segundo: una banda con «Otra pestaña guardó el borrador de
USA. Tus cambios siguen acá.» y dos salidas: «Recargar» (pierde lo suyo, con
confirmación) y «Guardar igual» (pisa, con confirmación, `force: true`). Hoy
ese mismo usuario no ve nada y pisa sin saberlo.

---

## 8. Teléfono a 390 px

Según la decisión 7: versión reducida, con el corte en `lg` (1024), el de
`FilterShell` que ya usó Guías (`guias-plan.md` §7), no los 900 del mockup
(`:780`).

```
┌──────────────────────── 390 px ────────────────────────┐
│ [←]  COTIZACIÓN · CONFIGURACIÓN                   [⋯]  │ fila 1 · 44 px
│      Plantillas de la tarjeta                          │
│ [↶] [↷]   • 3 cambios sin guardar        [Guardar]    │ fila 2 · 44 px (Descartar y Publicar en ⋯)
│ USA •  │  China  │  Oficina                            │ pestañas · 44 px
├────────────────────────────────────────────────────────┤
│ Referencia: TOYOTA RAV4 XLE HYBRID 2021 · 17 sep       │
│ ┌─ la tarjeta, al ancho (≈ 37 %) ───────────────────┐  │ vista previa; tocar = selecciona la fila más cercana
│ └───────────────────────────────────────────────────┘  │
│ [ Ajustar │ 100 % ]                 960 × 742 px       │
│ ESTRUCTURA                                             │
│ ▸ Encabezado · 2 filas                                 │ 44 px c/u
│ ▾ Primer pago · Paralelo · 2 días                      │
│     Remate (costo aprox.)                  17,450 $    │
│     Cuenta especial USA          oculta con esta ref.  │
│ ▸ Segundo pago · 5 filas                               │
│ ▸ Totales · 2 filas     ▸ Pie · 2 filas                │
│ [ + Grupo ]                                            │
└────────────────────────────────────────────────────────┘
  Hoja inferior (Drawer side="bottom" handle, 85dvh): el inspector del nodo
```

**Qué sí se puede**: todo lo que hace el inspector —contenido, colores, reglas,
roles, columnas que ocupa, ancho con −/+, agregar, quitar, duplicar, subir y
bajar—, guardar, publicar (el modal ya apila el antes/después por debajo de
`lg`, `card-template-publish-modal.tsx:119`, y cada tarjeta scrollea en X,
`card-template-preview.tsx:38`), ver y cargar versiones, deshacer y rehacer.

**Qué no, y su reemplazo**: arrastrar ⠿ → Subir/Bajar en la hoja; arrastrar el
borde de columna → −/+ en el inspector de columna; doble clic → el campo Texto
de la hoja; clic derecho → las acciones de la hoja; la regla sobre la tarjeta →
Resumen › Columnas. Con un teclado físico, los atajos de §6 andan igual.

**Por qué**: al 37 % cada fila mide unos 13 px y ninguna celda llega a 44 × 44;
tocar la tarjeta para elegir una celda sería lotería. La tarjeta se queda como
vista previa y localizador, y **Estructura** —las mismas direcciones de §4.b,
en lista, con las filas ocultas y los grupos vacíos incluidos— es la forma de
llegar a cada cosa con el pulgar.

- **Responsive por CSS** para el layout (`hidden lg:flex` para el inspector
  lateral y la regla; `lg:hidden` para Estructura). **Por JS**, sólo una cosa:
  abrir la hoja al seleccionar, con `useMediaQuery('(min-width: 1024px)')`
  (`src/hooks/use-media-query.ts:13`), que en los tests de jsdom necesita el
  stub de `matchMedia`.
- **La hoja** es `Drawer side="bottom" handle` (`drawer.tsx:63-91`,
  `max-h-[85dvh]` `:188`), con «Listo» de ancho completo al pie.
- **Shell en `h-dvh`**.
- **Áreas táctiles**: ←, ⋯, ↶, ↷, Guardar, pestañas, filas de Estructura,
  controles de la hoja: `h-11`/`min-h-11`/`size-11`. Las muestras de color de
  la hoja, 44 × 44 (en escritorio, las 26 × 26 del mockup, `:818`).

**Verificación a 390 × 844**: el snippet de `guias-plan.md` §7, que lista todo
`button, a, input, select, textarea, [role="menuitem"]` visible con
`getBoundingClientRect()` menor a 44 × 44 (sólo puede aparecer el cierre de la
hoja, cuya área está en un `::after`) y `document.documentElement.scrollWidth
<= 390`.

---

## 9. Traducción de color

### 9.a Método

**43 literales de color, 251 usos** en el mockup (21 hex y 22 `rgba`),
extraídos con un script sobre `Plantillastarjeta.dc.html` y medidos por
distancia RGB euclidiana. El mockup es **sólo oscuro**, así que todo se mide
contra los valores oscuros de `globals.css` (`:257-285`) — el método de
`TOKENS.md`. Desempate: el token que conmuta con el tema gana.

**La tarjeta no entra en esta tabla.** Sus colores son `definition.palette`:
dato de la plantilla, hex por diseño y sin modo oscuro
(`docs/plantillas-cotizacion.md:1186`, `:1191-1195`). Lo mismo los lugares del
editor que **muestran** un color de la paleta (la barra de banda del gutter,
`:577`; las muestras, `:818`): pintan `palette[token]` con `style`, el patrón de
`ColorTokenSelect` hoy (`field-controls.tsx:186-189`) y de `TagPill` con los
rubros. §9.c.

### 9.b Tabla

| Literal                                       | Usos  | Líneas del mockup                                     | Rol                                                                                                                                         | Token                                                                         | Nota                                                                                                                                                       |
| --------------------------------------------- | ----- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#313847`                                     | 37    | `:31, 33, 43, 50, 62, 65, 129, 135, 144, 150, …, 917` | Bordes y filetes                                                                                                                            | `--color-line`                                                                | Exacto · ya                                                                                                                                                |
| `#9099ab`                                     | 37    | `:64, 69, 81, 116, 131, …, 931`                       | Kickers, texto secundario, ⠿ en reposo (`:560`), pestaña inactiva (`:841`)                                                                  | `--color-ink-faint`                                                           | Exacto · ya. **Excepción**: la línea de ayuda sobre la mesa (`:116`) va en `--color-ink-soft`: `ink-faint` claro sobre `paper-dim` claro da 3.74:1         |
| `#1b202b`                                     | 26    | `:31, 50, 129, 144, …, 855, 917`                      | Encabezado, pestañas, campos, gutter (`:555`), regla (`:855`)                                                                               | `--color-paper-soft`                                                          | Exacto · ya                                                                                                                                                |
| `#465fff`                                     | 25    | `:46, 150, 153, 228, 242, …, 917`                     | Publicar, foco, contorno de selección (`:534`, `:591`), subrayado de pestaña (`:841`), `accent-color`, barra del bloque Encabezado (`:566`) | `--color-copper`                                                              | Exacto · ya. Borde y relleno, nunca texto                                                                                                                  |
| `#c8cfdb`                                     | 22    | `:33, 43, 65, 82, …, 939`                             | Botones secundarios, valores, chip de referencia                                                                                            | `--color-ink-soft`                                                            | Exacto · ya                                                                                                                                                |
| `#f5f7fa`                                     | 17    | `:29, 43, 45, 135, …, 917`                            | Texto principal                                                                                                                             | `--color-ink`                                                                 | Exacto · ya                                                                                                                                                |
| `#3e4658`                                     | 10    | `:21, 45, 127, 170, 228, 254, 283, 577, 931, 936`     | Borde fuerte, agarradera de la hoja, punteados, grupo sin banda en el gutter (`:577`), menú                                                 | `--color-line-strong`                                                         | Exacto · ya                                                                                                                                                |
| `#232936`                                     | 10    | `:33, 43, 65, 135, 153, 214, 221, 248, 931, 936`      | ←, chips, selects de reglas, menú                                                                                                           | `--color-surface`                                                             | Exacto · ya                                                                                                                                                |
| `#9cb9ff`                                     | 8     | `:17, 35, 153, 228, 254, 560, 751, 872`               | Enlaces, kicker, fichas `{{token}}`, «+ Condición», «+ Fila», ⠿ seleccionado                                                                | `--color-copper-ink`                                                          | Exacto · ya. El kicker es `kicker text-(--color-copper-ink)`, no `.kicker` a secas (`globals.css:726-728`, `text-brand-500`), como en Guías                |
| `#151922`                                     | 6     | `:15, 21, 29, 62, 876, 878`                           | Fondo, barra del lienzo, hoja, inspector                                                                                                    | `--color-paper`                                                               | Exacto · ya                                                                                                                                                |
| `#ffb95e`                                     | 6     | `:54, 107, 294, 612, 867, 926`                        | **Dos roles**. Texto: `:107`, `:294`, `:867`, `:926`. Relleno: punto de pestaña `:54`, barra del bloque Totales `:612`                      | Texto → `--color-amber-ink`; relleno → `--color-amber`                        | Texto: exacto · ya. Relleno: **fila nueva por rol** (regla `-ink` de `CLAUDE.md`: el hue base manda en puntos)                                             |
| `#32d583`                                     | 5     | `:41 ×2, 625, 926, 930`                               | Texto de «v1 publicada» (`:41`, `:930`) y de «sin errores» (`:926`); punto del chip (`:41`) y barra del bloque Pie (`:625`)                 | Texto → `--color-pine-ink` (vía `badge badge-pine`); relleno → `--color-pine` | Texto: exacto · ya. Relleno: **fila nueva por rol**; precedente en la misma pantalla, `bg-(--color-pine)` (`card-templates-admin.tsx:242`)                 |
| `#fda29b`                                     | 4     | `:219, 380, 922, 939`                                 | ✕ de una regla, «Eliminar», Σ que no cierra, ítem peligroso del menú                                                                        | `--color-rust-ink`                                                            | Exacto · ya                                                                                                                                                |
| `#2b3240`                                     | 3     | `:45, 135, 153`                                       | Fondo de «Guardar», hovers                                                                                                                  | `--color-surface-2`                                                           | Exacto · ya                                                                                                                                                |
| `#ffffff`                                     | 2     | `:46, 827`                                            | Texto sobre copper                                                                                                                          | `--color-white` (lo pone `.btn-copper`, `globals.css:385-387`)                | Exacto · ya                                                                                                                                                |
| `#333c4d`                                     | 1     | `:45`                                                 | Hover de «Guardar»                                                                                                                          | `--color-surface-3`                                                           | Exacto (`globals.css:263`) · **fila nueva**                                                                                                                |
| `#3641f5`                                     | 1     | `:46`                                                 | Hover de «Publicar»                                                                                                                         | `--color-copper-dark` vía `.btn-copper`                                       | Exacto · ya                                                                                                                                                |
| `#10141f`                                     | 1     | `:61`                                                 | La mesa detrás de la tarjeta                                                                                                                | `--color-paper-dim`                                                           | Exacto (`globals.css:260`) · **fila nueva**. En claro es `#f0f2f5`: una mesa gris clara alrededor de la tarjeta blanca                                     |
| `#c2d6ff`                                     | 1     | `:18`                                                 | `a:hover` genérico                                                                                                                          | —                                                                             | N/A · ya                                                                                                                                                   |
| `#cccccc`                                     | 1     | `:480`                                                | Caída del renderer del mockup para un token de paleta desconocido                                                                           | —                                                                             | **N/A: dato de la tarjeta.** El renderer real tiene la suya (`style.ts:19-20`)                                                                             |
| `#ffffff00`                                   | 1     | `:851`                                                | Fondo de la grilla del mockup                                                                                                               | —                                                                             | **N/A**: el fondo de la tarjeta es el `background: '#ffffff'` del renderer (`quote-card.tsx:290`)                                                          |
| `rgba(50,213,131,.35)` + `rgba(2,122,72,.15)` | 2 + 2 | `:41, 930`                                            | Borde y fondo de «Publicada»                                                                                                                | `badge badge-pine`                                                            | Ya                                                                                                                                                         |
| `rgba(70,95,255,.16)`                         | 2     | `:751, 872`                                           | Chip «auto» activo, «Ocultas» activo                                                                                                        | `--color-copper-soft`                                                         | Ya                                                                                                                                                         |
| `rgba(70,95,255,.12)`                         | 2     | `:544, 917`                                           | Campo de escritura sobre una celda fija, columna seleccionada                                                                               | `--color-copper-soft`                                                         | **Fila nueva** (oscuro .20)                                                                                                                                |
| `rgba(70,95,255,.14)`                         | 1     | `:600`                                                | Campo de escritura sobre una celda de ítem                                                                                                  | `--color-copper-soft`                                                         | **Fila nueva**                                                                                                                                             |
| `rgba(70,95,255,.22)`                         | 1     | `:555`                                                | Gutter seleccionado                                                                                                                         | `--color-copper-soft`                                                         | **Fila nueva**                                                                                                                                             |
| `rgba(70,95,255,.45)`                         | 1     | `:83`                                                 | Hover del tirador del borde de columna                                                                                                      | `bg-(--color-copper)/45`                                                      | **Fila nueva**: el idioma `/N` de `TOKENS-claro.md:83`                                                                                                     |
| `rgba(70,95,255,.35)`                         | 1     | `:819`                                                | Anillo de la muestra activa                                                                                                                 | `ring-(--color-copper)/35`                                                    | **Fila nueva**                                                                                                                                             |
| `rgba(70,95,255,.18)`                         | 1     | `:150`                                                | Anillo de foco del campo de texto                                                                                                           | —                                                                             | **N/A**: lo pone `.input:focus` (`--shadow-focus-ring`, `globals.css:441-446`)                                                                             |
| `rgba(240,68,56,.14)`                         | 2     | `:219, 380`                                           | Hover de acciones destructivas                                                                                                              | `--color-rust-soft`                                                           | **Fila nueva** (oscuro .15)                                                                                                                                |
| `rgba(240,68,56,.4)`                          | 1     | `:380`                                                | Borde de «Eliminar»                                                                                                                         | `border-(--color-rust-ink)/40`                                                | **Fila nueva**: el `/40` de `.badge.badge-rust` (`globals.css:722-724`)                                                                                    |
| `rgba(255,185,94,.4)` + `rgba(247,144,9,.12)` | 1 + 1 | `:867`                                                | Borde y fondo de «N cambios sin guardar»                                                                                                    | `border-(--color-amber-ink)/40` + `bg-amber-50 dark:bg-amber-500/15`          | **Filas nuevas**: el par del chip «Privada» (`TOKENS-claro.md:63-67`). `amber-ink` sobre ese fondo: 4.96:1 claro, 7.94:1 oscuro                            |
| `rgba(255,185,94,.35)` + `rgba(247,144,9,.1)` | 1 + 1 | `:926`                                                | Caja de avisos de validación                                                                                                                | Ídem                                                                          | **Filas nuevas**; colapsan al mismo par                                                                                                                    |
| `rgba(50,213,131,.3)` + `rgba(2,122,72,.12)`  | 1 + 1 | `:926`                                                | Caja «sin errores»                                                                                                                          | `border-(--color-pine-ink)/40` + `bg-(--color-pine-soft)`                     | **Filas nuevas**: el par de `.badge.badge-pine` (`globals.css:714-716`). 7.56:1 oscuro, 5.13:1 claro                                                       |
| `rgba(255,255,255,.14)`                       | 1     | `:819`                                                | Borde de la muestra inactiva                                                                                                                | `--color-line`                                                                | **Fila nueva por rol**: un blanco al 14 % desaparece en claro. Precedente: `ColorTokenSelect` (`field-controls.tsx:187`)                                   |
| `rgba(21,25,34,.82)`                          | 1     | `:107`                                                | Fondo de la etiqueta «OCULTA» sobre la tarjeta                                                                                              | —                                                                             | **N/A con la decisión 2 (a)**: no hay etiqueta sobre la tarjeta; en la franja, la fila oculta usa `badge` sin color. Con (b) sería `bg-(--color-paper)/82` |
| `rgba(10,13,20,.55)`                          | 1     | `:121`                                                | Fondo detrás de la hoja                                                                                                                     | —                                                                             | **N/A**: lo pinta `Drawer`                                                                                                                                 |
| `rgba(0,0,0,.45)`, `rgba(0,0,0,.5)`           | 1 + 1 | `:876, 936`                                           | Sombras de la hoja y del menú                                                                                                               | —                                                                             | **N/A**: no son color (la de `Drawer`; `shadow-lg` en el menú, precedente `contactos/components/empresa-ficha/ficha-header.tsx:104`)                       |

### 9.c Excluidos: son datos de la plantilla

- **`card-defs.js`: 21 hex, 33 usos** (`:8-12`, `:156`, `:249`): son
  `definition.palette` de las tres v1 (coinciden con `seed/*.ts`). Viven en la
  base, no en código.
- **La barra de banda del gutter** pinta `palette[group.band]` (mockup `:577`) y
  **las muestras** pintan `palette[token]` (`:818`): `style={{ background }}`
  con un valor de la paleta, como `ColorTokenSelect` hoy.
- **Los hex de dato que hoy están sueltos en componentes** —el color por
  defecto de uno nuevo, `#cccccc` (`palette-panel.tsx:42`); las caídas de
  muestra, `#ffffff` y `#fff` (`field-controls.tsx:188`, `:225`); y el
  `#000000` de `normalizeHexColor` (`:53`)— se mudan a una constante de
  `lib/card-templates/palette-defaults.ts`. Así el criterio «cero hex en los
  componentes del editor» se puede verificar con un `grep` sin excepciones.

### 9.d Resumen

- **Tokens nuevos en `globals.css`: cero.** Los 43 literales colapsan a tokens,
  a clases que existen (`.btn-copper`, `.badge.badge-pine`, `.input`) o a los
  idiomas `/N` ya documentados, o son N/A.
- **Filas nuevas en `TOKENS.md`**, en una sección «Plantillas de la tarjeta
  (zona oscura del editor)» (commit 1): **25** — 2 hex exactos (`#333c4d`,
  `#10141f`), 2 N/A de dato (`#cccccc`, `#ffffff00`), 19 `rgba` y 2 «por rol»
  (`#ffb95e` y `#32d583` como relleno).
- **Ya tienen fila: 20 de los 43** (17 hex y 3 `rgba`).
- **`TOKENS-claro.md`: nada.** El mockup no tiene zona clara de UI; la única
  superficie clara es la tarjeta, que es dato.

### 9.e Lo que se va con los paneles

El editor de hoy pinta **texto con hues base** en 16 lugares:
`text-(--color-rust)` en `card-templates-admin.tsx:226`, `:258`, `:278`;
`card-template-editor.tsx:36`, `:44`; `columns-panel.tsx:94`, `:144`, `:213`;
`field-controls.tsx:421`, `:467`; `groups-panel.tsx:219`, `:288`;
`fixed-rows-panel.tsx:123`; `palette-panel.tsx:96`; `publish-modal.tsx:86`; y
`text-(--color-copper)` en `history-list.tsx:82`. Más `OriginTabs` (decisión 9),
dos `color-mix` inline (`card-templates-admin.tsx:249-252`, los dos avisos) y
`--viz-status-warn`, que es un token de gráficos. Todo pasa a `-ink` o
desaparece con su panel.

---

## 10. Casos no felices, uno por uno

| #   | Caso                                                                           | Hoy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | En el rediseño                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Cómo se verifica                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Plantilla sin elementos**                                                    | Valida: ninguna regla exige filas (grupos, encabezado, totales y pie pueden quedar vacíos, `card-template-validate.ts:143-179`). La vista previa dibuja una tabla de alto cero y, si se publicara, el rasterizador fallaría por `scrollHeight === 0` (`quote-card-rasterizer.tsx:42-47`): el asesor no podría compartir ninguna cotización nueva del origen                                                                                                                                                                                                                                                                                                                                                                                      | El lienzo muestra un estado vacío en la mesa, «La tarjeta no tiene filas», con «+ Grupo» y «+ Fila de encabezado». El resumen lo lista como diagnóstico del editor. **Publicar se deshabilita** con ese motivo; guardar el borrador, no. Es un diagnóstico de la pantalla, no una regla nueva de `validateCardDefinition` (§1)                                                                                                                                                                                                    | Eliminar todas las filas: estado vacío y Publicar deshabilitado con el motivo; `Ctrl+Z`: vuelve todo                                                                                                                                               |
| 1b  | **Grupo sin filas** (derivado del 1)                                           | `addGroup` crea `rows: []` (`groups.ts:65-71`) y el renderer no lo emite (`quote-card.tsx:219-221`): desaparece de la vista previa, y sólo el panel lo muestra                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | No hay nada que pintar en la tarjeta: el gutter muestra un marcador fantasma «Tercer pago · sin filas: no se dibuja» con «+ Fila», y la franja de ocultas lo incluye. Seleccionable con ratón y teclado (§6)                                                                                                                                                                                                                                                                                                                      | «+ Grupo»: aparece el fantasma, seleccionado                                                                                                                                                                                                       |
| 2   | **Un elemento que quedó fuera del lienzo**                                     | Cuatro formas: (a) una celda cuyo `span` nombra una columna que ya no existe — pasa al quitar una columna, que a propósito no arregla spans (`columns.ts:9-12`); el renderer la degrada a `colSpan` 1 (`grid.ts:22-24`) y corre a las demás; el validador lo marca (`card-template-validate.ts:335-337`). (b) Una fila que cubre más columnas que las que hay: el renderer emite `<td>` de más, la tabla se ensancha y el PNG, que captura `scrollWidth`, sale más ancho. (c) Una celda de ítem guardada para una columna que no existe: el renderer la **salta** (`quote-card.tsx:166`) y el validador **no la ve** (`:276-280` arma la cobertura desde las columnas). (d) La selección fuera de la vista, con la tarjeta escalada o desplazada | (a) y (b): la capa marca esas celdas con un contorno `--color-rust` y un distintivo; el ítem de Validación selecciona la celda; el inspector dice «Apunta a «exchange», que ya no existe» y ofrece «Ocupar hasta «rate»». (c): diagnóstico del editor «La fila «GRUA» guarda contenido para la columna «x», que no existe: no se dibuja», con «Quitar» (se deshace). (d): cada cambio de selección hace `scrollIntoView({ block: 'nearest' })` sobre el rectángulo de la capa                                                     | Quitar la columna «exchange» de USA: marcas en rojo y errores clicables. (c): borrador con una clave de celda inventada, cargado por SQL local                                                                                                     |
| 3   | **Una definición guardada con un tipo que el editor no conoce**                | Posible: el validador SQL controla las claves de **primer nivel** (`20260917190000_…sql:193-206`) pero no los `kind` anidados, y el TS tampoco (`checkContent`, `card-template-validate.ts:93-102`, sólo mira `value` y `text`). El renderer no revienta: un `Content` desconocido no pinta nada (el `switch` de `renderContent` no tiene `default`, `quote-card.tsx:44-65`) y una `HideRule` desconocida no oculta (`hide-rules.ts:27-44`). **Pero el editor de hoy la pisa**: `ContentEditor` es un `<select>` controlado sin esa opción (`field-controls.tsx:325-349`) y el primer toque la convierte en otra cosa                                                                                                                            | La dirección se resuelve igual, pero el nodo se marca **desconocido**: seleccionable, con inspector de solo lectura («Este elemento lo escribió una versión más nueva del editor o alguien por fuera: se conserva tal cual. Podés quitarlo, no editarlo.») y el JSON. Toda operación de `edit-ops.ts` conserva las claves que no conoce (test propio). Una clave de más en un nodo conocido —el `label` que el mockup le inventa a los grupos— también se conserva. Con `schema !== 1`, el editor abre **entero en solo lectura** | Borrador por SQL local con `{"kind":"image"}` en una celda y una `HideRule` `{"kind":"always"}`: el lienzo lo muestra, el inspector no lo deja editar, guardar otra cosa lo conserva byte a byte (`diffCardDefinition` sin entradas en esas rutas) |
| 4   | **Dos pestañas editando la misma plantilla**                                   | La segunda en guardar pisa en silencio (`20260917190000_…sql:392-402`, `card-template-actions.ts:69-83`). Si la otra publicó, sí avisa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | §7.c: huella en la action, aviso por `BroadcastChannel`, «Recargar» o «Guardar igual»                                                                                                                                                                                                                                                                                                                                                                                                                                             | Dos pestañas en USA: guardar en A, editar y guardar en B → la banda aparece en B antes de guardar, y guardar sin forzar se rechaza                                                                                                                 |
| 5   | **Texto largo que desborda su celda**                                          | Sólo un aviso por más de 200 caracteres (`card-template-validate.ts:97-101`). Con `wrap: false` (`nowrap`, `style.ts:172-177`) el texto se sale del `<td>` y se pisa con la vecina, en la vista previa y en el PNG; sin `wrap` o con `wrap: true`, la fila crece en alto y la tarjeta también                                                                                                                                                                                                                                                                                                                                                                                                                                                    | La capa mide cada `<td>` después de dibujar (`scrollWidth > clientWidth`, valores de layout que la escala no altera) y marca las que desbordan con «↔ +38 px». El inspector de esa celda ofrece las tres salidas: acortar, ajustar línea en su rol (dice cuántas celdas lo comparten) o ensanchar la columna. El crecimiento en alto se ve en vivo y en el `960 × alto` de la barra. Si el texto tiene `{{tokens}}`, avisa que depende de la cotización: con otra más larga puede no entrar                                       | USA, celda del encabezado con `wrap: false`: escribir 80 caracteres → distintivo, y activar el ajuste lo saca                                                                                                                                      |
| 6   | **Una versión publicada con cotizaciones vivas que alguien intenta modificar** | No hay camino: la tabla no tiene política de escritura y las RPC sólo tocan el borrador (§1). En pantalla, «Ver esta versión» ya es de solo lectura (`card-templates-admin.tsx:331-351`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Viendo una versión que no es el borrador: la tarjeta se selecciona para inspeccionar, pero el inspector no tiene controles, los ⠿ y la regla no se montan, los atajos que mutan anuncian «Solo lectura» y la banda arriba dice «Estás viendo la v2 (archivada). 37 cotizaciones se emitieron con ella y se siguen viendo así. Para cambiarla: «Cargar en el borrador», se edita una copia y se publica como v4.»                                                                                                                  | Ver la v1 en USA: `Supr`, `Alt+↑`, doble clic y arrastre no hacen nada y se anuncian; «Cargar en el borrador» abre el editor sobre la copia                                                                                                        |
| 7   | **Teléfono a 390 px**                                                          | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | §8                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | §8                                                                                                                                                                                                                                                 |
| 8   | **Sin cotización de referencia** (un origen nuevo)                             | La vista previa es un `EmptyState` (`card-template-preview.tsx:27-35`): sin tarjeta, no hay qué editar a mano                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | El lienzo arma un contexto de muestra desde el catálogo del origen (dinero 1.234, TC 9,60, porcentaje 4 %, textos con su rótulo, banderas en `true`) y lo rotula «Datos de muestra: no es una cotización real». El modal de publicar mantiene su texto de hoy                                                                                                                                                                                                                                                                     | Base local sin cotizaciones de Oficina: el lienzo de Oficina se dibuja con el rótulo                                                                                                                                                               |

**Un hueco del caso 5 que este frente no cierra**: el desborde se mide con la
cotización de referencia. Otra cotización con un título más largo puede
desbordar donde ésta no; el aviso de `{{tokens}}` lo dice, pero no lo prueba.

---

## 11. El retiro de los ocho paneles

**Es el riesgo principal del frente.** La estrategia, según la decisión 8:

1. **Commits 3 y 4**: todo lo que se puede probar sin pantalla —direcciones,
   layout, mutaciones, historial, teclado, diagnósticos— nace en `lib/` con
   tests. La pantalla no cambia.
2. **Commit 5**: la vista nueva nace **completa pero de solo lectura**, en
   `/configuracion/cotizacion/plantillas/lienzo`, sin enlaces. Se puede
   seleccionar todo, con ratón y con teclado, y el inspector muestra todo, sin
   controles. La pantalla de siempre sigue siendo la única que edita, intacta.
3. **Commit 6**: se conecta la edición, se borran los ocho paneles y la vista
   nueva pasa a la URL de siempre. **Un solo commit**, porque es el único punto
   en el que se puede pasar de una forma de editar a la otra sin que convivan.

**Por qué el commit 6 no pierde nada**: los inspectores componen **los mismos
controles** que componen los paneles. La tabla es la lista de verificación del
commit 6, fila por fila:

| Panel (hoy)          | Capacidad                                                                   | Dónde queda en el commit 6                                                        | Control que se reusa                                           |
| -------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1 Errores            | Ver los errores (`editor.tsx:34-50`)                                        | Resumen › Validación + contorno en la celda + conteo en el encabezado             | —                                                              |
| 2 Avisos             | Ver los avisos (`:51-64`)                                                   | Resumen › Validación                                                              | —                                                              |
| 3 Columnas           | Etiqueta (`columns-panel.tsx:52-59`)                                        | Inspector › Columna                                                               | —                                                              |
| 3                    | Ancho (`:43-50`)                                                            | Inspector › Columna (número y −/+; la vecina compensa) · `+`/`−`                  | —                                                              |
| 3                    | Σ ancho (`:90-98`)                                                          | Resumen › Columnas                                                                | —                                                              |
| 3                    | Quitar, con destino del ancho (`:77-84`, `:122-149`)                        | Inspector › Columna › Quitar                                                      | `removeColumnFromDefinition` (`columns.ts:81-111`)             |
| 3                    | Agregar: etiqueta, ancho, origen del ancho, posición (`:61-75`, `:155-222`) | Inspector › Columna › + a la izquierda/derecha; Resumen › + Columna               | `addColumnToDefinition` (`columns.ts:41-79`), `uniqueSlug`     |
| 4 y 7 Encabezado/Pie | Subir, bajar, quitar fila (`fixed-rows-panel.tsx:46-54`, `:72-74`)          | Inspector › Fila fija · `Alt+↑/↓` · `Supr`                                        | —                                                              |
| 4 y 7                | Reglas de ocultar (`:131-137`)                                              | Inspector › Fila fija › Cuándo se muestra                                         | `HideRulesEditor`                                              |
| 4 y 7                | Celda: span, estilo, colores, contenido (`:139-160`)                        | Inspector › Celda fija                                                            | `SpanEditor`, `StyleSelect`, `OverrideEditor`, `ContentEditor` |
| 4 y 7                | Agregar y quitar celda (`:76-85`, `:151-158`)                               | Inspector › Fila fija › + Celda; Celda › Quitar celda                             | —                                                              |
| 4 y 7                | Agregar fila con texto (`:56-70`)                                           | Inspector › Bloque › + Fila (nace seleccionada; en el commit 8, escribiendo)      | `uniqueSlug`                                                   |
| 5 Grupos             | Agregar grupo (`groups-panel.tsx:47-57`)                                    | Resumen / Inspector › Grupo › + Grupo                                             | `addGroup`                                                     |
| 5                    | Banda (`:141-153`)                                                          | Inspector › Grupo › Banda                                                         | `ColorTokenSelect` (muestras en el commit 7)                   |
| 5                    | `hideWhenEmpty` (`:172-185`)                                                | **No se ofrece**: el renderer no lo lee (§3.a). El dato se conserva               | —                                                              |
| 5                    | Subir, bajar, quitar grupo (`:201-223`)                                     | Inspector › Grupo · `Alt+↑/↓` · `Supr`                                            | `moveGroup`, `removeGroup`                                     |
| 5                    | Celdas laterales: agregar, editar, quitar (`:114-139`, `:227-250`)          | Inspector › Grupo › Cambio y plazo; Inspector › Celda lateral                     | `CellEditor` (partido en secciones)                            |
| 5                    | Fila: subir, bajar, quitar (`:266-295`)                                     | Inspector › Fila de ítem · `Alt+↑/↓` · `Supr`                                     | `moveItemRow`, `removeItemRow`                                 |
| 5                    | Fila: reglas (`:298-306`)                                                   | Inspector › Fila de ítem › Cuándo se muestra                                      | `HideRulesEditor`                                              |
| 5                    | Celda de ítem: contenido y colores (`:308-356`)                             | Inspector › Celda de ítem                                                         | `ContentEditor`, `OverrideEditor`                              |
| 5                    | Agregar fila (`:155-163`, `:361-376`)                                       | Inspector › Grupo › + Fila; Fila › + Fila debajo                                  | `addItemRow`                                                   |
| 6 Totales            | Filas (`totals-panel.tsx:238-247`)                                          | Como Encabezado, en el bloque Totales                                             | Ídem                                                           |
| 6                    | Celdas laterales (`:249-279`)                                               | Inspector › Bloque Totales › Celdas laterales; Inspector › Celda lateral          | `CellEditor` (partido)                                         |
| 8 Colores            | Hex de la paleta (`palette-panel.tsx:47-52`, `:87-92`)                      | Resumen › Paleta                                                                  | `ColorPicker`, `normalizeHexColor`                             |
| 8                    | Agregar y quitar color (`:34-45`, `:54-58`)                                 | Resumen › Paleta                                                                  | `uniqueSlug`                                                   |
| 8                    | Color de las líneas (`:124-139`)                                            | Resumen › Paleta › Líneas                                                         | —                                                              |
| 8                    | Estilos: fondo, texto, tamaño, peso, alineación (`:60-71`, `:142-238`)      | Inspector › Rol (desde Resumen › Roles o desde una celda)                         | —                                                              |
| Pantalla             | Origen, avisos, Descartar/Guardar/Publicar, historial, modal                | Encabezado, pestañas, avisos sobre el lienzo, Resumen › Versiones, el mismo modal | `OriginTabs`, las dos notices, `CardTemplatePublishModal`      |

**Cómo se sabe que no quedó mitad y mitad**: después del commit 6,
`git grep -n "CardTemplateEditor\|FixedRowsPanel\|CardTemplateColumnsPanel\|CardTemplateGroupsPanel\|CardTemplateTotalsPanel\|CardTemplatePalettePanel" src`
devuelve vacío, y el único camino a una mutación es el reducer del hook (el test
de `card-templates-admin.test.tsx` lo recorre por tipo de nodo, §14.a).

---

## 12. Divergencias con el mockup que resolví sin preguntar

Anotadas para poder revertirlas de una línea.

1. **La tarjeta del lienzo es `QuoteCard`**, no la grilla CSS del mockup
   (`:483-498`, `:501-634`). Donde se vean distintas, manda el export.
2. **Direcciones por id**, no por índice (`:584`, `:637-652`): con índices, el
   mockup además mueve el grupo equivocado cuando se sube una celda del pie
   (`showDanger` `:735` → `mapAct` `:1067-1071` → `applyAction` lee el índice de
   fila como índice de grupo, `:1076`).
3. **Las filas fijas son seleccionables** (el mockup las descarta, `:662`).
4. **`Escape` cancela la escritura** (el mockup confirma, `:978`).
5. **La validación es `validateCardDefinition`**, no la del mockup, que sólo
   mira Σ y la cobertura de encabezado y pie (`:761-774`).
6. **Publicar abre el modal de siempre**, con nota y antes/después; en el mockup
   sólo pone un contador en cero (`:1039`).
7. **Las versiones salen del historial real**; en el mockup están escritas a mano
   (`:862`, `:929-932`).
8. **Se suma «ajuste de línea» al rol**: `CellStyle.wrap` existe en el esquema
   (`quote-card-definition.ts:107-113`) pero hoy no se edita, y es la salida
   natural del caso 5 de §10. Tri-estado, como el esquema; el mockup lo reduce a
   dos (`:496`).
9. **No se ofrece `hideWhenEmpty`** (el mockup lo dibuja, `:241-244`): el
   renderer no lo lee.
10. **El origen va en la URL** (`?origen=`, nuqs con `shallow: true`: las tres
    historias ya bajaron). Hoy es `useState('usa')` (`card-templates-admin.tsx:71`)
    y recargar vuelve siempre a USA. El resto del estado (selección, escala) no.
11. **Mínimo de 20 px al arrastrar un borde**, no 40 (`:1051`), y sin tope de
    480 (`:318`): el único tope real es que la vecina también llegue al mínimo.
12. **Corte de teléfono en `lg` (1024)**, no 900 (`:780`).
13. **Contenido «Variable» arranca con la primera variable de dinero del
    catálogo** que la fila todavía no usa, no con la sexta del catálogo
    (`:988`, `:1013`).
14. **Duplicar genera un id único** (`uniqueSlug`), no `-copia` (`:1084`,
    `:1094`), que choca al segundo duplicado.
15. **La etiqueta del grupo se deriva** del id: el `label` de `card-defs.js`
    no existe en el esquema (§4.b).
16. **«Descartar» se puede deshacer** y por eso no confirma; en el mockup
    restaura sin vuelta (`:1040`).
17. **«Referencia» dice título y fecha** de la cotización más reciente
    (`preview-quote.ts:20-37`), no un número «COT-2419» (`card-defs.js:370`):
    las cotizaciones no tienen número en el `select` (`quote-select.ts:18-34`).
18. **↶ ↷ en el encabezado**: el mockup no los tiene y el deshacer es
    obligatorio.

---

## 13. Fuera de alcance, anotado

Cosas que encontré y que este frente **no** arregla, para que no se
redescubran:

- **Los `lookups` no se editan**, ni hoy ni en el mockup (el inspector sólo los
  inserta como ficha, `:905-906`). Cambiar «COTIZACIÓN MOTO EEUU - BOLIVIA»
  sigue siendo un borrador escrito por otro lado.
- **`padding`, `lineHeight`, `letterSpacing` y `tabularNums` no se editan**
  (hoy tampoco: `palette-panel.tsx:142-238` sólo expone cinco propiedades).
- **El validador no mira los `{{tokens}}` del texto**, aunque el diseño dice
  que un lookup o una variable desconocida es un error
  (`quote-card-definition.ts:131-134`); el renderer los interpola a vacío
  (`interpolate.ts:51-53`). El editor los marca como diagnóstico propio;
  convertirlo en error es cambiar la validación.
- **Ninguna capa valida los `kind` anidados ni la unicidad de ids de grupo y
  fila** (§10.3). El editor los protege; la RPC no.
- **La v1 real y la semilla TS difieren** (decisión 11).
- **Volver a guardar re-clava la plantilla** (decisión 12).
- **`getPreviewQuote` es una query que vive en `lib/`** (`preview-quote.ts:1`,
  `import 'server-only'` y `createClient`), no en `queries/`. Y la referencia
  es siempre la cotización más reciente, sin elegir otra.
- **`.btn-secondary`, `.input` y `.select` no son de tokens**
  (`globals.css:405-407`, `:429-453`): escala `gray-*` con variantes `dark:`. El
  editor usa tokens explícitos donde el mockup lo pide (Guardar en
  `--color-surface-2`/`-3`), como Guías.
- **`.kicker` pinta `text-brand-500`** (`globals.css:726-728`), 3.37:1 en
  oscuro. El editor lo esquiva con `--color-copper-ink`, como Guías.
- **`OriginTabs` era compartido**: el commit 2 cambia Fórmulas también, a
  propósito (decisión 9).

---

## 14. Orden de commits

Cada commit deja la pantalla **usable**. El verificador de base es siempre el
mismo —`pnpm typecheck`, `pnpm run lint`, `pnpm test` y `pnpm build` en 0
errores y 0 warnings, como manda `CLAUDE.md`— más las pruebas de §1 (los
archivos congelados no cambian). La columna dice lo que **además** hay que
mirar.

Y, como en todo el repo, un commit está terminado cuando está **commiteado**:
`git status --short` corrido después del último cambio no muestra nada de ese
commit afuera (`CLAUDE.md`, «Criterio de terminado»).

| #   | Commit                                                                                                                                                                                                                                                                                                                                                  | Sha                            | Verificación                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Qué queda usable                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 0   | `docs(rediseno): plan de implementación del editor de plantillas de la tarjeta` — este archivo                                                                                                                                                                                                                                                          | `9798b634`                     | `pnpm exec prettier --check docs/rediseno/plantillas-tarjeta-plan.md`; `git status --short` sin nada fuera de lo que ya estaba                                                                                                                                                                                                                                                                                                                                                                          | Nada de UI cambia                                                                                               |
| 1   | `docs(rediseno): mockup y tokens del editor de plantillas de la tarjeta` — según la decisión 10; sección nueva de `TOKENS.md` con las 25 filas de §9.d                                                                                                                                                                                                  | `a3629385`                     | El script de §9.a re-corrido sobre `PlantillasTarjeta.dc.html`: los 43 literales aparecen en una fila o en una exclusión, cero faltantes                                                                                                                                                                                                                                                                                                                                                                | Nada de UI cambia                                                                                               |
| 2   | `fix(cotizaciones): las pestañas de origen pintan el activo con tinta` — `origin-tabs.tsx:33`, `:41` (decisión 9)                                                                                                                                                                                                                                       | `369d769e`                     | En oscuro, Fórmulas y Plantillas: el activo en `--color-ink` con subrayado copper, el punto en ámbar. En claro, lo mismo                                                                                                                                                                                                                                                                                                                                                                                | Las dos pantallas que lo usan                                                                                   |
| 3   | `feat(cotizaciones): direcciones y layout de la tarjeta para el editor` — `address.ts`, `layout.ts`                                                                                                                                                                                                                                                     | `813adf8f` (fix: `d1735a81`)   | `layout.test.ts`: para **los 61 fixtures** del golden (`buildCardTemplateFixtures`, `card-template-fixtures.ts:278`), la cantidad de `<tr>`, de `<td>` por fila y los `colspan`/`rowspan` de `renderToStaticMarkup(QuoteCard)` coinciden con `layoutOf`. Más fixtures propios: ocultas, grupo vacío, span a columna inexistente, sobrecobertura, `kind` desconocido. **Prueba de mutación** (sin commitearla): invertir en `layoutOf` el orden de las celdas laterales de totales y ver el test en rojo | Invisible                                                                                                       |
| 4   | `feat(cotizaciones): operaciones, historial y teclado del editor de plantillas` — `edit-ops.ts`, `history.ts`, `keyboard.ts`, `editor-diagnostics.ts`, `palette-defaults.ts`                                                                                                                                                                            | `b76ad4f1`                     | Tests: Σ sigue en 960 después de toda operación de ancho; ids únicos en toda la tarjeta al agregar y duplicar; **las claves desconocidas sobreviven a cada operación**; coalescencia, tope, no-op y selección por paso; cada atajo de §6                                                                                                                                                                                                                                                                | Invisible                                                                                                       |
| 5   | `feat(cotizaciones): lienzo de plantillas en solo lectura, en una ruta aparte` — `(editor)/…/plantillas/lienzo/page.tsx`; encabezado, pestañas, barra, lienzo con capa, gutter, regla (sin arrastre), franja de ocultas, inspector sin controles, navegación de §6, ARIA                                                                                | `6776f535` (extra: `a9514bdb`) | `/plantillas` idéntica. En `/plantillas/lienzo`: seleccionar cada tipo de §4.b con ratón y con teclado; la capa alineada a 100 % y en «Ajustar», en los tres orígenes; `layoutOf` y el DOM coinciden (sin el aviso de §4.a)                                                                                                                                                                                                                                                                             | La pantalla de siempre, intacta. La nueva, sólo para mirar                                                      |
| 6   | `feat(cotizaciones): el editor de plantillas pasa al lienzo y retira los ocho paneles` — mutaciones por el hook; inspectores editables con los controles de siempre; resumen completo; ↶ ↷; memoria por origen, `beforeunload`, confirmación del ←, `Ctrl+S`, `Alt+↑/↓`, `+`/`−`, `Supr`; se borran los seis archivos de §3.b; la página se muda (§3.d) | `92fa4e16`                     | **La tabla de §11, fila por fila.** El `git grep` de §11 vacío. Ida y vuelta completa en local: editar USA («GRUA» → «Grúa», `docs/plantillas-cotizacion.md:1357-1361`), guardar, publicar con nota, crear una cotización nueva → su PNG dice «Grúa»; una cotización vieja, sin volver a guardarla → su PNG no cambia. Cambiar de origen y volver: los cambios siguen. Recargar con cambios: aviso                                                                                                      | **El editor completo**, operable sin ratón. Todavía con el aspecto de los controles de hoy dentro del inspector |
| 7   | `feat(cotizaciones): el inspector de plantillas con la forma del mockup` — secciones de §4.c: contenido segmentado con fichas y «En la tarjeta», muestras de color con «auto», resumen de reglas con la referencia, banda, avanzado con el rol y el ajuste de línea; tokens de §9                                                                       | `d7d2ad97`                     | Cada tipo de nodo, claro y oscuro. `grep -rnE "#[0-9a-fA-F]{3,8}\b" src/features/cotizaciones/components/card-templates` → vacío                                                                                                                                                                                                                                                                                                                                                                        | El inspector del mockup                                                                                         |
| 8   | `feat(cotizaciones): escribir, menú contextual y atajos sobre la tarjeta` — §4.d, §4.e, `Ctrl/⌘+D`, `Shift+F10`, `?`                                                                                                                                                                                                                                    | `f3d2efe7`                     | Doble clic, `Enter` y `F2` abren; `Escape` restaura; una sesión = un paso de `Ctrl+Z`; el menú por teclado de punta a punta                                                                                                                                                                                                                                                                                                                                                                             | La edición directa sin arrastre                                                                                 |
| 9   | `feat(cotizaciones): arrastrar filas, grupos y bordes de columna` — §4.f                                                                                                                                                                                                                                                                                | `c6fcf5f4`                     | Arrastrar una fila, un grupo y un borde: un paso cada uno; soltar en el lugar no gasta paso; Σ = 960 después de cualquier arrastre; los anuncios de §6                                                                                                                                                                                                                                                                                                                                                  | **La pantalla del mockup en escritorio**                                                                        |
| 10  | `feat(cotizaciones): cuántas cotizaciones conserva cada versión` — `queries/card-template-usage.ts`; chips, línea del borrador y modal (decisión 5, §7.b)                                                                                                                                                                                               | `c3d10004`                     | Los números contra un `count(*)` en SQL local, con una cotización en la papelera (no cuenta) y otra con versión nula (cuenta en la v1)                                                                                                                                                                                                                                                                                                                                                                  | Ídem, diciendo qué protege publicar                                                                             |
| 11  | `feat(cotizaciones): el borrador de plantilla no se pisa entre pestañas` — `draft-digest.ts`, `expectedDraft` en tres actions, `BroadcastChannel` (decisión 4, §7.c)                                                                                                                                                                                    | `50e02f61`                     | `card-template-actions.test.ts` (nace): borrador cambiado, borrador que aparece, borrador que desaparece, `force`. A mano: el caso 4 de §10                                                                                                                                                                                                                                                                                                                                                             | Ídem, sin pisadas silenciosas                                                                                   |
| 12  | `feat(cotizaciones): el editor de plantillas en teléfono` — §8                                                                                                                                                                                                                                                                                          | `5e867c43`                     | El snippet de §8 a 390 × 844; la hoja abre al seleccionar y cierra con ✕, fondo, `Escape` y «Listo»; guardar y publicar desde el teléfono                                                                                                                                                                                                                                                                                                                                                               | El editor en teléfono                                                                                           |
| 13  | `feat(cotizaciones): estados no felices del editor de plantillas` — las filas de §10 que no cayeron antes (1, 1b, 2, 3, 5, 6, 8)                                                                                                                                                                                                                        | `ec34e2b1`                     | Reproducir cada fila de §10, en su orden                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Ninguna ruta cae en un vacío feo, una trampa o una pisada                                                       |
| 14  | `docs(cotizaciones): editor de plantillas en README, DECISIONES y PLAN` — `cotizaciones/README.md` (hoy no documenta el editor), entrada en `DECISIONES.md`, el comentario de `01_base.sql:247-252` (decisión 11) y un puntero a este plan en `docs/plantillas-cotizacion.md` §10                                                                       | _(este commit)_                | `pnpm format`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | La documentación describe lo construido                                                                         |

Dos commits más, fuera de esta lista, entre los que sí tienen número:
`d1735a81` (`fix(cotizaciones): el test de layoutOf lee el golden
congelado, no lo recalcula`, entre el 3 y el 4 — una corrección de cómo
`layout.test.ts` leía los fixtures, no una fila nueva del mockup) y
`a9514bdb` (`feat(cotizaciones): el inspector contextual de plantillas por
tipo de nodo`, entre el 5 y el 6 — parte de construir el inspector
contextual en solo lectura del commit 5, separada en su propio commit).
Ninguno de los dos tiene número propio por el mismo motivo que
`3ceaba85` en `guias-plan.md` §8: no es una zona nueva del mockup, corrige
o completa algo que el commit vecino ya había dejado.

### 14.a Tests

- **Nacen, todos en `node`**: `address.test.ts`, `layout.test.ts` (reusa los
  fixtures del golden), `edit-ops.test.ts` (cubre también `columns.ts` y
  `groups.ts`, que hoy no tienen test), `history.test.ts`, `keyboard.test.ts`,
  `editor-diagnostics.test.ts`, `draft-digest.test.ts` y
  `card-template-actions.test.ts` (commit 11, con el mock de Supabase de
  `web-articles-actions.test.ts`).
- **Nace en jsdom**: `card-templates-admin.test.tsx` (commit 6): por cada tipo
  de §4.b, el inspector muestra sus secciones; deshacer restaura la selección;
  cambiar de origen conserva los cambios; una versión vista rechaza mutaciones.
  Mockea `next/navigation`, `useLogoDataUrl` y `matchMedia` (§8).
- **Siguen verdes sin tocarlos**: `card-template-golden.test.ts`,
  `card-template-versions.test.ts`, `card-variables.test.ts`,
  `seed-validate.test.ts`, `card-seed-freshness.test.ts`,
  `snapshot-freshness.test.ts`, `quote-card-vm.test.ts`.
- **Ningún test existente se toca**: hoy el editor no tiene tests de componente.
- **`sql-parity`**: nada. Sin migraciones.

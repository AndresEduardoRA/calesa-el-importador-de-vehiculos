# Plan de implementación — Configuración › Sitio web › Guías: el editor a pantalla completa

Reconocimiento contra el repo del mockup `docs/rediseno/Guias.dc.html` (491
líneas: markup `:52-249`, script `:252-489`). **No se escribió nada en
`src/`**: esto es el plan, con ruta y línea. Mismo método que
`contactos-plan.md` y `puertos-plan.md`.

El mockup es un dibujo de la pantalla objetivo, no una instrucción de
implementación. Donde usa un `contentEditable` crudo con
`document.execCommand` y `window.prompt` (`:127`, `:466-484`), la
implementación sigue siendo Tiptap (`article-body-editor.tsx:94-181`) con sus
formularios inline (`:183-265`).

**Qué se rediseña**: las páginas de alta y edición
(`src/app/(dashboard)/configuracion/sitio-web/guias/nueva/page.tsx`, 31
líneas; `.../[id]/editar/page.tsx`, 43) y `components/guias/article-form.tsx`
(548) + `article-body-editor.tsx` (671). El listado (`guias-screen.tsx`,
`article-list.tsx`) y Categorías no están en el mockup y no se tocan.

**Bordes**: `components/guias/` lo importan solo las cuatro páginas de
`sitio-web/guias`, siempre por el barrel (`components/guias/index.ts:1-3`). El
sitio público (`../elimportador-web`) lee `web.guias` y el HTML guardado; este
frente no cambia ni una cosa ni la otra. El riesgo está adentro del editor.

> **Antes de empezar: el estado de `docs/rediseno/`.** (1) El mockup no se
> llama `Guias.dc.html` sino `guías.dc.html` (minúscula, con tilde) y está
> **sin trackear**; este plan cita sus líneas. (2) Los dos moldes
> (`contactos-plan.md`, `puertos-plan.md`), `TOKENS.md`, `TOKENS-claro.md`,
> `Contactos.dc.html`, `Puertos.html`, los dos `*-rediseno.md` y
> `assets/logo-text.png` figuran **borrados sin commitear**; `support.js`,
> modificado; `Plantillastarjeta.dc.html`, `card-defs.js`, `img/`, `uploads/`
> y `.thumbnail`, sin trackear. Estaban así al abrir la sesión y no toqué
> ninguno: todo lo borrado sigue en `HEAD` y lo leí con
> `git show HEAD:docs/rediseno/<archivo>`. Mismo criterio que el aviso de
> `contactos-plan.md`: restaurarlos a ciegas pisaría el vaciado si fue
> deliberado (decisiones 6 y 7).

---

## 0. Decisiones (resueltas)

1. **Publicar desde el editor.** El mockup tiene dos controles de
   publicación: «Publicar»/«Actualizar» en el encabezado (`:73`, `:325`,
   `onPublish` `:453`) y un segmentado «Borrador | Publicada» en el panel
   (`:177-181`, `onStatus` `:452`), los dos como un campo más que se
   autoguarda. Hoy el formulario **no tiene ningún control de publicación**
   (el `FormData` de `article-form.tsx:257-266` lleva nueve campos y ninguno
   es `is_published`): publicar es otra action,
   `setWebArticlePublished(id, published)`
   (`web-articles-actions.ts:327-396`), que solo llama el listado, detrás de un
   confirm («Este texto va a aparecer tal cual en el sitio público. Confirmá
   que el dueño ya lo validó.», `guias-screen.tsx:67-88`). Además
   `createWebArticle` devuelve `{ ok: true }` **sin el id** (`:212-213`), así
   que «guardar y publicar» en el alta no existe sin cambiar la action.
   **Resuelto**: no hay segmentado Borrador/Publicada — era un duplicado de
   estado del mockup. En su lugar:
   - El botón primario del encabezado depende de `publicationStatus(article)`
     (`web-articles-editor.ts`, §4.g):

     | Estado         | Botón primario     | ¿Publica al confirmar?                      |
     | -------------- | ------------------ | ------------------------------------------- |
     | `nueva`        | «Guardar borrador» | No — todavía no hay id, no hay qué publicar |
     | `borrador`     | «Publicar»         | Sí, el confirm del listado                  |
     | `despublicada` | «Publicar»         | Sí, el confirm del listado                  |
     | `publicada`    | «Guardar cambios»  | No                                          |

     La fila `nueva` se corrigió después de construida: el commit 6 (abajo)
     la dejaba en «Publicar» también, una etiqueta que mentía (guardaba un
     borrador, no publicaba nada) y que un hint aparte trataba de explicar.
     Corregido en un commit propio, antes de los casos no felices de §6: en
     el alta el botón dice lo que de verdad hace y el hint se cae solo (ya no
     hace falta explicar una discrepancia que no existe). Los otros tres
     estados no cambiaron.

   - La sección «Publicación» del panel (§4.g) muestra el estado como chip
     de solo lectura, con «Despublicar» como enlace secundario debajo.
   - Misma action (`setWebArticlePublished`) y mismo confirm que el listado.

   Efecto: esta pantalla no usa `SegmentedControl` para el estado de
   publicación (la decisión 5 sigue aplicando tal cual a las 22 pantallas que
   sí lo usan, y a las pestañas Escribir/Sitio del propio editor, §4.a — ahí
   no hay duplicado de estado, es navegación). El commit 6 (§8) construye
   esto: el botón primario deja de ser un «Guardar» estático (así lo tenía la
   fila «Encabezado» de §3.a y el bullet «Publicación» de §4.g) y pasa a
   alternar según la tabla de arriba; el panel pierde el botón
   Publicar/Despublicar y gana el chip + el enlace Despublicar.

2. **¿Guardar sigue sacándote del editor?** Hoy, al guardar bien, revoca los
   `blob:` y navega a `returnTo ?? listado` (`article-form.tsx:116`,
   `:278-286`). El mockup dibuja «Guardado hace 5 s» (`:323-324`), que solo
   tiene sentido si uno se queda. **Recomendación: sigue saliendo**, porque
   quedarse no es gratis: (a) el documento del editor todavía tiene los `src`
   en `blob:` —las URLs subidas solo fueron al `FormData` (`:241-246`,
   `:260`)— y el camino feliz los revoca y vacía el mapa (`:281-284`), así que
   las imágenes se rompen y el segundo guardado tira «Una imagen del cuerpo
   quedó sin subir» (`web-article-cover.client.ts:114-119`); (b) arreglarlo
   exige re-sembrar el formulario desde el servidor, o sea ampliar el `key` a
   `` `${article.id}:${article.updated_at}` `` (`updated_at` cambia en cada
   UPDATE por `trg_web_articles_upd`,
   `20260907123007_remote_schema.sql:13464`) —el test de regresión lo seguiría
   cubriendo, pero es tocar el `key` protegido—; (c) el alta igual tendría que
   salir, porque no vuelve el id. **Resuelto**: sí, Guardar sigue volviendo a
   `returnTo ?? listado`, sin cambios sobre la recomendación.

3. **La URL pública del sitio no existe en ip.** «Copiar la URL pública» y
   «Abrir en el sitio» (`:335-336`) la necesitan, y `NEXT_PUBLIC_SITE_URL` es
   la URL **del CRM** (`.env.example:4`; la usan el webhook de push,
   `src/app/api/push/webhook/route.ts:38`, y `/perfil`,
   `src/app/(dashboard)/perfil/page.tsx:37`). El dominio solo aparece como
   texto de copy (`publish-to-web-panel.tsx:124`, `:127`). El mockup escribe
   `elimportador.bo` (`:222`, `:345`), que no es el dominio.
   **Recomendación**: variable nueva `NEXT_PUBLIC_WEB_PUBLICA_URL` en
   `.env.example` —con otro nombre a propósito: el repo del sitio ya usa
   `NEXT_PUBLIC_SITE_URL` para **su** URL
   (`elimportador-web/src/shared/config.ts:14-25`) y en ip ese nombre está
   tomado—. Sin ella, los dos ítems del menú no se montan y el resultado de
   búsqueda muestra el host como texto fijo `elimportadordevehiculos.com`.
   Alternativa: una constante en código (cero configuración, pero miente en
   un entorno de prueba). **Resuelto**: entra `NEXT_PUBLIC_WEB_PUBLICA_URL`,
   documentada en `.env.example`; si falta, los dos ítems del menú
   simplemente no se montan (sin la alternativa de la constante en código).

4. **«Duplicar como borrador» queda afuera.** El mockup promete «abierta como
   borrador» (`:344`) y eso exige el id de la copia, que `createWebArticle` no
   devuelve (`:212-213`). Además el slug es único (`checkSlugAvailable`,
   `:120-141`): `…-copia` choca en el segundo duplicado y el cliente no tiene
   cómo saberlo. Compartir portada e imágenes entre las dos filas **no** es
   problema (el refcount cuenta las dos columnas en todas las filas,
   `:43-61`). Si hace falta, es una action `duplicateWebArticle(id)` que
   devuelva el id nuevo — fuera de este frente, que no toca las actions.
   **Resuelto**: sí, se va del menú. Además, regla nueva para el menú «⋯»
   (§4.b, commit 6): solo entran acciones que ya existen en otro lado de la
   app (copiar URL, abrir en el sitio, eliminar — todas cosas que el listado
   ya hace o que son composición trivial de datos que ya bajan). Si con esa
   regla quedan menos de dos ítems, el menú no se monta y esas acciones
   quedan sueltas en el encabezado en vez de escondidas detrás de un botón
   de uno solo.

5. **El segmentado compartido tiene su texto activo a 1.66:1 en oscuro.**
   `SegmentedControl` pinta la opción activa con
   `text-(--color-copper-dark)` (`src/components/ui/segmented-control.tsx:96`):
   un hue base como texto, que es justo lo que prohíbe la regla `-ink` de
   `CLAUDE.md`. Medido: `#3641f5` sobre `copper-soft` encima de `surface-2`
   oscuro da **1.66:1**. El editor lo usaría para Escribir/Sitio. Lo consumen
   22 archivos. El arreglo es cambiar el token por `--color-copper-ink`, que
   en claro es **el mismo hex** (`#3641f5`, `globals.css:89` y `:109`: cero
   cambio visual en claro) y en oscuro da 5.56:1. **Recomendación**: commit
   propio `fix(ui)` antes del editor. **Resuelto**: sí, entra — hecho en
   `f43461c5` (§8, commit 2).

6. **Dónde van las filas nuevas de color.** `TOKENS.md` y `TOKENS-claro.md`
   están borrados en el árbol (ver el aviso de arriba). **Recomendación**:
   restaurarlos desde `HEAD` en el commit de tokens y sumarle a cada uno una
   sección «Guías»: la zona oscura (chrome y lienzo) a `TOKENS.md`, la
   pestaña Sitio y el resultado de búsqueda a `TOKENS-claro.md` — cada fila
   medida contra el modo que le corresponde, que es la regla de «Ver también»
   de `TOKENS-claro.md:101-107`. **Resuelto**: se restauraron y se les sumó
   la sección «Guías» — hecho en `425c83ad` (§8, commit 1).

7. **El mockup está sin trackear.** Este plan cita sus líneas; si nunca se
   commitea, las citas apuntan a nada. **Recomendación**: commitearlo en el
   mismo commit de tokens, renombrado a `Guias.dc.html` (el nombre que usaste,
   y ASCII: evita la tilde en NFC/NFD entre sistemas). Precedente: `e7fe0c2c`
   commiteó `Contactos.dc.html`. El rename no cambia ningún número de línea.
   **Resuelto**: hecho en `b61893f0` (§8, commit 1).

---

## 1. Lo que no cambia, y cómo se demuestra en cada commit

| Invariante                                 | Dónde vive hoy                                                                                                                                                                                                     | Qué hace el plan                                                                                                                                                                                                               | Prueba en cada commit                                                                                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Schema**                                 | `web_articles`, 18 columnas (`src/types/database.generated.ts:6103-6124`)                                                                                                                                          | §2 asigna cada dato del mockup a una columna que ya existe. Ninguno falta, así que no hay punto de schema en la sección 0                                                                                                      | `git diff --stat <base> -- supabase/ src/types/` vacío. `test/sql-parity/snapshot-freshness.test.ts` en verde **sin** `pnpm gen:sql-snapshot` (compara el sha256 de las migraciones) |
| **Guardado explícito**                     | Solo `onSubmit` llama a `createWebArticle`/`updateWebArticle` (`article-form.tsx:268-270`); `dirty` (`:106`) lo prende `touch()` (`:117`); `useConfirm` en `handleLeave` (`:174-185`); `beforeunload` (`:123-132`) | Las tres piezas se quedan en el mismo dueño, `ArticleFormFields`. El indicador del encabezado **lee** `saving`/`error`/`dirty` y no escribe nada (§4.e). Ningún temporizador                                                   | `grep -rn "createWebArticle\|updateWebArticle" src` → solo `actions/` y el `onSubmit`. `grep -rnE "setInterval\|setTimeout" src/features/configuracion/components/guias` → vacío     |
| **Sanitizador**                            | `sanitizeArticleHtml` (`lib/web-articles-html.server.ts:164-189`) y su allowlist (`:33-51`)                                                                                                                        | Sin cambios. La barra sigue alineada 1:1 con el allowlist: el único botón nuevo, «Párrafo», emite `<p>`, que ya está (`:34`)                                                                                                   | `git diff --exit-code <base> -- src/features/configuracion/lib/web-articles-html.server.ts`; `web-articles-html.server.test.ts` en verde sin tocarlo                                 |
| **Refcount de huérfanos**                  | `cleanupOrphanWebArticleObjects` (`web-articles-actions.ts:43-61`), que cuenta `cover_url` **y** `body_html` en un solo `.or()` (`:53-56`)                                                                         | Sin cambios                                                                                                                                                                                                                    | `git diff --exit-code <base> -- src/features/configuracion/actions/web-articles-actions.ts`; `web-articles-actions.test.ts:97-130` en verde sin tocarlo                              |
| **`key={article?.id ?? 'new'}` y su test** | `ArticleForm` (`article-form.tsx:72-74`); `article-form.test.tsx:59-135`                                                                                                                                           | El `key` no se mueve: mismo wrapper, misma expresión. El test cambia **solo el selector** del título (§3.e)                                                                                                                    | `grep -n "key={props.article?.id ?? 'new'}" src/features/configuracion/components/guias/article-form.tsx`; prueba de mutación de §3.e                                                |
| **Actions y queries**                      | `web-articles-actions.ts` (452), `queries/web-articles.ts` (170), `queries/web-article-cover.client.ts` (130)                                                                                                      | Sin cambios. El editor empieza a llamar dos actions que ya existen y que el listado ya usa (`setWebArticlePublished`, `deleteWebArticle`). Ninguna query nueva y ningún `select` ampliado: §2 muestra que no falta ningún dato | `git diff --exit-code <base> --` los tres archivos                                                                                                                                   |

---

## 2. Inventario: cada dato del mockup contra el schema y las props

La página de edición baja la fila entera (`getWebArticleById`,
`select('*')`, `queries/web-articles.ts:95-105`) y las opciones
(`getWebArticleFormOptions`, `:125-170`: perfiles con
`id, full_name, avatar_url`, `:131-135`; categorías con `label` e
`is_active`, `:136-139`).

| Dato del mockup (línea)                   | Columna / origen                                                                                                  | ¿Baja hoy?                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Título (`:117`)                           | `title` NOT NULL + `web_articles_title_not_blank_chk` (`remote_schema.sql:10907`, `:10926`)                       | Sí                                                                            |
| Bajada (`:118`)                           | `excerpt`                                                                                                         | Sí                                                                            |
| Cuerpo (`:127`)                           | `body_html` (renombrada en `20260915120000:137`)                                                                  | Sí                                                                            |
| Palabras (`:158`, `:434`)                 | Derivado de `editor.getText()` (`article-body-editor.tsx:176`, `:180`)                                            | No se guarda: se cuenta en vivo (`countWords`, commit 3)                      |
| Minutos de lectura (`:159`, `:435`)       | `reading_minutes`, que calcula `computeReadingMinutes` al guardar (`web-articles-validation.ts:107`)              | Se calcula en vivo con **la misma función** (§9.1)                            |
| Slug (`:213`)                             | `slug` UNIQUE + `web_articles_slug_format_chk` (`:12234-12235`, `:10925`)                                         | Sí                                                                            |
| Estado (`:319`, `:411`)                   | `is_published` + `published_at`, `web_articles_publicado_chk` (`:10924`)                                          | Sí                                                                            |
| Categoría (`:183`)                        | `category_id` NOT NULL con FK (`20260915120000:146-149`)                                                          | Sí, y las opciones activas + todas por id (`queries/web-articles.ts:157-168`) |
| Firma (`:187`)                            | `author_id` FK a `profiles` (`remote_schema.sql:14490-14491`)                                                     | Sí, con `avatar_url` (`:133`)                                                 |
| Portada (`:198`)                          | `cover_url`                                                                                                       | Sí                                                                            |
| SEO título / descripción (`:229`, `:233`) | `seo_title`, `seo_description`                                                                                    | Sí                                                                            |
| Última edición (`:436`)                   | `updated_at` (trigger `trg_web_articles_upd`, `:13464`)                                                           | Sí                                                                            |
| Fecha en la pestaña Sitio (`:108`)        | `published_at`                                                                                                    | Sí                                                                            |
| Nombre y foto del autor en Sitio (`:149`) | `profiles.full_name` / `avatar_url`                                                                               | Sí (`AuthorOption`, `queries/web-articles.ts:5-9`)                            |
| Etiqueta de categoría en Sitio (`:107`)   | `web_article_categories.label`                                                                                    | Sí (`CategoryOption.label`)                                                   |
| Dominio del resultado y URL pública       | — no es un dato de la base                                                                                        | Decisión 3                                                                    |
| Sufijo del `<title>` del sitio            | Constante del otro repo: `template: '%s · El Importador de vehículos'` (`elimportador-web/src/app/layout.tsx:32`) | Se copia a `lib/` con el comentario que cita la fuente (§4.f)                 |

**Resultado: no falta ninguna columna y no hay que ampliar ningún `select`.**
Lo único que no sale de la base es la URL pública (decisión 3) y el sufijo del
título. Quedan fuera del mockup y no hacen falta: `sort_order` (es del
listado) y `created_by`/`updated_by`, que ninguna action escribe (el insert de
`:193-201` y el update de `:287-294` no los mandan), así que un «editado por»
no es posible sin tocar la action — y el mockup tampoco lo pide.

---

## 3. Mapa zona por zona y archivo por archivo

### 3.a Zona del mockup → qué la cumple hoy

| Zona del mockup (línea)                           | Hoy lo cumple                                                                                                     | Veredicto                                                                                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pantalla completa, alto de viewport (`:52`)       | Dentro del chrome del dashboard: `section space-y-6` + `card` (`article-form.tsx:290`, `:305`)                    | **Se muda** a `(editor)` (§3.d)                                                                                                                      |
| Encabezado: ← + kicker + título + chip (`:54-64`) | `PageHeader` con kicker «Guías», título «Nueva/Editar guía» y botón Volver (`:291-303`)                           | **Se reemplaza** por `editor-header.tsx`. ← = `handleLeave` (`:174-185`); título = `title \|\| 'Guía sin título'` (mockup `:318`); chip de las props |
| Indicador de guardado (`:66`, `:323-324`)         | No existe; el estado sí (`saving`, `error`, `dirty`, `:104-106`)                                                  | **Nace**, solo lectura (§4.e)                                                                                                                        |
| Escribir / Previsualización (`:67-71`, `:327`)    | No existe: «la superficie de edición ES la vista previa» (`globals.css:620-622`, `article-body-editor.tsx:63-65`) | **Nace** la pestaña Sitio (§4.a)                                                                                                                     |
| Ajustes (`:72`, `:352-354`)                       | —                                                                                                                 | **Nace**: muestra u oculta el panel (escritorio) o abre la hoja (teléfono)                                                                           |
| Publicar / Actualizar (`:73`)                     | No está en el formulario; publicar vive en el listado (`guias-screen.tsx:67-88`)                                  | Decisión 1                                                                                                                                           |
| Menú «⋯» (`:74-83`, `:333-351`)                   | — (borrar vive en el listado, `guias-screen.tsx:90-113`)                                                          | **Nace** (§4.b)                                                                                                                                      |
| Título (`:117`)                                   | `<input>` «Título» (`:306-317`)                                                                                   | **Se muda** al lienzo como `<textarea>` que crece solo (mockup `:312`, `:441`)                                                                       |
| Bajada (`:118`)                                   | `<textarea>` «Bajada (excerpt)» (`:457-468`)                                                                      | **Se muda** al lienzo                                                                                                                                |
| Barra de formato (`:120-124`, `:385-398`)         | La barra del editor (`article-body-editor.tsx:329-475`)                                                           | **Se reestiliza y se vuelve sticky** (§4.d)                                                                                                          |
| Cuerpo (`:127-143`)                               | `ArticleBodyEditor` (`article-form.tsx:470-489`)                                                                  | **Se queda**; gana la prop `editable`                                                                                                                |
| Barra de estado (`:157-161`)                      | El hint «≈ N min de lectura» bajo el cuerpo (`:485-488`)                                                          | **Nace** y absorbe ese hint                                                                                                                          |
| Panel › Publicación (`:175-191`)                  | Categoría (`:406-423`) y Firma (`:425-455`)                                                                       | **Se mudan** al panel (+ decisión 1)                                                                                                                 |
| Panel › Portada (`:193-207`)                      | Field Portada (`:319-368`)                                                                                        | **Se muda**, y gana arrastrar y soltar                                                                                                               |
| Panel › Dirección (`:209-217`)                    | Field Slug (`:370-404`)                                                                                           | **Se muda**; regla en §4.c                                                                                                                           |
| Panel › SEO (`:219-234`)                          | Los dos Field de SEO (`:491-520`)                                                                                 | **Se mudan** + vista del resultado y contadores (§4.f)                                                                                               |
| Panel › Estado del archivo (`:236-243`)           | —                                                                                                                 | **Nace**, de props                                                                                                                                   |
| Hoja inferior (`:164-171`, `:402-405`)            | —                                                                                                                 | **Nace** con `Drawer side="bottom" handle` (§7)                                                                                                      |
| Toast (`:89-91`)                                  | — (los errores van inline, `:539-541`)                                                                            | Éxitos con `sonner` (`src/app/layout.tsx:62`); errores en una banda persistente (§6.6)                                                               |
| Guardar / Cancelar                                | `:522-542`                                                                                                        | Guardar sube al encabezado; Cancelar es el ←                                                                                                         |

### 3.b Archivo por archivo

| Archivo                                                                       | Líneas | Qué le pasa                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(dashboard)/configuracion/sitio-web/guias/nueva/page.tsx`            | 31     | **`git mv`** a `src/app/(editor)/…` (§3.d). Contenido sin cambios                                                                                                                                                                                                                                                                                                                                                             |
| `src/app/(dashboard)/configuracion/sitio-web/guias/[id]/editar/page.tsx`      | 43     | Ídem. El `notFound()` de `:25-28` no cambia                                                                                                                                                                                                                                                                                                                                                                                   |
| `components/guias/index.ts`                                                   | 3      | **Sin cambios**                                                                                                                                                                                                                                                                                                                                                                                                               |
| `components/guias/article-form.tsx`                                           | 548    | **Se queda como dueño del estado** («padre dueño + hijos de presentación», el patrón de `ShareModal`). El wrapper con el `key` (`:72-74`) no se toca. Su JSX (`:289-547`) pasa a ser composición de los hijos de §3.c; `handleLeave` gana un `href` opcional (§6.2). Se quedan: estado (`:87-113`), `beforeunload`, opciones efectivas, portada, `onSubmit`                                                                   |
| `components/guias/article-body-editor.tsx`                                    | 671    | **Se queda en el mismo path**: el test lo mockea por path (`article-form.test.tsx:17-21`) y el formulario lo importa con `next/dynamic` (`:30-38`). La barra (`:329-475` + `ToolbarButton`, `:644-671`) sale a `body-toolbar.tsx`; los dos formularios inline (`:485-568`, la misma forma dos veces) a un solo `inline-prompt.tsx`. El contenedor (`:328`) pierde sus clases `gray-*`/`dark:` (§4.a). Gana la prop `editable` |
| `components/guias/article-form.test.tsx`                                      | 135    | **Cinco selectores** (§3.e); los dos `it` y sus `expect` no cambian                                                                                                                                                                                                                                                                                                                                                           |
| `guias-screen.tsx`, `article-list.tsx`, `categories-screen.tsx`, `category-*` | —      | **Sin cambios** (el mockup no los dibuja)                                                                                                                                                                                                                                                                                                                                                                                     |
| `lib/web-articles-validation.ts`                                              | 110    | **+ `countWords`**, que `computeReadingMinutes` (`:65-71`) pasa a usar por dentro. Mismo resultado: sus dos casos de test (`web-articles-validation.test.ts:122-134`) no se tocan                                                                                                                                                                                                                                             |
| **Nace** `lib/web-articles-editor.ts`                                         | —      | Reglas puras con test: `publicationStatus(article)`, `serpTitle`, `serpDescription`, `seoLengthTone`, `SITE_TITLE_SUFFIX`                                                                                                                                                                                                                                                                                                     |
| `src/app/globals.css`                                                         | —      | `.cuerpo-guia` a escala de lectura, `.article-body-editor-content` y el bloque `.vista-sitio` (§5.f)                                                                                                                                                                                                                                                                                                                          |
| `src/components/ui/segmented-control.tsx`                                     | —      | Una línea (`:96`), según la decisión 5                                                                                                                                                                                                                                                                                                                                                                                        |
| Actions, queries, `web-articles-html.server.ts`, `web-articles-slug.ts`       | —      | **Sin cambios** (§1)                                                                                                                                                                                                                                                                                                                                                                                                          |

**Nada de esto es un split por tamaño.** `ArticleFormFields` sigue teniendo
todo el estado y los handlers; lo que sale son zonas con responsabilidad
propia que el rediseño separa en pantalla. `article-body-editor.tsx` conserva
la configuración de ProseMirror, el pegado y las imágenes (su concern); se va
la barra, que es la parte que el rediseño cambia.

### 3.c Qué nace

```
src/app/(editor)/configuracion/sitio-web/guias/
├── nueva/page.tsx                  # ← git mv, sin cambios
└── [id]/editar/page.tsx            # ← git mv, sin cambios
src/features/configuracion/
├── lib/web-articles-editor.ts      # reglas puras del editor              + test
└── components/guias/
    ├── article-form.tsx            # dueño del estado; key intacto
    ├── article-body-editor.tsx     # Tiptap; mismo path
    ├── body-toolbar.tsx            # ← article-body-editor.tsx:329-475, :644-671
    ├── inline-prompt.tsx           # ← :485-526 y :528-568 (enlace y alt)
    └── article-editor/             # presentación pura, barrel index.ts
        ├── index.ts
        ├── editor-header.tsx       # ←, kicker, título, chip, indicador, Escribir/Sitio, Ajustes, Guardar, ⋯
        ├── editor-more-menu.tsx    # §4.b
        ├── save-indicator.tsx      # §4.e
        ├── article-canvas.tsx      # árbol ESTABLE alrededor del cuerpo (§4.a)
        ├── site-page-header.tsx    # cabecera de la pestaña Sitio
        ├── editor-status-bar.tsx   # palabras · minutos · /guias/slug
        ├── settings-panel.tsx      # las cinco secciones, en <aside> o en la hoja
        ├── publication-section.tsx
        ├── cover-section.tsx
        ├── slug-section.tsx
        ├── seo-section.tsx         # + vista del resultado de búsqueda
        └── file-status-section.tsx
```

`body-toolbar.tsx` e `inline-prompt.tsx` van **fuera** del barrel y al lado de
`article-body-editor.tsx`, que es su único consumidor: si entraran al barrel
que importa `article-form.tsx`, arrastrarían íconos y tipos del editor al
chunk inicial, que es lo que el `next/dynamic` de `:29-38` evita.

### 3.d Pantalla completa: la mudanza a `(editor)`

El precedente existe y dice exactamente esto: «Route group del editor:
pantalla completa, sin sidebar ni topbar — el lienzo se queda con todo el
viewport» (`src/app/(editor)/layout.tsx:3-5`), hoy con `/compartir/[quoteId]`
adentro, cuyo editor usa `flex h-dvh flex-col bg-(--color-paper)`
(`share-editor.tsx:945`). Las dos páginas se mudan con `git mv` y **las URLs
no cambian** (un route group no aparece en la ruta); el listado se queda en
`(dashboard)`, así que conviven `(dashboard)/…/guias/page.tsx` y
`(editor)/…/guias/nueva/page.tsx`, que resuelven a URLs distintas.

Lo que cambia y lo que no, verificado:

- **Auth**: `(editor)/layout.tsx:15` hace `requireProfile()`, igual que
  `(dashboard)/layout.tsx:30`, y cada página sigue con
  `requireRole('admin', 'owner')`. Sin cambios.
- **404**: hay un solo `not-found.tsx` en todo `src/app` (el de la raíz), así
  que `notFound()` rinde lo mismo desde cualquiera de los dos grupos (§6.5).
- **Toasts**: el `Toaster` está en el layout raíz (`src/app/layout.tsx:62`).
- **Lo que se pierde, a propósito**: sidebar, topbar, `ChatWidgetLauncher` y
  los providers del dashboard (`(dashboard)/layout.tsx:71-136`). Ninguno lo
  usa el formulario: `useConfirm`, `useRouter` y `sonner` no dependen de
  ellos.
- **`revalidatePath`** de las actions (`web-articles-actions.ts:19-22`) es
  por path, no por grupo: sin cambios.

Se descartó dejar las páginas en `(dashboard)` con un `fixed inset-0` por
encima del chrome: el sidebar y el widget de chat seguirían montados debajo,
peleando z-index y scroll, para imitar algo que el grupo `(editor)` ya da.

### 3.e El `key` y su test

**El `key` no se mueve**: `ArticleForm` sigue siendo
`<ArticleFormFields key={props.article?.id ?? 'new'} {...props} />`
(`article-form.tsx:72-74`), y `ArticleFormFields` sigue sembrando su estado
una sola vez con `useState(article?.x ?? …)` (`:87-106`). Por eso el test
sigue cubriendo lo mismo: renderiza `ArticleForm` dos veces en la misma
posición con guías distintas (`:86-108`, `:112-133`), y sin el `key` el
título se quedaría con el valor de la primera.

**Lo que sí cambia es el selector, y hay que cambiarlo en el commit 4.** El
test busca el título con `container.querySelector('input')` en cinco lugares
(`:92`, `:105`, `:116`, `:121`, `:133`). Hoy funciona porque el título es el
primer `<input>` del DOM (`article-form.tsx:307`). En el rediseño el título
es un `<textarea>` (mockup `:117`) y el primer `<input>` pasa a ser el
`type="file"` de la portada, dentro del panel: el primer `expect` recibiría
`''` en lugar de `'Guía A'` y **fallaría fuerte**, no en silencio. El arreglo
es un solo helper,
`container.querySelector<HTMLTextAreaElement>('textarea[name="title"]')`, con
`name="title"` en el `<textarea>` del lienzo. Asignar `.value` y despachar
`input` funciona igual sobre un `<textarea>`.

Tres cosas que el árbol nuevo **no** puede hacer, porque romperían el test
sin que ninguna tenga que ver con el `key`:

1. **Mover `article-body-editor.tsx`**: el `vi.mock('./article-body-editor')`
   (`:17-21`) dejaría de interceptarlo y ProseMirror real no corre en jsdom.
2. **Usar `useMediaQuery`**: llama `window.matchMedia` sin guarda
   (`src/hooks/use-media-query.ts:16`, `:24`) y jsdom no lo implementa
   (precedente del stub: `advance-panel.test.tsx:25-40`). Por eso el panel es
   responsive **por CSS** (§7), no por JS.
3. **Leer `useSearchParams`/`usePathname` o usar nuqs**: el mock de
   `next/navigation` solo trae `push`/`refresh`/`replace` (`:23-25`). El
   `returnTo` ya llega por props desde la página, y la pestaña
   Escribir/Sitio vive en `useState` (§9.6).

**Prueba de mutación** (en la verificación del commit 4, sin commitearla):
reemplazar el `key` por uno fijo, correr el test y ver los dos `it` en rojo.

---

## 4. Lo que el mockup introduce

### 4.a La pestaña «Sitio»

**Qué es**: la guía como se va a ver en elimportadordevehiculos.com, en
claro, dentro del editor. El mockup la llama «Previsualización» /
«Previa» (`:327`); en la app se llama **Sitio** (§9.5).

**De dónde salen los estilos: de `.cuerpo-guia`, reusada tal cual.** El
bloque `.guia-cuerpo.site` del mockup (`:42-48`) son siete declaraciones, y
seis son **exactamente** valores claros de tokens del tema: `#1c2333` =
`--color-ink`, `#48526b` = `--color-ink-soft`, `#3641f5` =
`--color-copper-ink`, `#f2f4f7` = `--color-surface-3`, `#e7e9ee` =
`--color-line`, `#465fff` = `--color-copper` (`globals.css:79-89`, `:109`).
Los cinco primeros son los que `.cuerpo-guia` ya usa; el sexto es el borde de
la cita que gana en §5.f. La séptima (`#101828` en títulos) colapsa a
`--color-ink` (§5.b). O sea: la diferencia entre el lienzo oscuro y la página
clara del mockup **es el modo del tema, no otra tipografía**. No nace
`.cuerpo-guia-sitio` ni un modificador `.site`.

**Cómo se ve clara con la app en oscuro**: un bloque nuevo en `globals.css`
fija los tokens en su valor claro dentro de `.vista-sitio`, **sin repetir un
solo hex**, con la función `--theme(… inline)` de Tailwind 4, que resuelve al
valor literal de `@theme` en tiempo de build. Verificado dos veces contra la
versión instalada (4.3.0): en el fuente (`node_modules/tailwindcss/dist/lib.js`,
`--theme(--x inline)` llama a `resolveThemeValue(x, true)`) y compilando una
sonda con `compile()` de `tailwindcss`: con `@theme { --color-ink: #1c2333 }`
y `.dark { --color-ink: #f5f7fa }`, la regla
`.vista-sitio { --color-ink: --theme(--color-ink inline) }` sale como
`--color-ink: #1c2333`, incluso para un token que ninguna utilidad usa:

```css
/* Pestaña «Sitio» del editor de guías. El sitio público es solo claro
   (elimportador-web/design/tokens.css:7), así que la vista previa fija los
   valores CLAROS de @theme en su subárbol también con la app en oscuro.
   `--theme(… inline)` los copia en build: una sola fuente, cero hexes. */
.vista-sitio {
  --color-ink: --theme(--color-ink inline);
  --color-ink-soft: --theme(--color-ink-soft inline);
  --color-ink-faint: --theme(--color-ink-faint inline);
  --color-line: --theme(--color-line inline);
  --color-surface-2: --theme(--color-surface-2 inline);
  --color-surface-3: --theme(--color-surface-3 inline);
  --color-copper-ink: --theme(--color-copper-ink inline);
  color: var(--color-ink);
  background: var(--color-surface-2);
  color-scheme: light;
}
```

Tres reglas que ese bloque impone a todo lo que va adentro, y que el commit 7
tiene que respetar:

1. **Solo utilidades de token.** Nada de `dark:`, `.badge` a secas, `.btn-*`
   ni `.input`: la variante `dark` del proyecto es `&:is(.dark *)`
   (`globals.css:3`) y `.dark .badge` (`:666-668`) matchea igual adentro del
   subárbol, porque `.dark` está en `<html>`. Por eso el contenedor de
   `article-body-editor.tsx:328` (`border-gray-200 bg-white
dark:border-gray-800 dark:bg-gray-dark`) pierde esas clases: dentro de
   Sitio pintaría una caja oscura.
2. **Nada de alias**. `--color-card-bg: var(--color-surface)` (`:145`,
   `:285`) se resuelve en `<html>` y se hereda ya resuelto: redefinir
   `--color-surface` adentro no lo cambia. Adentro se usan los tokens de
   arriba, nunca `--color-card-bg`/`--color-section-bg`.
3. **El color heredado se fija**: `body` pone `color: var(--color-ink)`
   (`:318-319`) y los hijos heredan el valor **computado** (el oscuro). Por
   eso el bloque declara su propio `color`.

**Mismo editor, no un segundo render.** La pestaña Sitio no imprime
`bodyHtml` con `dangerouslySetInnerHTML`: es el mismo `EditorContent` de
Tiptap con `editor.setEditable(false, false)`. Dos detalles que el commit 7
tiene que cumplir:

- **El segundo argumento es obligatorio.** `setEditable(editable,
emitUpdate = true)` emite `update` por defecto (`@tiptap/core`,
  `dist/index.js:6817-6821`) → `onUpdate` → `onChange` → `touch()`
  (`article-body-editor.tsx:174-177`, `article-form.tsx:474-477`): cambiar de
  pestaña prendería «Cambios sin guardar» sin que nadie haya escrito nada.
- **El árbol alrededor del cuerpo no cambia de forma** entre las dos
  pestañas. Un solo `article-canvas.tsx` con la misma secuencia de hijos:
  cabecera (textareas en Escribir, `site-page-header` en Sitio) → portada
  (solo en Sitio) → `ArticleBodyEditor` → pie (solo en Sitio). Los
  condicionales dejan su hueco (`{cond && …}`), así que React no remonta el
  editor: el historial de deshacer y la selección sobreviven al ir y volver.
  Si Escribir y Sitio fueran dos componentes distintos envolviendo al
  editor, cada cambio de pestaña lo recrearía.

El `Placeholder` («Escribí la guía…», `article-form.tsx:482`) se oculta solo
en Sitio: la extensión lo pinta únicamente si el editor es editable
(`showOnlyWhenEditable`).

**Qué tan lejos queda del sitio real, sin mentir.** La promesa ya está
escrita y no se amplía: «La vista previa promete **estructura idéntica**»,
no fidelidad de píxel (`docs/DECISIONES.md:3610-3620`), y se descartó el
`<iframe>` al sitio porque exigiría que `web.guias` sirviera guías no
publicadas (`:3622-3626`).

| Aspecto           | elimportadordevehiculos.com                                                                                                                                      | Pestaña Sitio                                                                             | ¿Miente?                                                                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orden de bloques  | Cabecera (categoría → `h1` → resumen → autor · fecha · minutos) → portada → cuerpo → botón de contacto (`guias/[slug]/page.tsx:88-95`, `cabecera-guia.tsx:7-22`) | El mismo                                                                                  | No. **El mockup no sigue este orden**: portada arriba de todo (`:101-105`), categoría en píldora (`:107`) y autor al pie (`:145-153`). Manda el sitio |
| Ancho de lectura  | `max-w-190` = 760 px (`page.tsx:90`)                                                                                                                             | 760 px (el `anchoLectura` por defecto del mockup, `:252`)                                 | No                                                                                                                                                    |
| Portada ausente   | No se dibuja (`page.tsx:91`)                                                                                                                                     | No se dibuja                                                                              | No. El rayado de «portada 16:9» del mockup (`:102-104`, `:383`) no existe en el sitio                                                                 |
| Autor             | Solo si tiene `is_public_profile` (`web.guias`, `20260915120000:184`)                                                                                            | Solo si está en `authorOptions`                                                           | No                                                                                                                                                    |
| Fecha             | `published_at`, «18 de septiembre de 2026» (`elimportador-web/src/shared/fecha.ts:21-26`)                                                                        | El mismo dato con `fmtDate` («18 sep 2026»); sin publicar: «la fecha se fija al publicar» | Formato distinto, dato igual. `published_at` no cambia al republicar (`web-articles-actions.ts:356-357`, `:378`)                                      |
| Minutos           | `reading_minutes` guardado                                                                                                                                       | `computeReadingMinutes` en vivo, la misma función que lo guarda                           | No                                                                                                                                                    |
| Cuerpo            | El HTML guardado, re-sanitizado con una allowlist más ancha (`elimportador-web/src/shared/html-guia.ts:15-41`)                                                   | El mismo documento de Tiptap que se va a mandar a guardar                                 | No: estructura idéntica                                                                                                                               |
| Tipografía        | Archivo + JetBrains Mono; cuerpo 16→17 px, `h2` 22→31 px fluidos (`design/tokens.css:120-127`, `:200-205`)                                                       | Geist; 17 / 26 / 19 px                                                                    | **Sí, a propósito**, y se dice en pantalla                                                                                                            |
| Color             | Enlaces en tinta `#12527e`, borde de cita rojo `#c22630` (`tokens.css:29-31`, `:220-224`, `:241-245`)                                                            | `--color-copper-ink` y `--color-copper`                                                   | **Sí, a propósito**, y se dice en pantalla                                                                                                            |
| Chrome del sitio  | Barra, pie, breadcrumb                                                                                                                                           | No se dibuja                                                                              | Omisión declarada                                                                                                                                     |
| Botón de contacto | «Contactar asesor disponible», rojo (`boton-contactar.tsx:18`, `:53`)                                                                                            | Marcador inerte con el mismo texto, en copper                                             | Color distinto                                                                                                                                        |

Una línea arriba de la página, fuera de ella y en `--color-ink-faint`, lo
dice: «Vista aproximada: mismo orden y mismos bloques que
elimportadordevehiculos.com; la tipografía y los colores del sitio son
otros.»

### 4.b El menú «⋯»

El mockup trae cuatro ítems (`:333-337`). Lo que entra:

| Ítem del mockup        | Entra               | Cuándo se monta                                                  | Qué hace                                                                                                                                                                                                                                     |
| ---------------------- | ------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicar como borrador | **No** (decisión 4) | —                                                                | —                                                                                                                                                                                                                                            |
| Copiar la URL pública  | Sí                  | Edición, `article.is_published` y URL base conocida (decisión 3) | `navigator.clipboard.writeText` + toast. Solo publicada: `web.guias` filtra `is_published` (`20260915120000:185`) y el sitio da 404 a un slug que no está (`page.tsx:64`)                                                                    |
| Abrir en el sitio      | Sí                  | Ídem                                                             | `<a target="_blank" rel="noopener noreferrer">`. Caveat: el sitio cachea `porSlug` por días con la etiqueta `guias` (`infra/repositorios/guias.ts:20-26`); sin los secretos de revalidación en vault, un cambio recién guardado puede tardar |
| Eliminar guía          | Sí                  | Solo edición                                                     | `deleteWebArticle` (`:398-430`) detrás del **mismo** confirm del listado, con su copy (`guias-screen.tsx:91-98`). Al terminar, `setDirty(false)` —para que no salte el `beforeunload`— y `router.push(destination)`                          |

En el alta no hay ningún ítem posible, así que el «⋯» **no se monta**. El
toast del mockup para borrar dice «Guía enviada a la papelera» (`:347`): es
falso, `web_articles` no es raíz de la papelera (las cuatro de `CLAUDE.md`
son `vehicles`, `catalog_vehicles`, `office_vehicles` y `quotes`) y el
borrado es definitivo; manda el copy del listado.

Forma: el patrón de Contactos, que ya es del rediseño —disparador de
44 × 44, `useClickOutside` con Escape, ítems `min-h-11`
(`contactos/components/empresa-ficha/ficha-header.tsx:52-57`, `:96-123`)—,
con una corrección: ahí el ítem destructivo pinta `text-(--color-rust)`
(`:123`), hue base como texto; acá va `--color-rust-ink` (6.35:1 en claro).

### 4.c El slug: «auto» y bloqueo

**La regla real es «se publicó alguna vez», no «está publicada».** En el
cliente, `slugLocked = article != null && article.published_at != null`
(`article-form.tsx:115`); en el servidor, si el slug cambió y
`current.published_at != null`, rechaza (`web-articles-actions.ts:240-247`).
Y `published_at` es pegajoso: despublicar solo pone `is_published = false`
(`:335-341`) y republicar conserva la primera fecha (`:356-357`, `:378`). Una
guía despublicada sigue con el slug congelado: alguien pudo haber guardado
esa URL.

**Cómo lo dibuja el mockup, y por qué no se copia**: `slugLocked: published`
(`:423`), donde `published` es el segmentado **local** (`:299`). Falla tres
veces: (1) congela el slug en el instante en que se toca «Publicada», antes
de guardar; (2) lo descongela si una guía publicada se pasa a «Borrador», y
el servidor lo rechazaría igual; (3) no congela una guía despublicada, que el
servidor sí congela. Además deja «auto» activo con el campo bloqueado
(`:214`, sin `disabled`) y pasa `slugify` a cada tecla (`onSlug`, `:446`):
como `slugify` recorta guiones al borde (`:288`), **no se puede tipear un
guion** — «a-» se vuelve «a» antes de la letra siguiente.

**El rediseño**:

- **Bloqueado** (misma condición de `:115`, leída de las props): campo de
  solo lectura, «auto» no se monta (hoy tampoco, `:389`), y el hint de hoy
  (`:374`).
- **Libre**: el campo guarda lo que se tipea, crudo, como hoy (`:382-385`).
  «auto» llama a `slugifyTitle(title)` (`web-articles-slug.ts:25-32`),
  deshabilitado con el título vacío (hoy `:397`). El formato se avisa inline
  con `validateSlugFormat` (`:36-55`, pura y sin imports de servidor), al
  salir del campo — el servidor sigue siendo el que decide, y la unicidad
  (`checkSlugAvailable`, `:120-141`) solo la sabe él.
- **Seguir al título** (el «se sugiere solo mientras no lo toques» del
  mockup, `:426`, `:443`): **solo en el alta**, hasta que se edita a mano o se
  aprieta «auto» (que lo re-engancha). En una edición nunca sigue: el slug
  guardado fue una decisión. Hoy no sigue nunca (§9.3).
- Sin el tope de 72 caracteres del mockup (`:288`): ni `slugifyTitle` ni la
  base lo tienen.

### 4.d La barra de formato: sticky, no burbuja

| Opción                  | Qué es                                                                                                                                                                                                  | Veredicto                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hoy**                 | Una fila fija arriba de la caja del editor (`article-body-editor.tsx:329`), sin sticky: en una guía larga, al bajar, la barra se va con el scroll. Botones de ~26 px (`p-1.5` + ícono de 14, `:662`)    | Se reemplaza                                                                                                                                                                                                                                       |
| **Mockup** («flotante») | `position: sticky; top: 0`, translúcida con desenfoque (`:385`): flota sobre el texto mientras se baja                                                                                                  | **Esta**                                                                                                                                                                                                                                           |
| BubbleMenu de Tiptap    | Burbuja sobre la selección (`@tiptap/react/menus`). Disponible sin dependencia nueva: `@tiptap/extension-bubble-menu@3.30.2` es `optionalDependencies` de `@tiptap/react` y ya está en el store de pnpm | Descartada: (1) el mockup no la dibuja; (2) en un teléfono se pisa con el menú nativo de selección (copiar/pegar) justo donde apoya el pulgar; (3) «Imagen» y «Tabla» no tienen selección donde anclarse, así que igual haría falta una barra fija |

**Cómo queda**: sticky arriba del área que scrollea (el encabezado vive
fuera de ese scroll, así que `top: 0` queda justo debajo),
`bg-(--color-paper-soft)/92` + `backdrop-blur`, centrada a 760 px. Los dos
formularios inline (enlace y texto alternativo) viven **dentro** del bloque
sticky: si no, al editar un enlace al final de la guía el campo quedaría
fuera de vista.

**Botones**: los de hoy, en el orden del mockup (`:386-398`), con dos
diferencias. Se suma «Párrafo» (`setParagraph()`; `<p>` ya está en el
allowlist). Se **conservan** los contextuales que el mockup no dibuja:
texto alternativo cuando hay una imagen seleccionada (`:406-414`) y fila /
columna / borrar fila / borrar tabla dentro de una tabla (`:431-462`). Siguen
siendo íconos de lucide con `aria-label` (`:656-661`), no las letras del
mockup, y el enlace sigue siendo el formulario inline (el `window.prompt` del
mockup, `:473`, lo prohíbe `no-alert`, como ya dice `:183-184`).

### 4.e El indicador del encabezado

Lee el estado que existe y no persiste nada. Precedencia de arriba abajo:

| Estado (ya existe)       | Texto                  | Color                                                         |
| ------------------------ | ---------------------- | ------------------------------------------------------------- |
| `saving` (`:104`)        | «Guardando…» + spinner | `--color-ink-faint`                                           |
| `error != null` (`:105`) | «No se guardó»         | `--color-rust-ink`; el detalle, en la banda de §6.6           |
| `dirty` (`:106`)         | «Cambios sin guardar»  | `--color-amber-ink` (4.96:1 en claro) + punto `--color-amber` |
| Limpio, edición          | «Sin cambios»          | `--color-ink-faint`                                           |
| Limpio, alta             | «Sin guardar todavía»  | `--color-ink-faint`                                           |

El «Guardado hace 5 s» del mockup (`:323-324`), con su `setInterval`
(`:272`), no se construye: con Guardar saliendo del editor (decisión 2) ese
estado no es alcanzable. Si la decisión 2 se da vuelta, «Guardado ·
{fecha de `updated_at`}» es la fila que falta.

### 4.f El resultado de búsqueda (SEO)

Espeja lo que el sitio emite, no lo que dibuja el mockup:

- **Título** = `(seo_title || title) + ' · El Importador de vehículos'`: el
  sitio hace `title: guia.seoTitulo ?? guia.titulo` (`page.tsx:34`) dentro
  de la plantilla de `layout.tsx:32`. El contador mide solo la parte de la
  guía contra 60, como el mockup (`:430`) —el sufijo de 29 caracteres no lo
  controla quien escribe—; la vista del resultado muestra el título entero
  cortado a una línea con elipsis, que es lo que Google recibe (§9.8).
- **Descripción** = `seo_description || excerpt` (`page.tsx:35`:
  `seoDescripcion ?? resumen`; el `||` del cliente equivale porque la action
  normaliza los vacíos a `null`, `web-articles-validation.ts:49-53`,
  `:104-106`). Si faltan las dos, el sitio no emite descripción: la vista dice
  «Sin descripción: Google elige un fragmento del cuerpo», en vez de quedar
  vacía. Contador contra 158 y corte a 155 + «…» (mockup `:429-430`).
- **Colores de los contadores**: más del máximo, `--color-rust-ink`; más del
  85 %, `--color-amber-ink`; si no, `--color-ink-faint` (mockup `:304`).
- **Host**: decisión 3.

`serpTitle`/`serpDescription`/`seoLengthTone` y `SITE_TITLE_SUFFIX` viven en
`lib/web-articles-editor.ts` con un test que fija el orden de caída contra el
del sitio y cita las dos líneas del otro repo: ningún test de ip puede leer
ese archivo, así que la paridad es de papel (el mismo límite que
`DECISIONES.md` ya reconoce para las dos allowlists).

### 4.g Publicación, estado del archivo y barra de estado

- **Publicación** (decisión 1, §0, resuelta): `publicationStatus(article)` →
  `nueva` (`article == null`) · `borrador` (`!is_published && published_at
== null`) · `despublicada` (`!is_published && published_at != null`) ·
  `publicada`. Texto del chip de la sección Publicación (de solo lectura, no
  un control): «Borrador · nunca se publicó», «Publicada · desde 18 sep
  2026», «Despublicada · se publicó el 18 sep 2026» — mismo estilo que el
  chip del listado (`badge badge-pine` «Publicada» y `badge` sin color
  «Borrador», `article-list.tsx:74-78`; el estado por defecto va sin color).
  Debajo, un enlace «Despublicar» (solo si `is_published`) que llama a
  `setWebArticlePublished(id, false)`, mismo confirm que el listado.
  El botón **primario del encabezado** sigue la tabla de la decisión 1 (§0):
  «Guardar borrador» en `nueva`, «Publicar» en `borrador`/`despublicada`,
  «Guardar cambios» en `publicada`. En los cuatro casos sigue siendo el
  `onSubmit` de siempre (`createWebArticle`/`updateWebArticle`, frozen en
  §1 — esta decisión no le pide a la action nada nuevo): en el alta guarda
  nomás (no hay id todavía para publicar, `createWebArticle` no lo devuelve,
  §0 decisión 4); en `borrador`/`despublicada` guarda **y además** dispara
  `setWebArticlePublished(id, true)` tras guardar bien, con el mismo confirm
  que el listado, antes de tocar nada (si esa segunda llamada falla, el
  contenido ya se guardó y el error se avisa en la banda de §6 en vez de
  navegar y taparlo). Tras publicar o despublicar desde el enlace:
  `router.refresh()`. Como el formulario no está sucio en ese momento,
  re-renderizar con props nuevas sin remontar es seguro, y el chip, el texto
  del primario y el bloqueo del slug salen de las props, no del estado
  local.
- **Estado del archivo**: Palabras (`countWords(bodyText)`), Lectura
  (`computeReadingMinutes(bodyText)`, «—» con 0 palabras: la función devuelve
  1 para un texto vacío, `web-articles-validation.ts:67-69`), Último cambio
  (`fmtDateTime(article.updated_at)`) y Primera publicación
  (`fmtDate(article.published_at)` o «Nunca»). En el alta: «Todavía no se
  guardó». El rótulo es «Último cambio» y no «Última edición» porque
  `updated_at` también se mueve al reordenar el listado (un UPDATE por fila,
  `web-articles-actions.ts:439-443`) y al publicar. `fmtDateTime` y no
  `relativeTime`: la hora relativa sale distinta en el render del servidor y
  en el del cliente.
- **Barra de estado**: `1.240 palabras · 7 min de lectura · /guias/<slug>`, en
  mono; `/guias/…` con el slug vacío.

---

## 5. Traducción de color

**42 literales de color, 153 usos** en el mockup (34 hex y 8 `rgba`),
extraídos con un script sobre `Guias.dc.html` y medidos por distancia RGB
euclidiana. El mockup tiene **tres zonas** y cada una se mide contra el modo
en que va a vivir:

- **Oscura** (encabezado, lienzo, panel, barra de estado; 125 usos): contra
  los valores **oscuros** (`globals.css:257-285`) — el método de `TOKENS.md`.
- **Sitio** (la página clara, `:42-48`, `:103-112`, `:146-150`, `:373`,
  `:383`; 23 usos): contra los valores **claros** (`:77-96`, `:108-116`,
  `:141-145`) — el método de `TOKENS-claro.md`, porque `.vista-sitio` la fija
  clara.
- **Resultado de búsqueda** (`:221-224`; 5 usos): imita la paleta de Google;
  se resuelve por rol (§5.c).

Desempate, en las tres: **el token que conmuta con el tema gana** sobre el
exacto que no conmuta (la escala `gray-*`/`brand-*` no tiene override en
`.dark`, que solo redefine los semánticos, `:257-285`).

### 5.a Zona oscura

| Hex       | Usos | Líneas del mockup                                                                                                | Rol                                                  | Token                                                     | Nota                                                                                                                                                                                               |
| --------- | ---- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#313847` | 23   | `:39, 54, 56, 67, 177, 183, 187, 193, 205, 209, 211, 214, 219, 229, 233, 236, 332, 354, 385, 400, 404, 407, 419` | Bordes y filetes                                     | `--color-line`                                            | Exacto · ya en `TOKENS.md`                                                                                                                                                                         |
| `#9099ab` | 23   | `:41, 66, 118, 176, …, 400`                                                                                      | Texto secundario, kickers del panel, placeholders    | `--color-ink-faint`                                       | Exacto · ya. Excepción: la **bajada** (`:118`) va en `--color-ink-soft` (§9.2)                                                                                                                     |
| `#f5f7fa` | 9    | `:31, 32, 52, 90, 183, 187, 229, 233, 313`                                                                       | Texto principal, `h2`/`h3` del lienzo, título        | `--color-ink`                                             | Exacto · ya                                                                                                                                                                                        |
| `#1b202b` | 9    | `:54, 177, 183, 187, 211, 229, 233, 400, 420`                                                                    | Encabezado, barra de estado, fondo de campos         | `--color-paper-soft`                                      | Exacto · ya. Los campos usan `.input`/`.select` (`globals.css:429-453`), que en oscuro dan `gray-dark` `#1a2231`, ya en `TOKENS.md` a 6.4 de este mismo hex                                        |
| `#465fff` | 8    | `:36, 73 ×2, 229, 233, 303, 332, 354`                                                                            | Borde de cita, Guardar, foco, activo                 | `--color-copper`                                          | Exacto · ya                                                                                                                                                                                        |
| `#3e4658` | 8    | `:21, 77, 90, 158, 159, 170, 322, 420`                                                                           | Borde fuerte, agarradera, separador «·»              | `--color-line-strong`                                     | Exacto · ya. El «·» de `:158-159` es texto decorativo a 1.72:1: va con `aria-hidden`                                                                                                               |
| `#151922` | 7    | `:15, 21, 52, 67, 359, 404, 407`                                                                                 | Fondo                                                | `--color-paper`                                           | Exacto · ya                                                                                                                                                                                        |
| `#c8cfdb` | 7    | `:36, 56, 213, 240, 332, 339, 354`                                                                               | Texto de botones secundarios, cita, valores          | `--color-ink-soft`                                        | Exacto · ya                                                                                                                                                                                        |
| `#9cb9ff` | 6    | `:17, 37, 58, 214, 332, 354`                                                                                     | Enlaces, kicker «Sitio web · Guías», «auto», activo  | `--color-copper-ink`                                      | Exacto · ya. El kicker **no** usa `.kicker` (`globals.css:686-688`, `text-brand-500`: 3.37:1 en oscuro), sino `kicker text-(--color-copper-ink)` (8.38:1): la utilidad gana a la capa `components` |
| `#232936` | 5    | `:40, 56, 77, 214, 322`                                                                                          | ←, menú, hover, chip «Borrador», `th` del lienzo     | `--color-surface`                                         | Exacto · ya. **Salvo el `th`** (`:40`): se queda `--color-surface-3`, que es lo que `.cuerpo-guia th` ya usa (`:615-618`) y es exacto al `th` claro del mockup (`:47`)                             |
| `#ffffff` | 3    | `:35, 73, 303`                                                                                                   | `strong` del lienzo; texto sobre copper              | Sobre copper: `--color-white`. `strong`: `--color-ink`    | **Fila nueva por rol**: `--color-white` es exacto pero no conmuta; como texto de cuerpo, en claro sería blanco sobre blanco. `strong` hereda `--color-ink` y se marca con peso (`:570-572`)        |
| `#fda29b` | 3    | `:205, 304, 339`                                                                                                 | «Quitar portada», contador excedido, «Eliminar guía» | `--color-rust-ink` (oscuro)                               | Exacto · **fila nueva**                                                                                                                                                                            |
| `#e6eaf2` | 1    | `:28`                                                                                                            | Texto del cuerpo                                     | `--color-ink`                                             | 21.4 · ya                                                                                                                                                                                          |
| `#3641f5` | 1    | `:73`                                                                                                            | Hover de Guardar                                     | `--color-copper-dark` (lo pone `.btn-copper`, `:385-387`) | Exacto · ya                                                                                                                                                                                        |
| `#ffb95e` | 1    | `:304`                                                                                                           | Contador cerca del límite                            | `--color-amber-ink`                                       | Exacto · ya                                                                                                                                                                                        |
| `#32d583` | 1    | `:321`                                                                                                           | Chip «Publicada»                                     | `--color-pine-ink`, vía `badge badge-pine`                | Exacto · ya                                                                                                                                                                                        |
| `#2b3240` | 1    | `:90`                                                                                                            | Fondo del toast                                      | —                                                         | Exacto a `--color-surface-2` · **N/A**: el toast es `sonner` y no se pinta a mano                                                                                                                  |
| `#0d1017` | 2    | `:359, 361`                                                                                                      | «Mesa» alrededor de la página en Sitio               | `--color-paper-dim`                                       | 9.4 · **fila nueva**. Sigue el tema (queda fuera de `.vista-sitio`): en claro es `#f0f2f5`, una mesa gris clara alrededor de la página blanca                                                      |
| `#c2d6ff` | 1    | `:18`                                                                                                            | `a:hover` global del mockup                          | —                                                         | **Fila nueva, N/A**: solo le toca al ← (`:56`, el único `<a>`), que en la app es un botón con hover de fondo (`--color-surface-2`)                                                                 |

### 5.b Zona Sitio (clara, dentro de `.vista-sitio`)

| Hex                  | Usos | Líneas              | Rol                                         | Token                                             | Nota                                                                                                                                                                                                  |
| -------------------- | ---- | ------------------- | ------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#101828`            | 4    | `:43, 44, 110, 149` | `h2`/`h3`, `strong`, `h1`, nombre del autor | `--color-ink`                                     | 19.6 · **fila nueva**. `--color-black` es exacto pero no es un rol de texto del tema; el sitio tampoco distingue: cuerpo y títulos van en `--color-carbon` (`tokens.css:40`, `:142`, `:198`)          |
| `#e7e9ee`            | 3    | `:48, 112, 146`     | Bordes de tabla, filetes                    | `--color-line`                                    | Exacto · ya en `TOKENS-claro.md`                                                                                                                                                                      |
| `#48526b`            | 2    | `:45, 111`          | Cita, bajada                                | `--color-ink-soft`                                | Exacto · ya                                                                                                                                                                                           |
| `#667085`            | 2    | `:106, 150`         | Línea de metadatos, firma                   | `--color-ink-faint`                               | 21.5 · ya                                                                                                                                                                                             |
| `#1c2333`            | 1    | `:42`               | Texto del cuerpo                            | `--color-ink`                                     | Exacto · ya                                                                                                                                                                                           |
| `#3641f5`            | 1    | `:46`               | Enlace                                      | `--color-copper-ink`                              | Exacto · ya                                                                                                                                                                                           |
| `#465fff`            | 1    | `:45`               | Borde de cita                               | `--color-copper`                                  | Exacto · ya. Hue base en un borde decorativo: lo que `CLAUDE.md` permite                                                                                                                              |
| `#f2f4f7`            | 1    | `:47`               | `th`                                        | `--color-surface-3`                               | Exacto · ya                                                                                                                                                                                           |
| `#ffffff`            | 1    | `:373`              | La página                                   | `--color-surface-2`                               | Exacto en claro · **fila nueva**                                                                                                                                                                      |
| `#2a31d8`            | 1    | `:107`              | Texto de la categoría                       | `--color-copper-ink`                              | 35.2 · **fila nueva** (misma resolución que `puertos-plan.md` §7.b, que nunca llegó a `TOKENS-claro.md`). Va como etiqueta mono en mayúsculas, como el sitio (`cabecera-guia.tsx:9`), no como píldora |
| `#ecf3ff`            | 1    | `:107`              | Fondo de la píldora de categoría            | —                                                 | Ya en `TOKENS-claro.md` (→ `copper-soft`) · **N/A acá**: no hay píldora                                                                                                                               |
| `#e4e7ec`            | 1    | `:147`              | Círculo del avatar                          | `--color-surface-3` (relleno del avatar sin foto) | **Fila nueva por rol**: `TOKENS-claro.md` lo manda a `--color-line`, pero ahí era un borde; acá es un relleno                                                                                         |
| `#98a2b3`            | 1    | `:103`              | Texto del placeholder de portada            | —                                                 | Ya en `TOKENS-claro.md` · **N/A acá**: el placeholder no existe (el sitio no dibuja portada ausente)                                                                                                  |
| `#eef1f6`, `#e4e8ef` | 1+1  | `:383`              | Rayado del placeholder de portada           | —                                                 | **Fila nueva, N/A**: ídem                                                                                                                                                                             |

### 5.c El resultado de búsqueda

Los cuatro colores de `:221-224` imitan la paleta de Google. Se descartó
excluirlos como «color de un tercero» —el caso de `vehicle_states` en
`TOKENS.md`—, porque eso exigiría escribirlos a mano en el código, que es lo
que este frente prohíbe, y porque el trabajo de esa tarjeta es mostrar largo
y corte, no el azul de Google. Se resuelven **por rol**, como `TOKENS.md` hizo
con `#262d3a`, y la tarjeta **sigue el tema** (no va dentro de
`.vista-sitio`):

| Hex       | Rol         | Token                | Distancia (contra claro)                                                                        |
| --------- | ----------- | -------------------- | ----------------------------------------------------------------------------------------------- |
| `#ffffff` | Fondo       | `--color-surface`    | 2.4                                                                                             |
| `#5f6368` | Breadcrumb  | `--color-ink-faint`  | 52.9 (`--color-ink-soft` está a 28.8, pero queda para la descripción: se conserva la jerarquía) |
| `#1a0dab` | Título      | `--color-copper-ink` | 94.7                                                                                            |
| `#4d5156` | Descripción | `--color-ink-soft`   | 21.6                                                                                            |

Las cuatro son **filas nuevas** en `TOKENS-claro.md`, marcadas «por rol». El
borde de la tarjeta (`#313847`, `:221`) es `--color-line`, que ya tiene fila.

### 5.d Transparencias y sombras

| Literal                                       | Líneas                      | Rol                                | Resuelto                                                                                                                                           | Nota              |
| --------------------------------------------- | --------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `rgba(70,95,255,.16)`                         | `:332, 354`                 | Ajustes / «⋯» activos              | `--color-copper-soft` (.12 claro, .20 oscuro: `:90`, `:269`)                                                                                       | **Fila nueva**    |
| `rgba(50,213,131,.35)` + `rgba(2,122,72,.15)` | `:321`                      | Borde y fondo del chip «Publicada» | `badge badge-pine` (`:674-676`): borde `pine-ink/40`, fondo `pine-soft`, que en oscuro **es** `rgba(2,122,72,0.15)` (`:270`)                       | **Fila nueva**    |
| `rgba(27,32,43,.92)`                          | `:385`                      | Barra de formato translúcida       | `bg-(--color-paper-soft)/92` + `backdrop-blur` — el mismo idioma `/N` que `bg-(--color-copper)/5` de `TOKENS-claro.md`                             | **Fila nueva**    |
| `rgba(10,13,20,.55)`                          | `:165`                      | Fondo detrás de la hoja            | El de `Drawer`, `bg-black/50` (`drawer.tsx:205`)                                                                                                   | N/A               |
| `rgba(0,0,0,.5)`, `.45`, `.35`                | `:77`, `:90`/`:404`, `:373` | Sombras                            | Menú: `shadow-lg` (precedente `ficha-header.tsx:104`). Hoja: la de `Drawer` (`shadow-2xl`, `drawer.tsx:176`). Página: `--shadow-theme-lg` (`:150`) | N/A: no son color |

### 5.e Resumen: filas nuevas y tokens nuevos

- **Tokens nuevos en `globals.css`: cero.** Los 42 literales colapsan a
  tokens o clases que existen, o son N/A.
- **Bloque nuevo en `globals.css`: `.vista-sitio`** (§4.a). No es un token:
  re-declara siete tokens existentes con su valor claro, vía
  `--theme(… inline)`, sin repetir hexes.
- **Filas nuevas en `TOKENS.md`** (zona oscura, sección «Guías»):
  `#fda29b`, `#0d1017`, `#c2d6ff` (N/A), `#ffffff` como `strong` (por rol),
  `rgba(70,95,255,.16)`, `rgba(50,213,131,.35)` + `rgba(2,122,72,.15)`,
  `rgba(27,32,43,.92)`.
- **Filas nuevas en `TOKENS-claro.md`** (zona Sitio y resultado):
  `#101828`, `#2a31d8`, `#ffffff` (página), `#e4e7ec` como relleno (por rol),
  `#eef1f6`/`#e4e8ef` (N/A), y los cuatro del resultado de búsqueda.
- **Ya tienen fila: 24 de los 34 hex** (16 en `TOKENS.md`, 8 más en
  `TOKENS-claro.md`); dos de ellos suman además una fila «por rol»
  (`#ffffff` y `#e4e7ec`). Sin fila previa: los otros 10 hex y los 8 `rgba`.

### 5.f Qué pasa con `.cuerpo-guia`

- **Sigue siendo la única clase del cuerpo** y su comentario sigue siendo
  cierto: «Promete ESTRUCTURA, no tipografía» (`globals.css:533-541`). Su
  único consumidor es el editor (`article-body-editor.tsx:119`): cambiarla no
  toca ninguna otra pantalla.
- **Pasa a la escala de lectura del mockup** (`:28-40`): cuerpo 17 px /
  1.72 (hoy `text-sm leading-relaxed`, `:542-544`); `h2` 26 px, 600,
  `-0.015em` (hoy `text-xl`, `:558-560`); `h3` 19 px, 600 (hoy `text-base`,
  `:566-568`); márgenes de párrafo y lista en `em`; tabla a 15 px. A 17 px el
  campo además esquiva el zoom automático de iOS al enfocar (se dispara por
  debajo de 16 px).
- **Colores: casi todo ya era token.** Cambia uno: el borde de la cita pasa
  de `--color-line` a `--color-copper` (`:591-595`), el del mockup
  (`:36`, `:45`). `strong` no se pinta de blanco (§5.a).
- **`.article-body-editor-content`** (`:620-631`) pierde el `px-3 py-2` de
  caja (el lienzo pone su propio aire), pasa de `min-h-64` a `min-h-80` (el
  `min-height: 320px` de `:380`) y su placeholder deja `--color-gray-400`
  (no conmuta) por `--color-ink-faint`.
- **La pestaña Sitio la reusa tal cual** dentro de `.vista-sitio` (§4.a). No
  se copia la `.cuerpo-guia` del sitio (`elimportador-web/design/tokens.css:187-287`):
  cada repo tiene la suya a propósito (`tokens.css:180-186`,
  `DECISIONES.md:3610-3620`).

---

## 6. Casos no felices, uno por uno

| #   | Caso                                               | Hoy                                                                                                                                                                                                                                                                                                                                                                           | En el rediseño                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Cómo se verifica                                                                                                               |
| --- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Guía sin portada**                               | Recuadro «Sin portada» (`article-form.tsx:334-338`); `cover_url` vacío se guarda como `null` (`web-articles-actions.ts:24-26`)                                                                                                                                                                                                                                                | Panel: zona de arrastre vacía con «arrastrá una imagen o hacé clic» (mockup `:198-203`). Sitio: **sin bloque de imagen**, como el sitio (`page.tsx:91`), y una línea fuera de la página: «Sin portada: el sitio la publica sin imagen». Nada en el encabezado                                                                                                                                                                                                                          | Guía sin portada: Sitio sin imagen; guardar funciona                                                                           |
| 2   | **Ningún autor con `is_public_profile`**           | El select queda con «Sin autor» y el hint del arreglo del 2026-09-15 (`912f5302`): «Nadie tiene el perfil público activado todavía…» con enlace a Equipo (`:438`, `:445-454`)                                                                                                                                                                                                 | Se conserva el hint y el enlace. Dos cambios: la opción vacía se llama «Sin firma» (mockup `:414`), y el enlace **pasa por el confirm de salida**: hoy es un `<Link>` directo (`:449`) que con cambios sin guardar se los lleva sin preguntar. `handleLeave(href?)` generaliza `:174-185`                                                                                                                                                                                              | Local: `update profiles set is_public_profile = false`. Alta: hint visible. Con cambios, clic en el enlace → confirm           |
| 2b  | **Autor que dejó de ser público** (derivado del 2) | Se muestra «(ya no es perfil público)» (`:134-151`)… y guardar falla con «El autor elegido no es un perfil público» (`web-articles-actions.ts:104-116`). Es una trampa: no se puede corregir ni una coma sin cambiar la firma                                                                                                                                                 | Aviso inline bajo el select, **antes** de guardar, en `--color-rust-ink`: «{nombre} ya no es perfil público: elegí otra firma o «Sin firma» para poder guardar». No se cambia solo: cambiar un dato en silencio es peor. Sitio: sin autor, como `web.guias`                                                                                                                                                                                                                            | Sacarle `is_public_profile` al autor de una guía: aviso visible al abrirla                                                     |
| 3   | **Categoría jubilada que la guía usa**             | «(jubilada)» al final de las opciones (`:153-167`, desde `7522bbd4`). Guardar funciona: la action no mira `is_active` y `web.guias` tampoco (`DECISIONES.md:3992-4000`)                                                                                                                                                                                                       | Igual, más un hint bajo el select: «Jubilada: ya no se ofrece para guías nuevas; esta guía la conserva». Sitio muestra la etiqueta normal, como el sitio                                                                                                                                                                                                                                                                                                                               | Jubilar una categoría en uso; abrir la guía: «(jubilada)» + hint; guardar funciona                                             |
| 3b  | **Todas las categorías jubiladas** (alta)          | `categoryOptions` vacío → `categoryId = ''` (`:91-93`) → select sin opciones → «La categoría es obligatoria» recién al guardar (`web-articles-validation.ts:89-92`)                                                                                                                                                                                                           | Hint con enlace a Categorías (por `handleLeave`) apenas se abre el panel                                                                                                                                                                                                                                                                                                                                                                                                               | Jubilar las cinco; abrir el alta                                                                                               |
| 4   | **Cuerpo vacío**                                   | Placeholder «Escribí la guía…» (`:482`, extensión `Placeholder`, `article-body-editor.tsx:111`). El servidor rechaza «El cuerpo no puede quedar vacío» (`web-articles-validation.ts:83-87`), también para el `<p></p>` de Tiptap (`web-articles-validation.test.ts:52-60`)                                                                                                    | Placeholder igual (ahora en `--color-ink-faint`, §5.f). Barra de estado: «0 palabras · —». Sitio: cabecera completa y, en lugar del cuerpo, «Sin cuerpo: así no se puede guardar». El error del servidor sale en la banda del 6                                                                                                                                                                                                                                                        | Vaciar el cuerpo y guardar: banda con el mensaje; nada navega                                                                  |
| 5   | **Id inexistente**                                 | `notFound()` (`[id]/editar/page.tsx:25-28`). Un uuid mal formado también: `getWebArticleById` ignora el error de Postgres y devuelve `null` (`queries/web-articles.ts:99-104`). Único `not-found.tsx`: el de la raíz                                                                                                                                                          | La página se muda a `(editor)` sin cambiar esas líneas; `(editor)` no tiene `not-found.tsx` propio, así que sigue el de la raíz. Pariente: una guía borrada desde otra pestaña → «esta guía ya no existe…» (`web-articles-actions.ts:233-238`, `:302-305`) en la banda                                                                                                                                                                                                                 | `/configuracion/sitio-web/guias/00000000-0000-0000-0000-000000000000/editar` y `/…/abc/editar` → **404** en la pestaña Network |
| 6   | **Fallo de subida de imagen**                      | (a) no es imagen: `coverError` (`:193-197`) / `imageError` (`article-body-editor.tsx:268-272`); (b) HEIC que el navegador no decodifica: mensaje de `decodeImageFile` (`:300-306`); (c) pesa más de 5 MB comprimida (`web-article-cover.client.ts:51-55`, `:121-125`); (d) falla la red al guardar: `setError` (`article-form.tsx:228-238`, `:247-254`) y el formulario queda | Mismos mensajes, nuevo lugar. (a)-(c) inline en su zona: la portada en su sección del panel; el cuerpo, debajo de la barra de formato (dentro del bloque sticky). (d) una **banda persistente** bajo el encabezado con `role="alert"` —el patrón de `guias-screen.tsx:150-154`— más «No se guardó» en el indicador; en teléfono se ve aunque la hoja esté cerrada. Errores en `--color-rust-ink`: hoy `:362` y `:540` pintan con `--color-rust`, hue base como texto (3.63:1 en claro) | DevTools offline al guardar; subir un `.pdf` como portada; un HEIC en Chrome de escritorio                                     |
| 7   | **Teléfono a 390 px, 44 px reales**                | —                                                                                                                                                                                                                                                                                                                                                                             | §7                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | §7                                                                                                                             |

**Un hueco del caso 6 que existe hoy y este frente no arregla**: si la
portada sube bien (`article-form.tsx:229`) y después falla una imagen del
cuerpo (`:243`), la portada queda en el bucket sin ninguna fila que la
referencie — el rollback del servidor (`fail()`,
`web-articles-actions.ts:170-173`) nunca corre porque la action no llega a
llamarse. Lo mismo con las imágenes del cuerpo que subieron antes de la que
falló. Reintentar con los mismos archivos reusa los objetos por hash
(`web-article-cover-images.ts:25-36`), así que el huérfano solo persiste si
se abandona. Arreglarlo es tocar la capa 2 de las cuatro de `CLAUDE.md`
desde el cliente; queda anotado en §10.

---

## 7. Teléfono a 390 px

```
┌─────────────────────── 390 px ──────────────────────┐
│ [←]  SITIO WEB · GUÍAS                         [⋯] │  fila 1 · 44 px
│      Cómo importar tu auto desde…  Borrador         │
│ [ Escribir │ Sitio ]        [Ajustes] [Guardar •]   │  fila 2 · 44 px
├─────────────────────────────────────────────────────┤
│ [H2][H3][¶][B][❝][•][1.][🔗][🖼][▦][⌫] →           │  sticky, scroll-x
│ Título de la guía (29 px)                           │
│ Bajada                                              │
│ Cuerpo (17 px)…                                     │
├─────────────────────────────────────────────────────┤
│ 1.240 palabras · 7 min de lectura · /guias/como-im… │  barra de estado
└─────────────────────────────────────────────────────┘
```

- **Responsive por CSS, no por JS** (el porqué, en §3.e). El `<aside>` es
  `hidden lg:flex`; por debajo de `lg` el botón «Ajustes» abre
  `<Drawer side="bottom" handle>`, que ya trae agarradera, foco, Escape,
  bloqueo de scroll y `max-h-[85dvh]` (`drawer.tsx:84-91`, `:134-168`,
  `:187-190`), con un pie de ancho completo que cierra la hoja: el patrón del
  «Ver resultados» de `FilterShell` (`filter-shell.tsx:291-303`), acá con el
  texto «Listo». Corte en `lg` (1024), no en los 900 del mockup (`:293`): es
  el de `FilterShell` (`:242`).
- **Encabezado en dos filas por debajo de `sm`**, una desde `sm`. Cuenta de la
  fila 2 a 390: 390 − 2 × 16 de margen = 358; «Ajustes» ≈ 88, «Guardar» ≈ 96,
  dos huecos de 8 → quedan 158 para el segmentado, 79 por pestaña. El texto
  del indicador se oculta por debajo de `sm` y su estado pasa a un punto en
  «Guardar» (`--color-amber`), con el `aria-label` «Guardar (hay cambios sin
  guardar)».
- **Shell en `h-dvh`**, como `share-editor.tsx:945`: el alto sigue a la barra
  del navegador móvil.
- **Barra de formato en una sola fila con scroll horizontal**, no en varias
  filas: a 44 px por botón son 11 fijos + hasta 4 contextuales, y tres filas
  sticky se comerían un tercio de la pantalla con el teclado abierto.
- **Título a 29 px** (mockup `:314`).

**Inventario de áreas táctiles por debajo de `lg`**:

| Control                                             | Hoy                                                   | En el rediseño                                                                                                 |
| --------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| ←, «⋯», «Ajustes», «Guardar»                        | Volver `btn-sm` ≈ 30 px (`article-form.tsx:298`)      | `h-11` / `size-11` (precedente `ficha-header.tsx:91`, `:99`; `filter-shell.tsx:242`)                           |
| Escribir / Sitio                                    | —                                                     | Botones `min-h-11`. `SegmentedControl` no tiene tamaño de 44: se le pasa `[&>button]:min-h-11` por `className` |
| Botones de la barra de formato                      | ≈ 26 px (`p-1.5` + 14, `article-body-editor.tsx:662`) | `size-11` (`lg:size-8`)                                                                                        |
| Campos del enlace y del texto alternativo, ✓ y ✕    | `h-8`, `p-1.5` (`:504`, `:512`)                       | `h-11` / `size-11`                                                                                             |
| Cerrar el aviso de pegado                           | `p-1` + 12 (`:586`)                                   | `size-11`                                                                                                      |
| Ítems del «⋯»                                       | —                                                     | `min-h-11` (`ficha-header.tsx:111`)                                                                            |
| Selects, inputs, «auto», «Quitar portada», Publicar | `.select`/`.input` ≈ 38 px (`globals.css:432`)        | `h-11`                                                                                                         |
| Cerrar la hoja                                      | —                                                     | El de `Drawer`: `btn-sm` + `after:-inset-2` (`drawer.tsx:233`), ≈ 46 px de área                                |
| Enlaces a Equipo / Categorías dentro de un hint     | Texto corrido                                         | Texto corrido: excepción «inline» de WCAG 2.5.8                                                                |

**Verificación a 390 × 844** (DevTools, modo dispositivo): un snippet en la
consola que recorre `button, a, input, select, textarea, [role="radio"]`
visibles y lista los que midan menos de 44 × 44 en su `getBoundingClientRect`
→ solo pueden aparecer el cierre de la hoja (su área está en el `::after`,
que el rect no mide) y los enlaces de texto corrido.
`document.documentElement.scrollWidth <= 390` → sin scroll horizontal de
página.

---

## 8. Orden de commits

Cada commit deja la pantalla **usable**. El verificador de base es siempre el
mismo —`pnpm typecheck`, `pnpm run lint`, `pnpm test` y `pnpm build` en 0
errores y 0 warnings, como manda `CLAUDE.md`—, más la prueba de §1 (los
archivos congelados no cambian: `git diff --exit-code`). La columna dice lo
que **además** hay que mirar.

| #   | Commit                                                                                                                                                                                                                                                                                                                                                                      | Sha                               | Verificación                                                                                                                                                                                                                                                                                                                                                                      | Qué queda verde de punta a punta                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | `docs(rediseno): plan de implementación del editor de guías` — este archivo                                                                                                                                                                                                                                                                                                 | `c99bebd6`                        | `pnpm exec prettier --check docs/rediseno/guias-plan.md`                                                                                                                                                                                                                                                                                                                          | Nada de UI cambia                                                                                                                           |
| 1   | `docs(rediseno): mockup y tokens del editor de guías` — según las decisiones 6 y 7: restaura `TOKENS.md`/`TOKENS-claro.md` desde `HEAD`, suma las filas de §5.e, commitea el mockup como `Guias.dc.html`                                                                                                                                                                    | `b61893f0`, `425c83ad`            | El script de §5 re-corrido sobre el mockup: cada uno de los 42 literales aparece en una fila o en una exclusión, cero faltantes                                                                                                                                                                                                                                                   | Nada de UI cambia; queda la tabla que los commits 5-8 citan                                                                                 |
| 2   | `fix(ui): el segmentado activo pinta su texto con --color-copper-ink` — `segmented-control.tsx:96` (según la decisión 5)                                                                                                                                                                                                                                                    | `f43461c5`                        | `git diff` = un nombre de token. En claro, idéntico (mismo hex). En oscuro, dos pantallas que lo usen: el activo legible (5.56:1)                                                                                                                                                                                                                                                 | Las 22 pantallas del segmentado, legibles en oscuro                                                                                         |
| 3   | `feat(configuracion): reglas puras del editor de guías` — `countWords` en `web-articles-validation.ts` (y `computeReadingMinutes` la usa); nace `lib/web-articles-editor.ts` con su test                                                                                                                                                                                    | `743c8205`                        | `pnpm test src/features/configuracion/lib`: los casos de `computeReadingMinutes` (`web-articles-validation.test.ts:122-134`) sin tocar; los nuevos fijan la caída del SEO contra `page.tsx:34-35` y `layout.tsx:32` del sitio, y los cuatro estados de publicación                                                                                                                | Invisible                                                                                                                                   |
| 4   | `feat(configuracion): alta y edición de guías a pantalla completa` — `git mv` de las dos páginas a `(editor)`; shell `h-dvh` (encabezado con ← y Guardar, lienzo con título y bajada, barra de estado, `<aside>` con los campos de hoy **mudados sin cambiarles el comportamiento**); selector del test                                                                     | `a1757e89` (selector: `b6e38524`) | `pnpm build` lista `/configuracion/sitio-web/guias/nueva` y `/[id]/editar` una vez cada una. 404 con un uuid inexistente y con `abc`. Alta, edición, ← con cambios (confirm) y recarga con cambios (`beforeunload`). Test verde **y** la prueba de mutación de §3.e en rojo                                                                                                       | Las mismas dos pantallas, a pantalla completa. Por debajo de `lg` el `<aside>` queda debajo del lienzo, apilado: feo pero usable hasta el 8 |
| 5   | `feat(configuracion): lienzo de escritura de guías a escala de lectura` — `.cuerpo-guia` y `.article-body-editor-content` (§5.f), título `<textarea>` que crece, barra sticky en `body-toolbar.tsx` + `inline-prompt.tsx`, palabras y minutos en la barra de estado                                                                                                         | `37440474`                        | En `pnpm dev`: escribir una guía con cada formato del allowlist; bajar en una guía larga y ver la barra pegada arriba; editar un enlace al final con el campo a la vista. Claro y oscuro                                                                                                                                                                                          | El lienzo del mockup                                                                                                                        |
| 6   | `feat(configuracion): panel de la guía — publicación, portada, dirección, SEO y estado` — las cinco secciones, indicador del encabezado, el botón primario del encabezado alternando Publicar/Guardar cambios (según decisión 1), el chip de solo lectura + enlace Despublicar en el panel, menú «⋯» con su regla de colapso (según 3 y 4), arrastrar portada, slug de §4.c | `4ae371f6` (fix: `0882a8d0`)      | Publicar desde el editor (confirm), recargar: el primario pasa a «Guardar cambios», el chip a «Publicada» y el slug queda congelado; despublicar: el primario vuelve a «Publicar», el chip a «Despublicada» y el slug **sigue** congelado. Con cambios sin guardar, el botón de publicar deshabilitado con su motivo. Contadores en ámbar y en rojo. Eliminar desde «⋯» → listado | **La pantalla del mockup en escritorio**, pestaña Escribir                                                                                  |
| 7   | `feat(configuracion): pestaña Sitio de la guía` — bloque `.vista-sitio`, `site-page-header.tsx`, `setEditable(v, false)`                                                                                                                                                                                                                                                    | `1e80bb62`                        | App en oscuro → página clara. `grep` del CSS de `.next/static` → `.vista-sitio` con los hexes claros literales. Ir y volver entre pestañas **no** prende «Cambios sin guardar», y Ctrl+Z al volver deshace lo último tipeado (el editor no se remontó). Orden de bloques = el del sitio                                                                                           | La vista previa                                                                                                                             |
| 8   | `feat(configuracion): el editor de guías en teléfono` — hoja inferior, encabezado en dos filas, 44 px, barra con scroll horizontal                                                                                                                                                                                                                                          | `5a7af83d`                        | §7: el snippet de áreas táctiles y el de scroll horizontal a 390 × 844; la hoja abre y cierra con ×, fondo, Escape y «Listo»; guardar con la hoja cerrada                                                                                                                                                                                                                         | El editor completo en teléfono                                                                                                              |
| 9   | `feat(configuracion): estados no felices del editor de guías` — las filas de §6 que no cayeron en commits anteriores (2, 2b, 3, 3b, 4 en Sitio, la banda del 6)                                                                                                                                                                                                             | `beac71ef`                        | Reproducir cada fila de §6, en su orden                                                                                                                                                                                                                                                                                                                                           | Ninguna ruta del editor cae en un vacío feo ni en una trampa                                                                                |
| 10  | `docs(configuracion): editor de guías en README, DECISIONES y PLAN` — `configuracion/README.md` (hoy solo nombra las guías en la sección de buckets, `:525-530`), una entrada en `DECISIONES.md`, cierre en `PLAN.md`                                                                                                                                                       | _(este commit)_                   | `pnpm format`                                                                                                                                                                                                                                                                                                                                                                     | La documentación describe lo construido (patrón de `05f19101`)                                                                              |

Las decisiones 1 y 2 (§0) ya están resueltas tal como están descritas arriba:
no hace falta un commit 6-bis para ninguna de las dos.

**Un commit más, fuera de esta lista**: `3ceaba85`
(`fix(configuracion): el botón del editor de guías en el alta dice «Guardar
borrador»`), entre el commit 8 y el 9 — la corrección de la decisión 1
descrita arriba. No tiene número propio porque no es una zona nueva del
mockup: corrige una etiqueta que el commit 6/`0882a8d0` había dejado mal.

### 8.a Tests que se tocan

- **`article-form.test.tsx`** — commit 4, los cinco selectores de §3.e. Los
  dos `it` y sus `expect` no cambian. Es el único test existente que se toca.
- **`web-articles-validation.test.ts`** — commit 3, **se suman** casos de
  `countWords` (vacío, espacios repetidos, bloques separados por `\n\n` como
  los de `getText()`); los existentes no se tocan.
- **Nace** `lib/web-articles-editor.test.ts` — commit 3.
- **Siguen verdes sin tocarlos**: `web-articles-actions.test.ts`,
  `web-articles-html.server.test.ts`, `web-articles-slug.test.ts`,
  `web-article-categories-validation.test.ts`.
- **`sql-parity`**: nada. Sin migraciones, `snapshot-freshness.test.ts` no se
  entera.

---

## 9. Divergencias que resolví sin preguntar

Anotadas para poder revertirlas de una línea.

1. **Minutos de lectura a 200 palabras por minuto redondeando hacia arriba**
   (`web-articles-validation.ts:55`, `:65-71`), no a 220 redondeando al más
   cercano como el mockup (`:295`). Es lo que se guarda en `reading_minutes` y
   lo que el sitio muestra: otro número en el editor mentiría.
2. **La bajada va en `--color-ink-soft`**, no en `--color-ink-faint`
   (`:118`): es contenido que se escribe, y `ink-faint` en claro da 3.95:1
   sobre `paper` (`ink-soft`, 7.33:1).
3. **El slug sigue al título solo en el alta** (§4.c). Hoy no sigue nunca.
4. **Orden de la pestaña Sitio = el del sitio**, no el del mockup (§4.a).
5. **La pestaña se llama «Sitio»**, no «Previsualización»/«Previa» (`:327`):
   dice qué se previsualiza y entra en un segmentado de 79 px.
6. **Escribir/Sitio vive en `useState`**, no en la URL. `CLAUDE.md` pone en
   la URL tabs y drawers para que `returnTo` restaure la pantalla; acá nadie
   vuelve a un editor «en Sitio», y la URL obligaría a un adaptador de nuqs en
   el test (§3.e).
7. **El copy de la firma se corrige**: hoy (`article-form.tsx:427`) y en el
   mockup (`:190`) dice «al pie de la guía», y el sitio pone el autor **arriba**,
   junto a la fecha (`cabecera-guia.tsx:12-20`).
8. **El contador del título SEO no cuenta el sufijo del sitio**; la vista del
   resultado sí lo muestra (§4.f).
9. **Categoría como etiqueta y no como píldora** en Sitio (§5.b).
10. **«Último cambio» con `fmtDateTime`**, no «hace N s» (§4.g).
11. **«Cambios sin guardar» en ámbar**, no en el gris del mockup (§4.e): es el
    único estado del indicador que pide atención.
12. **Las categorías del mockup** («Guía, Noticia, Consejo, Caso real»,
    `:413`) son ilustrativas: salen de `web_article_categories` (hoy «Guía,
    Proceso, Costos, Legal, Noticia», `20260915120000:117-124`).
13. **Sin «Guardado hace N s»** (§4.e), sin «Duplicar» (decisión 4), sin tope
    de 72 caracteres en el slug (§4.c).

---

## 10. Fuera de alcance, anotado

Cosas que encontré y que este frente **no** arregla, para que no se
redescubran:

- **El refcount de guías cuenta localmente.** `cleanupOrphanWebArticleObjects`
  hace su propio `.or(cover_url.like…, body_html.like…)`
  (`web-articles-actions.ts:53-56`), que es lo que `CLAUDE.md` pide no volver
  a hacer, y `storage_object_refcount` no tiene el bucket `web-articles` en su
  mapa (`20260918160000_papelera_purga.sql:255-274`; un bucket fuera del mapa
  levanta excepción). Unificarlo es tocar el refcount, que este frente
  congela.
- **El huérfano de la subida parcial** (§6, al pie).
- **`.kicker` pinta `text-brand-500`** (`globals.css:686-688`): 3.37:1 en
  oscuro. El editor lo esquiva con `--color-copper-ink`; arreglarlo en la
  clase retoca todos los kickers de la app.
- **`.btn-ghost`, `.btn-secondary`, `.input`, `.select` y `.label` no son de
  tokens** (`globals.css:393-453`, `:654-660`): escala `gray-*` con variantes
  `dark:`. El editor los usa igual (son el estándar de la app) salvo dentro
  de `.vista-sitio`.
- **Dos hues base como texto fuera de este frente**: el borrar del listado
  (`article-list.tsx:119`) y el «Eliminar empresa» de Contactos
  (`ficha-header.tsx:123`), los dos `text-(--color-rust)`.
- **`created_by`/`updated_by` nunca se escriben** (§2): «editado por» no es
  posible sin tocar las actions.

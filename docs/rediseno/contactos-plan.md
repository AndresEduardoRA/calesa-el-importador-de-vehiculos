# Plan de implementación — Configuración › Contactos (opción `1b`)

Reconocimiento contra el repo de `docs/rediseno/contactos-rediseno.md` y del
mockup `docs/rediseno/Contactos.dc.html` (**solo `1b`**, líneas 270-476; `1a`
ignorada). **No se escribió nada en `src/`**: esto es el plan, con ruta y
línea.

La feature es cerrada: nadie fuera de ella importa nada de
`@/features/contactos` salvo su propia ruta
(`src/app/(dashboard)/configuracion/contactos/page.tsx:4-22`). Partir,
renombrar o borrar sus componentes no rompe a otra feature — el riesgo de este
frente está adentro, no en los bordes.

> **Antes de empezar: `docs/rediseno/` perdió diez archivos trackeados.** El
> árbol de trabajo tiene borrados (no commiteados) `TOKENS.md`, los cuatro
> mockups del frente anterior (`chat`, `dashboard`, `finanzas`,
> `logistica`.dc.html), `dashboard-actual.dc.html`,
> `detalle-vehiculo.dc.html`, `detalle-vehiculo-actual.dc.html`,
> `detalle-vehiculo.md` y `detalle-vehiculo-plan.md`; además `support.js` y
> `assets/logo-text.png` figuran modificados y `assets/logo-text-dark.png`
> borrado. Los archivos nuevos de este frente (`Contactos.dc.html`,
> `Puertos.html`, los dos `*-rediseno.md`) están sin trackear. Todo lo
> borrado sigue en `HEAD` y se recupera con
> `git restore docs/rediseno/<archivo>` — **no lo hice yo**, porque si el
> vaciado fue deliberado restaurarlo a ciegas pisa esa intención. Este plan
> lee `TOKENS.md` desde `HEAD` (`git show HEAD:docs/rediseno/TOKENS.md`).

---

## 0. Lo que no puedo decidir solo

1. **`TOKENS.md` cubre mockups oscuros y `Contactos` es el primero claro.**
   La tabla que la especificación manda usar (`contactos-rediseno.md:10-14`)
   existe en `HEAD` pero está borrada en el árbol de trabajo (ver el aviso de
   arriba), y sobre todo: sus 57 filas son de los cuatro mockups del frente
   anterior, que eran **solo oscuros**, y por eso mide las distancias «contra
   los valores **oscuros** de `globals.css`» (su propia introducción). De los
   23 colores de `1b` solo dos ya tienen fila —`#465fff` → `--color-copper` y
   `#3641f5` → `--color-copper-dark`, los dos «exacto»—: las otras ~21 son
   filas nuevas y hay que medirlas contra los valores **claros**, que es lo
   que hice en §3. **Pregunta**: ¿agrego esas filas a `TOKENS.md` (y anoto en
   su encabezado que desde acá la tabla cubre los dos modos), o el mapeo del
   mockup claro va en un documento aparte?

2. **«Empresa desactivada» no existe en el schema.** La especificación pide
   un estado desactivada con chip y fila atenuada
   (`contactos-rediseno.md:102`), y el copy del panel de ayuda promete que
   «conviene desactivar antes que borrar» (mockup:381). Pero
   `contact_companies` no tiene `is_active`
   (`supabase/migrations/20260907123007_remote_schema.sql:8765-8783`: solo
   `visibility`); la que sí lo tiene es `contact_categories`
   (`:8745-8756`). Con «no se toca el schema», **ese estado no se puede
   implementar**. **Pregunta**: ¿borro la fila de la tabla de estados y
   reescribo ese pedazo del copy (lo que hoy se puede hacer es pasarla a
   privada), o el estado entra en otro frente con migración?

3. **Una empresa puede tener N rubros y `1b` agrupa por uno.**
   `contact_company_categories` es M:N (`categoryIds: string[]`,
   `queries/empresas.ts:5-8`) y el formulario deja marcar varios
   (`empresa-form-drawer.tsx:152-194`). El mockup asume un rubro por empresa
   (`e.cat`, un string, mockup:494). **Pregunta**: ¿la empresa con dos rubros
   aparece en los dos grupos (y entonces la suma de los conteos de grupo es
   mayor que el total del contador), aparece solo en el de menor
   `sort_order`, o se agrupa aparte? Mi recomendación: aparece en cada grupo
   que le toca, el contador cuenta empresas distintas, y al final va un grupo
   «Sin rubro» para las que no tienen ninguno (hoy son posibles: el
   formulario no exige categoría).

4. **El filtro de visibilidad desaparece.** `1b` describe un solo control en
   la columna izquierda —el buscador (`contactos-rediseno.md:50-53`)— y la
   agrupación por rubro reemplaza a los chips de categoría. Lo que no
   reemplaza nada es el `SegmentedControl` Todos/Compartidos/Privados
   (`empresas-filters.tsx:46-52`). **Pregunta**: ¿se va? Si se va, muere
   `matchesVisibilityFilter`/`countEmpresas` y con ellos dos bloques de
   `lib/contactos-filters.test.ts` (:55-74 y :127-157), que es justo lo que
   las restricciones prohíben migrar. Mi recomendación: **el filtro se va de
   la pantalla pero las funciones y sus tests se quedan** (`filterEmpresas`
   se sigue llamando con `visibility='all'`), y se decide después si borrar
   código muerto.

5. **Qué chip de visibilidad lleva color.** Hoy: Compartido `badge badge-pine`
   (verde) y Privado `badge` sin color (`empresas-table.tsx:50-56`,
   `empresas-card-list.tsx:37-41`, `empresa-drawer.tsx:49-56`). El mockup
   invierte: Privada en ámbar y Compartida en gris (mockup:587-589). **El
   ámbar del mockup no es construible**: no hay `--color-amber-soft`, y hay
   precedente explícito de haberlo descartado por eso mismo
   (`lead-list-card.tsx:29-33`, `quote-card.tsx:50-56`). Además el default
   del schema es `private` (`remote_schema.sql:8775`), así que por la regla
   «el estado por defecto va sin color» el coloreado tendría que ser
   Compartida, no Privada. **Pregunta**: ¿se queda como hoy (Compartida
   `badge-pine`, Privada `badge`), o Privada pasa a `badge-copper` y
   Compartida a `badge`?

6. **`1b` no tiene historia de teléfono.** La grilla es
   `400px + minmax(0,1fr)` (mockup:342) y el preview es de 1760 px. Hoy la
   pantalla tiene camino propio de móvil: `useMediaQuery('(max-width: 767px)')` y
   `EmpresasCardList` (`empresas-screen.tsx:59` y `:185-197`). **Pregunta**:
   ¿en teléfono la lista y la ficha se apilan (lista → al elegir, la ficha
   ocupa la pantalla con un «volver»), o se conserva el par card-list +
   drawer que ya funciona? Hay precedente reciente de la primera forma en
   `logistica` (commit `5d13838e`, hojas y acción anclada).

7. **Los dos affordances sin definir de la ficha.** «Copiar datos» (qué copia
   exactamente; es la pregunta 7.2 de la especificación, todavía sin
   respuesta) y el botón «…» de más acciones (mockup:399): hoy la única
   acción destructiva es Eliminar, y vive en el footer del drawer
   (`empresa-drawer.tsx:68-74`). **Pregunta**: ¿el menú lleva solo Eliminar,
   o algo más?

8. **El «modo consulta» no lo puede activar ningún usuario** (ver §5 para el
   detalle): `requireProfile()` redirige a `/bloqueado` a los bloqueados
   (`src/features/auth/lib/auth.ts:33-35`) y `requireRole('admin','owner')`
   filtra al resto, así que todo el que ve esta pantalla puede escribir en
   ella. **Pregunta**: ¿cableo igual el `canWrite` (queda en `true` siempre,
   listo para cuando exista un rol de solo lectura) o documento la fila «Sin
   permiso de escritura» como inalcanzable y no agrego el booleano?

---

## 1. Mapa archivo por archivo

### 1.a Zona de `1b` → qué la cumple hoy

| Zona de `1b` (línea del mockup)                                                                  | Hoy lo cumple                                                                                                                                                    | Veredicto                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BackLink «← Configuración» (:328)                                                                | `page.tsx:35` `<BackLink href="/configuracion">`                                                                                                                 | **Sin cambios**                                                                                                                                                                       |
| Contenedor `#fafbfc`, radio, padding 40/32 (:326)                                                | `page.tsx:34` `className="section space-y-8"` → `.section` (`globals.css:309-313`, `--color-section-bg`)                                                         | **Sin cambios** (solo el gap: el mockup usa 22 px, hoy `space-y-8` = 32 px)                                                                                                           |
| Kicker + `h1` + lead + 2 botones (:331-339)                                                      | `PageHeader` (`src/components/ui/ui.tsx:21-46`), invocado en `page.tsx:37-41`                                                                                    | **Se muda**: de la página (server) a `contactos-screen.tsx` (cliente), porque los dos botones son estado de cliente. Cambia el `subtitle`                                             |
| Tab bar                                                                                          | `contactos-tab-bar.tsx:20-58` — **el mockup no la dibuja**                                                                                                       | **Se reestiliza**, mismas pestañas, en el mismo lugar (entre encabezado y grilla)                                                                                                     |
| Grilla `400px + minmax(0,1fr)` (:342)                                                            | `empresas-screen.tsx:135-222` (hoy: filtros arriba, tabla abajo, dos drawers)                                                                                    | **Nace** el layout; el orquestador se reescribe                                                                                                                                       |
| Buscador de la columna (:345-349)                                                                | `ListSearch` (`src/components/ui/list-search.tsx:13-57`), hoy dentro de `empresas-filters.tsx:39-45`                                                             | **Se reusa tal cual** (ya trae debounce de 350 ms, `:6`); cambia el placeholder                                                                                                       |
| Contador «N empresas / N de M» (:350)                                                            | No existe; los conteos viven en los chips (`empresas-filters.tsx:78-80`, vía `countEmpresas`)                                                                    | **Nace** (2 líneas, derivadas de `filtered.length` y `empresas.length`)                                                                                                               |
| Cabecera de grupo: punto + rubro + conteo mono (:355-359)                                        | No existe (la tabla es plana)                                                                                                                                    | **Nace**                                                                                                                                                                              |
| Fila de empresa: iniciales teñidas, nombre, subtítulo, chevron, fondo si seleccionada (:361-369) | `empresas-table.tsx` (128 líneas) y `empresas-card-list.tsx` (68)                                                                                                | **Nace** `empresa-row.tsx`; `empresas-table.tsx` **se borra**                                                                                                                         |
| Panel «¿Cómo funciona?» (:376-385)                                                               | No existe                                                                                                                                                        | **Nace**                                                                                                                                                                              |
| Ficha › cabecera: `h2` + 3 chips + dirección + Editar + «…» (:388-401)                           | Repartido entre `empresa-drawer.tsx:44-56` (título + chip de visibilidad), `datos-tab.tsx:27-37` (chips de rubro) y `empresa-drawer.tsx:57-77` (Editar/Eliminar) | **Nace** un componente de cabecera que absorbe los tres                                                                                                                               |
| Ficha › barra de contacto: teléfono, WhatsApp, email, Copiar datos (:404-409)                    | `datos-tab.tsx:39-53` los muestra como filas de texto, **sin enlaces**                                                                                           | **Nace**. Precedentes de enlace: `lead-contact-card.tsx:25-32` (`wa.me` + `replace(/\D/g,'')`), `live-camera-overlay.tsx:334` (`tel:`), `lead-portal-access-panel.tsx:42` (clipboard) |
| Ficha › panel Encargados (:412-436)                                                              | `personas-tab.tsx` (217 líneas)                                                                                                                                  | **Se parte**: `PersonaCard` (:16-93) sale a su archivo y se reduce a lo de `1b`; el contenedor con fetch/reload/confirm (:95-216) sigue siendo el dueño del estado                    |
| Ficha › panel Dónde aparece (:438-459)                                                           | `usado-en-tab.tsx` (109 líneas) — **ya son estas tres filas**                                                                                                    | **Se reestiliza**: se le quita la línea con el nombre de columna SQL (:16, :21, :26, :31) y el párrafo explicativo (:76-79), que en una ficha siempre visible es ruido                |
| Ficha › Nota interna (:460-463)                                                                  | `datos-tab.tsx:55-60`                                                                                                                                            | **Se reestiliza** + cambia la regla: sin nota, no se renderiza (hoy escribe «Sin notas.»)                                                                                             |
| Vacíos de la columna y de la ficha                                                               | `EmptyState` (`ui.tsx:177-200`); el de «búsqueda sin resultados» ya existe en `empresas-screen.tsx:163-184`                                                      | **Se reusa**; el de búsqueda se muda adentro de la columna izquierda                                                                                                                  |
| Drawer de detalle de 3 tabs                                                                      | `empresa-drawer/` (`empresa-drawer.tsx`, `empresa-drawer-body.tsx`, `datos-tab.tsx`)                                                                             | **Se borra**: la ficha siempre visible es su reemplazo                                                                                                                                |

### 1.b Archivo por archivo

| Archivo                                                                      | Líneas     | Qué le pasa                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(dashboard)/configuracion/contactos/page.tsx`                       | 59         | **Cambia**: el `PageHeader` (:37-41) se va al cliente; queda `requireRole` + las dos queries + el cableado de actions                                                                                                                       |
| `components/contactos-screen.tsx`                                            | 105        | **Cambia**: pasa a ser dueña del `PageHeader` y de los dos botones del encabezado, además del `activeTab` (:61)                                                                                                                             |
| `components/contactos-tab-bar.tsx`                                           | 60         | **Se reestiliza**. Genérico, mismas pestañas                                                                                                                                                                                                |
| `components/empresas-screen.tsx`                                             | 223        | **Se reescribe** el layout (:135-222) y el estado de selección (:67-69 → URL). Sobreviven `filtered`/`counts`/`activeCategorias` (:73-86) y `handleDeleteClick` (:106-130)                                                                  |
| `components/empresas-filters.tsx`                                            | 87         | **Se parte**: el `ListSearch` (:39-45) baja a la columna; el resto depende de la decisión 4                                                                                                                                                 |
| `components/empresas-table.tsx`                                              | 128        | **Se borra** (la tabla de 7 columnas no tiene zona en `1b`)                                                                                                                                                                                 |
| `components/empresas-card-list.tsx`                                          | 68         | **Se borra o se queda**, según la decisión 6                                                                                                                                                                                                |
| `components/empresa-drawer/empresa-drawer.tsx`                               | 92         | **Se borra**; su footer (:57-77) se convierte en los botones de la cabecera de la ficha                                                                                                                                                     |
| `components/empresa-drawer/empresa-drawer-body.tsx`                          | 81         | **Se borra**. Ojo con el `key={empresa.id}` (:76): es lo que hoy rearma el estado de los tabs al cambiar de empresa, y la ficha nueva necesita el mismo `key` para que los fetch por empresa se rearmen                                     |
| `components/empresa-drawer/datos-tab.tsx`                                    | 63         | **Se borra**; su contenido se reparte entre la cabecera (chips, :27-37), la barra de contacto (:39-53) y la nota (:55-60)                                                                                                                   |
| `components/empresa-drawer/usado-en-tab.tsx`                                 | 109        | **Se queda, reestilizado**, como el panel «Dónde aparece»                                                                                                                                                                                   |
| `components/empresa-drawer/personas-tab.tsx`                                 | 217        | **Se parte** en contenedor + `persona-row.tsx`                                                                                                                                                                                              |
| `components/empresa-drawer/persona-form-modal.tsx`                           | 207        | **Sin cambios de campos** (§5 de la especificación: conserva campos y validaciones); se reestiliza                                                                                                                                          |
| `components/empresa-form-drawer.tsx`                                         | 356        | **Se reagrupa** en las tres zonas de la ficha (identidad / contacto / encargados). Los campos y el puente a `FormData` (:139-150, :183-194, :290-298) no se tocan                                                                           |
| `components/categorias-screen.tsx`                                           | 170        | **Se reestiliza**. El punto de color (:19-23) ya es el mismo dato que las cabeceras de grupo                                                                                                                                                |
| `components/como-se-usa-tab.tsx`                                             | 187        | **Se reestiliza**; su párrafo de Borrado (:92-100) es el que se solapa con el panel de ayuda — por §5 gana la pestaña                                                                                                                       |
| `components/profile-combobox.tsx`                                            | 51         | **Sin cambios**                                                                                                                                                                                                                             |
| `components/index.ts`                                                        | 1          | **Sin cambios** (sigue exportando solo `ContactosScreen`)                                                                                                                                                                                   |
| `queries/empresas.ts`                                                        | 120        | **Cambia un `select`** (:48) — ver §2                                                                                                                                                                                                       |
| `queries/personas.ts`, `queries/categorias.ts`, `queries/profiles-search.ts` | 21/52/25   | **Sin cambios**                                                                                                                                                                                                                             |
| `actions/*`                                                                  | 5 archivos | **Sin cambios**. `createEmpresa` ya devuelve `empresaId` (:109) y hoy se descarta: `1b` lo usa para seleccionar la nueva                                                                                                                    |
| `lib/contactos-filters.ts`                                                   | 94         | **Se amplía** `matchesEmpresaSearch` (:14-27) con un parámetro opcional — ver §6, commit 3                                                                                                                                                  |
| `lib/category-colors.ts`                                                     | 21         | **Sin cambios** (es dato, §3)                                                                                                                                                                                                               |
| `lib/country-options.ts`                                                     | 6          | **Sin cambios**                                                                                                                                                                                                                             |
| `types.ts`                                                                   | 42         | **Una label**: `both` dice «Ambos» (:25) y el mockup dice «Empresa e intermediario» (mockup:491). El mockup manda en copy, y la label la comparten el chip y el radio-card (`empresa-form-drawer.tsx:129`), así que cambia en los dos lados |
| **Nace** `lib/group-empresas.ts`                                             | —          | Agrupar por rubro + ordenar grupos por `sort_order`. Puro, con tests propios                                                                                                                                                                |
| **Nace** `components/empresas-list/`                                         | —          | `empresas-list-column.tsx`, `empresa-row.tsx`, `grupo-header.tsx` (barrel `index.ts`, como manda la convención)                                                                                                                             |
| **Nace** `components/empresa-ficha/`                                         | —          | `empresa-ficha.tsx` (dueña del estado), `ficha-header.tsx`, `contacto-bar.tsx`, `encargados-panel.tsx`, `persona-row.tsx`, `donde-aparece-panel.tsx`, `nota-interna.tsx`                                                                    |
| **Nace** `components/como-funciona-panel.tsx`                                | —          | El panel colapsable de ayuda                                                                                                                                                                                                                |

**Nada de esto es un split por tamaño**: `persona-form-modal.tsx` (207 líneas)
y `empresa-form-drawer.tsx` (356) son un solo concern cohesivo y se quedan
enteros; lo que se parte se parte porque `1b` le cambia la responsabilidad.

---

## 2. Inventario de datos de la ficha

La página baja todo por props desde
`getEmpresasData()`/`getCategoriasData()` (`page.tsx:28-31`), y
`contact_companies` se lee con `select('*')` (`queries/empresas.ts:29-33`):
**todas las columnas de la empresa ya están en el cliente**.

| Dato de `1b`                                | De dónde sale                                                                                                | Veredicto                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chip de rubro (nombre + color)              | `empresa.categoryIds` (`empresas.ts:69`) + `categorias` (`:40-44`), lookup igual al de `datos-tab.tsx:21-23` | **Ya lo trae.** Pero son N, no 1 → decisión 3                                                                                                                                                                                                                                                                                      |
| Chip de relación                            | `contact_companies.relation`, `select('*')`                                                                  | **Ya lo trae.** Es **nullable** (`remote_schema.sql:8768`): el mockup hace `REL[e.rel] \|\| 'Empresa'` (:573) y afirmaría una relación que nadie cargó. Sin relación, sin chip — como ya hace `empresas-table.tsx:18`                                                                                                              |
| Chip de visibilidad                         | `contact_companies.visibility`, NOT NULL con default `private`                                               | **Ya lo trae** → decisión 5                                                                                                                                                                                                                                                                                                        |
| Teléfono                                    | `contact_companies.phone`                                                                                    | **Ya lo trae.** Nullable: el mockup no contempla la empresa sin teléfono, y es la acción primaria. Propuesta: sin teléfono, la primaria pasa a ser el email; sin ninguno de los dos, una línea de vacío en la barra                                                                                                                |
| Email                                       | `contact_companies.email`                                                                                    | **Ya lo trae** (nullable)                                                                                                                                                                                                                                                                                                          |
| Dirección · ciudad, país                    | `address`, `city`, `country`                                                                                 | **Ya lo trae** (los tres nullables); ya se renderizan en `datos-tab.tsx:6-12`                                                                                                                                                                                                                                                      |
| Nota interna                                | `contact_companies.notes`                                                                                    | **Ya lo trae**                                                                                                                                                                                                                                                                                                                     |
| Conteo «Encargados · N»                     | `personCount` (`empresas.ts:58-64`)                                                                          | **Ya lo trae**                                                                                                                                                                                                                                                                                                                     |
| Encargados: nombre, puesto, teléfono        | Columnas `contact_people.full_name`, `position`, `phone` (`remote_schema.sql:8808-8816`)                     | **Existen pero no se seleccionan** en el payload de la lista: `empresas.ts:48` pide solo `id, company_id`. Sí las trae `getContactPeople` (`personas.ts:15`, `select('*')`) vía la action `fetchPersonas` — ver §2.a                                                                                                               |
| Iniciales (empresa y persona)               | `initials()` de `@/lib/utils:66-73`, ya usado en `personas-tab.tsx:33`                                       | **Ya existe.** Ojo: el helper toma las dos primeras palabras y el mockup toma primera + última (:525-530) — «Mediterranean Shipping Company» da `MS` y no `MC`. Se usa el del repo                                                                                                                                                 |
| Color del rubro (punto, fondo de iniciales) | `categoryColor(name)` (`lib/category-colors.ts:19-21`)                                                       | **Dato, no token.** Corrección de la consigna: no viene de la base — `contact_categories` **no tiene columna `color`** y el mapa es fijo por nombre en TypeScript (`category-colors.ts:1-15`). Consecuencia real: una categoría creada desde la pestaña Categorías cae al gris `#94a3b8` (`:17`) y su grupo queda sin color propio |
| **Conteos de Embarques / DUI / Gastos**     | `getContactCompanyUsage(companyId)` (`empresas.ts:88-120`)                                                   | **Ya existen, exactos** — ver §2.b                                                                                                                                                                                                                                                                                                 |

### 2.a Los encargados: dos caminos, ninguno inventa una query

`1b` muestra `puesto · teléfono` de cada encargado en un panel **siempre
visible**. Hoy ese dato llega con un `fetchPersonas` al montar el tab
(`personas-tab.tsx:133-148`). Con la ficha siempre visible, eso es una
llamada por cada clic en la lista.

- **Opción A (recomendada)** — ampliar el `select` que ya existe:
  `empresas.ts:48` pasa de `'id, company_id'` a
  `'id, company_id, full_name, position, phone'` con el mismo orden que usa
  `getContactPeople` (`sort_order`, `full_name`), y
  `EmpresaWithCategories` gana `people`. El panel se pinta de props, sin
  round-trip. `fetchPersonas` **se queda**: es lo que le da a la modal de
  edición la fila completa (`email`, `notes`, `profile_id` y el join a
  `profiles`, `personas.ts:15`), que `1b` no muestra pero el formulario
  necesita. Tras mutar, `router.refresh()` alcanza (la página es
  `force-dynamic`, `page.tsx:24`) y el `reload()` local
  (`personas-tab.tsx:124-131`) deja de ser necesario.
- **Opción B** — dejarlo como hoy y pagar un `fetchPersonas` por selección.
  Más barato de escribir, pero son dos round-trips por clic (con los
  conteos) en una lista que existe para ser recorrida.

Ninguna de las dos toca el schema ni agrega una query. **La A cambia la forma
de un tipo, y eso rompe un test** — nombrado en §6.

### 2.b Los tres conteos: el punto caliente, y no hay bloqueante

**Ya existen, con los tres nombres exactos.** `getContactCompanyUsage()`
(`queries/empresas.ts:88-120`) devuelve
`{ customsDeclarations, shipments, vehicleExpenses, contactPeople }` con
cuatro `count: 'exact', head: true` sobre
`customs_declarations.broker_company_id`, `shipments.carrier_company_id`,
`vehicle_expenses.contact_company_id` (con `deleted_at is null`) y
`contact_people.company_id`. El wrapper `'use server'` también existe
(`fetchEmpresaUsage`, `actions/empresa-actions.ts:46-55`) y la pantalla **ya
lo recibe por props**: `page.tsx:49` → `contactos-screen.tsx:88` →
`empresas-screen.tsx:207`. El comentario de `:83-87` dice explícitamente que
es la única implementación y que no se duplique.

O sea: el panel «Dónde aparece» de `1b` es `usado-en-tab.tsx` reestilizado,
alimentado por la action que ya está cableada. **Cero queries nuevas.**

Dos cosas que sí hay que decir en voz alta:

1. **Es por empresa, no por lista.** Son 4 `count(*)` por empresa
   seleccionada. Si en algún momento se quisieran los conteos **en las filas
   de la lista** (no está en `1b`), eso sí es una query nueva —
   probablemente una vista agregada— y ahí hay que parar y preguntar, como
   manda `contactos-rediseno.md:16-17`.
2. **El cuarto conteo sobra en ese panel.** `contactPeople` ya es la cabecera
   del panel de la izquierda («Encargados · N»); en «Dónde aparece» se
   mostraría dos veces el mismo número. Se deja fuera del panel, no de la
   query (el mensaje de borrado lo usa, `empresas-screen.tsx:110`).

---

## 3. Traducción de color

Los 23 colores que aparecen en el markup de `1b` (líneas 270-476) más los
tres del chip de visibilidad, que viven en el `decorate()` compartido
(mockup:587-589).

Método, y por qué no es el de `TOKENS.md` tal cual: esa tabla mide distancia
RGB **contra los valores oscuros** porque los cuatro mockups que cubre eran
oscuros. `Contactos.dc.html` es claro, así que acá la distancia se mide contra
los valores **base** de `globals.css` (`:77-96`) y el criterio de desempate no
es la distancia sino **cuál de los dos candidatos conmuta con el tema**: la
escala `gray-*`/`brand-*`/`warning-*` no tiene override en `.dark`
(`globals.css:231-260` solo redefine los semánticos), así que un gris exacto
pero sin override pierde contra un token semántico un poco más lejos. Es la
misma lógica del «punto 1» de `TOKENS.md` (preferir `--color-copper-ink` ya
validado antes que fijar un hex nuevo del mockup).

Las dos filas que **ya están** en `TOKENS.md`: `#465fff` → `--color-copper` y
`#3641f5` → `--color-copper-dark`, ambas marcadas «exacto». Coinciden con lo
que resolví acá.

### 3.a Exactos — el mockup ya está escrito en tokens del proyecto

| Hex del mockup            | Usos en `1b` | Token                                                                                                                                                |
| ------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#e7e9ee`                 | 27           | `--color-line` (`:85`)                                                                                                                               |
| `#48526b`                 | 14           | `--color-ink-soft` (`:83`)                                                                                                                           |
| `#1c2333`                 | 14           | `--color-ink` (`:82`)                                                                                                                                |
| `#717c93`                 | 9            | `--color-ink-faint` (`:84`)                                                                                                                          |
| `#465fff`                 | 8            | `--color-copper` (`:88`)                                                                                                                             |
| `#fdfdfe`                 | 5            | `--color-surface` (`:79`) = `--color-card-bg` (`:145`)                                                                                               |
| `#3641f5`                 | 4            | `--color-copper-dark` (`:89`); como color de **texto**, `--color-copper-ink` (`:109`) — es el caso del enlace «Sumar» y del ícono del panel de ayuda |
| `rgba(15,23,42,.04)`      | 3            | `--shadow-theme-sm` (`:148`), que es lo que aplica `.card` (`:315-319`)                                                                              |
| `#f2f4f7`                 | 3            | `--color-surface-3` (`:81`)                                                                                                                          |
| `rgba(70,95,255,.12)`     | 2            | `--color-copper-soft` (`:90`)                                                                                                                        |
| `#d3d7e0`                 | 2            | `--color-line-strong` (`:86`)                                                                                                                        |
| `#fafbfc`                 | 1            | `--color-paper-soft` (`:142`) = `--color-section-bg` (`:143`), o sea la clase `.section` que la página ya usa                                        |
| `#a15d05` (visFg privada) | 1            | `--color-amber-ink` (`:116`)                                                                                                                         |
| `#027a48`, `#f7f8fa`      | 2            | `--color-pine` (`:92`), `--color-paper` (`:77`) — son del chrome del mockup (topbar/sidebar), no de la pantalla                                      |

### 3.b Colapsados al token semántico más cercano

El criterio es siempre el mismo: **la escala `gray-*`/`brand-*`/`warning-*`
no tiene override en `.dark`** (el bloque de oscuro, `globals.css:231-260`,
solo redefine los tokens semánticos), así que usarla para texto, borde o
fondo rompe el modo oscuro. Por eso ninguno de estos se queda en su gris
exacto.

| Hex                                                                 | Token exacto que existe (sin dark) | Token propuesto                                                                                                  | Δ RGB / distancia                                                                                                                                                          |
| ------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#344054` (11 usos: texto de botones secundarios)                   | `--color-gray-700` (`:51`)         | `--color-ink-soft`                                                                                               | `+20/+18/+23`, 35.4                                                                                                                                                        |
| `#667085` (4: kickers de panel y contador)                          | `--color-gray-500` (`:49`)         | `--color-ink-faint`                                                                                              | `+11/+12/+14`, 21.5                                                                                                                                                        |
| `#e4e7ec` (1: borde del chip de relación)                           | `--color-gray-200` (`:46`)         | `--color-line`                                                                                                   | `+3/+2/+2`, 4.1                                                                                                                                                            |
| `#98a2b3` (1: ícono de la lupa)                                     | `--color-gray-400` (`:48`)         | `--color-ink-faint`                                                                                              | `−39/−38/−32`, 63.2 — lejos, pero es el token de «ícono apagado» y ya es lo que usa `list-search.tsx:47`                                                                   |
| `#ecf3ff` (fondo de la fila seleccionada, mockup:612)               | `--color-brand-50` (`:30`)         | `--color-copper-soft`                                                                                            | Distinta formulación (sólido vs. alpha 12%) a propósito: `brand-50` no conmuta y `copper-soft` sí (`:244`)                                                                 |
| `#fffaeb` (visBg privada)                                           | `--color-warning-50` (`:66`)       | Depende de la decisión 5. Si el chip privado lleva color: `--color-copper-soft` (no existe `--color-amber-soft`) | —                                                                                                                                                                          |
| `rgba(161,93,5,.4)` (visBorder privada)                             | —                                  | `--color-amber-ink/40`, que es el patrón literal de `.badge.badge-*` (`globals.css:631-641`)                     | Exacto en claro; en oscuro conmuta                                                                                                                                         |
| `#f2f4f7` **usado como borde** entre filas de un grupo (mockup:361) | `--color-surface-3`                | `--color-line`                                                                                                   | En oscuro `surface-3` (`#333c4d`) es **más claro** que `line` (`#313847`): usar la superficie como línea invierte la intención. La cabecera de grupo ya separa visualmente |

### 3.c Los que no tienen token semántico — filas nuevas para `TOKENS.md`

| Hex del mockup                    | Dónde                                       | Propuesta                                                                                                                                                                             | Distancia                                 |
| --------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `#c3c9d4` (4 usos: los chevrones) | Fila de la lista y filas de «Dónde aparece» | `--color-line-strong` (`#d3d7e0`) como relleno decorativo, **o** `--color-ink-faint` siguiendo el precedente del repo (`empresas-table.tsx:112-114` pinta el chevron con `ink-faint`) | 24.4 a `line-strong`; 129.9 a `ink-faint` |
| `rgba(70,95,255,.05)`             | Fondo del panel de ayuda                    | `--color-copper` al 5 % (`bg-(--color-copper)/5`), no `--color-copper-soft` (que es 12 %, 2,4× más fuerte)                                                                            | —                                         |
| `rgba(70,95,255,.3)`              | Borde del panel de ayuda                    | `--color-copper` al 30 % (`border-(--color-copper)/30`)                                                                                                                               | —                                         |
| `#7c3aed` (1)                     | Ícono de «Declaraciones de aduana»          | `--color-theme-purple-500` (`#7a5af8`, `:74`) existe pero no conmuta. **Recomendación: los tres íconos en `--color-ink-faint`**                                                       | 33.9                                      |
| `#d97706` (1)                     | Ícono de «Gastos de vehículos»              | `--color-warning-600` (`#dc6803`, `:68`), tampoco conmuta. Misma recomendación                                                                                                        | 15.6                                      |

Sobre esos tres íconos: en el mockup coinciden con tres colores de
**categoría** (`#7c3aed` es Despachante, `#d97706` es Chapería), pero acá no
son categorías — son acentos decorativos de tres filas que no compiten. Por
la regla de badges del proyecto, «si todo tiene color, el color no dice
nada»; el dato de esas filas es el número, y el número ya va en `--color-ink`
con `font-mono`. Recomiendo los tres íconos neutros y dejar el color para el
punto del rubro, que sí identifica algo.

### 3.d Los colores de categoría: dato, no token

`#2563eb`, `#7c3aed`, `#d97706`, `#059669`, `#0891b2`, `#dc2626` y el
fallback `#94a3b8` del mockup (`:482-489`, `:521-522`) son **los mismos valores**
que `lib/category-colors.ts:8-17`. No se traducen. El chip de rubro de la
ficha (`catBg` = color + `1f`, borde = color, texto = color, mockup:392) es
**exactamente** `TagPill` (`src/components/ui/tag-pill.tsx:17-29`, que usa
`${color}20`): se reusa, no se reescribe.

Precedente directo en la propia tabla: `TOKENS.md` ya excluye cinco hexes
—entre ellos `#0891b2`, que es exactamente el color de «Warehouse / patio»—
bajo «Colores excluidos (no son tokens de UI)», porque representan el color
de un estado/fase configurable que sale de una fila de la base. El mismo
argumento aplica acá, con una diferencia que conviene anotar: los de
`vehicle_states` **sí** salen de la base, y estos no.

Consecuencia conocida y aceptada: `TagPill` pinta texto con el hue base, que
es lo que la regla `-ink` de `CLAUDE.md` evita — pero un color de dato no
tiene variante `-ink`, y `TagPill` es UI compartida (la usan también las
etiquetas de leads). No se «arregla» acá.

---

## 4. Selección en la URL (`?empresa=<id>`)

### 4.a Lo que hay hoy

- **La URL de esta pantalla está vacía**: `selectedEmpresaId` es `useState`
  (`empresas-screen.tsx:67-69`) y `activeTab` también
  (`contactos-screen.tsx:61`). No hay un solo `searchParams` en juego, así
  que `?empresa=` no puede colisionar con nada.
- **No hay paginación.** `getEmpresasData()` no lleva `.range()` ni
  `.limit()` (`empresas.ts:29-33`), `DataTable` no pagina
  (`src/components/ui/table.tsx` no tiene ni `page` ni `slice`) y
  `filterEmpresas` corre sobre el array completo
  (`empresas-screen.tsx:73-76`).
- **Respuesta directa: la búsqueda ya filtra sobre el total, no sobre la
  página visible.** `1b` no cambia eso. El único techo es el `max-rows` de
  PostgREST, que `supabase/config.toml` no fija localmente y que en la nube
  viene en 1000 filas: es el techo de hoy, no algo que introduzca este
  rediseño.

### 4.b Cómo se hace

`useUrlState('empresa', { history: 'push' })`
(`src/hooks/use-url-state.ts:32-63`). Precedente literal, mismo caso de uso:
`leads-list.tsx:193` (`useUrlState('lead', { history: 'push' })`).

Escribe con `shallow: true`, `scroll: false` y `clearOnDefault: true`
(`use-url-state.ts:38-43`), y eso es lo correcto acá por una razón concreta:
**no dispara navegación al servidor**, así que cambiar de empresa no
re-ejecuta `page.tsx`, no descarta el `activeTab` local ni el texto del
buscador, y no vuelve a pedir la lista. Lo único que depende del servidor son
los conteos de uso, y esos se piden con la action.

Por eso **no** se usa `useFilterParams`/`shallow: false`: ese patrón es para
filtros que el servidor tiene que volver a consultar (regla de `CLAUDE.md`), y
acá no hay nada que re-consultar. Si algún día los filtros pasan a la URL,
`useUrlState` usa `useQueryState` de nuqs, que hace merge por clave y no pisa
otros params.

### 4.c Las cuatro reglas de §4 de la especificación

1. **Sobrevive al refresh y es compartible**: sale gratis del param.
2. **Sin param, se selecciona la primera del primer rubro**: se **deriva**,
   no se escribe (`selectedId ?? primeraDelPrimerGrupo`). Escribirla haría un
   `push` al historial por cada entrada a la pantalla.
3. **Al filtrar, la selección no cambia aunque se caiga de los resultados**:
   la seleccionada se busca en `empresas` (la lista completa), no en
   `filtered`. Es exactamente lo que ya hace el drawer hoy, con su comentario
   justificándolo (`empresas-screen.tsx:88-92`). **Acá `1b` se aparta del
   precedente de leads a propósito**: `leads-list.tsx:200-205` limpia el id
   cuando se cae de los filtros; esta pantalla no debe hacerlo.
4. **Empresa privada de otra persona, o borrada, que llega por URL**: el id
   no está en `empresas` (RLS ni la devuelve, `remote_schema.sql:14730`) →
   el vacío «no encontrada», no un error.

Además: tras borrar, `setSelected(null)` (el param se limpia solo por
`clearOnDefault`) en lugar del `setSelectedEmpresaId(null)` de
`empresas-screen.tsx:126-129`; y tras crear, `createEmpresa` ya devuelve
`empresaId` (`empresa-actions.ts:109`) y hoy se descarta — `1b` lo usa para
dejar seleccionada la empresa nueva.

---

## 5. Permisos

### 5.a Dónde se decide hoy

En **dos** lugares, y ninguno es un componente:

1. **El gate de ruta**: `page.tsx:27`, `await requireRole('admin','owner')`.
   Es la única comprobación de rol de toda la feature: ninguna action valida
   rol (`empresa-actions.ts:60-66` solo exige sesión) y ningún componente
   recibe un `canEdit`/`canWrite`.
2. **RLS**, que es lo que de verdad decide fila por fila:

| Política                          | Línea                     | Condición                                                                               |
| --------------------------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| `contact_companies: leer`         | `remote_schema.sql:14730` | rol ∈ {admin, owner} **y** (`visibility='shared'` **o** `owner_id=auth.uid()`)          |
| `contact_companies: editar`       | `:14716`                  | idéntica a la de lectura                                                                |
| `contact_companies: eliminar`     | `:14720`                  | idéntica a la de lectura                                                                |
| `contact_companies: insertar`     | `:14724-14728`            | rol + `owner_id=auth.uid()` + **`not is_blocked`**                                      |
| `contact_people: acceso`          | `:14740`                  | `can_access_contact_company(company_id)` (`:620-630`) — heredan el acceso de su empresa |
| `contact_categories: admin/owner` | `:14709`                  | rol, sin distinguir lectura de escritura                                                |

### 5.b La conclusión incómoda

**Hoy no existe el «modo consulta».** Editar y eliminar tienen _exactamente_
la misma condición que leer: toda fila que llega a la lista es una fila que
el usuario puede modificar. Y el único caso que rompía la simetría —un
usuario bloqueado, que por RLS podría editar pero no insertar— tampoco
llega: `requireProfile()` lo redirige a `/bloqueado`
(`src/features/auth/lib/auth.ts:33-35`) antes de que `requireRole` corra.

Así que la fila «Sin permiso de escritura» de la especificación
(`contactos-rediseno.md:103`) describe un estado que **ningún usuario puede
alcanzar hoy**. De ahí la decisión 8: cablear el `canWrite` es plumbing
honesto y baratísimo (un booleano de `page.tsx` a los cuatro sitios), pero
hoy sería siempre `true`.

Lo que **sí** existe y hay que respetar sin inventar nada: la empresa privada
de otra persona no aparece en la lista porque RLS no la devuelve — no hay que
filtrarla en TypeScript. El comentario de `queries/empresas.ts:15-19` ya deja
esa regla escrita, y `lib/contactos-filters.ts:29-33` aclara que el filtro de
visibilidad es de exhibición, nunca de seguridad. Ese reparto no se toca.

### 5.c Qué se deja de renderizar cuando no puede

Sin `disabled`, sin botones fantasma: no se montan.

| Se oculta                            | Zona                                                          |
| ------------------------------------ | ------------------------------------------------------------- |
| «Nueva empresa»                      | Encabezado (mockup:338)                                       |
| «Editar» y el menú «…»               | Cabecera de la ficha (:398-401)                               |
| «Sumar» y «Sumar encargado»          | Panel de encargados (:415, :432)                              |
| Lápiz y papelera de cada encargado   | Fila de encargado (hoy `personas-tab.tsx:72-89`)              |
| Alta inline y el `Switch` de activar | Pestaña Categorías (`categorias-screen.tsx:165` y `:144-151`) |

**Queda todo lo demás**, que es la pantalla entera: buscador, contador, lista
agrupada, los tres chips, la barra de contacto completa (teléfono, WhatsApp,
email y Copiar datos son lectura), los tres conteos, la nota interna y el
panel «¿Cómo funciona?».

---

## 6. Orden de commits

Cada commit deja la pantalla **usable**. El verificador de base es siempre el
mismo —`pnpm typecheck`, `pnpm run lint`, `pnpm test` y `pnpm build` antes de
commitear, en 0 errores y 0 warnings, como manda `CLAUDE.md`—; la columna de
abajo dice lo que **además** hay que mirar en cada paso.

| #   | Commit                                                                                                                                                                                                                                                                                                                        | Verificación                                                                                                                                                                                  | Qué queda verde de punta a punta                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | `docs(rediseno): tabla de tokens del rediseño` — crea `docs/rediseno/TOKENS.md` con §3 (solo si la decisión 1 lo confirma)                                                                                                                                                                                                    | `pnpm format`                                                                                                                                                                                 | Nada de UI cambia; queda la tabla que los commits siguientes citan                                 |
| 2   | `feat(contactos): el payload de la lista trae nombre, puesto y teléfono de los encargados` — `queries/empresas.ts:48` + `people` en `EmpresaWithCategories`                                                                                                                                                                   | `pnpm typecheck && pnpm test`                                                                                                                                                                 | Invisible. Tabla y cards siguen usando `personCount`. **Rompe un test**, ver abajo                 |
| 3   | `feat(contactos): la búsqueda de empresas cubre contacto, rubro y encargados` — `matchesEmpresaSearch` con parámetro opcional + placeholder nuevo                                                                                                                                                                             | `pnpm test src/features/contactos`                                                                                                                                                            | La pantalla de hoy, con el buscador ancho del mockup. Se puede probar antes de mover un solo píxel |
| 4   | `feat(contactos): la ficha de empresa en cuatro zonas` — nace `components/empresa-ficha/`, montada **dentro del drawer actual**; mueren `empresa-drawer-body.tsx` y `datos-tab.tsx`; `usado-en-tab.tsx` y `personas-tab.tsx` se absorben                                                                                      | `pnpm dev` → `/configuracion/contactos`, abrir una empresa: cabecera con 3 chips, barra de contacto, encargados y «Dónde aparece» con los conteos reales                                      | Sigue siendo tabla + drawer, pero el contenido del drawer ya **es** la ficha de `1b`               |
| 5   | `feat(contactos): lista angosta por rubro y ficha siempre visible` — `lib/group-empresas.ts` + `components/empresas-list/` + la grilla `400px/1fr` + `?empresa=`; la ficha sale del drawer; mueren `empresas-table.tsx`, `empresa-drawer.tsx` y (según decisión 4) `empresas-filters.tsx`; el `PageHeader` se muda al cliente | Tests del nuevo `lib/`; en `pnpm dev`: elegir empresa, recargar (la selección vuelve), copiar la URL, buscar algo que excluya la seleccionada (la ficha no cambia), Back deshace la selección | **La pantalla `1b` completa** en escritorio                                                        |
| 6   | `feat(contactos): los estados no felices de Contactos` — las 6 filas de la tabla §3 de la especificación + el panel «¿Cómo funciona?» + el `canWrite` (según decisión 8)                                                                                                                                                      | `pnpm dev`: lista vacía, búsqueda sin resultados, empresa sin encargados, sin nota, con 0/0/0, e id inexistente en la URL                                                                     | Ninguna ruta de la pantalla cae en un vacío feo                                                    |
| 7   | `feat(contactos): el resto de Contactos al lenguaje de la lista + ficha` — tab bar, Categorías, Cómo se usa y el drawer de alta/edición reagrupado en las 3 zonas                                                                                                                                                             | `pnpm dev`: las tres pestañas y el alta/edición completo (crear, editar, borrar)                                                                                                              | La feature entera en un solo lenguaje visual                                                       |
| 8   | `docs(contactos): README de la feature + DECISIONES + ESTADO`                                                                                                                                                                                                                                                                 | `pnpm format`                                                                                                                                                                                 | La documentación describe lo construido (mismo patrón que el commit `05f19101`)                    |

Si la decisión 6 dice «apilar en teléfono», el móvil es un commit 5-bis entre
el 5 y el 6, no un remiendo dentro del 5.

### 6.a Los tests que se van a romper

Solo uno, y solo en el commit 2:

- **`src/features/contactos/lib/contactos-filters.test.ts:11-32`** — la
  fábrica `makeEmpresa` construye un `EmpresaWithCategories` literal con
  todos sus campos. Cuando el tipo gane `people` (§2.a, opción A), ese
  literal queda incompleto y **falla el typecheck del archivo entero**, no
  solo un `expect`. El arreglo es **una línea** (`people: []` en el literal):
  es actualizar una fixture por un cambio de forma, no migrar el test a otra
  forma — los cinco `describe` y sus nueve casos se quedan como están.
- Los cinco bloques (`matchesEmpresaSearch` :34-53,
  `matchesVisibilityFilter` :55-74, `matchesCategoryFilter` :76-88,
  `filterEmpresas` :90-125, `countEmpresas` :127-157) **siguen pasando sin
  tocarlos** en el commit 3, porque el predicado se amplía con un parámetro
  **opcional** y porque la fixture deja `phone`, `email`, `address` en `null`
  y `categoryIds` en `[]`: el único assert negativo que existe
  (`'nadie'` → `false`, :45) sigue siendo falso con el pajar ampliado.
- **Nada de `sql-parity` toca contactos.** Los diez
  `*.sql-parity.test.ts` del repo cubren agenda (×2), chat, configuración
  (×2), cotizaciones/china, leads (×2), logística y vehículos — ninguno
  `contact_*`. Y como este frente no toca SQL,
  `test/sql-parity/snapshot-freshness.test.ts` (que compara el sha256 de las
  migraciones) se queda en verde sin regenerar el snapshot.

---

## 7. Divergencias que resolví sin preguntar

Las anoto para que se puedan revertir de una línea si el criterio no es el
esperado.

1. **Subtítulo de la fila de la lista.** El mockup renderiza `c.sub`
   (:365), que su `decorate()` arma como `rubro · ciudad · teléfono`
   (:568), pero el texto de la especificación pide «ciudad · país»
   (`contactos-rediseno.md:59-60`). Gana la especificación: la cabecera del
   grupo ya dice el rubro, y el teléfono es la acción primaria de la ficha
   —repetirlo en cada fila gasta la única línea de subtítulo que hay.
2. **La tab bar va entre el encabezado y la grilla.** El mockup de `1b` no la
   dibuja (empieza en el encabezado y sigue con las dos columnas), pero §5 de
   la especificación y las restricciones la mantienen. Se queda donde está
   hoy.
3. **Chip de relación ausente cuando `relation` es `null`**, en vez del
   fallback a «Empresa» del mockup (:573). Un chip que afirma una relación
   que nadie cargó es peor que no tener chip.
4. **`initials()` del repo** (`@/lib/utils:66-73`) en vez del del mockup.
5. **El cuarto conteo (`contactPeople`) no se muestra** en «Dónde aparece»
   (§2.b).
6. **Los tres íconos de «Dónde aparece» en neutro** (§3.c).

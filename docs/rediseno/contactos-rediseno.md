# Rediseño — Configuración › Contactos

Destino en el repo: `docs/rediseno/contactos-rediseno.md`.
Mockup navegable: `docs/rediseno/Contactos.dc.html`, **opción `1b`** (la `1a`
queda como descarte documentado, no se implementa).

Alcance decidido: **toda la feature** — pantalla de empresas, pantalla de
categorías, pestaña «Cómo se usa», drawer de alta/edición y la tab bar.

> Regla de lectura: el mockup manda en **layout, jerarquía y copy**. Los
> hexes del mockup **no** se copian: se traducen a los tokens de
> `globals.css` con la tabla de `docs/rediseno/TOKENS.md`. Si un hex del
> mockup no está en esa tabla, se colapsa al token más cercano por el mismo
> criterio y se agrega la fila a TOKENS.md en el mismo commit.

> Regla de datos: si la implementación necesita una **query nueva**, es señal
> de que algo se entendió mal. Pararse y preguntar antes de escribirla.

---

## 1. El problema que resuelve

Hoy la pantalla de empresas es una tabla (más una lista de cards en móvil) con
filtros arriba: para saber el teléfono de un despachante hay que abrir el
drawer, y para comparar dos hay que abrir y cerrar dos veces. El dato que más
se busca en esta pantalla —**a quién llamo y cuál es su número**— está a dos
clics de distancia y nunca se ve junto al resto.

`1b` invierte eso: la lista queda angosta y agrupada por rubro, y **la ficha
completa de la empresa está siempre visible a la derecha**, sin abrir nada.

## 2. Estructura de la pantalla de empresas

Grilla de dos columnas: `400px` fija + `minmax(0,1fr)`. Ambas arrancan
alineadas arriba (`align-items:start`).

### 2.a Encabezado de sección

Kicker «Configuración» en acento, `h1` «Contactos», y un `lead` de una línea
que dice qué se hace acá, no qué es:

> Elegí una empresa de la izquierda y tenés todo de ella a la derecha:
> teléfono, encargados y dónde se la usó.

A la derecha, dos botones: «¿Cómo funciona?» (secundario, alterna el panel de
ayuda) y «Nueva empresa» (primario).

### 2.b Columna izquierda — lista agrupada por rubro

- **Buscador propio de la columna**, arriba, dentro de la card. Placeholder:
  «Empresa, ciudad, teléfono, encargado…». Filtra por nombre, ciudad, país,
  teléfono, email, dirección, nombre del rubro **y nombre/puesto de los
  encargados** — el mismo predicado que el mockup (`matches()`).
- Debajo del buscador, un contador en texto chico: «N empresas» / «N de M», y
  junto a él dos chips-toggle, «Compartidas» / «Privadas» — el filtro de
  visibilidad de la pantalla vieja no se borró, cambió de forma (de un
  select de tres vías a dos chips independientes, cada uno togglable; activar
  uno desactiva al otro, y volver a tocar el activo lo apaga). Se combinan
  con el buscador, no lo reemplazan.
- **Un grupo por rubro**, con cabecera recesada: punto del color de la
  categoría, nombre del rubro, y el conteo en mono a la derecha. Los rubros
  sin resultados desaparecen del listado, no quedan vacíos.
- **Fila de empresa**: cuadrado con las iniciales (fondo teñido con el color
  del rubro), nombre en una línea con elipsis, subtítulo de una línea
  (ciudad · país) también con elipsis, y chevron. La fila seleccionada se
  marca con fondo teñido de acento, no con borde.
- Sin paginación: la lista scrollea. Si la feature hoy pagina, la búsqueda
  tiene que seguir siendo sobre el total, no sobre la página visible.

### 2.c Columna derecha — la ficha

Una sola card, en este orden vertical:

1. **Cabecera**: nombre en `h2`, y en la misma línea sus chips — **uno por
   cada rubro** de la empresa (no solo el primero: una empresa con N rubros
   muestra los N chips, con el color de cada rubro), tipo de relación
   (`Empresa` / `Intermediario` / `Empresa e intermediario`, ausente si no se
   cargó) y visibilidad (`Privada` en ámbar — la excepción que se nota —
   `Compartida` neutra, es el estado por defecto). Debajo, dirección · ciudad,
   país. A la derecha, «Editar» y el menú «…» con exactamente dos ítems:
   cambiar visibilidad (compartida ⇄ privada) y eliminar empresa.
2. **Barra de contacto**, separada por borde: el teléfono como **acción
   primaria** (es lo que se vino a buscar), WhatsApp, email, y «Copiar datos»
   alineado a la derecha.
3. **Dos paneles lado a lado** (`1fr 1fr`), separados por borde vertical:
   - **Encargados · N**, con «Sumar» como enlace de acento en la cabecera del
     panel. Cada encargado: iniciales, nombre, `puesto · teléfono`, y dos
     botones chicos (llamar, WhatsApp).
   - **Dónde aparece**: tres filas con ícono, etiqueta, conteo en mono y
     chevron — Embarques, Declaraciones de aduana, Gastos de vehículos.
     Debajo, separada por borde, **Nota interna**.

### 2.d Panel de ayuda («¿Cómo funciona?»)

Colapsado por defecto en `1b`. Cuando se abre, se inserta **arriba de la
ficha**, en la columna derecha, con borde y fondo de acento al 5%, ícono,
título en una línea y un párrafo. Cierra con una «×» propia. El texto explica
las tres cosas que la gente pregunta: que la empresa se elige de esta lista y
nunca se escribe a mano, qué significa privada vs. compartida, y qué pasa al
borrar — no "conviene desactivar antes que borrar" (no existe estado
desactivado, ver más abajo), sino la advertencia real: lo que la nombraba
(gastos, embarques, declaraciones) queda sin empresa asociada.

## 3. Estados no felices

| Estado                          | Qué se ve                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sin empresas cargadas           | La columna izquierda muestra un vacío con el CTA «Nueva empresa»; la derecha, un vacío que explica que al elegir una empresa se ve todo acá. Nunca una ficha en blanco con etiquetas sueltas.                                                                                                                                                                                                                                                                                                                                               |
| Búsqueda sin resultados         | Vacío dentro de la columna izquierda, con el término buscado y el botón de limpiar. La ficha de la derecha **no cambia**: sigue mostrando la que estaba seleccionada.                                                                                                                                                                                                                                                                                                                                                                       |
| Empresa sin encargados          | El recuadro punteado del mockup: «Todavía no anotaste a nadie de esta empresa» + «Sumar encargado».                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Empresa sin nota interna        | La sección Nota interna no se renderiza. No se pone «—».                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Empresa sin usos (0/0/0)        | Las tres filas se muestran con `0`, sin chevron y sin ser clicables. El cero es información: «esta empresa todavía no se usó en ninguna operación».                                                                                                                                                                                                                                                                                                                                                                                         |
| ~~Sin permiso de escritura~~    | ~~«Nueva empresa», «Editar», «Sumar» y el menú de acciones no se renderizan.~~ **Inalcanzable hoy**: editar/eliminar tienen la misma condición de RLS que leer (`contact_companies`, políticas de `remote_schema.sql`), y el único caso que rompía esa simetría —un usuario bloqueado— ya lo redirige `requireProfile()` a `/bloqueado` antes de llegar acá. Toda fila visible en esta pantalla es, hoy, una fila que se puede modificar. `canWrite` no se cablea; el día que exista un rol de solo lectura, esta fila vuelve a estar viva. |
| Empresa privada de otra persona | No aparece en la lista. Si llega por URL, la ficha responde con el vacío de «no encontrada», no con un error.                                                                                                                                                                                                                                                                                                                                                                                                                               |

## 4. Selección y URL

La empresa seleccionada tiene que sobrevivir al refresh y ser compartible:
vive en la URL (`?empresa=<id>`), no en estado local. Al entrar sin
parámetro, se selecciona la primera del primer rubro. Al filtrar, si la
seleccionada deja de estar en los resultados, **no** se cambia la selección.

## 5. El resto de la feature

Las otras tres piezas no cambian de estructura; se alinean al mismo lenguaje
visual (cards, bordes, chips, tipografía y la misma escala de espaciado que
usa `1b`):

- **Tab bar de Contactos**: se mantiene tal cual funciona, reestilizada al
  patrón de la pantalla nueva.
- **Categorías**: sigue siendo su propia pantalla. Alinear card, filas y el
  form al lenguaje de `1b`. El punto de color de la categoría es el mismo
  que se usa en las cabeceras de grupo de la lista — mismo dato, mismo
  tratamiento.
- **Cómo se usa**: el contenido se conserva. Su rol cambia: ahora que la
  pantalla de empresas tiene el panel «¿Cómo funciona?» con lo esencial, esta
  pestaña es la versión larga. Si un párrafo quedó duplicado exacto con el
  panel, se deja en la pestaña y no se repite en el panel.
- **Drawer de alta/edición**: conserva sus campos y validaciones. Se
  reestiliza y se agrupa en las mismas tres zonas de la ficha —identidad,
  contacto, encargados— para que crear y leer tengan la misma forma mental.

## 6. Fuera de alcance

Fusión de empresas duplicadas, importación masiva, historial de cambios por
empresa, y hacer clicables los conteos de «Dónde aparece» hacia una vista
filtrada (el chevron queda, el destino se decide aparte).

## 7. Preguntas abiertas (resueltas)

1. **Los tres conteos de «Dónde aparece»**: ya existían, exactos, en
   `getContactCompanyUsage()`/`fetchEmpresaUsage()` — la pantalla los recibe
   por props sin ninguna query nueva. Cero cambios acá.
2. **«Copiar datos»**: texto plano, una línea por dato y nada más — nombre,
   rubros, teléfono, email, dirección, ciudad y país, omitiendo los campos
   ausentes (no se copia una línea vacía). Confirmación con el mismo toast
   (`sonner`) que ya usa el resto de la app para copiar al portapapeles.

## 8. Estado — 2026-09-16

Implementado completo, en el orden de este documento: la pantalla de
empresas (`1b`) primero, después tab bar, Categorías, Cómo se usa y el
drawer de alta/edición.

- **Tab bar**: reestilizada (ya usaba los tokens correctos) y con
  `min-h-11` en sus pestañas para el área táctil de 44px en móvil.
- **Categorías**: el punto de color pasó de cuadrado (`rounded-[3px]`) a
  círculo (`rounded-full`), igual que `GrupoHeader`. La tabla se envolvió
  en `.card` (antes replicaba el look a mano). Los conteos en cero se
  atenúan, mismo tratamiento que «Dónde aparece», y una lista vacía
  muestra el mismo `EmptyState` que usa la pantalla de empresas.
- **Cómo se usa**: no había párrafo duplicado casi literal con el panel
  «¿Cómo funciona?» (los dos ya decían lo mismo con palabras distintas),
  así que no se recortó nada del panel. Sí había una contradicción real: la
  regla de «Borrado» recomendaba «desactivar antes que borrar», un estado
  que no existe para una empresa (solo las categorías se desactivan) — se
  corrigió el texto para explicar la consecuencia real (queda sin empresa
  asociada). El paso 03 también apuntaba a una pestaña "Usado en" que ya
  no existe; ahora referencia el panel «Dónde aparece» real. Los colores
  hardcodeados de los pasos/reglas (hexes fijos, sin variante oscura) se
  reemplazaron por los tokens `copper`/`pine`/`amber`/`rust` y las clases
  `badge`/`badge-copper`/`badge-pine`/`badge-rust` ya existentes.
- **Drawer de alta/edición**: ya estaba hecho (commit `39032779`, previo a
  este cierre) — las tres zonas identidad/contacto/encargados.

Verificado en vivo (Playwright contra Supabase local, login real) en
escritorio, 390px y con `prefers-color-scheme: dark`, sin errores de
consola.

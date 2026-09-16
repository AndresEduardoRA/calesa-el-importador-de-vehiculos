# Rediseño — Configuración › Puertos

Destino en el repo: `docs/rediseno/puertos-rediseno.md`.
Mockup navegable: `docs/rediseno/Puertos.html`, **opción `1a`** (la `1b`
queda como descarte documentado, no se implementa).

> Mismas dos reglas que el rediseño de Contactos: los hexes del mockup se
> traducen por `docs/rediseno/TOKENS.md`, y si hace falta una **query nueva**
> se para y se pregunta.

---

## 1. El problema que resuelve

La pantalla de hoy es un mapa de tiles con las áreas de puerto dibujadas
encima y el CRUD colgado del mismo componente. Sirve para **editar el área de
un puerto**, que es una tarea rara y de configuración inicial. No sirve para
las dos cosas que se hacen seguido:

- **Ver qué puertos hay en un país**, con su código y si están disponibles.
- **Saber qué puerto queda más cerca de un punto** — de una subasta, de un
  warehouse, de una coordenada que alguien pegó por chat.

`1a` pone esas dos primero: mapa político grande y legible al mando, tabla de
puertos del país debajo, y un panel de «lo más cercano» a la derecha. El
dibujo de polígonos **se conserva intacto pero se muda a «Ampliar mapa»**: es
tarea de configuración, no de consulta diaria.

## 2. Estructura de la pantalla

### 2.a Encabezado

Kicker «Configuración», `h1` «Puertos», y el `lead`:

> Los puertos por donde entra y sale la carga. Elegí un país, tocá el mapa
> para saber qué puerto queda más cerca de un punto, y dalos de alta desde
> ahí mismo.

A la derecha: «Ampliar mapa» (secundario) y «Nuevo puerto» (primario).

### 2.b Barra de control (una card, una fila)

De izquierda a derecha:

1. **Pestañas de país**, una por país que tenga puertos, con el conteo. Es el
   filtro maestro: define el mapa, la tabla y el título de las dos.
2. **Buscador**, ancho flexible. Placeholder:
   «Puerto, código, ciudad, país… o pegá coordenadas: -20.2087, -70.1526».
   Tres comportamientos en un solo campo:
   - **Coordenadas** (`lat, lng`, con coma o punto y coma, signo opcional): se
     reconocen, el mapa se mueve al punto, se calcula el más cercano y, si
     ese puerto es de otro país, **el país activo cambia solo**.
   - **Un lugar conocido** (ciudad, estado, país): el mapa se mueve ahí.
   - **Texto libre**: filtra la tabla por nombre, código, ciudad y país.
     El resultado del reconocimiento se dice en texto chico al lado del campo
     («Coordenadas reconocidas · -20.2087, -70.1526»), no en un toast.
3. **«Predeterminado: <país>»**, que abre el panel de abajo.

### 2.c Panel de país predeterminado

Colapsado. Al abrirse: fondo de acento al 5%, una línea de explicación y dos
botones —«Fijar global: <país>» y «Solo para mí: <país>»—.

> Qué país se abre primero. El **global** lo fija el dueño para todo el
> equipo; cada persona puede pisarlo **solo para ella**.

Reglas:

- **Dos capas.** El global vive en la configuración de la empresa
  (`app_settings`, el mismo patrón que el resto de los defaults de la app) y
  lo escribe solo quien administra. La personal es por usuario y pisa al
  global.
- **Nada silencioso.** Cuando el país activo viene de una preferencia
  personal que difiere de la global, la etiqueta del botón lo dice
  («Predeterminado: Chile · solo para vos»), de modo que se entienda por qué
  esta pantalla abre distinto que la del compañero de al lado.
- Quien no administra ve el botón, pero solo la acción «Solo para mí».
- Si el país guardado se quedó sin puertos, se cae al primer país con
  puertos, sin error.

### 2.d Mapa + panel «lo más cercano»

Grilla `minmax(0,1fr)` + `340px`.

- **El mapa es político**, no de tiles: vecinos, país en foco, divisiones
  internas con 6 tintes alternados sin significado (lo dice la leyenda),
  contorno y ciudades de referencia rotuladas — todo generado de
  `public/geo/*.topo.json`, sin ningún fetch a un proveedor de tiles. Eso es
  lo que hace legible «Iquique está acá arriba y Antofagasta más abajo» sin
  saber leer un mapa satelital. No tiene una cabecera de texto propia — el
  hint «Haz clic en el mapa para colocar el puerto…» sólo aparece mientras se
  posiciona un puerto nuevo.
- Marcadores: un punto por puerto, del color configurado del puerto, con el
  código al lado. El puerto seleccionado y el «más cercano» se distinguen del
  resto.
- **Clic en el mapa** = pin del punto + línea punteada al puerto más cercano.
- **Leyenda** al pie del mapa, explicando los tres estados de punto y la
  línea.
- **Panel derecho**, en este orden: la tarjeta «Puerto más cercano» (punto
  clicado en mono, puerto, distancia en km, y dos acciones — «Seleccionar»
  cuando el más cercano es del país activo, «Cambiar a `<país>`» cuando es de
  otro, más «Crear acá» siempre), el detalle del puerto seleccionado cuando
  hay uno, y la leyenda. El form de alta/edición **no** vive acá: es una
  modal aparte, como ya era antes de este rediseño. Sin clic todavía, el
  panel muestra su vacío: «Tocá un punto del mapa — te digo qué puerto queda
  más cerca y a cuántos kilómetros».

### 2.e Tabla de puertos del país

Card ancha al pie, con cabecera «Puertos de <País>». «Nuevo puerto» (§2.a)
ya crea con el país de la pestaña activa fijado, así que no hace falta un
«Agregar acá» aparte en la tabla. Una fila por puerto: punto de color,
nombre, código en mono, ciudad y estado de disponibilidad, con las acciones
de siempre (editar, activar/desactivar, borrar). La fila sigue al mapa y el
mapa a la fila: seleccionar en una resalta en la otra — clic en la fila o en
el marcador hacen lo mismo.

### 2.f «Ampliar mapa»

Modal a pantalla casi completa, con el mismo mapa en grande **y el editor de
áreas actual adentro, tal cual funciona hoy** (dibujar, editar y borrar el
polígono del puerto, con su color). Es el único lugar donde se edita el área.
No se reescribe ese editor: se mueve.

## 3. Estados no felices

| Estado                                              | Qué se ve                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sin ningún puerto cargado                           | La pantalla arranca en el vacío grande con el CTA «Nuevo puerto» y una línea de para qué sirven. No un mapa vacío con pestañas vacías.                                                                                                                                                 |
| País sin puertos                                    | El país no aparece como pestaña.                                                                                                                                                                                                                                                       |
| Búsqueda sin resultados                             | Vacío en la tabla con el término buscado, y la aclaración del mockup: si reconoció el lugar, el mapa ya se movió y arriba está el más cercano.                                                                                                                                         |
| Puerto desactivado                                  | Punto atenuado en el mapa y chip en la tabla. **Se excluye del cálculo de «más cercano»**: recomendar un puerto que no se puede usar es peor que no recomendar nada.                                                                                                                   |
| Clic en el mapa sin ningún puerto activo en el país | El panel dice que no hay puerto disponible con el que comparar y ofrece «Crear acá».                                                                                                                                                                                                   |
| ~~Sin permiso de escritura~~                        | **Inalcanzable, a propósito.** `page.tsx` exige `admin`/`owner` (`requireRole`) y la policy de `ports` es `"ports: admin/owner gestionar"`: todo el que ve la pantalla puede escribir en ella. Misma conclusión que Contactos §0.8 del plan de esa pantalla — `canWrite` no se cablea. |
| Borrar un puerto en uso                             | Se explica qué lo referencia (embarques) antes de confirmar, y se ofrece desactivar como salida.                                                                                                                                                                                       |

## 4. La distancia

Es la distancia **en línea recta** (gran círculo) entre dos coordenadas, no
distancia de ruta. Se muestra en km enteros y se dice que es en línea recta
donde se muestra, para que nadie la lea como «tiempo de viaje». Solo entra en
el cálculo un puerto disponible y con coordenadas.

## 5. Fuera de alcance

Distancia por ruta o tiempo de viaje, geocodificación contra un servicio
externo (el reconocimiento de lugares se resuelve con la lista acotada de
ciudades/países de referencia que ya necesita el mapa político), importación
masiva de puertos, y cambiar el modelo del área del puerto.

## 6. Preguntas que tenía este documento, resueltas

Quedan acá para que se entienda qué se decidió y por qué — el detalle vive en
`docs/rediseno/puertos-plan.md`.

1. **De dónde sale la geometría del mapa político** → ruta A: MapLibre
   alimentado con contornos versionados (`public/geo/*.topo.json`, generados
   por `scripts/gen-map-geometry.ts`), no una proyección propia. Es la única
   ruta que no obliga a reescribir el editor de terra-draw (plan §1.c).
2. **Dónde se calcula el más cercano** → en el cliente
   (`lib/geo-distance.ts`), confirmado: 7 puertos hoy, un techo realista de
   20-30 en años, muy por debajo de donde el cálculo dolería (plan §4.a).
3. **Las ciudades de referencia rotuladas** → versionadas junto a la
   geometría, en `lib/map-geography.ts` (no en la base): son ~17 filas que
   cambian una vez cada varios años, y ponerlas en la base hubiera pedido una
   migración, una policy y una pantalla de ABM que este frente tenía
   prohibido inventar.

## 7. Estado — 2026-09-16

Implementado completo, en dos tramos.

**Primer tramo**: la geometría (`world`/`adm1-US`/`adm1-CL`, versionada y
generada por script) y el mapa político — pestañas de país, tabla, tokens
`--map-*` en claro/oscuro. De paso, un bug real: el editor de áreas heredado
de la pantalla vieja no tenía ninguna forma de guardar un polígono recién
dibujado (`draw.on('finish')` nunca reabría el formulario) — arreglado en
`27a21ff5` antes de mover una sola línea de ese código, como pedía la
restricción de «no reescribir el editor».

**Segundo tramo**: país predeterminado en sus dos capas (global en
`app_settings.ports_default_country`, migración `20260916150000`; personal
en cookie, calco de `PERSPECTIVE_COOKIE`), el buscador de tres
comportamientos, el panel «Puerto más cercano» y la modal «Ampliar mapa» con
el editor de áreas mudado adentro — el mismo código de `27a21ff5`, ahora en
`area-editor.tsx`, verificado de nuevo de punta a punta (dibujar, guardar,
recargar, re-dibujar, guardar, quitar zona, guardar, recargar) desde su
ubicación nueva.

Divergencias respecto de este documento, ya corregidas arriba: el panel
derecho del mapa no incluye el form de alta/edición (sigue siendo una modal
aparte, como ya era antes del rediseño); el mapa no tiene una cabecera de
texto propia; la tabla no tiene «Agregar acá» propio porque «Nuevo puerto»
ya fija el país de la pestaña activa.

Verificado en el navegador con login real (Playwright contra Supabase
local), en claro y oscuro, escritorio y 390px con áreas táctiles de 44px
reales, sin errores de consola.

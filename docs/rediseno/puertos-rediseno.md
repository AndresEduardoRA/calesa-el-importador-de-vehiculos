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

- **El mapa es político**, no de tiles: contorno del país, divisiones
  internas y unas pocas ciudades de referencia rotuladas. Eso es lo que hace
  legible «Iquique está acá arriba y Antofagasta más abajo» sin saber leer un
  mapa satelital. Cabecera del mapa: «<País> · mapa político con estados y
  ciudades de referencia» a la izquierda y «Tocá cualquier punto para ver el
  puerto más cercano» a la derecha.
- Marcadores: un punto por puerto, del color configurado del puerto, con el
  código al lado. El puerto seleccionado y el «más cercano» se distinguen del
  resto.
- **Clic en el mapa** = pin del punto + línea punteada al puerto más cercano.
- **Leyenda** al pie del mapa, explicando los tres estados de punto y la
  línea.
- **Panel derecho**, en este orden: la tarjeta «Puerto más cercano» (punto
  clicado en mono, puerto, distancia en km, y dos acciones: «Ver ficha» y
  «Crear acá»), y debajo, cuando corresponde, el form de alta/edición. Sin
  clic todavía, el panel muestra su vacío: «Tocá un punto del mapa — te digo
  qué puerto queda más cerca y a cuántos kilómetros».

### 2.e Tabla de puertos del país

Card ancha al pie, con cabecera «Puertos de <País>» y un «Agregar acá» que
crea ya con el país fijado. Una fila por puerto: punto de color, nombre,
código en mono, ciudad, coordenadas en mono, estado de disponibilidad y
acciones (editar, activar/desactivar, borrar, «ver en el mapa»). La fila
sigue al mapa y el mapa a la fila: seleccionar en una resalta en la otra.

### 2.f «Ampliar mapa»

Modal a pantalla casi completa, con el mismo mapa en grande **y el editor de
áreas actual adentro, tal cual funciona hoy** (dibujar, editar y borrar el
polígono del puerto, con su color). Es el único lugar donde se edita el área.
No se reescribe ese editor: se mueve.

## 3. Estados no felices

| Estado                                              | Qué se ve                                                                                                                                                                                           |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sin ningún puerto cargado                           | La pantalla arranca en el vacío grande con el CTA «Nuevo puerto» y una línea de para qué sirven. No un mapa vacío con pestañas vacías.                                                              |
| País sin puertos                                    | El país no aparece como pestaña.                                                                                                                                                                    |
| Búsqueda sin resultados                             | Vacío en la tabla con el término buscado, y la aclaración del mockup: si reconoció el lugar, el mapa ya se movió y arriba está el más cercano.                                                      |
| Puerto sin coordenadas                              | Aparece en la tabla con las coordenadas en «—» y no se dibuja en el mapa; la tabla lo señala para que se completen. Nunca se dibuja en `0,0`.                                                       |
| Puerto desactivado                                  | Punto atenuado en el mapa y chip en la tabla. **Se excluye del cálculo de «más cercano»**: recomendar un puerto que no se puede usar es peor que no recomendar nada.                                |
| Clic en el mapa sin ningún puerto activo en el país | El panel dice que no hay puerto disponible con el que comparar y ofrece «Crear acá».                                                                                                                |
| Sin permiso de escritura                            | Sin «Nuevo puerto», sin «Agregar acá», sin acciones de fila, sin el form, y sin la acción «Fijar global». El mapa, la tabla, la búsqueda y el cálculo de cercanía siguen funcionando: son consulta. |
| Borrar un puerto en uso                             | Se explica qué lo referencia (embarques) antes de confirmar, y se ofrece desactivar como salida.                                                                                                    |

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

## 6. Preguntas abiertas

1. **De dónde sale la geometría del mapa político.** Es la decisión técnica
   grande: seguir con el motor de mapas que ya está en el proyecto y darle
   una fuente de contornos, o dibujar el mapa con una proyección propia a
   partir de un archivo de contornos versionado en el repo. Decide el primer
   prompt, no la implementación, y pesa: peso del bundle, si el mapa tiene que
   andar sin internet, y que el editor de áreas de «Ampliar mapa» **no se
   reescriba** por el cambio.
2. **Dónde se calcula el más cercano.** Con la cantidad de puertos que maneja
   la empresa, en el cliente sobra. Confirmarlo mirando el volumen real antes
   de meter nada en la base.
3. **Las ciudades de referencia rotuladas**: qué lista, por país, y quién la
   mantiene. Si son fijas, van versionadas con el resto de la geometría.

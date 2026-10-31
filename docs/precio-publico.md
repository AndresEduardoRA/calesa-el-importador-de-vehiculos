# Precio público: de la fórmula del cotizador al rango que ve un anónimo

Diseño de la **fase 2** que `docs/web-publica.md` dejó anotada como
[«Pendiente conocido: precio automático»](web-publica.md#pendiente-conocido-precio-automático).
Hoy `public_price_usd` es una columna que **escribe un humano** y que nadie
escribió nunca: no hay una sola pantalla del CRM que la toque, y las 89 filas
de `catalog_vehicles` en producción la tienen en `NULL`.

Esto es diseño, no implementación. No hay migración, no hay cambio de vistas,
no hay una línea de código de producción. Lo que sigue decide **qué** hay que
construir y, sobre todo, **qué no se puede construir** sin publicar el margen.

---

## 0. El problema

El cotizador produce, para cada vehículo, un número: lo que el cliente termina
pagando. Ese número sale de una fórmula versionada (`quote_formula_versions`)
sobre un costo base que es interno. El sitio público tiene que mostrar un
precio —un catálogo sin precios no vende— sin que de lo publicado se pueda
despejar ni el costo ni el margen.

La decisión del dueño es el punto de partida y no se discute: **el precio
público es un rango derivado de la misma fórmula del cotizador, con holgura
configurable, mostrado sólo con el símbolo de la moneda** — nada de
«paralelo», «oficial» ni «unificado».

Lo que este documento resuelve es cómo se construye ese rango sin que sea una
ecuación con una incógnita.

---

## 1. Estado verificado

Contra producción (`catalog_vehicles`, `office_vehicles`, `web_settings`) y
contra la base local (definiciones de vistas, params publicados, catálogo):

| Hecho                                                                                               | Consecuencia                                                                                                                            |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_vehicles`: 89 filas, 43 activas, **`is_public = false` en las 89**                         | La pestaña China del sitio devuelve cero filas hoy, con precio o sin él                                                                 |
| `catalog_vehicles.is_public` **no tiene un solo lector ni escritor en `src/`**                      | No hay forma de publicar un vehículo China desde el CRM. Tampoco la hay para `vehicles.is_public` ni `vehicle_states.is_public_listing` |
| `public_price_usd` / `public_price_note`: cero escritores en `src/`                                 | La columna «que escribe un humano» nunca tuvo quién la escriba                                                                          |
| `office_vehicles`: **0 filas en producción**, y ya tiene `price_usd`/`price_bob` reales             | Oficina es el único origen con un precio decidido, y no tiene inventario que mostrar                                                    |
| `quote_formula_versions`: `china` v1 y `usa` v1 publicadas; **ninguna para `office`** en producción | La base local sí tiene `office` v1 con `params = {}`. Divergencia real entre local y producción                                         |
| `web_settings`: `show_usa`, `show_china`, `show_office`, `show_prices_bob` los cuatro en `true`     | La vitrina está abierta; lo que falta es contenido publicable                                                                           |
| `web.vehiculos_china` expone `precio_usd = public_price_usd` (o sea `NULL`), `precio_bob = NULL`    | El sitio ya tiene su rama «Consultar precio» andando, para los tres orígenes                                                            |
| Las cuatro vistas de `web` tienen `GRANT SELECT` a `anon` y corren con `security_invoker = false`   | El `WHERE` de cada vista **es** la frontera de seguridad. No hay RLS debajo                                                             |

**Prerrequisito que no es parte de este diseño pero lo condiciona entero**:
mientras `is_public` / `is_public_listing` sigan siendo columnas sin UI, el
precio público es una función sobre un conjunto vacío. Ver
[Fuera de alcance](#11-fuera-de-alcance).

---

## 2. Dos hechos que el diseño no puede esquivar

Los dos salieron de verificar, no de suponer. Los dos descartan opciones que
de otro modo parecían razonables.

### 2.1 La definición de una vista de `web` es pública

`pg_get_viewdef()` no hace control de permisos. Verificado contra la base
local:

```
set role anon;
select current_user, length(pg_get_viewdef('web.vehiculos_china'::regclass, true));
 current_user | largo_definicion
--------------+------------------
 anon         |             2639
```

`anon` tiene `USAGE` sobre el schema `web` (lo necesita para leer las vistas),
y con eso lee el cuerpo entero de cualquiera de ellas. Consecuencia dura:

> **Todo lo que aparezca escrito en la definición de una vista de `web` está
> publicado, aunque no sea una columna del `SELECT`.**

Eso mata dos diseños de un saque:

- Calcular la fórmula **dentro** de la vista publica la fórmula. No el
  resultado: los coeficientes, uno por uno, con nombre.
- Calcular el rango **dentro** de la vista (`precio * 1.15`) publica la
  holgura. Y una holgura conocida convierte el rango en una sola incógnita:
  `desde` vuelve a ser el precio exacto.

Lo mismo vale para `pg_get_functiondef()`: una `web.estimar_precio()` con la
aritmética adentro es la misma fuga con otro nombre.

### 2.2 En USA el costo base ya es observable desde afuera

`web.vehiculos_usa` publica `lote`, `ubicacion`, `vin_parcial`, `fecha_subasta`
y `estado_subasta`. Con el número de lote y el yard, cualquiera abre la subasta
y ve el precio de martillo o el _buy it now_. El costo base de USA **no es un
secreto nuestro**: es un dato de un tercero que nosotros ayudamos a encontrar.

Y la fórmula es afín en ese costo. Con los params de la v1 publicada y los
tipos de cambio de la base local (paralelo 10,00 · oficial 6,97):

```
USA    precio = 1,419388 × subasta + 2.089,29
China  precio = 1,124972 × compra  + 4.923,93
```

Dos filas con base conocida bastan para despejar los dos coeficientes. En
China nadie conoce la base (`purchase_price_china` no sale nunca). En USA sí.

Esto es donde la decisión del dueño roza un hecho del sistema; está tratado
entero en la [sección 10](#10-donde-el-diseño-choca-con-la-decisión-del-dueño).

---

## 3. Punto 1 — De dónde sale el número base de cada origen

### Lo que hay para calcular

| Origen  | Entrada que pide el motor       | Columna que la tiene                                         |
| ------- | ------------------------------- | ------------------------------------------------------------ |
| USA     | `auction` (precio de martillo)  | **ninguna.** `vehicles` no tiene columna de precio de compra |
| China   | `fob_or_msrp` (compra en China) | `catalog_vehicles.purchase_price_china` — interno            |
| Oficina | `agreed_price_usd`              | `office_vehicles.price_usd` — ya es el precio, no un costo   |

USA es el caso incómodo y hay que decirlo sin adornos: **el precio de una
subasta se descubre el día de la subasta**, después de que el cliente ya se
comprometió. No hay columna con el martillo porque no existe el dato. Los dos
candidatos que hay en `vehicles` no lo reemplazan:

- `estimated_retail_value` (66/66 filas en local): es el valor de retail en
  Estados Unidos que estima la subasta, no lo que nosotros pagaríamos. Correr
  la fórmula sobre él da un número alto y falso.
- `buy_now_price` (15/66 en local): sí es un precio de compra real y
  comprometible. Pero existe para una minoría de los lotes, y es exactamente el
  número que hoy se publica como `compra_inmediata_usd`.

### Opciones consideradas

**(A) Un contrato de salida único: los tres orígenes producen el mismo par de
columnas, calculado de la misma forma.**
Contra real: obliga a inventar una base para USA donde no la hay. Cualquier
«estimación de martillo» (un % del retail, un promedio por marca/año) es un
número que nadie decidió y que el cotizador jamás produciría — deja de ser «el
mismo número que produce el cotizador» y pasa a ser un segundo modelo de
precios, sin dueño, publicado a internet. Además Oficina no tiene fórmula que
correr: `OFFICE_FORMULA_KEYS` está vacío a propósito y `computeOfficeQuote` es
`precio − descuento`; pretender que los tres «salen de la fórmula» es falso
para uno de los tres.

**(B) Un contrato por origen: tres formas distintas de precio en tres vistas
distintas.**
Contra real: el sitio consume `web.vehiculos` (la unión) con `select('*')` y
un solo mapper. Tres formas distintas se convierten en tres ramas en
`mapearFilaVehiculo` y, peor, en que el visitante vea que el precio de China
«se ve distinto» al de Oficina — y de ahí a inferir cuál es calculado y cuál
es cerrado hay un paso. La forma del número es información.

**(C) Un contrato de salida único, con reglas de entrada distintas por
origen.**
Las tres vistas devuelven el mismo par de columnas, con las mismas unidades y
el mismo redondeo, y **de dónde sale el número que entra al rango es asunto de
cada origen**. Un origen que no tiene entrada válida devuelve el par en `NULL`,
que ya es un estado que el sitio sabe pintar.

### Decisión: (C)

**Contrato único de salida, entrada por origen.** Es la misma forma que ya
tiene el resto del schema `web`: `web.vehiculos_usa` y `web.vehiculos_china`
devuelven las mismas 44 columnas y cada una llena las que puede (China no tiene
`lote`, USA no tiene `categoria`), sin que eso sea una asimetría de contrato.

| Origen      | Base que entra al rango                                                                                                                     | Cómo se obtiene                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **China**   | `computeChinaQuote({ ...defaultChinaInputs(params china v1, rates), fob_or_msrp: purchase_price_china }).total_usd`                         | Fórmula publicada, motor real                                                                                   |
| **USA**     | `computeQuote({ ...defaultInputs(params usa v1, rates), auction: buy_now_price }).computed_total_usd_blue`, **sólo si `buy_now_price > 0`** | Fórmula publicada, motor real, sobre el único precio de compra que la subasta compromete                        |
| **Oficina** | `office_vehicles.price_usd` tal cual                                                                                                        | No hay fórmula: `OFFICE_FORMULA_KEYS` está vacío y el motor es `precio − descuento`. El precio ya está decidido |

**Por qué USA sólo con `buy_now_price`.** Porque es el único número de esa
tabla que es un precio de compra que alguien puede efectivamente pagar hoy. Un
lote sin _buy it now_ no tiene precio público y va a
[«sin precio»](#6-punto-4--qué-pasa-cuando-no-se-puede-calcular), con su CTA de
cotizar. Es la respuesta honesta: para un lote en subasta abierta, **no
sabemos** cuánto va a costar, y el sitio ya tiene la rama para decirlo (el
filtro «Incluir lotes sin precio publicado» existe desde el 2026-09-16).

**Por qué Oficina no corre ninguna fórmula.** Correrla sería correr la función
identidad y decir que «salió de la fórmula». Peor: en producción `office` **no
tiene versión publicada**, así que un diseño que exija una versión para
calcular deja a Oficina sin precio para siempre por una razón inventada. La
base de Oficina es `price_usd` y el rango se construye encima igual que en los
otros dos — misma forma de salida, misma holgura, mismo redondeo.

**`min_price_usd` no participa de nada.** Es el piso de negociación. No es la
base, no acota el rango por abajo, no se consulta ni para un `greatest()`. Un
piso publicado es peor que un margen publicado: le dice al cliente exactamente
cuánto pedir de rebaja. Ver [la restricción dura](#9-la-restricción-dura).

**`public_price_usd` sobrevive como override de la BASE, no del resultado.**
La columna que hoy «escribe un humano» no se jubila ni se ignora: cuando tiene
valor, **es la base** y la fórmula no corre para esa fila. El rango se
construye encima con la misma holgura y el mismo redondeo que cualquier otro,
así que el visitante no puede distinguir una fila con precio a mano de una
calculada.

Es la escotilla que el sistema ya tenía y que conviene conservar: un vehículo
con algo raro —un daño que la fórmula no modela, una promoción, un lote cuyo
_buy it now_ está claramente mal cargado— se arregla poniéndole un número, no
tocando la fórmula de todos. Consecuencia para el sello (§5.3): una fila con
base manual **no tiene versión de fórmula** con la que compararse, igual que
Oficina, y el sello tiene que aceptar ese `NULL` en vez de tratarlo como
desactualizado.

---

## 4. Punto 2 — Cómo se construye el rango

### Dirección: el rango crece hacia arriba, nunca hacia abajo

```
desde = piso_a_la_grilla(base)
hasta = techo_a_la_grilla(base × (1 + holgura))
```

**Por qué el ancla es el piso y no el centro.** El número que produce el motor
con los defaults es un **mínimo**, no un promedio: `crane`, `transport` y
`hybrid_export_cost` arrancan en 0 en `defaultInputs`/`defaultChinaInputs` y
sólo pueden sumar. Si el rango se centrara en la base, la mitad inferior
prometería un precio que el negocio nunca va a cobrar, y **toda** cotización
real sería una decepción respecto de lo que el sitio mostró. Con el ancla
abajo, la cotización real cae dentro del rango o —en el peor caso— lo pasa por
arriba, que es la dirección en la que un cliente tolera la sorpresa.

Oficina sigue la misma dirección aunque su base sea exacta y su realidad se
mueva hacia abajo (descuento, `is_negotiable`). No es una inconsistencia: la
rebaja es una concesión que otorga un asesor en privado, y el sitio no tiene
por qué anunciarla. El floor publicado de Oficina es el precio que el negocio
pide.

**Invariante que el diseño promete**, y que es lo que hay que testear:

> `desde ≤ cotización real ≤ hasta`, con `desde` a lo sumo un escalón de
> grilla por debajo de la cotización real.

### La holgura: cuánto, y por qué ese número

La holgura tiene un trabajo concreto antes que estético: **absorber la
distancia entre las dos formas de expresar el mismo precio en dólares**. El
motor arma bolivianos y de ahí deriva dos totales en USD que difieren porque la
póliza se paga al oficial y el resto al paralelo. Medido con la v1 publicada y
los tipos de cambio locales:

| Origen | Base           | Total «paralelo» | Total «oficial» | Brecha     |
| ------ | -------------- | ---------------- | --------------- | ---------- |
| USA    | subasta 5.000  | 9.186,23         | 10.103,59       | **9,99 %** |
| USA    | subasta 10.000 | 16.283,17        | 17.731,30       | 8,89 %     |
| USA    | subasta 20.000 | 30.477,05        | 32.986,72       | 8,23 %     |
| China  | compra 8.000   | 13.923,70        | 14.507,84       | 4,19 %     |
| China  | compra 30.000  | 38.673,08        | 40.069,87       | 3,61 %     |

El sitio muestra **un solo símbolo `$`**, sin nombrar el tipo de cambio (ver
[punto 6](#8-punto-6--bolivianos)). Si el rango no cubre esa brecha, el
visitante que después recibe una tarjeta de cotización en modo `official` ve un
número por encima de lo que el sitio decía, y el sitio queda mintiendo por una
diferencia de presentación, no de precio.

**Default: 15 %.** Cubre la brecha peor medida (≈10 %) y deja ~5 puntos para
grúa y transporte. No cubre todo: una grúa de USD 1.500 sobre un lote de USD
5.000 se sale del techo. Esos casos no se resuelven ensanchando la holgura —
un rango de 40 % no es un precio— sino dejando que la cotización real lo
supere, que es lo que el invariante ya admite.

**Dónde se configura: `web_settings`, una columna por origen.**

```
price_range_slack_usa      numeric NOT NULL DEFAULT 0.15
price_range_slack_china    numeric NOT NULL DEFAULT 0.15
price_range_slack_office   numeric NOT NULL DEFAULT 0.15
   CHECK (>= 0 AND <= 1)
```

- **No en `quote_formula_versions.params`**: `validateFormulaParams` rechaza
  cualquier clave que no pertenezca al vocabulario del origen, y el guard de
  exhaustividad `AllQuoteSettingKeysClassified` obligaría a clasificarla como
  parámetro de fórmula. No lo es: no mueve ninguna cotización.
- **No en `app_settings`**: sería una clave `quote_*` que no afecta ninguna
  cotización, en la tabla cuyas columnas homónimas ya quedaron inertes tras el
  versionado. Agregar una viva ahí es ir contra la dirección del 2026-08-27.
- **Sí en `web_settings`**: es una decisión sobre qué muestra el sitio, junto a
  `show_usa`/`show_china`/`show_office`/`show_prices_bob`, y la pantalla que la
  edita ya existe (`/configuracion/sitio-web`, Card «Vitrina»).
- **Una por origen** siguiendo el precedente de `quote_exchange_mode_*`
  (2026-09-09): la brecha que hay que absorber es el doble en USA que en China,
  y un solo número obliga a la peor de las tres.

**Holgura 0 = precio único (2026-10-10).** Una holgura de 0 en un origen
publica `hasta = desde` (`precio_hasta_usd = precio_usd`,
`precio_bob_hasta = precio_bob`): el piso a la grilla, sin rango. Antes, con 0,
`hasta` salía `techo(base)` y `desde` `piso(base)`, o sea un rango de un
escalón que nadie había pedido. Con holgura > 0 nada cambia, y el contrato de
`web.vehiculos` tampoco: no hay columnas nuevas, sólo cambia el valor de
«hasta».

- **No rompe la defensa del redondeo.** `desde` sigue siendo un piso
  redondeado a la grilla, no la base exacta: un cliente con una calculadora
  recupera el margen sólo hasta el escalón, igual que con rango.
- **Lo que sí concede**: sin ancho, desaparece la incógnita de la holgura. En
  USA, donde el costo base ya es observable (§10.1, `buy_now`), el margen se
  despeja con un solo punto. Es una decisión del dueño, registrada en
  `docs/DECISIONES.md` (2026-10-10).
- **Con holgura entre 0 y 0,10** el rango deja de cubrir la brecha
  paralelo/oficial (§10.3); la pantalla avisa, no bloquea. 0 no avisa: es
  «precio único» a propósito.
- **Guardar la holgura recalcula** el origen cuya holgura cambió (el sello de
  la vista no mira la holgura, §5), y un campo vacío se rechaza.

### El redondeo: una grilla por magnitud, y qué protege

```
base < 10.000            → escalón 100
10.000 ≤ base < 30.000   → escalón 500
base ≥ 30.000            → escalón 1.000
```

`desde` se redondea al piso del escalón, `hasta` al techo. Un rango de
`$18.937 – $21.402` se publica como `$18.500 – $21.500`.

**Qué protege, exactamente.** Con **una** ficha a la vista, un cliente que
conoce el costo base (el caso de USA: abre el lote en la subasta) recupera el
margen sólo hasta el escalón — en un lote de USD 14.000, ±500 sobre un margen
de ~4.000 es un 12 % de error, suficiente para que la cuenta no sirva para
negociar. Ése es el ataque real y frecuente: **un cliente con una calculadora y
un auto**.

**Qué NO protege, y hay que decirlo.** Con **muchas** fichas y las bases
conocidas, el error de cuantización es ruido de media casi nula: una regresión
sobre 30 lotes recupera los dos coeficientes con precisión arbitraria. El
redondeo no es una defensa contra un competidor con un scraper. Contra eso la
única defensa real es que la base no sea observable — que es el caso de China y
Oficina, y no el de USA.

**Por qué escalones absolutos y no un porcentaje.** Un porcentaje produce
números que se ven calculados (`$18.937` → 2 % → `$18.558`), y el objetivo del
redondeo es doble: acotar la precisión **y** que el número se lea como un
precio y no como una salida. Los escalones por magnitud dan números redondos en
todo el rango de inventario y mantienen la cuantización relativa entre 1 % y
2,5 %.

**Tensión abierta, sin resolver (pendiente del dueño):** en la banda ≥ 30.000
el escalón de piso es 1.000, así que `desde` puede quedar hasta USD 1.000 por
debajo de la base real — dentro de lo que promete el invariante de arriba
("a lo sumo un escalón de grilla"), pero un escalón absoluto grande en
dólares igual se lee como que el rango "crece hacia abajo" más de lo que la
regla de dirección de este punto pretende comunicar. No se tocó al construir
la fase 2 (20260917130000): se deja como está hasta que el dueño decida si
el escalón de la banda alta debe achicarse.

**Regla que acompaña al redondeo**: `hasta` nunca se deriva de `desde` con una
razón fija visible. Si `hasta / desde` fuera exactamente `1 + holgura` para
todas las filas, el rango sería una sola incógnita. El redondeo independiente
de cada extremo ya rompe esa razón, y por eso el redondeo **es parte de la
defensa** y no una capa de presentación que se pueda mover al sitio.

---

## 5. Punto 3 — Dónde se calcula

### Opciones consideradas

**(A) En la vista.**
Contra decisivo: [§2.1](#21-la-definición-de-una-vista-de-web-es-pública). La
definición de la vista es legible por `anon`, así que inlinear la fórmula
publica la fórmula y inlinear la holgura publica la holgura. No hay forma de
esconder aritmética en un objeto cuyo cuerpo es público.
Contra secundario: el precio cambiaría en el instante en que alguien mueve el
dólar del topbar —varias veces por semana— sin que nadie lo decida, y sin
disparar el webhook de revalidación (`notify_web_content_revalidate` cuelga de
`web_settings`, `web_faqs` y `web_articles`, no de `app_settings`). El sitio
serviría una mezcla de precios viejos y nuevos según qué página tenga en caché.

**(B) Una función `web.estimar_precio(vehiculo_id)`.**
Mismo contra que (A): `pg_get_functiondef()` tampoco pide permisos.
Contra propio: el sitio pagina de a 24 con `select('*')`; una función por fila
relee `app_settings` y la versión publicada 24 veces por request de `anon`, y
el caché del sitio sigue sin enterarse de nada.

**(C) Columna materializada con trigger en Postgres.**
Contra decisivo: el trigger tiene que saber calcular, y calcular es la fórmula
— **una segunda implementación de la fórmula, en SQL, mantenida a mano**. Este
repo ya tiene un caso de dos copias del mismo mapa (`transmission_type_label()`
y sus vecinas, documentado en `docs/web-publica.md`) y lo lleva como deuda
consciente sobre un `CASE` de diez líneas. La fórmula no es un `CASE` de diez
líneas: es lo que `pnpm verify:formulas` y `build-quote-*.test.ts` protegen
justamente porque desviarse ahí no rompe ningún tipo ni ningún lint. Duplicarla
en plpgsql es el peor lugar posible para una segunda copia.
Contra secundario: el recálculo global colgado de `update_quote_constants`
reescribiría N filas en cada tick del dólar del topbar.

**(D) Un job periódico.**
Contra decisivo: entre dos corridas el sitio muestra un precio calculado con
una fórmula o un dólar que ya no rigen, y **nadie se entera**. La pregunta «ante
quién queda el precio viejo» se responde «ante el visitante», que es la peor
respuesta posible. Además `pg_cron` ya se usa para retención de datos, donde un
retraso de horas es inocuo; acá no lo es.

### Decisión: columna materializada, escrita por el motor real de TypeScript, con sello de validez que la vista verifica

Tres piezas:

**1. El cálculo vive en `src/`, con el motor que ya existe.** Una server action
del CRM corre `computeQuote` / `computeChinaQuote` —los mismos que corre el
cotizador, los que `pnpm verify:formulas` vigila— y **escribe el resultado ya
redondeado** en columnas de `catalog_vehicles` / `vehicles` / `office_vehicles`.
Una sola implementación de la fórmula, la que ya está protegida.

```
public_price_from_usd   numeric(14,2)   -- 'desde', ya redondeado
public_price_to_usd     numeric(14,2)   -- 'hasta', ya redondeado
public_price_version_id uuid            -- versión de fórmula con la que se calculó
public_price_blue       numeric(10,4)   -- paralelo con el que se calculó
public_price_official   numeric(10,4)   -- oficial con el que se calculó
public_price_at         timestamptz
   CHECK ((public_price_from_usd IS NULL) = (public_price_to_usd IS NULL))
   CHECK (public_price_to_usd IS NULL OR public_price_to_usd >= public_price_from_usd)
```

En Oficina `public_price_version_id` queda `NULL` a propósito: su base no sale
de ninguna versión. Es el mismo criterio con el que `chinaQuoteRow` deja en
`NULL` las columnas del modelo USA — la ausencia significa algo.

**2. Cuándo se recalcula.** En los momentos en que el resultado puede cambiar,
y en ninguno más:

- al publicar una versión de fórmula (`usa` o `china`) → recalcula ese origen;
- al mover un tipo de cambio desde `update_quote_constants` → recalcula los
  tres orígenes. Oficina no depende de los TC para su base en dólares, pero su
  sello los compara igual que el de USA y China (`public_price_blue`/
  `public_price_official` contra `app_settings`), así que sin recalcularla el
  movimiento del dólar la dejaba «sin precio» hasta reguardar cada ficha;
- al guardar un vehículo cuya base cambió (`purchase_price_china`,
  `buy_now_price`, `price_usd`) o que se publica/despublica → recalcula esa
  fila;
- al guardar `/configuracion/sitio-web` (`updateWebSettings`), en **una sola
  llamada con la unión de orígenes**, así que ninguno se recalcula dos veces
  por guardado:
  - cambió la holgura de un origen → recalcula **ese** origen (el sello no mira
    la holgura);
  - `show_price_ranges` pasó de `false` a `true` → recalcula **los tres**.
    Mientras estuvo apagado la vista ignoraba el sello (`NOT show_price_ranges
→ public_price_usd`) y nada obligó a que existiera: filas cargadas por SQL
    o un seed (el demo) no tienen `public_price_from_usd` ni TC de sello, y sin
    este recálculo el sitio mostraba «Consultar precio» en los tres orígenes
    hasta que cada ficha se volviera a guardar. Apagarlo, o guardar con él ya
    prendido, no recalcula nada.

  Si el recálculo de algún origen falla, el guardado devuelve el error a la
  pantalla (cuántas filas, de qué origen) y, si lo que se estaba haciendo era
  prender el interruptor, lo deja **apagado**: un interruptor prendido con
  precios sin sellar es lo que este recálculo evita, y volver a guardar con él
  prendido ya no recalcularía.

El recálculo global **recorre la tabla por páginas de id** (keyset: `id >
cursor ORDER BY id LIMIT 1000`, sostenido por `idx_*_live_id`), calcula cada
página con el motor y la escribe entera con **una** llamada a
`apply_vehicle_public_prices` (una sentencia: el lote entra entero o no entra).
No es una sola lectura «de todo»: PostgREST corta cualquier lectura en 1000
filas sin avisar, y la versión que leía todo de una vez repreciaba 1000 y
contaba esos 1000 como el total (medido con 50.000 vehículos: 2 %;
`docs/DECISIONES.md`, 2026-10-30). Si una página falla, se corta ahí y el
mensaje dice cuántas filas quedaron repreciadas y cuántas como estaban: lo
escrito es un prefijo por id. Sigue sin cola ni job: 47.500 filas son 48
llamadas y ~14 s dentro de la action.

**3. El sello es lo que impide el «precio viejo».** La vista **no calcula**:
compara. Devuelve el par de columnas si y sólo si el sello coincide con lo que
rige ahora; si no coincide, devuelve `NULL`:

```sql
CASE WHEN (c.public_price_version_id IS NULL                      -- base a mano u Oficina
           OR c.public_price_version_id = (versión publicada de china))
      AND c.public_price_blue     = (app_settings.quote_blue_dollar)
      AND c.public_price_official = (app_settings.quote_official_dollar)
     THEN c.public_price_from_usd END AS precio_usd
```

Tres comparaciones escalares por fila contra una fila singleton. Es barato para
`anon` y, sobre todo, **es todo lo que la definición pública de la vista
revela**: los nombres de dos tipos de cambio que cualquiera conoce. Ni un
coeficiente, ni la holgura, ni el redondeo.

El `IS NULL` no es una grieta: una fila sin versión es una fila cuya base no
salió de ninguna fórmula (Oficina, o un `public_price_usd` cargado a mano), así
que publicar una versión nueva no la invalida —no hay nada que recalcular en su
base— pero un movimiento del dólar sí, porque el boliviano se deriva igual.

Y responde la pregunta de quién se come el precio viejo: **nadie**. Si el
recálculo no corrió —un deploy que no lo ejecutó, un `UPDATE` por SQL que lo
esquivó, un backup restaurado—, el sitio no muestra un precio desactualizado:
muestra «sin precio». Un precio equivocado es peor que ningún precio, y el
diseño hace que la falla caiga siempre del lado seguro.

**Lo que el sello cuesta.** Cada tick del dólar del topbar invalida todos los
precios hasta que el recálculo termine. Si el recálculo corre en la misma
transacción que `update_quote_constants`, la ventana es cero. Si se hace en una
action aparte y falla, el sitio queda sin precios hasta que alguien lo note —
visible y ruidoso, que es exactamente lo que se quiere que pase.

**4. Revalidación del sitio.** `notify_web_content_revalidate()` hoy cuelga de
`web_settings`, `web_faqs` y `web_articles`. Un recálculo que toca
`catalog_vehicles` / `vehicles` / `office_vehicles` **no dispara nada**, así que
el sitio seguiría sirviendo su caché con los precios anteriores hasta que
expire su `cacheLife`. Hay que extender el trigger por sentencia a esas tres
tablas. Sin eso el diseño funciona en la base y no se ve en el sitio, que es
otra forma de romper en silencio.

---

## 6. Punto 4 — Qué pasa cuando no se puede calcular

**«Sin precio» es un estado, no un accidente**: las dos columnas en `NULL`, a
la vez, con el `CHECK` que impide que quede una sola.

Se entra a «sin precio» por, y sólo por, estas causas:

| Causa                                   | Origen     | Detalle                                                                                                                                          |
| --------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| No hay base                             | los tres   | `public_price_usd` (el override manual) **y** la base propia del origen —`purchase_price_china` / `buy_now_price` / `price_usd`— en `NULL` o ≤ 0 |
| No hay versión publicada para el origen | USA, China | Hoy hay `usa` v1 y `china` v1; si alguien archiva la publicada sin publicar otra, el origen entero se queda sin precio                           |
| La versión está incompleta              | USA, China | `readFormulaParams()` ya devuelve `null` si falta una clave o alguna no es finita. Ese `null` se propaga a «sin precio», **nunca a 0**           |
| El sello no coincide                    | los tres   | Cambió la fórmula o un TC y el recálculo no corrió (ver §5.3). En Oficina y en las filas con base manual sólo lo disparan los TC, no la fórmula  |
| El resultado no es finito o es ≤ 0      | los tres   | Guarda de último recurso antes de escribir                                                                                                       |

**Oficina nunca cae por «no hay versión publicada»**, y eso es deliberado: en
producción `office` no tiene versión publicada y no la necesita, porque su base
no sale de una fórmula. Un diseño que exigiera versión para los tres orígenes
dejaría a Oficina sin precio para siempre por una regla que no le aplica.

**Cómo se ve.** Igual que hoy: el sitio ya tiene la rama para `precio_usd IS
NULL` («Consultar precio») y el filtro «Incluir lotes sin precio publicado».
No hay que inventar un estado visual nuevo — hay que no romper el que existe.
La única decisión nueva es de copy y vive en el otro repositorio: para un lote
USA en subasta abierta, «Consultar precio» es literal y correcto.

**Lo que está prohibido**: escribir `0`, escribir `desde` sin `hasta`, o
sustituir el precio faltante por el de otro vehículo parecido.

---

## 7. Punto 5 — El contrato hacia el sitio

### Principio: una vista de `web` no pierde columnas, deja de llenarlas

Quitar una columna del `SELECT` de `web.vehiculos_*` rompe la unión
`web.vehiculos`, rompe `select('*')` del otro repo y rompe sus tipos
generados. Cuando algo deja de publicarse, la columna **se queda con su nombre
y su tipo y pasa a `NULL` fijo** — que es exactamente lo que ya hacen las 20
columnas que `web.vehiculos_china` devuelve en `NULL` porque China no tiene
subasta.

### Contrato final de columnas de precio

| Columna                 | Hoy                                                        | Después                                                                              | Nota                                                                                                                           |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `precio_usd`            | `public_price_usd` (USA/China) · `price_usd` (Oficina)     | **el `desde` del rango**: `public_price_from_usd` si el sello coincide, `NULL` si no | Mismo nombre y tipo. Es la clave por la que el sitio ya ordena y filtra                                                        |
| `precio_hasta_usd`      | —                                                          | **nueva**: el `hasta` del rango                                                      | `NULL` cuando no hay rango                                                                                                     |
| `precio_bob`            | `price_bob` sólo en Oficina, gateado por `show_prices_bob` | **el `desde` en bolivianos, en los tres orígenes**, gateado por `show_prices_bob`    | Ver [punto 6](#8-punto-6--bolivianos)                                                                                          |
| `precio_bob_hasta`      | —                                                          | **nueva**: el `hasta` en bolivianos                                                  | Mismo gate                                                                                                                     |
| `precio_nota`           | `public_price_note`                                        | **sin cambios**                                                                      | Sigue siendo texto que escribe un humano                                                                                       |
| `compra_inmediata_usd`  | `vehicles.buy_now_price`                                   | **pasa a `NULL` fijo** el día que USA publica rango                                  | Ver abajo                                                                                                                      |
| `valor_mercado_usa_usd` | `vehicles.estimated_retail_value`                          | **sin cambios**                                                                      | No es un costo nuestro: es el retail que estima la subasta. No permite despejar nada, y es el ancla que hace ver bien al rango |

**Por qué `compra_inmediata_usd` tiene que irse.** Es `buy_now_price`, que es
exactamente la base del cálculo de USA. Publicarlo junto al precio derivado es
publicar `base` y `f(base)` en la misma fila: dos filas y se despejan los dos
coeficientes de la afín. Es el caso más directo de
[la restricción dura](#9-la-restricción-dura), y no hay redondeo que lo salve.

**Por qué `precio_usd` conserva el nombre.** El sitio ordena por `precio_usd`
(`orden.ts`) y filtra con `gte`/`lte` y un `or(precio_usd.is.null, ...)`
(`aplicarRangoPrecio`). Renombrarla rompe las dos cosas; mantenerla como el
`desde` hace que ordenar «por precio» siga significando lo natural y que el
filtro por rango siga andando sin tocar nada. El único cambio de semántica —de
«el precio» a «el piso del rango»— es el que hay que escribir en el otro repo.

### El interruptor que impide el cambio silencioso

```
web_settings.show_price_ranges boolean NOT NULL DEFAULT false
```

Mientras esté en `false`, `precio_hasta_usd` y `precio_bob_hasta` devuelven
`NULL` y `precio_usd` conserva su significado de hoy. **La migración es un
no-op para el sitio en producción.** El dueño lo prende cuando el otro
repositorio ya desplegó su lado.

Y va con UI en `/configuracion/sitio-web`, Card «Vitrina», como quinto switch —
no sólo por SQL. Es la lección literal del 2026-09-16: _«un interruptor que
sólo se puede tocar con `psql` no es una salvaguarda, es un estado oculto»_.

### Lista explícita de cambios en `../elimportador-web`

En orden de dependencia. Los 1–5 son obligatorios antes de prender
`show_price_ranges`; el 6 y el 7 son consecuencia.

1. **`src/shared/tipos/web.ts`** — regenerar con
   `supabase gen types typescript --local --schema web > types/web.ts`. Aparecen
   `precio_hasta_usd` y `precio_bob_hasta` en las tres vistas y en la unión.
2. **`src/entities/vehiculo/mapper.ts`** — `FilaVehiculo` gana las dos columnas;
   `mapearBase` mapea `precioHastaUsd`. Las ramas `usa` y `china` hoy fuerzan
   `precioBob: null`: si el boliviano va a mostrarse en los tres orígenes, esa
   línea deja de ser correcta en dos de las tres.
3. **`src/entities/vehiculo/tipos.ts`** — `Vehiculo` gana `precioHastaUsd` y
   `precioBobHasta`.
4. **El componente que pinta el precio** — renderiza `desde – hasta` con **sólo
   el símbolo `$`** (y `Bs` para el boliviano), sin nombrar ningún tipo de
   cambio. Tres ramas: rango completo → `$18.500 – $21.500`; `precioHastaUsd ==
null` con `precioUsd` presente → el render de un solo precio de hoy;
   `precioUsd == null` → «Consultar precio», sin cambios.
5. **`src/infra/repositorios/vehiculos.ts#aplicarRangoPrecio`** — decisión
   nueva: qué significa filtrar por rango cuando el precio es un rango. La
   semántica correcta es **solapamiento**: `precio_usd <= precioMax AND
precio_hasta_usd >= precioMin`. Hoy sólo compara contra `precio_usd`, lo que
   con rangos escondería un auto cuyo piso está arriba del tope pedido pero
   cuyo techo no. El `or(precio_usd.is.null, ...)` que preserva los lotes sin
   precio se mantiene igual.
6. **`src/entities/vehiculo/orden.ts`** — **no cambia el código**, cambia el
   significado: ordenar por precio ahora ordena por el piso del rango. Anotarlo
   donde ya está documentado el criterio, y revisar el copy del selector.
7. **La tarjeta de USA** — `compraInmediataUsd` empieza a llegar `null` siempre.
   Visualmente la línea «Compra inmediata» desaparece sola, sin tocar código;
   hay que sacar el código muerto y, sobre todo, revisar que ninguna copy del
   sitio prometa ese dato.
8. **`src/entities/vehiculo/mapper.test.ts`** — los fixtures necesitan las dos
   columnas nuevas.

**Orden de despliegue, que es parte del contrato**: (a) migración aditiva con
`show_price_ranges = false` → el sitio no se entera; (b) el otro repo despliega
los 8 puntos → sigue sin enterarse, porque las columnas vienen en `NULL`; (c)
recálculo inicial —lo hace el propio guardado de (d), ver §5 punto 2—; (d) el
dueño prende el switch. Cualquier otro orden deja al
sitio mostrando sólo el piso de un rango, que es vender más barato de lo que se
cobra.

---

## 8. Punto 6 — Bolivianos

`show_prices_bob` ya existe y hoy sólo gatea `web.vehiculos_oficina.precio_bob`,
que sale de `office_vehicles.price_bob` —una columna que escribe un humano—.
Los otros dos orígenes devuelven `NULL` fijo.

**Con qué cotización se convierte: el paralelo (`quote_blue_dollar`).** No por
preferencia sino por una identidad del motor: los tres motores construyen
bolivianos primero y expresan dólares después. Si el dólar que se publica es el
del paralelo, entonces

```
bolivianos publicados = dólares publicados × quote_blue_dollar
```

es **exacto**, no una aproximación: `computeQuote` define
`total_usd_blue = total_bob / blue_dollar`, y `computeChinaQuote` hace lo mismo.
Con el oficial la igualdad no se sostiene y el visitante que multiplica con la
calculadora encuentra una diferencia — y una diferencia inexplicada en un
precio es una pregunta que termina en «¿a qué dólar me estás cobrando?».

Ésa es también la razón por la que la base en dólares de USA es
`computed_total_usd_blue` y no `computed_total_usd`: es la única de las dos con
la que el boliviano cierra.

**Cómo se muestra sin nombrar el tipo de cambio.** `Bs 185.000 – Bs 215.000`,
con el símbolo y nada más — igual que el dólar va con `$` y nada más. No hay
etiqueta, no hay nota al pie, no hay asterisco. La holgura de 15 % ya está
dimensionada para que el número del sitio siga siendo cierto si la conversación
después ocurre en el otro dólar (ver [§4](#la-holgura-cuánto-y-por-qué-ese-número)).

**El sello del §5.3 incluye los dos tipos de cambio**, así que un movimiento
del dólar invalida el par en dólares y el par en bolivianos a la vez. No puede
pasar que el sitio muestre un USD recalculado y un Bs viejo.

**`show_prices_bob` apagado** deja las dos columnas de bolivianos en `NULL` y
no toca las de dólares — mismo comportamiento que hoy, extendido a los tres
orígenes.

---

## 9. La restricción dura

> **Del schema `web` no puede derivarse el margen.**

La forma concreta que toma: la fórmula es afín en el costo base
(`precio = A × base + B`, medido en [§2.2](#22-en-usa-el-costo-base-ya-es-observable-desde-afuera)),
así que publicar simultáneamente una base y un precio derivado convierte el
margen en un sistema de dos ecuaciones con dos incógnitas que se resuelve con
dos filas.

### Combinaciones que NO pueden coexistir en una vista de `web`

| No pueden coexistir                                                                                                         | Por qué                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| un precio derivado **+** `compra_inmediata_usd` (`vehicles.buy_now_price`)                                                  | Es el par `base` / `f(base)` en la misma fila. Dos filas despejan `A` y `B`                                                                                                                                                           |
| un precio derivado **+** cualquier columna que exponga `catalog_vehicles.purchase_price_china` o `catalog_vehicles.fob_usd` | Mismo par, lado China                                                                                                                                                                                                                 |
| cualquier precio **+** `office_vehicles.min_price_usd`                                                                      | No publica el margen, publica el **piso de negociación**: le dice al cliente cuánta rebaja pedir. Es peor que el margen                                                                                                               |
| cualquier precio **+** `office_vehicles.sold_price_usd`                                                                     | Margen realizado de una venta concreta                                                                                                                                                                                                |
| `precio_usd` **+** `precio_hasta_usd` con una razón fija entre ambos                                                        | Si `hasta/desde = 1 + holgura` para todas las filas, la holgura se lee de una sola fila y `desde` vuelve a ser el precio exacto. Lo rompe el redondeo independiente de cada extremo — por eso el redondeo es defensa, no presentación |
| cualquier precio **+** la aritmética que lo produjo, escrita en el cuerpo de la vista o de una función                      | `pg_get_viewdef()` y `pg_get_functiondef()` no piden permisos: `anon` lee el cuerpo entero ([§2.1](#21-la-definición-de-una-vista-de-web-es-pública))                                                                                 |

Lo que **sí** puede coexistir con un precio derivado, y conviene que lo haga:
`valor_mercado_usa_usd` (`estimated_retail_value`). No es un costo nuestro sino
una estimación de retail de un tercero; no entra en ninguna fórmula y no
permite despejar nada.

### Cómo se verifica

Dos redes, porque son dos propiedades distintas.

**Red 1 — `web-price-leak.sql-parity.test.ts`** (nueva, en `test/sql-parity/`).

Verifica la tabla de arriba a nivel de columnas leídas, no de columnas
devueltas: una vista que lee `purchase_price_china` para meterlo dentro de una
expresión con otro nombre queda igual de agarrada.

- **Fuente: el catálogo, no el texto.** `information_schema.view_column_usage`
  devuelve, por vista, el conjunto de `(tabla, columna)` que referencia en
  cualquier parte de su cuerpo. Verificado contra la base local: hoy
  `web.vehiculos_usa` lee `vehicles.buy_now_price`, y `web.vehiculos_china` no
  lee ninguna columna de costo. Es la misma propiedad que hace confiable a
  `pg_policies.qual`: viene deparseado por Postgres en una sola forma canónica
  y no cambia porque cambie cómo se escribió el SQL — la lección del squash del
  2026-09-07.
- **Cómo se agrega**: una sección nueva `MANIFEST_VIEW_COLUMN_USAGE` en
  `test/sql-parity/manifest.ts` con las cuatro vistas, y el generador
  (`buildSnapshot`) guardando ese conjunto. Corre sin docker, desde
  `schema-snapshot.json`, y **no se puede skipear** — un test que se skipea en
  silencio es una red que no existe.
- **El assert**: para cada una de las tres vistas hoja, si devuelve un precio
  derivado entonces su conjunto de columnas leídas no intersecta la lista de
  costos (`catalog_vehicles.purchase_price_china`, `catalog_vehicles.fob_usd`,
  `office_vehicles.min_price_usd`, `office_vehicles.sold_price_usd`,
  `vehicles.buy_now_price`). El día que alguien reponga `compra_inmediata_usd`
  «porque vendía bien», el test cae en rojo.
- **`web.vehiculos` es un caso aparte**: al leer vistas y no tablas, su
  `view_column_usage` devuelve columnas de las tres vistas hoja. Su assert es
  otro: que su lista de columnas sea exactamente la unión de las tres, para que
  la unión no pueda ganar ni perder una columna sin que se note.

**Red 2 — sección `WEB` en `pnpm verify:leaks`** (`scripts/leak-guardrails-smoke.sql`).

Verifica la propiedad que el catálogo congelado no puede ver: qué alcanza a
leer `anon` **en runtime**. Es el lugar natural —el script ya es una batería de
aserciones `LEAK|PASS|`/`LEAK|FAIL|` dentro de una transacción con `ROLLBACK`—
y hoy no tiene ni una sola aserción sobre el schema `web`.

- `set local role anon` y `pg_get_viewdef()` de las cuatro vistas: el texto no
  puede contener ninguna clave `quote_%` (ningún coeficiente de fórmula) ni el
  nombre de ninguna columna `price_range_slack_%` (la holgura).
- `set local role anon` y un `SELECT` directo contra `public.catalog_vehicles`,
  `public.office_vehicles`, `public.vehicles`, `public.app_settings` y
  `public.quote_formula_versions`: tiene que fallar por permisos en las cinco.
  La política de `quote_formula_versions` es `TO authenticated`; que hoy esté
  bien no es razón para no fijarlo el día que el sitio dependa de que siga así.

---

## 10. Donde el diseño choca con la decisión del dueño

Tres choques reales. Ninguno se acomoda escondiéndolo.

### 10.1 En USA el rango no esconde el margen, y no puede

La decisión asume que el costo base es secreto. En USA no lo es: publicamos
`lote`, `ubicacion` y `vin_parcial`, y con eso cualquiera abre la subasta y ve
el precio. El rango y el redondeo protegen contra el cliente que mira **un**
auto con una calculadora — que es el ataque frecuente y el que de verdad
duele en una negociación. No protegen contra alguien que scrapea el catálogo y
corre una regresión: con 30 lotes y sus precios de subasta, los dos
coeficientes salen exactos.

**No lo acomodé.** El diseño hace lo que puede (saca `compra_inmediata_usd`,
que es la versión de un clic del mismo ataque) y deja el resto explícito. La
palanca para cerrarlo existe y es del dueño: **dejar de publicar `lote`,
`ubicacion` y `vin_parcial`**. Eso desarma la propuesta de valor del catálogo
de subastas, así que es una decisión comercial, no técnica. Mi recomendación es
no cerrarlo: el margen de un importador no es un secreto de la industria, y el
costo de volverse opaco sobre el lote es mayor que el del margen despejado.

### 10.2 «La misma fórmula para los tres orígenes» es cierta para dos

Oficina no tiene fórmula: `OFFICE_FORMULA_KEYS` está vacío a propósito desde el
2026-08-27 («una venta en plaza no importa nada»), `computeOfficeQuote` es
`precio − descuento`, y en producción **no hay versión publicada para
`office`**. Su precio público sale de `price_usd`, que es un número que escribió
una persona.

El diseño mantiene la promesa donde importa —**misma forma de salida, misma
holgura, mismo redondeo**, así que el visitante no puede distinguir un origen
del otro por cómo se ve el número— y no finge que corre una fórmula que no
existe.

### 10.3 «Sólo el símbolo» tiene un costo cuantificado

Mostrar `$` sin decir cuál dólar es correcto para el sitio, pero en Bolivia hoy
los dos dólares difieren, y el mismo precio expresado de las dos formas se
separa hasta un **9,99 %** en USA (medido, §4). El diseño lo resuelve
publicando la expresión paralelo —la única con la que el boliviano cierra
exacto— y dimensionando la holgura para que el rango contenga también la
expresión oficial. **La holgura de 15 % no es un número estético: 10 de esos 15
puntos están gastados en esto.** Si alguien la baja a 5 % «porque el rango se
ve muy ancho», el sitio empieza a mostrar precios que la tarjeta de cotización
contradice.

---

## 11. Fuera de alcance

- **Publicar un vehículo desde el CRM.** `catalog_vehicles.is_public`,
  `vehicles.is_public` y `vehicle_states.is_public_listing` no tienen un solo
  lector ni escritor en `src/` (sólo fixtures de tests). Sin eso, China muestra
  cero vehículos y el precio público es una función sobre un conjunto vacío.
  **Es el prerrequisito, y es más urgente que esto.**
- **Un precio para lotes USA en subasta abierta.** Sin _buy it now_ no hay base,
  y estimar el martillo es un segundo modelo de precios sin dueño. Quedan en
  «Consultar precio».
- **Versión publicada de `office` en producción.** El diseño no la necesita;
  que exista en local y no en producción es una divergencia a resolver por su
  cuenta.
- **Precio por tramos de pago, financiación o reserva.** El rango es un precio
  al contado.
- **Histórico de precios publicados.** Las columnas se pisan; no hay
  `public_price_revisions`. Si el día de mañana hace falta defender «esto
  costaba X en junio», hay que diseñarlo aparte.
- **Una pantalla para cargar el override manual.** El diseño le da un rol claro
  a `public_price_usd` (§3: es la base cuando está presente), pero seguir sin UI
  la deja en el mismo estado de hoy — sólo por SQL. Va con el prerrequisito de
  `is_public`, en la misma pantalla, no acá.
- **Qué hacer con `public_price_note`.** Sigue igual: texto libre que escribe un
  humano y que el sitio ya pinta. No interactúa con el rango.

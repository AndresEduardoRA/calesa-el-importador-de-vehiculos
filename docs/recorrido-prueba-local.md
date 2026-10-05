# Recorrido de prueba en local

Para probar a mano, con la base de prueba, que los flujos hacen lo que se configura y
que nadie se los salta. Son los seis escenarios de la auditoría de coherencia
(`docs/auditoria-coherencia.md` §1):

| #                                                                   | Escenario                                                      | Flujo             |
| ------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------- |
| [a](#a-una-fase-exige-naviera-y-puertos)                            | Una fase exige naviera y puertos, y nadie está en ella sin eso | USA               |
| [b](#b-nadie-entra-a-un-embarque-o-contenedor-que-no-es-de-su-fase) | Nadie entra a un embarque o contenedor que no es de su fase    | USA               |
| [c](#c-la-nacionalización-atada-a-su-fase)                          | La nacionalización atada a su fase                             | USA               |
| [d](#d-un-flujo-no-avanza-mientras-el-otro-no-termina)              | Un flujo no avanza mientras el otro no termina                 | USA y Repuestos   |
| [e](#e-lo-mismo-en-china)                                           | a–d en China                                                   | China y Repuestos |
| [f](#f-cada-rol-ve-y-hace-lo-que-le-toca)                           | Cada rol ve y hace lo que le toca, y la pantalla lo cuenta     | Roles             |

Cada escenario tiene tres partes: **cómo configurarlo**, **qué deberías ver** y
**cómo intentar saltártelo y qué pasa**. Los mensajes citados son los que da hoy la
base de prueba, medidos.

Los textos entre «» son los de la pantalla. La guía de uso de cada pantalla está en
`docs/guia-equipo.md`.

---

## 0. Antes de empezar

### Levantar todo

```bash
supabase start
supabase db reset     # migraciones + la base de prueba, desde cero
pnpm seed:storage     # opcional: el único PDF real (el título de la Ford F-150 de prueba)
pnpm dev
```

Abrí `http://localhost:3000` y entrá con «Ingresar». Usá la CLI de Supabase
instalada, no `pnpm dlx supabase`.

**`supabase db reset` borra todo lo que hayas hecho** y deja la base como sale de la
semilla. Es la forma de empezar de nuevo entre escenarios, si querés.

### Usuarios

Todos con la contraseña **`password123`**:

| Usuario                                | Rol                                             |
| -------------------------------------- | ----------------------------------------------- |
| `owner@importadora.bo`                 | Dueño. **Usalo para todo salvo el escenario f** |
| `admin@importadora.bo`, `admin2@…`     | Administrador                                   |
| `asesor1@importadora.bo` … `asesor5@…` | Asesor                                          |
| `bloqueado@importadora.bo`             | Bloqueado: no entra                             |

### Qué deja armado la base de prueba

- **El flujo USA completo**: 24 fases (18 en el camino, 3 jubiladas y 3 salidas), con
  sus transiciones y 15 requisitos de documento. Por ejemplo, «En patio/warehouse USA»
  pide «Título de propiedad» y «Embarcado (naviera)» pide «Bill of Lading», los dos
  bloqueantes. **Ningún requisito de dato** («Naviera», «Tiene DUI»…): esos se agregan
  en los escenarios.
- **21 vehículos fuera de regla**, en cinco fases: están en una fase sin el documento
  que pide. La franja «Revisar» de la pestaña USA los muestra así:
  - ««En patio/warehouse USA»: 15 vehículos fuera de regla» (falta «Título de propiedad»)
  - ««Embarcado (naviera)»: 2 vehículos fuera de regla» (falta «Bill of Lading»)
  - ««En chapería (Chile)»: 1 vehículo fuera de regla»
  - ««Chapería finalizada / control de calidad»: 1 vehículo fuera de regla»
  - ««En nacionalización (aduana Bolivia)»: 2 vehículos fuera de regla» (faltan «DUI» y
    «MIC/DTA»)
- **5 embarques** (MSCU-2026-0431, MSCU-2026-0468, HLCU-2026-1120, MSCU-2026-0512 y
  HLCU-2026-1188), con naviera, puertos y fechas. Ningún vehículo tiene contenedor.
- **6 declaraciones**, todas pagadas. Cinco tienen número y canal de aforo; una no
  tiene número ni aforo y ampara a la Honda CR-V (lote 56008083, «RUAT en trámite») y
  a la Hyundai Tucson (lote 56008905).
- **La categoría de gasto «Tributos aduaneros»** ya está marcada con «Se usa como».
- **Los interruptores** «Se puede asignar contenedor…» y «Se puede meter o sacar de una
  declaración» están **encendidos en todas las fases**.
- La «Llegada para el cliente» está en «Ninguna» («Revisar» lo marca en rojo).
- **9 cotizaciones China finales activas**, sin unidades creadas. La de Jorge Suárez
  (BYD Atto 3) sirve para el escenario e.
- **Tres roles**: Dueño, Administrador y Asesor. Ningún rol adicional.

### Qué no deja armado

- **El flujo de Repuestos y el de China no tienen fases.** Sin fases no se puede
  cargar un repuesto ni crear una unidad. Se arman en el paso 0.1 y 0.2; hacen falta
  para d y e.
- **No hay ninguna unidad China ni ningún proyecto de repuestos.**
- **No hay ningún rol de logística, Repuestos ni China**: se arma en f.

### 0.1 Armar el flujo de Repuestos (para d y e)

Como dueño, `/configuracion/flujos` → pestaña «Repuestos».

1. «Nueva fase» cuatro veces, en este orden. En el formulario («Nuevo estado») completá
   «Nombre *» y marcá lo que dice cada una, y «Crear estado»:
   - «Pedido», con «Estado inicial».
   - «En tránsito marítimo».
   - «En taller».
   - «Instalado», con «Estado final».
2. Uní las fases: clic en «Pedido» → «De dónde llega y hacia dónde va» → «Añadir
   salida» → «Fase destino»: «En tránsito marítimo» → «OK». Lo mismo de «En tránsito
   marítimo» a «En taller» y de «En taller» a «Instalado».
3. No toques «Quién puede mover un repuesto hasta acá»: sin roles elegidos, mueve
   cualquiera con el permiso de mover repuestos (el dueño lo tiene).

**Qué deberías ver**: «Revisar» en verde, «Ninguna fase quedó sin salida», y en
`/repuestos`, «Pedidos».

### 0.2 Armar el flujo de China (para e)

Pestaña «China», igual que arriba:

1. «Producción» («Estado inicial»), «Embarcado», «Nacionalización» y «Entregado»
   («Estado final»).
2. Salidas: «Producción» → «Embarcado» → «Nacionalización» → «Entregado».
3. En el menú China → «Tipos de documento», creá el tipo «DUI» (es el catálogo propio
   de China).

---

## a. Una fase exige naviera y puertos

### Configurar

1. `/configuracion/flujos`, pestaña «USA». Clic en «Embarcado (naviera)». El inspector
   dice «4 vehículos están acá ahora. Lo que cambies los afecta.»
2. «Qué pide para entrar» → «Agregar» → «Dato» → «Naviera» → «Agregar».
3. Repetí con «Puerto de origen» y «Puerto de destino».
4. Cada uno entra como «solo avisa». En la tarjeta de cada uno: «Hacer que bloquee» →
   «Sí, que bloquee».

### Qué deberías ver

- En el diálogo de «Hacer que bloquee»: «Los 4 vehículos que están acá ya lo cumplen:
  ninguno quedaría fuera de regla.» Los 4 de esa fase ya tienen naviera y puertos
  porque vienen de un embarque.
- La tarjeta del requisito cambia a «bloquea».
- En Logística → «La cadena», los 24 vehículos de «En patio/warehouse USA» (ninguno
  tiene transporte) siguen sin poder pasar: en «Siguiente» ven un candado con «Falta …
  para entrar a Embarcado (naviera)».

### Intentar saltárselo

1. **Moverlo sin datos.** Ficha de la Toyota RAV4 (lote 56000137). En «Cambiar
   estado», «Embarcado (naviera)» aparece con candado y no se puede elegir. «Para
   continuar» lista lo que falta y su botón dice «Destrabar y avanzar»: en el «Paso
   guiado», «Confirmar y mover a Embarcado (naviera)» queda deshabilitado. La pantalla
   no deja ni intentarlo, tampoco al dueño. Si igual llega al servidor (por ejemplo,
   con la ficha abierta desde antes de agregar el requisito), la respuesta es:
   > «Faltan documentos obligatorios para "Embarcado (naviera)": Bill of Lading. Faltan
   > datos obligatorios: Naviera, Puerto de destino, Puerto de origen»
2. **Cargar los datos en otro lado.** Meté la RAV4 en un embarque (Embarques →
   MSCU-2026-0431 → «Buscar vehículo para agregar al embarque…»). Eso le carga la
   referencia, no la naviera ni los puertos: sigue frenada por «Naviera», «Puerto de
   origen» y «Puerto de destino». Cargalos en su «Transporte» y el mensaje queda solo
   con «Bill of Lading».
3. **Vaciar el dato estando adentro.** Ficha del Kia Sportage (lote 56005617, en
   «Embarcado (naviera)») → «Transporte» → «Editar». La «Naviera» muestra «Lo pide la
   fase «Embarcado (naviera)»: no se puede dejar vacío.» Elegí «Sin especificar» y
   «Guardar»:
   > «El vehículo «Kia Sportage» (lote 56005617) está en «Embarcado (naviera)», que pide
   > el dato Naviera: no se puede dejar vacío mientras siga en esa fase. No se guardó el
   > cambio. Cargá otro valor, o mové el vehículo de fase antes.»
4. **Vaciarlo para todo el embarque.** Embarques → HLCU-2026-1120 → «Editar
   transporte» → «Naviera»: «Sin especificar» → «Guardar». Se rechaza entero, nombrando
   al vehículo que está en la fase:
   > «El vehículo «Toyota Hilux» (lote 56005754) está en «Embarcado (naviera)», que pide
   > el dato Naviera: no se puede dejar vacío mientras siga en esa fase. …»
5. **Agregar un requisito con gente adentro.** En «Embarcado (naviera)» agregá «Dato»
   → «Contenedor» y «Hacer que bloquee». El diálogo avisa «4 de los 4 vehículos que
   están acá no lo cumplen hoy: quedarían fuera de regla.» Confirmá. **Nadie sale de la
   fase**, pero:
   - el inspector muestra «Fuera de regla» con los 4 y «Falta: …» en cada uno;
   - «Revisar» pasa a ««Embarcado (naviera)»: 4 vehículos fuera de regla»;
   - la ficha de cada uno muestra «Fuera de regla en «Embarcado (naviera)»».

   Quitá después el requisito de «Contenedor» (la ✕ de la tarjeta) para no arrastrarlo
   a b.

---

## b. Nadie entra a un embarque o contenedor que no es de su fase

### Configurar

1. Pestaña «USA», clic en «En patio/warehouse USA».
2. Sección «Contenedor»: desmarcá «Se puede asignar contenedor y la referencia de
   embarque (booking / BL)».

### Qué deberías ver

- El inspector avisa «Hay 24 vehículos acá ahora: lo que ya tienen se conserva, pero
  mientras sigan en esta fase no se les puede poner, cambiar ni vaciar el
  contenedor.»

### Intentar saltárselo

1. **Meterlo en un embarque.** Embarques → MSCU-2026-0431 → «Buscar vehículo para
   agregar al embarque…» → buscá «56000137». La RAV4 **no aparece**: el buscador solo
   ofrece vehículos en fases con el interruptor encendido. Lo mismo en «Nuevo
   embarque» → «Primer vehículo *».
2. **Cargarle la referencia o el contenedor en la ficha.** Ficha de la RAV4 →
   «Transporte» → «Completar transporte». «Contenedor» y «Referencia (booking / BL)»
   están en solo lectura, con «En «En patio/warehouse USA» no se asigna contenedor ni
   referencia (booking / BL): no se puede poner, cambiar ni vaciar mientras siga en esa
   fase. Lo que ya tiene se conserva.» «Naviera» y los puertos sí se pueden cargar.
3. **Si igual llega a la base** (por ejemplo, desde dos pestañas abiertas antes de
   apagar el interruptor), la respuesta es:
   > «El vehículo «Toyota RAV4» (lote 56000137) está en «En patio/warehouse USA», una
   > fase donde no se asigna contenedor: no se puede poner la referencia (booking / BL).
   > Lo que ya tiene se conserva. No se guardó el cambio. Pasalo a una fase donde se
   > pueda, o encendé «Se puede asignar contenedor» en esa fase (Configuración →
   > Flujos).»
4. **Opcional, «Revisar».** Pedí «Contenedor» para entrar a «Embarcado (naviera)» y
   apagá el interruptor en **todas** las fases anteriores. «Revisar» avisa en rojo
   ««Embarcado (naviera)» pide «Contenedor» … para entrar, pero ninguna fase del camino
   hasta ahí deja asignar contenedor: …».

Al terminar, volvé a marcar el interruptor en «En patio/warehouse USA».

---

## c. La nacionalización atada a su fase

### Configurar

1. Pestaña «USA», clic en «En nacionalización (aduana Bolivia)». Ya pide «DUI» y
   «MIC/DTA» como documentos bloqueantes. «Qué pide para entrar» → «Agregar» → «Dato» →
   «Tiene DUI» → «Agregar» → «Hacer que bloquee».
2. Clic en «RUAT en trámite» → «Agregar» → «Dato» → «Tributos pagados» → «Hacer que
   bloquee».
3. Clic en «En tránsito terrestre a Bolivia» → sección «Declaración de aduana» →
   desmarcá «Se puede meter o sacar de una declaración».

### Qué deberías ver

- Al hacer bloquear «Tiene DUI»: «Los 2 vehículos que están acá ya lo cumplen: ninguno
  quedaría fuera de regla.» (el Kia Sportage y la Toyota RAV4 de esa fase ya están en
  una DUI con número). Igual para «Tributos pagados» en «RUAT en trámite».
- En Logística → «Declaraciones», la DUI «Sin número todavía» y su columna «Siguiente»:
  «Cargar número».

### Intentar saltárselo

1. **Entrar a nacionalización sin declaración.** Ficha del Mazda CX-5 (lote 56007261,
   en «En tránsito terrestre a Bolivia», sin declaración). «Para continuar» lista
   «Tiene DUI» entre lo que falta y no deja confirmar. Lo que contesta el servidor si
   le llega el pedido:
   > «Faltan documentos obligatorios para "En nacionalización (aduana Bolivia)": DUI,
   > MIC/DTA. Faltan datos obligatorios: Tiene DUI»
2. **Meterlo en una declaración desde una fase apagada.** Declaraciones → la DUI «Sin
   número todavía» → «Buscar vehículo para asignar…» → «56007261». El Mazda **no
   aparece**. Si igual llegara a la base:
   > «El vehículo «Mazda CX-5» (lote 56007261) está en «En tránsito terrestre a
   > Bolivia», una fase donde no se arma la declaración de aduana: no se puede meterlo
   > en una declaración. …»
3. **Sumarlo sin pagar a una DUI cuyo otro vehículo ya está en RUAT.** Volvé a marcar
   el interruptor de «En tránsito terrestre a Bolivia». Ahora el Mazda sí aparece en el
   buscador de esa DUI. Al agregarlo, la declaración dejaría de estar pagada entera y
   la Honda CR-V, que está en «RUAT en trámite», perdería «Tributos pagados»:
   > «El vehículo «Honda CR-V» (lote 56008083) está en «RUAT en trámite», que pide
   > «Tributos pagados»: este cambio se lo quitaría, y no se puede mientras siga en esa
   > fase. No se guardó el cambio. Mové el vehículo de fase antes, o hacé que la fase
   > deje de exigirlo (Configuración → Flujos).»
4. **Sacarlo de la DUI estando en la fase.** Con «Tiene DUI» pidiéndose en «En
   nacionalización (aduana Bolivia)», ni sacar al Kia Sportage (lote 56007535) de su
   DUI ni vaciar el número de la DUI 2026-C-105012 se guarda:

   > «El vehículo «Kia Sportage» (lote 56007535) está en «En nacionalización (aduana
   > Bolivia)», que pide «Tiene DUI»: este cambio se lo quitaría, y no se puede mientras
   > siga en esa fase. …»

   En pantalla, además, esa DUI ya tiene canal de aforo y no ofrece quitar vehículos.

5. **El camino correcto**, para ver que sí avanza: con el interruptor encendido, creá
   una «Nueva declaración» con número, sin canal de aforo, y meté al Mazda. En su ficha,
   subí y aprobá «DUI» y «MIC/DTA» («Documentos»). Ahora entra a nacionalización. Para
   pasar a «RUAT en trámite» hace falta «Registrar pago» en esa declaración.

China no tiene declaración: su nacionalización es fase y documento (ver e).

---

## d. Un flujo no avanza mientras el otro no termina

Necesita el paso 0.1 (fases de Repuestos).

### Configurar

1. Pestaña «USA», clic en «Chapería finalizada / control de calidad» → «Qué pide para
   entrar» → «Agregar» → «Espera» → «Instalado (Repuestos)» → «Agregar» → «Hacer que
   bloquee».
2. Pestaña «Repuestos», clic en «En taller» → «Agregar» → «Espera» → «En chapería
   (Chile) (USA)» → «Agregar» → «Hacer que bloquee».
3. En «Ajustes del flujo» → «Conexiones» de cada pestaña se ven las dos esperas
   («Este flujo espera a…» y «Esperan a este flujo…»).
4. Ficha del Nissan Sentra (lote 56006576, «En chapería (Chile)») → tarjeta
   «Repuestos» → «Crear proyecto de repuestos» → «Nombre del cliente *» → «Crear
   proyecto». En el proyecto, cargá dos repuestos en «Agregar un repuesto: escribí y
   Enter» (por ejemplo «Paragolpes» y «Faro»). Entran en «Pedido».
5. Creá también un proyecto para el Kia Sportage (lote 56005617, «Embarcado
   (naviera)»), con un repuesto.

### Qué deberías ver

- En la ficha del Nissan, el panel «Esperas a Repuestos»: «Frena: Repuestos en
  «Instalado» (llegaron 0 de 2)».

### Intentar saltárselo

1. **El vehículo antes que sus repuestos.** En la ficha del Nissan, «Para continuar»
   no deja pasar a «Chapería finalizada / control de calidad». Lo que contesta el
   servidor si le llega el pedido:

   > «Faltan documentos obligatorios para "Chapería finalizada / control de calidad":
   > Evidencia fotográfica post-reparación. Faltan esperas obligatorias: Repuestos en
   > «Instalado» (llegaron 0 de 2)»

   (La evidencia ya la pedía la base de prueba; subila y aprobala para ver la espera
   sola.)

2. **El repuesto antes que su vehículo.** En el proyecto del Kia, llevá el repuesto a
   «En tránsito marítimo» y probá pasarlo a «En taller». El Kia todavía no llegó a
   chapería:

   > «Faltan esperas obligatorias para "En taller": Vehículo en «En chapería (Chile)»»

   Con los repuestos del Nissan, que ya está en chapería, pasa.

3. **El atajo: cerrar el proyecto.** En el proyecto del Nissan, «Cerrar proyecto». La
   confirmación avisa antes de actuar:

   > «Destraba al vehículo Nissan Sentra · 56006576, que espera «Instalado» para pasar a
   > «Chapería finalizada / control de calidad»: llegaron 0 de 2.»

   Si confirmás («Sí, cerrar»), la espera deja de frenar y el panel de la ficha dice
   «No aplica: el proyecto de repuestos se cerró …». El cierre queda en la bitácora
   como «Espera de repuestos levantada». Lo mismo pasa con «Pasar a stock» del último
   repuesto que faltaba. **Es así a propósito**: no es un error, pero queda dicho y
   registrado.

4. **Un repuesto que aparece tarde.** Reabrí el proyecto, llevá los dos repuestos a
   «Instalado», avanzá el vehículo y después cargá un repuesto nuevo. El vehículo **no
   retrocede**; el panel avisa «Hoy faltan … : se agregó o volvió un repuesto que todavía
   no llegó. No lo frena: …».
5. **Opcional, «Revisar».** Si hacés que una fase de USA espere a una de Repuestos que
   a su vez espera a una fase posterior de USA, «Revisar» avisa «Esperas cruzadas: …».

---

## e. Lo mismo en China

Necesita los pasos 0.1 y 0.2.

### Configurar

1. **Crear la unidad.** Cotizaciones → en el buscador, «Jorge» → clic en
   «Cotización China · BYD Atto 3». En el cajón, el panel dice «Unidades China: 0 de
   1». Dejá «Cantidad a crear (faltan 1)» en 1 y «Crear unidades China» (entra en
   «Producción», la única fase inicial). Aparece en China → «Unidades».
2. **a**: pestaña «China», clic en «Embarcado» → «Agregar» → «Dato» → «Naviera»,
   «Puerto de origen» y «Puerto de destino», cada uno con «Hacer que bloquee».
3. **b**: clic en «Producción» → sección «Contenedor» → desmarcá «Se puede asignar
   contenedor y la referencia de embarque (booking / BL)».
4. **c**: clic en «Nacionalización» → «Agregar» → «Documento» → «DUI» → «Hacer que
   bloquee».
5. **d**: en «Nacionalización» también → «Agregar» → «Espera» → «Instalado
   (Repuestos)» → «Hacer que bloquee». En la ficha de la unidad, tarjeta «Repuestos» →
   «Crear proyecto de repuestos», con un repuesto.

### Intentar saltárselo

1. **a, sin transporte.** Ficha de la unidad → «Avanzar a» «Embarcado» → «Mover». El
   botón queda deshabilitado mientras falta algo bloqueante, y «Qué pide para entrar»
   lo lista. Desde la hoja, con el lote («Mover a la fase…»), el rechazo es:
   > «Faltan datos obligatorios para "Embarcado": Naviera, Puerto de destino, Puerto de
   > origen»
2. **b, contenedor en Producción.** «Transporte» → «Completar transporte»: «Contenedor»
   y «Referencia (booking / BL)» en solo lectura. Si llegara a la base:
   > «La unidad «BYD BYD Atto 3 2025» está en «Producción», una fase donde no se asigna
   > contenedor: no se puede poner el contenedor. …»
3. **a, vaciar después.** Cargá naviera y puertos, movela a «Embarcado» y probá dejar
   la «Naviera» en «Sin especificar»:
   > «La unidad «BYD BYD Atto 3 2025» está en «Embarcado», que pide el dato Naviera: no
   > se puede dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro
   > valor, o mové la unidad de fase antes.»
4. **c y d juntos.** Desde la hoja de «Unidades», tildá la unidad y movela con
   «Mover a la fase…» a «Nacionalización», sin el documento y con el repuesto en
   «Pedido»:
   > «Faltan documentos obligatorios para "Nacionalización": DUI. Faltan esperas
   > obligatorias: Repuestos en «Instalado» (llegaron 0 de 1)»
5. **d, el atajo.** Cerrar el proyecto de la unidad la destraba, con el mismo aviso
   («Destraba a la unidad …»).
6. **Contenedores.** Con contenedor cargado (en «Embarcado»), China → «Contenedores» →
   «Marcar llegó»: ofrece solo las fases a las que el flujo deja ir, y las unidades que
   no cumplen se quedan donde están con su motivo.

Lo que China **no** tiene, a propósito: declaración ni pago de tributos (su
nacionalización es fase y documento), «Llegada para el cliente» ni portal.

---

## f. Cada rol ve y hace lo que le toca

### Configurar: crear el rol de encargado de logística

Como dueño (el admin no puede abrir Roles):

1. Configuración → «Roles y permisos» → «Nuevo rol».
2. «Nombre visible *»: «Encargado de logística». La «Clave» se completa sola.
3. En «Permisos del rol nuevo», grupo «Logística», prendé:
   - «Entrar a la sección Logística»
   - «Ver la logística de todos los vehículos»
   - «Editar el transporte del vehículo»
   - «Gestionar declaraciones de aduana»
   - «Registrar gastos del vehículo»
   - «Gestionar documentos del vehículo»

   **Dejá apagado «Mover vehículos USA en cualquier fase»**: se prueba más abajo, en los pasos 1 y 2.

4. «Crear rol». A la derecha, el bloque «Flujos» del rol dice, entre otras cosas,
   «Entra: Bandeja del día, La cadena, ¿Dónde está?, Embarques, Declaraciones, Archivos
   y Medición», «Todos los vehículos (y Medición)» y «Este rol entra.»
5. Configuración → «Equipo» → clic en el primer asesor → «Roles adicionales» → «+ Rol
   adicional…» → «Encargado de logística».
6. Para que pueda mover hasta una fase sin la clave de «cualquier fase»: en
   `/configuracion/flujos`, pestaña «USA», clic en «Arribado a puerto Chile» → «Quién
   puede mover un vehículo hasta acá». En la base de prueba **todas las transiciones
   tienen lista propia** (dicen «Lista propia»), así que la «Regla de la fase» no manda
   en ninguna —la pantalla lo dice bajo la regla: «Hoy no manda en ninguna entrada»—:
   hay que darlo en la transición. En «Transiciones de entrada», «Desde
   Embarcado (naviera)» → «Editar» → «Roles adicionales»: marcá «Encargado de
   logística» → «Guardar regla de la transición».

### Entrar con él

Cerrá sesión y entrá con `asesor1@importadora.bo` / `password123`.

### Qué deberías ver

- En el menú aparece «Logística», y adentro «Bandeja del día», «La cadena», «¿Dónde
  está?», «Embarques», «Declaraciones», «Archivos» y «Medición».
- **No** aparecen «Configuración», «Repuestos» ni «China».
- En «La cadena» ve todos los vehículos (por «Ver la logística de todos los
  vehículos»).
- En un embarque tiene «Editar transporte» y «Marcar llegó»; en «Declaraciones»,
  «Nueva declaración».

### Intentar saltárselo

1. **Mover sin permiso.** En «La cadena» y en la «Bandeja del día» no tiene botones
   de avanzar: ve el nombre de la fase siguiente como texto. Desde la ficha de un
   vehículo en «Embarcado (naviera)», «Cambiar estado» → «Arribado a puerto Chile»
   **pasa** (su rol está en esa transición). En cambio, en la ficha de un vehículo en
   «Grúa a patio USA», «Cambiar estado» **no ofrece** «En patio/warehouse USA», y
   «Para continuar» dice «Tu rol no tiene esta transición habilitada. «Cambiar
   estado», arriba, sigue disponible.» Si alguien lo intentara por fuera de la
   pantalla, la base contesta «Tu rol no tiene permiso para esta transición».
2. **Darle la clave de cualquier fase.** Como dueño, prendé «Mover vehículos USA en
   cualquier fase» en el rol y «Guardar cambios». El bloque «Flujos» pasa a «Siempre
   (por la clave)». Con asesor1, ahora aparecen los botones de avanzar en La cadena y
   la Bandeja, y «Cambiar estado» ofrece todas las salidas, también la del paso 1.
   **Los requisitos frenan igual**: lo que falta sigue bloqueando la fase.
3. **Abrir lo que no le toca, por dirección.** Con asesor1:
   - `/configuracion/flujos`, `/china` y `/repuestos` muestran «Página no encontrada».
   - `/configuracion/roles` lo devuelve al inicio.
4. **Ver solo lo propio.** Como dueño, apagá «Ver la logística de todos los vehículos»
   en el rol. Con asesor1: «Medición» desaparece del menú (y por dirección da «Página no
   encontrada»), y La cadena muestra solo los suyos: los de sus clientes o los que
   registró (en la base de prueba, tres en fases de logística). En Roles, el bloque dice
   «Sólo sus vehículos». En un embarque con vehículos ajenos, «Editar transporte» queda
   deshabilitado con «No se puede editar el transporte de este embarque entero: hay …
   en curso fuera de tu alcance de logística …».
5. **Un asesor sin el rol** (`asesor2@importadora.bo`) no ve «Logística» en el menú, y
   `/logistica/cadena` da «Página no encontrada».

### Lo que queda abierto

Con «Mover vehículos USA en cualquier fase», la base no comprueba que el vehículo esté
dentro del alcance de quien lo mueve. Las pantallas solo ofrecen los vehículos del
alcance, así que **desde la app no se puede**; sí con una llamada directa, fuera de la
app. Está anotado como pendiente del paso de seguridad (H20 en la auditoría).

---

## Al terminar

`supabase db reset` deja todo como al principio (y borra lo que hiciste). Si querés
conservar lo armado para seguir mañana, no lo corras.

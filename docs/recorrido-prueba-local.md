# Recorrido de prueba en local

Para probar a mano, con datos de prueba, que los flujos hacen lo que se configura y que nadie se
los salta. Seis escenarios, cada uno con **cómo configurarlo**, **qué deberías ver** y **cómo
intentar saltártelo**:

- [a. Una fase exige naviera y puertos](#a-una-fase-exige-naviera-y-puertos) (USA)
- [b. Nadie entra a un embarque que no es de su fase](#b-nadie-entra-a-un-embarque-o-contenedor-que-no-es-de-su-fase) (USA)
- [c. La nacionalización atada a su fase](#c-la-nacionalización-atada-a-su-fase) (USA)
- [d. Un flujo no avanza mientras el otro no termina](#d-un-flujo-no-avanza-mientras-el-otro-no-termina) (USA y Repuestos)
- [e. Lo mismo en China](#e-lo-mismo-en-china) (China y Repuestos)
- [f. Cada rol ve y hace lo que le toca](#f-cada-rol-ve-y-hace-lo-que-le-toca) (roles)

Los textos entre «» son los de la pantalla. Cómo se usa cada una está en la
[guía del equipo](guia-equipo.md).

---

## 0. Antes de empezar

### Levantar todo

La base de la principal no se resetea: la prueba va en un **carril**, un worktree con su propio
Supabase. Desde el repo:

```bash
git worktree add --detach ../recorrido main
cd ../recorrido
bash scripts/worktree/preparar.sh   # stack, base y .env propios
pnpm db:reset:demo                  # la base de prueba (supabase/seed-demo/)
pnpm dev
```

`preparar.sh` imprime el puerto de la app de ese carril; abrila y entrá con «Ingresar».

**`pnpm db:reset:demo` borra lo que hayas hecho** y vuelve a la base de prueba. (`pnpm db:reset`
carga otra cosa: la configuración de producción, sin vehículos.) Al terminar del todo,
`bash scripts/worktree/quitar.sh` quita el carril.

### Usuarios

Todos con la contraseña **`password123`**:

- `owner@importadora.bo`: dueño. **Usalo para todo salvo el escenario f.**
- `admin@importadora.bo`, `admin2@…`: administradores.
- `asesor1@importadora.bo` a `asesor5@…`: asesores.
- `bloqueado@importadora.bo`: bloqueado, no entra.

### Qué deja armado la base de prueba

- **El flujo USA completo**: 24 fases (18 en el camino, 3 jubiladas y 3 salidas), transiciones y
  requisitos de documento. «En patio/warehouse USA» pide «Título de propiedad» y «Embarcado
  (naviera)» pide «Bill of Lading», los dos bloqueantes. **Ningún requisito de dato.**
- **21 vehículos fuera de regla**, en cinco fases; «Revisar» los muestra así:
  - ««En patio/warehouse USA»: 15 vehículos fuera de regla»
  - ««Embarcado (naviera)»: 2 vehículos fuera de regla»
  - ««En chapería (Chile)»: 1 vehículo fuera de regla»
  - ««Chapería finalizada / control de calidad»: 1 vehículo fuera de regla»
  - ««En nacionalización (aduana Bolivia)»: 2 vehículos fuera de regla»
- **5 embarques** (MSCU-2026-0431, MSCU-2026-0468, HLCU-2026-1120, MSCU-2026-0512 y
  HLCU-2026-1188), con naviera, puertos y fechas. Ningún vehículo tiene contenedor.
- **6 declaraciones**, todas pagadas. Cinco con número y canal de aforo; una sin ninguno, que
  ampara a la Honda CR-V (lote 56008083, «RUAT en trámite») y a la Hyundai Tucson (56008905).
- La categoría «Tributos aduaneros» marcada con «Se usa como».
- Los interruptores de contenedor y de declaración **encendidos en todas las fases**, y la
  «Llegada para el cliente» en «Ninguna» («Revisar» lo marca en rojo).
- **9 cotizaciones China finales activas**, sin unidades; la de Jorge Suárez (BYD Atto 3) sirve
  para el escenario e.
- **Tres roles**: Dueño, Administrador y Asesor.
- **Sin fases de Repuestos ni de China**, y sin unidades ni proyectos.

### 0.1 Armar el flujo de Repuestos (para d y e)

Como dueño, `/configuracion/flujos`, pestaña «Repuestos»:

1. «Nueva fase» cuatro veces («Nombre \*», y «Crear estado»): «Pedido» con «Estado inicial», «En
   tránsito marítimo», «En taller» e «Instalado» con «Estado final».
2. Unilas en ese orden: clic en la fase → «De dónde llega y hacia dónde va» → «Añadir salida» →
   «Fase destino» → «OK».
3. No toques «Quién puede mover un repuesto hasta acá».

Deberías ver en «Revisar», en verde, «Ninguna fase quedó sin salida».

### 0.2 Armar el flujo de China (para e)

Pestaña «China», igual:

1. «Producción» (inicial), «Embarcado», «Nacionalización» y «Entregado» (final), unidas en ese
   orden.
2. En el menú China → «Tipos de documento», creá el tipo «DUI» (China tiene su catálogo propio).

---

## a. Una fase exige naviera y puertos

### Configurar

1. Pestaña «USA», clic en «Embarcado (naviera)». El inspector dice «4 vehículos están acá ahora.
   Lo que cambies los afecta.»
2. «Qué pide para entrar» → «Agregar» → «Dato» → «Naviera» → «Agregar». Repetí con «Puerto de
   origen» y «Puerto de destino».
3. Cada uno entra como «solo avisa»: «Hacer que bloquee» → «Sí, que bloquee».

### Qué deberías ver

- En el diálogo: «Los 4 vehículos que están acá ya lo cumplen: ninguno quedaría fuera de regla.»
- En Logística → «La cadena», los 24 vehículos de «En patio/warehouse USA» muestran un candado
  con «Falta … para entrar a Embarcado (naviera)».

### Intentar saltárselo

1. **Moverlo sin datos.** Ficha de la Toyota RAV4 (lote 56000137): en «Cambiar estado»,
   «Embarcado (naviera)» tiene candado. En «Para continuar», «Destrabar y avanzar» abre el «Paso
   guiado», con «Confirmar y mover a Embarcado (naviera)» deshabilitado, también al dueño. Si el
   pedido llega igual al servidor (ficha abierta desde antes), contesta:
   > «Faltan documentos obligatorios para "Embarcado (naviera)": Bill of Lading. Faltan datos
   > obligatorios: Naviera, Puerto de destino, Puerto de origen»
2. **Cargar los datos en otro lado.** Meté la RAV4 en el embarque MSCU-2026-0431 («Buscar
   vehículo para agregar al embarque…»). Eso le carga la referencia, no la naviera ni los puertos:
   sigue frenada. Cargalos en «Transporte» y queda solo «Bill of Lading».
3. **Vaciar el dato estando adentro.** Ficha del Kia Sportage (lote 56005617) → «Transporte» →
   «Editar»: «Naviera» muestra «Lo pide la fase «Embarcado (naviera)»: no se puede dejar vacío.»
   Elegí «Sin especificar» y «Guardar»:
   > «El vehículo «Kia Sportage» (lote 56005617) está en «Embarcado (naviera)», que pide el dato
   > Naviera: no se puede dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro
   > valor, o mové el vehículo de fase antes.»
4. **Vaciarlo para todo el embarque.** HLCU-2026-1120 → «Editar transporte» → «Naviera»: «Sin
   especificar». Se rechaza entero, nombrando a la Toyota Hilux (lote 56005754).
5. **Agregar un requisito con gente adentro.** Sumá «Dato» → «Contenedor» y hacelo bloquear. El
   diálogo avisa «4 de los 4 vehículos que están acá no lo cumplen hoy: quedarían fuera de
   regla.» Confirmá. Nadie sale de la fase, pero el inspector los lista en «Fuera de regla» con
   «Falta: …», «Revisar» pasa a «4 vehículos fuera de regla» y cada ficha muestra «Fuera de regla
   en «Embarcado (naviera)»». Quitá después ese requisito (la ✕ de la tarjeta).

---

## b. Nadie entra a un embarque o contenedor que no es de su fase

### Configurar

Pestaña «USA», clic en «En patio/warehouse USA» → «Contenedor»: desmarcá «Se puede asignar
contenedor y la referencia de embarque (booking / BL)».

### Qué deberías ver

El inspector avisa «Hay 24 vehículos acá ahora: lo que ya tienen se conserva, pero mientras sigan
en esta fase no se les puede poner, cambiar ni vaciar el contenedor.»

### Intentar saltárselo

1. **Meterlo en un embarque.** MSCU-2026-0431 → «Buscar vehículo para agregar al embarque…» →
   «56000137»: la RAV4 **no aparece**. Tampoco en «Nuevo embarque» → «Primer vehículo \*».
2. **Cargarlo en la ficha.** RAV4 → «Transporte» → «Completar transporte»: «Contenedor» y
   «Referencia (booking / BL)» están en solo lectura, con «En «En patio/warehouse USA» no se asigna
   contenedor ni referencia (booking / BL): no se puede poner, cambiar ni vaciar mientras siga en
   esa fase. Lo que ya tiene se conserva.» Naviera y puertos sí se cargan.
3. **Si igual llega a la base**:
   > «El vehículo «Toyota RAV4» (lote 56000137) está en «En patio/warehouse USA», una fase donde
   > no se asigna contenedor: no se puede poner la referencia (booking / BL). Lo que ya tiene se
   > conserva. No se guardó el cambio. Pasalo a una fase donde se pueda, o encendé «Se puede
   > asignar contenedor» en esa fase (Configuración → Flujos).»
4. **Opcional.** Pedí «Contenedor» en «Embarcado (naviera)» y apagá el interruptor en **todas**
   las fases anteriores: «Revisar» avisa en rojo que ninguna fase del camino deja asignarlo.

Al terminar, volvé a marcar el interruptor.

---

## c. La nacionalización atada a su fase

### Configurar

1. «En nacionalización (aduana Bolivia)» ya pide «DUI» y «MIC/DTA». Agregá «Dato» → «Tiene DUI»
   y hacelo bloquear.
2. En «RUAT en trámite», «Dato» → «Tributos pagados», bloqueante.
3. En «En tránsito terrestre a Bolivia», «Declaración de aduana»: desmarcá «Se puede meter o sacar
   de una declaración».

### Qué deberías ver

- Al hacer bloquear «Tiene DUI»: «Los 2 vehículos que están acá ya lo cumplen: ninguno quedaría
  fuera de regla.» Igual con «Tributos pagados».
- En «Declaraciones», la DUI «Sin número todavía», con «Cargar número» en «Siguiente».

### Intentar saltárselo

1. **Entrar sin declaración.** Ficha del Mazda CX-5 (lote 56007261): «Para continuar» lista «Tiene
   DUI» y no deja confirmar. El servidor contestaría:
   > «Faltan documentos obligatorios para "En nacionalización (aduana Bolivia)": DUI, MIC/DTA.
   > Faltan datos obligatorios: Tiene DUI»
2. **Declararlo desde una fase apagada.** En la DUI sin número, «Buscar vehículo para asignar…» →
   «56007261»: el Mazda **no aparece**. Si llegara a la base:
   > «El vehículo «Mazda CX-5» (lote 56007261) está en «En tránsito terrestre a Bolivia», una fase
   > donde no se arma la declaración de aduana: no se puede meterlo en una declaración. …»
3. **Quitarle «pagado» a otro.** Encendé el interruptor y sumá el Mazda a esa DUI. La declaración
   dejaría de estar pagada y la Honda CR-V, en «RUAT en trámite», perdería «Tributos pagados»:
   > «El vehículo «Honda CR-V» (lote 56008083) está en «RUAT en trámite», que pide «Tributos
   > pagados»: este cambio se lo quitaría, y no se puede mientras siga en esa fase. No se guardó el
   > cambio. Mové el vehículo de fase antes, o hacé que la fase deje de exigirlo (Configuración →
   > Flujos).»
4. **Sacarlo de la DUI estando en la fase.** No se guarda ni sacar al Kia Sportage (lote 56007535)
   de su DUI ni vaciar el número de la 2026-C-105012: la fase pide «Tiene DUI». Además, con canal
   de aforo la pantalla no ofrece quitar vehículos.
5. **El camino correcto.** Creá una «Nueva declaración» con número y sin canal, y meté al Mazda. En
   su ficha subí y aprobá «DUI» y «MIC/DTA»: ahora entra. Para pasar a «RUAT en trámite» hace falta
   «Registrar pago».

---

## d. Un flujo no avanza mientras el otro no termina

Necesita el paso 0.1.

### Configurar

1. USA, «Chapería finalizada / control de calidad» → «Agregar» → «Espera» → «Instalado
   (Repuestos)», bloqueante.
2. Repuestos, «En taller» → «Agregar» → «Espera» → «En chapería (Chile) (USA)», bloqueante. Las dos
   se ven en «Ajustes del flujo» → «Conexiones».
3. Ficha del Nissan Sentra (lote 56006576) → «Crear proyecto de repuestos». Cargá dos repuestos en
   «Agregar un repuesto: escribí y Enter» («Paragolpes» y «Faro»). Entran en «Pedido».
4. Creá otro proyecto para el Kia Sportage (lote 56005617), con un repuesto.

### Qué deberías ver

En la ficha del Nissan, «Esperas a Repuestos»: «Frena: Repuestos en «Instalado» (llegaron 0 de 2)».

### Intentar saltárselo

1. **El vehículo antes que sus repuestos.** «Para continuar» no deja pasar. El servidor contestaría:

   > «Faltan documentos obligatorios para "Chapería finalizada / control de calidad": Evidencia
   > fotográfica post-reparación. Faltan esperas obligatorias: Repuestos en «Instalado» (llegaron 0
   > de 2)»

   Subí y aprobá la evidencia para ver la espera sola.

2. **El repuesto antes que su vehículo.** Llevá el repuesto del Kia a «En tránsito marítimo» y
   probá pasarlo a «En taller»:

   > «Faltan esperas obligatorias para "En taller": Vehículo en «En chapería (Chile)»»

   Los del Nissan, que ya está en chapería, pasan.

3. **El atajo: cerrar el proyecto.** En el del Nissan, «Cerrar proyecto». Avisa antes:

   > «Destraba al vehículo Nissan Sentra · 56006576, que espera «Instalado» para pasar a
   > «Chapería finalizada / control de calidad»: llegaron 0 de 2.»

   Con «Sí, cerrar», la ficha dice «No aplica: el proyecto de repuestos se cerró …» y queda en la
   bitácora como «Espera de repuestos levantada». **Es así a propósito**: se permite, pero dicho y
   registrado.

4. **Un repuesto que aparece tarde.** Reabrí el proyecto, llevá los dos a «Instalado», avanzá el
   vehículo y cargá uno nuevo: **no retrocede**, y el panel avisa «Hoy faltan … : se agregó o
   volvió un repuesto que todavía no llegó. No lo frena: …».
5. **Opcional.** Si dos flujos se esperan en círculo, «Revisar» avisa «Esperas cruzadas: …».

---

## e. Lo mismo en China

Necesita los pasos 0.1 y 0.2.

### Configurar

1. **Crear la unidad.** Cotizaciones → buscá «Jorge» → «Cotización China · BYD Atto 3». El panel
   dice «Unidades China: 0 de 1»: «Crear unidades China». Aparece en China → «Unidades».
2. **a**: en «Embarcado», «Dato» → «Naviera», «Puerto de origen» y «Puerto de destino»,
   bloqueantes.
3. **b**: en «Producción» → «Contenedor», desmarcá el interruptor.
4. **c**: en «Nacionalización», «Documento» → «DUI», bloqueante.
5. **d**: en «Nacionalización», «Espera» → «Instalado (Repuestos)», bloqueante. En la ficha de la
   unidad, «Crear proyecto de repuestos» con un repuesto.

### Intentar saltárselo

1. **Sin transporte.** «Avanzar a» «Embarcado»: «Mover» queda deshabilitado. Desde la hoja («Mover
   a la fase…»):
   > «Faltan datos obligatorios para "Embarcado": Naviera, Puerto de destino, Puerto de origen»
2. **Contenedor en Producción.** En «Completar transporte», «Contenedor» y «Referencia (booking /
   BL)» están en solo lectura. Si llegara a la base:
   > «La unidad «BYD BYD Atto 3 2025» está en «Producción», una fase donde no se asigna contenedor:
   > no se puede poner el contenedor. …»
3. **Vaciar después.** Cargá naviera y puertos, movela a «Embarcado» y dejá la naviera en «Sin
   especificar»:
   > «La unidad «BYD BYD Atto 3 2025» está en «Embarcado», que pide el dato Naviera: no se puede
   > dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro valor, o mové la
   > unidad de fase antes.»
4. **Documento y espera juntos.** Desde la hoja de «Unidades», movela a «Nacionalización»:
   > «Faltan documentos obligatorios para "Nacionalización": DUI. Faltan esperas obligatorias:
   > Repuestos en «Instalado» (llegaron 0 de 1)»
5. **El atajo.** Cerrar el proyecto la destraba, con aviso («Destraba a la unidad …»).
6. **Contenedores.** Con contenedor cargado, China → «Contenedores» → «Marcar llegó»: ofrece solo
   las fases a las que el flujo deja ir; las que no cumplen se quedan, con su motivo.

China no tiene declaración, pago de tributos, «Llegada para el cliente» ni portal.

---

## f. Cada rol ve y hace lo que le toca

### Configurar el rol de encargado de logística

Como dueño (el admin no abre Roles):

1. Configuración → «Roles y permisos» → «Nuevo rol», «Nombre visible \*»: «Encargado de
   logística».
2. En «Permisos del rol nuevo», grupo «Logística», prendé «Entrar a la sección Logística», «Ver la
   logística de todos los vehículos», «Editar el transporte del vehículo», «Gestionar
   declaraciones de aduana», «Registrar gastos del vehículo» y «Gestionar documentos del
   vehículo». **Dejá apagado «Mover vehículos USA en cualquier fase».**
3. «Crear rol». El bloque «Flujos» dice «Todos los vehículos (y Medición)» y «Este rol entra.»
4. Configuración → «Equipo» → el primer asesor → «Roles adicionales» → «+ Rol adicional…».
5. Para que pueda mover hasta una fase: USA, «Arribado a puerto Chile» → «Quién puede mover un
   vehículo hasta acá». En la base de prueba **todas las transiciones tienen «Lista propia»**, así
   que la «Regla de la fase» no manda en ninguna (la pantalla dice «Hoy no manda en ninguna
   entrada»). En «Transiciones de entrada», «Desde Embarcado (naviera)» → «Editar» → «Roles
   adicionales»: marcá el rol → «Guardar regla de la transición».

Cerrá sesión y entrá con `asesor1@importadora.bo`.

### Qué deberías ver

- El menú «Logística» con «Bandeja del día», «La cadena», «¿Dónde está?», «Embarques»,
  «Declaraciones», «Archivos» y «Medición».
- **No** aparecen «Configuración», «Repuestos» ni «China».
- Ve todos los vehículos, con «Editar transporte» y «Marcar llegó» en un embarque y «Nueva
  declaración» en «Declaraciones».

### Intentar saltárselo

1. **Mover sin permiso.** En «La cadena» y la «Bandeja del día» no hay botones de avanzar. Un
   vehículo en «Embarcado (naviera)» **sí** pasa a «Arribado a puerto Chile» desde «Cambiar
   estado». Uno en «Grúa a patio USA» **no** ofrece «En patio/warehouse USA», y «Para continuar»
   dice «Tu rol no tiene esta transición habilitada. «Cambiar estado», arriba, sigue disponible.»
   Por fuera de la pantalla, la base contesta «Tu rol no tiene permiso para esta transición».
2. **Darle la clave de cualquier fase.** Como dueño, prendela y «Guardar cambios»: el bloque dice
   «Siempre (por la clave)». Con asesor1 aparecen los botones de avanzar y todas las salidas. **Los
   requisitos frenan igual.**
3. **Abrir por dirección.** `/configuracion/flujos`, `/china` y `/repuestos` muestran «Página no
   encontrada»; `/configuracion/roles` lo devuelve al inicio.
4. **Ver solo lo propio.** Apagá «Ver la logística de todos los vehículos». Desaparece «Medición»
   y La cadena muestra solo los suyos (tres en fases de logística). En un embarque con vehículos
   ajenos, «Editar transporte» queda deshabilitado con «No se puede editar el transporte de este
   embarque entero: hay … en curso fuera de tu alcance de logística …».
5. **Sin el rol**, `asesor2@importadora.bo` no ve «Logística».

### Lo que queda abierto

Con «Mover vehículos USA en cualquier fase», la base no comprueba que el vehículo esté en el
alcance de quien lo mueve. **Desde la app no se puede** (las pantallas solo ofrecen los del
alcance); sí con una llamada directa. Está sin arreglar.

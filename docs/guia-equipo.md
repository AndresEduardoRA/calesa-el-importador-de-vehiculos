# Guía de uso para el equipo

Cómo se usa el sistema en el día a día, para tres perfiles:

1. [Dueño y admin](#1-dueño-y-admin): configurar los flujos, armar roles e invitar gente.
2. [Encargado de logística](#2-encargado-de-logística): La cadena, Embarques, Declaraciones, Archivos y la ficha.
3. [Repuestos o China](#3-repuestos-o-china): proyectos, unidades, contenedores y esperas.

Los textos entre «» son los de la pantalla; «…» reemplaza un nombre o un número.
Para practicar sin tocar datos reales está el [recorrido de prueba en local](recorrido-prueba-local.md).

Tres ideas que valen para todo:

- **Un flujo es un camino de fases.** Hay tres: vehículo USA, unidad China y repuesto.
- **Una fase puede pedir cosas para entrar**: un dato, un documento aprobado o una espera a otro
  flujo. Si **bloquea**, no se entra sin eso; si **solo avisa**, se entra y queda como pendiente.
- **Lo que una fase pide de forma bloqueante no se puede vaciar mientras se está en ella.** El
  sistema no guarda el cambio y dice por qué.

---

## 1. Dueño y admin

### 1.1 Quién puede configurar qué

- **Flujos**: `/configuracion/flujos`. El dueño llega desde Configuración, tarjeta «Flujos de
  estado»; el admin, por la dirección o por «Flujo de fases» en los menús de Repuestos y China.
  Cada pestaña se edita con su permiso («Configurar el flujo de vehículos», «Configurar el flujo
  China», «Configurar el flujo de repuestos»). Quien solo mira ve «Solo lectura».
- **Roles**: `/configuracion/roles` lo abre **solo el dueño**.
- **Personas**: en Configuración → «Equipo», dueño y admin asignan roles e invitan.

### 1.2 Equipo: invitar y dar de baja

No hay registro abierto: se entra **solo por invitación**. En «Equipo», «Invitar persona» pide el
correo y el rol base. En «Invitaciones pendientes» se puede «Reenviar» o «Revocar»; «Enlace
vencido» indica que hay que reenviarla. En la ficha de una persona, «Bloquear» le corta el acceso.
La contraseña se recupera desde el login con «¿Olvidaste tu contraseña?».

### 1.3 La pantalla de flujos

Pestañas «USA», «China» y «Repuestos», con tres vistas: «El camino» (el dibujo), «Lista» (tabla
donde se reordena arrastrando) e «Historial de cambios». Arriba están «Ajustes del flujo» y la
franja «Revisar». **Un clic en una fase abre su inspector**, que dice cuántos hay adentro.

#### Crear fases

1. «Nueva fase». En el formulario («Nuevo estado»): «Nombre \*», «Estado inicial» en la primera,
   «Estado final» en la última, y «Crear estado».
2. Para unirlas: abrí la fase, «De dónde llega y hacia dónde va» → «Añadir salida» → «Fase
   destino» → «OK». Sin salidas nadie puede pasar de esa fase.
3. Para sacar una fase sin perder su historia, desmarcá «Fase activa» (la **jubila**). Una fase con
   historial no se borra: el sistema ofrece «Jubilar en su lugar».

Sin una fase inicial activa no se puede cargar un repuesto ni crear una unidad China.

#### Qué pide cada fase

En el inspector, «Qué pide para entrar» → «Agregar»:

- **«Dato»**, algo que se carga en la ficha. En USA: «Naviera», puertos, «Contenedor», «Booking /
  BL», fechas, «Llegada a Chile», «Llegada al chapista», «VIN», «Cliente vinculado», «Tiene DUI»,
  «Tributos pagados», «Presupuesto de chapería», «Chapista» y «Chapería pagada (umbral)», que pide
  un porcentaje. En China: transporte y «VIN». En Repuestos, además, «Llegó el vehículo» y «El
  cliente pagó».
- **«Documento»**: un tipo del catálogo, subido y aprobado, con mínimo y máximo de archivos y
  «Restringir formatos». Los catálogos: «Catálogo de documentos» (USA, en la barra de la pantalla),
  China → «Tipos de documento» y Repuestos → «Catálogos».
- **«Espera»** («Espera a otro flujo»): un vehículo o unidad espera a que **todos sus repuestos en
  curso** lleguen a una fase; un repuesto espera a su vehículo o su unidad.

**Todo requisito entra como «solo avisa».** Para que frene: «Hacer que bloquee» → «Sí, que
bloquee». El diálogo dice antes cuántos de los que están adentro quedarían fuera de regla. Nadie
sale de su fase por eso.

**Documentos que vencen** (solo USA): en el «Catálogo de documentos» se marca el tipo como que
vence, con vigencia sugerida, días de aviso y qué hacer (renovar o pedir la renovación). En esos
tipos «Vence el» es obligatorio, y **un documento vencido no cuenta**.

#### Los interruptores

Los dos nacen encendidos en todas las fases.

- **«Contenedor»** (los tres flujos). Apagado, en esa fase el contenedor y, en USA y China, la
  referencia de embarque **no se ponen, no se cambian ni se vacían**. Como meter un vehículo en un
  embarque es cargarle la referencia, tampoco entra ni sale de un embarque. Sirve para las fases
  antes de embarcar y después de llegar.
- **«Declaración de aduana»** (solo USA): «Se puede meter o sacar de una declaración». Apagado,
  un vehículo en esa fase no entra ni sale de una declaración; sus datos se siguen editando.

Para atar la nacionalización a la declaración: pedí «Tiene DUI» en esa fase y «Tributos pagados»
en la siguiente. Para eso, en «Categorías de gasto» una categoría tiene que tener «Se usa como» =
«Tributos aduaneros».

#### Quién puede mover hasta cada fase

- **USA**, «Quién puede mover un vehículo hasta acá». Dueño y admin siempre pueden. Para los demás:
  «Regla de la fase» → «Editar» → «Los asesores pueden…» y «Roles adicionales» → «Guardar regla de
  la fase». Cada transición de «Transiciones de entrada» puede tener la suya, que manda sobre la de
  la fase: si dice «Lista propia», el rol se da ahí («Editar» → «Roles adicionales» → «Guardar
  regla de la transición»). La pantalla avisa a cuántas no les aplica la regla de la fase.
- **China y Repuestos**, «Roles que pueden mover». Sin roles elegidos mueve cualquiera con el
  permiso. **No hay excepción para dueño ni admin**: si elegís roles, también necesitan uno.

#### Ajustes del flujo

- **«Reglas».** «Llegada para el cliente» (USA) es la fase que el portal toma como llegada; sin
  elegirla el portal no la muestra y «Revisar» lo marca. «Alerta por demora» avisa de los que pasan
  demasiados días en una fase; el umbral se pone por fase en «días en la fase» (vacío = el general,
  0 = apagada). En China nace apagada; Repuestos no la tiene. El resto de las reglas de USA deciden
  qué fases salen en logística, en el sitio y en el portal.
- **«Transporte»** → «Editar la oferta»: qué puertos y navieras ofrecen los selectores. Lista vacía
  = sin restricción. USA y Repuestos pueden compartirla («Usar la oferta de …»). Las navieras salen
  de Contactos.
- **«Conexiones»**: las esperas en los dos sentidos y, en USA y China, la «Fase de llegada del
  vehículo» (o «de la unidad»), de donde Repuestos toma la llegada.

#### «Revisar» y «Fuera de regla»

«Revisar» es una franja de avisos calculada sola: rojo alerta, azul informa, verde está bien. Avisa,
entre otros, fases sin salida, «Esperas cruzadas: …», datos que ninguna fase anterior deja cargar,
la llegada para el cliente sin elegir y fases con gente fuera de regla.

**Fuera de regla** es estar en una fase sin cumplir lo que pide de forma bloqueante (porque el
requisito se agregó después o el documento venció). No se saca ni se frena a nadie: el inspector
los lista con «Falta: …» y la ficha muestra «Fuera de regla en «…»».

### 1.4 Armar los roles

Toda persona tiene un **rol base** (Dueño, Administrador o Asesor) y puede tener **roles
adicionales**, que suman permisos y no quitan.

1. Configuración → «Roles y permisos» → «Nuevo rol».
2. «Nombre visible \*». La «Clave» se completa sola y no cambia después.
3. Prendé permisos en «Permisos del rol nuevo» y «Crear rol». Después se editan con «Guardar
   cambios».
4. Asignarlo: «Equipo» → la persona → «Roles adicionales» → «+ Rol adicional…».

No se puede dar un permiso que uno no tiene, ni tocar un rol que los tenga.

**Encargado de logística**:

- «Entrar a la sección Logística»: imprescindible; abre la sección en lectura.
- «Ver la logística de todos los vehículos»: sin él ve solo los de sus clientes o los que
  registró, y no tiene «Medición».
- «Editar el transporte del vehículo»: transporte y embarques.
- «Mover vehículos USA en cualquier fase»: mueve sin depender de la lista de roles de cada fase;
  los requisitos frenan igual. Sin él, mueve solo donde su rol está, desde la ficha.
- «Gestionar declaraciones de aduana», «Registrar gastos del vehículo» y «Gestionar documentos del
  vehículo».
- Opcionales: «Ver el margen del vehículo» (sensible) y «Editar catálogos de logística».

El bloque «Flujos» del rol resume qué puede hacer; debería decir «Este rol entra.»

**Repuestos**: «Ver repuestos» (imprescindible), «Crear y editar proyectos y repuestos», «Mover
repuestos de fase», «Gestionar documentos de repuestos». Opcionales: «Ver costos de repuestos»,
«Registrar compras y pagos», «Cotizar repuestos», «Editar catálogos de repuestos».

**China**: «Ver unidades China» (imprescindible), «Crear y editar unidades China», «Mover unidades
China de fase», «Gestionar documentos de unidades China». Opcional: «Editar tipos de documento
China».

### 1.5 Qué revisar cada día

- La campanita: demoras, plazos de tributos y documentos por vencer.
- Las líneas rojas de «Revisar».
- Logística: «Bandeja del día», la columna «Plazo de tributos» de «Declaraciones», «Por revisar» y
  «Rechazados» en «Archivos», y «Medición».

### 1.6 Mensajes al configurar

- «No se puede borrar «…»: …»: la fase tiene historial, gente o una espera que la nombra. Jubilala.
- «Es el último rol con «…»: …»: dale ese permiso a otro rol antes. Conviene que dos personas
  tengan «Crear y editar roles» y «Asignar roles a personas».
- «El rol está asignado a … persona(s): …»: quitáselo en «Equipo» antes de borrarlo.
- «Nadie puede mover … hasta «…»: …»: los roles elegidos no los tiene nadie con permiso de mover.
- «La fase «…» cambió en otra pestaña o por otra persona…»: recargá y repetí.

---

## 2. Encargado de logística

El menú «Logística» tiene «Bandeja del día», «La cadena», «¿Dónde está?», «Embarques»,
«Declaraciones», «Archivos» y, con el permiso, «Medición». El botón «Cómo funciona la logística»
explica el recorrido.

### 2.1 La cadena y la bandeja

«La cadena» agrupa por fase los vehículos en importación: «Vehículo», «En la fase» (días),
«Documentos», «Pertenece a» y «Siguiente».

- El botón de «Siguiente» mueve **con un clic, sin confirmación**. Si falta algo hay un candado con
  «Falta … para entrar a …». El botón lo tienen dueño, admin y quien tiene «Mover vehículos USA en
  cualquier fase»; los demás mueven desde la ficha.
- Se filtra por fase, antigüedad, embarque, nacionalización y documentos por revisar.

«Bandeja del día» ordena por lo que hay que hacer: «Bloqueado por un documento» y «Listo para
avanzar». «¿Dónde está?» busca por lote, VIN o nombre y arma la respuesta para el cliente.

### 2.2 Embarques

Un embarque son **los vehículos que comparten la referencia (booking / BL)**; naviera, puertos y
fechas son los del transporte de cada vehículo.

- **Crear**: «Nuevo embarque» → «Referencia (booking / BL) \*» → «Primer vehículo \*» → «Crear
  embarque».
- **Sumar**: «Buscar vehículo para agregar al embarque…». Solo ofrece fases donde se puede asignar
  contenedor. Si estaba en otro, pregunta «Pasar de embarque». «Quitar» vacía su referencia.
- **«Editar transporte»** aplica a todos los vehículos en curso, solo lo que toques («Varía» donde
  difieren). **Es todo o nada.** El contenedor es de cada vehículo.
- **«Marcar llegó»** (o con los tildados): elegí «Fase destino \*» → «Ver vista previa», que no
  mueve nada y dice por qué no pueden los bloqueados. «Avanzar con …» mueve solo a los que pueden.
  Sin nota se guarda «Llegó en el embarque …».

> **La nota es opcional, el movimiento no.** En «Marcar llegó», «Avanzar en lote» y «Cambiar estado»
> se abre antes la ventana de la nota, con «Confirmar» y «Mover sin nota».
> «Cancelar» (o cerrar la ventana) **no mueve nada**.

También están «Prorratear flete», «Documento común» (sube un archivo una vez y lo registra en
todos; si el tipo vence, pide la fecha) y «Avanzar en lote».

### 2.3 Declaraciones

Cuatro contadores arriba; la columna «Siguiente» propone «Cargar número», «Registrar pago» o
«Cerrar DUI».

- **Crear**: «Nueva declaración» → «Número de DUI» (puede quedar vacío), despachante, «Canal de
  aforo», fecha de aceptación, «Plazo de pago de tributos», recinto → «Guardar declaración».
- **Vehículos**: «Buscar vehículo para asignar…», solo de fases encendidas y sin otra declaración.
  **Con canal de aforo asignado ya no se agregan ni se quitan.** Desde la ficha del vehículo, la
  tarjeta «Declaración de aduana» ofrece «Crear con este vehículo», «Sumar a una existente» y
  «Sacar de la declaración».
- **Pagar**: «Registrar pago», con el monto de cada vehículo y, si querés, el comprobante. Cuenta
  como pagada cuando todos tienen su tributo.
- **Plazo**: la campanita avisa antes, el día y después de vencer.
- **«Cerrar DUI»** pasa los vehículos a la fase siguiente en lote.

### 2.4 Archivos

Es una lista de tareas: «Falta y bloquea», «Por revisar» (**sin aprobar siguen contando como
faltantes**) y «Rechazados». «Subir», «Revisar» y «Pedir de nuevo» llevan a la ficha. Para buscar
un archivo, «Ver carpetas».

### 2.5 La ficha del vehículo

- Arriba, la fase y «Cambiar estado»; las que no se pueden muestran candado y «Falta: …».
- «Antes», «Ahora» y «Sigue», y el aviso de fuera de regla si corresponde.
- «Para continuar»: lo que pide la fase siguiente. «Avanzar a …» o «Destrabar y avanzar» abre el
  «Paso guiado», donde se sube y aprueba lo que falta y «Confirmar y mover a …».
- «Esperas a Repuestos», si las hay.
- Cuatro cajones: «Documentos» (subir, aprobar, rechazar, fechas de vencimiento y «Pedir
  renovación»), «Plata», «Relaciones» y «Bitácora» (el bloc de notas: cambios de fase, notas y
  archivos; «Nota nueva» agrega una).
- «Transporte», con las llegadas reales «Llegada a Chile» y «Llegada al chapista». Un campo que la
  fase pide dice «Lo pide la fase «…»: no se puede dejar vacío.»
- «Chapería»: presupuesto, «Chapista», cuánto va pagado y los pagos marcados como chapería.
- «Pertenece a»: embarque y declaración.

### 2.6 Cuando algo no deja avanzar

- «Falta … para entrar a …» o «Faltan documentos obligatorios… / datos… / esperas…»: cargá y
  aprobá lo que nombra, o esperá a Repuestos, y volvé a mover.
- «Transición no permitida entre esos estados»: el flujo no tiene ese salto. Pasá por la fase
  intermedia o pedí que se agregue la salida.
- «Tu rol no tiene permiso para esta transición»: pedí el permiso o que lo mueva otra persona.
- «…no se puede dejar vacío mientras siga en esa fase…»: cambiá el valor por el correcto en vez de
  borrarlo, o mové antes.
- «…una fase donde no se asigna contenedor…» o «…donde no se arma la declaración de aduana…»:
  movelo primero, o pedí que se encienda el interruptor.
- «No se puede editar el transporte de este embarque entero: …»: hay un vehículo en una fase
  apagada o fuera de tu alcance.
- «…este cambio se lo quitaría…»: la fase actual pide ese dato (DUI o tributos). Movelo antes.
- «La declaración ya tiene canal de aforo asignado: …»: armá otra.
- «Ese vehículo ya está en otra declaración activa.»: buscá la suya en «Pertenece a».
- «Ninguna categoría de gasto se usa como Tributos aduaneros. …»: pedí que se marque.
- «…cambió en otra pestaña o por otra persona…» u «Otro usuario ya lo movió a «…». …»: recargá.
- «Este vehículo no está a tu alcance.» o «Página no encontrada»: tu rol no lo abre.

---

## 3. Repuestos o China

### 3.1 Proyectos y unidades

Cada vehículo USA o unidad China tiene **un solo** proyecto de repuestos: «Nuevo proyecto» (en
«Pedidos») o «Crear proyecto de repuestos» desde su ficha. El vehículo puede ser «Del inventario»,
«Unidad China» o «Vehículo externo».

En la hoja del proyecto:

- **Cargar**: «Agregar un repuesto: escribí y Enter».
- **Editar**: cada celda se guarda al salir. Un clic en la fila abre el panel, con documentos y
  «Línea de tiempo».
- **Mover**: desde la celda de fase, desde el panel («Mover a» → «Mover») o varios desde «Pedidos»
  («Mover a la fase…»), que informa cuáles no se movieron y por qué.
- **Pasar a stock**: pide el motivo. En «Stock» se puede «Reasignar», «Vender suelto» o «Devolver».

Las unidades China **se crean desde la venta**: en Cotizaciones, la cotización China final → panel
«Unidades China» → «Crear unidades China». La cotización tiene que estar activa y con cliente.
Cada unidad se ve en China → «Unidades», con su fase, documentos, transporte e historial.

### 3.2 «Viaja con el vehículo»

En el panel del repuesto, el interruptor hace que use el transporte de su vehículo o unidad:
naviera, puertos, contenedor y fechas se editan en esa ficha. Al apagarlo queda una copia. Si la
fase del repuesto pide naviera o puertos, **el vehículo** tiene que tenerlos.

### 3.3 Contenedores

Repuestos → «Contenedores» y China → «Contenedores» agrupan por número lo que está en curso.

- «Editar transporte» (China) cambia todas las unidades en curso del contenedor, todo o nada.
- «Marcar llegó»: todo viene tildado; destildá lo que no llegó, elegí «Pasan a la fase \*» y
  «Confirmar llegada». Lo que no puede entrar se queda, con su motivo.

### 3.4 Esperas

- **El vehículo o unidad espera a sus repuestos.** El panel «Esperas a Repuestos» dice «Frena:
  Repuestos en «…» (llegaron … de …)» o «Se cumple: …». Lo que está en stock no cuenta.
- **El repuesto espera a su vehículo o unidad.** Se ve en el panel del repuesto como «Espera para
  pasar a «…»», y la tarjeta «Llegada del vehículo» del proyecto dice si llegó.

La espera se mira **al entrar a la fase**. Si después aparece un repuesto nuevo, nadie retrocede:
el panel lo avisa.

### 3.5 Cerrar un proyecto

«Cerrar proyecto» lo archiva. Si alguien esperaba esos repuestos, **cerrarlo lo destraba**, y la
confirmación lo dice antes («Destraba al vehículo …, que espera «…» para pasar a «…»…»). Queda en
la bitácora. Lo mismo al «Pasar a stock» el último que faltaba. Cerralo solo cuando terminó; se
puede «Reabrir proyecto».

### 3.6 Cuando algo no deja avanzar

- «El flujo de repuestos no tiene una fase inicial activa: …» (o el de China): falta armarlo.
- «La cotización no tiene un cliente (lead) vinculado: …»: vinculalo.
- «Ese vehículo ya tiene un proyecto de repuestos. …»: abrí el que existe.
- «Este repuesto viaja con su vehículo: …»: cambialo en la ficha del vehículo o apagá el
  interruptor.
- «Tu rol no tiene permiso para mover repuestos hasta "…"» (o unidades): la fase está restringida.
- «Alguien lo movió antes que vos. …»: recargá la hoja.
- «Desde las fases de estos repuestos el flujo no deja ir a ninguna fase.»: falta la salida.
- «No se puede borrar el repuesto «…»: ya tiene historial (…). …»: movelo a una fase final o pasalo
  a stock.
- «El proyecto «…» está cerrado: …»: «Reabrir proyecto».

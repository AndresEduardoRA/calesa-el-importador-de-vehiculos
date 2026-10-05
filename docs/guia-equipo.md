# Guía de uso para el equipo

Cómo se usa el sistema en el día a día, pantalla por pantalla, para tres perfiles:

1. [Dueño y admin](#1-dueño-y-admin): configurar los tres flujos, armar los roles y lo que conviene revisar cada día.
2. [Encargado de logística](#2-encargado-de-logística): La cadena, Embarques, Declaraciones, Archivos y la ficha del vehículo.
3. [Repuestos o China](#3-repuestos-o-china): proyectos, unidades, contenedores y esperas.

Los textos entre «» son los que aparecen en la pantalla, tal cual. Donde un mensaje
nombra un vehículo, una fase o un número, esta guía pone un ejemplo de la base de
prueba o «…».

Tres ideas que valen para todo el sistema:

- **Un flujo es un camino de fases.** Hay tres: el del vehículo USA, el de la unidad
  China y el del repuesto. Cada vehículo, unidad o repuesto está siempre en una fase.
- **Una fase puede pedir cosas para entrar**: un dato (por ejemplo «Naviera»), un
  documento aprobado (por ejemplo «DUI») o una espera a otro flujo (por ejemplo, que
  los repuestos estén «Instalado»). Si lo que pide **bloquea**, el sistema no deja
  entrar sin eso. Si **solo avisa**, deja entrar y lo muestra como pendiente.
- **Lo que una fase pide de forma bloqueante no se puede vaciar mientras se está en
  ella.** Si alguien intenta borrar la naviera de un vehículo que está en una fase que
  la pide, el sistema no guarda el cambio y dice por qué.

---

## 1. Dueño y admin

### 1.1 Quién puede configurar qué

- **Los flujos** se configuran en `/configuracion/flujos`. El dueño llega desde
  Configuración, tarjeta «Flujos de estado»; el admin entra escribiendo la dirección
  o desde el menú de Repuestos y China («Flujo de fases»). Cada pestaña se edita con
  su permiso: «Configurar el flujo de vehículos» (USA), «Configurar el flujo China» y
  «Configurar el flujo de repuestos». Dueño y admin los tienen. Quien solo puede mirar
  ve la marca «Solo lectura».
- **Los roles** se arman en `/configuracion/roles`, que **solo abre el dueño**: el
  admin no tiene «Ver roles y permisos» ni «Crear y editar roles». El admin sí puede
  **asignar** un rol que ya existe, desde Configuración → «Equipo».

### 1.2 La pantalla de flujos

Arriba están las pestañas «USA», «China» y «Repuestos», y tres vistas: «El camino»
(el dibujo de las fases), «Lista» (una tabla, donde las fases se reordenan
arrastrando) e «Historial de cambios» (quién cambió qué).

Debajo de la barra hay dos bloques fijos: «Ajustes del flujo» y la franja «Revisar».
Más abajo, el camino. **Un clic en una fase abre su inspector** a la derecha. El
inspector empieza diciendo cuántos hay adentro, por ejemplo «24 vehículos están acá
ahora. Lo que cambies los afecta.»

#### Crear las fases (China y Repuestos empiezan vacíos)

1. «Nueva fase». El formulario todavía dice «Nuevo estado»: completá «Nombre *»,
   marcá «Estado inicial» en la primera y «Estado final» en la última, y «Crear
   estado».
2. Para unir las fases: abrí la fase, sección «De dónde llega y hacia dónde va» →
   «Añadir salida» → elegí la «Fase destino» → «OK». Sin salidas, nadie puede pasar
   de esa fase a otra; «Revisar» lo marca en rojo.
3. Para sacar una fase del camino sin perder su historia, desmarcá «Fase activa» (la
   **jubila**). Una fase con historial no se puede borrar: el sistema ofrece «Jubilar
   en su lugar».

Mientras el flujo de Repuestos no tenga una fase inicial activa, no se puede cargar
ningún repuesto; mientras el de China no la tenga, no se puede crear ninguna unidad.

#### Qué pide cada fase: datos, documentos y esperas

En el inspector, sección «Qué pide para entrar» → «Agregar» → elegí el tipo:

- **«Dato»**: algo que se carga en la ficha. En USA: «Naviera», «Puerto de origen»,
  «Puerto de destino», «Contenedor», «Booking / BL», «Fecha de salida», «Llegada
  estimada», «VIN», «Cliente vinculado», «Tiene DUI» y «Tributos pagados». En China:
  los de transporte y «VIN». En Repuestos, además, «Llegó el vehículo» y «El cliente
  pagó».
- **«Documento»**: un tipo del catálogo, que tiene que estar subido y aprobado. Se
  puede pedir un mínimo y un máximo de archivos y «Restringir formatos». El catálogo
  de USA está en «Catálogo de documentos», en la barra de la pantalla; el de China en
  China → «Tipos de documento»; el de Repuestos en Repuestos → «Catálogos».
- **«Espera»** («Espera a otro flujo»): la fase no deja entrar hasta que el otro flujo
  llegue a una fase. Un vehículo USA o una unidad China esperan a que **todos sus
  repuestos en curso** lleguen a una fase de Repuestos. Un repuesto espera a que su
  vehículo o su unidad llegue a una fase. Las opciones dicen el flujo entre
  paréntesis, por ejemplo «Instalado (Repuestos)».

**Todo requisito entra como «solo avisa».** El formulario lo dice: «Entra como solo
avisa. Para que bloquee la entrada a la fase hay que marcarlo después, a propósito».
Para que frene, en la tarjeta del requisito tocá «Hacer que bloquee» y
confirmá con «Sí, que bloquee». Antes de confirmar, el diálogo dice cuántos de los que
ya están adentro quedarían fuera de regla, por ejemplo «Los 4 vehículos que están acá
ya lo cumplen: ninguno quedaría fuera de regla.» A los que ya están adentro no los
saca de la fase.

#### El interruptor de contenedor

Sección «Contenedor» del inspector. En USA y China dice «Se puede asignar contenedor
y la referencia de embarque (booking / BL)»; en Repuestos, «Se puede asignar
contenedor». **Nace encendido en todas las fases.**

Con el interruptor apagado, en esa fase el contenedor (y en USA y China, la referencia
de embarque) **no se pone, no se cambia ni se vacía**; lo que ya tenía se conserva.
Naviera, puertos y fechas se siguen editando. Como meter un vehículo en un embarque es
cargarle la referencia, un vehículo en una fase apagada **tampoco entra ni sale de un
embarque**: el buscador de Embarques ni siquiera lo ofrece. En Repuestos, apagarlo
también impide pasar o quitar «Viaja con el vehículo» si eso cambiara el contenedor.

Uso típico: apagarlo en las fases antes de que el vehículo esté listo para embarcar
(«En subasta», «Subasta ganada») y después de que llegó, para que nadie lo meta por
error en un embarque.

#### El interruptor de declaración (solo USA)

Sección «Declaración de aduana» del inspector: «Se puede meter o sacar de una
declaración». **Nace encendido en todas las fases.** Apagado, un vehículo en esa fase
no se mete ni se saca de una declaración, ni se borra la declaración que lo ampara. El
número, el aforo y los tributos de la declaración se siguen editando. El buscador de
la declaración solo ofrece vehículos de fases encendidas.

Para atar la nacionalización a la declaración, pedí en la fase de nacionalización el
dato «Tiene DUI» (el vehículo está en una declaración con número) y, en la fase
siguiente, «Tributos pagados» (toda su declaración está pagada). Para que «Tributos
pagados» funcione, en «Categorías de gasto» (barra de la pantalla, solo USA) tiene que
haber una categoría con «Se usa como» = «Tributos aduaneros». La base de prueba ya la
trae marcada.

#### Quién puede mover hasta cada fase

- **USA**, sección «Quién puede mover un vehículo hasta acá». Dueño y admin siempre
  pueden. Para los demás: «Regla de la fase» → «Editar» → «Los asesores pueden…» y
  «Roles adicionales» → «Guardar regla de la fase». Cada transición de entrada
  («Desde …») puede tener su propia lista, que manda sobre la de la fase: si la
  transición dice «Lista propia», el rol se da ahí («Editar» → «Roles adicionales» →
  «Guardar regla de la transición»), no en la regla de la fase.
  La pantalla lo avisa bajo la «Regla de la fase»: dice cuántas transiciones de entrada
  tienen lista propia, que esa regla no les aplica y que se editan una por una en
  «Transiciones de entrada». En la base de prueba son todas.
- **China y Repuestos**, sección «Quién puede mover una unidad hasta acá» o «Quién
  puede mover un repuesto hasta acá» → «Roles que pueden mover». Sin roles elegidos,
  mueve cualquiera que tenga el permiso de mover. **Acá no hay excepción para dueño ni
  admin**: si elegís roles, ellos también necesitan uno.

#### Ajustes del flujo: las reglas

El bloque «Ajustes del flujo» tiene tres partes: «Reglas», «Transporte» y
«Conexiones».

- **«Llegada para el cliente»** (solo USA, al final de Reglas). Es la fase que el
  portal del cliente toma como llegada: el portal dice «Llegó a destino el…» con la
  primera vez que el vehículo entró a esa fase. Hasta que la elijas, el portal solo
  muestra la salida y la llegada estimada, y «Revisar» avisa en rojo. **En la base de
  prueba está en «Ninguna».**
- **«Alerta por demora».** En USA avisa a dueño y admin de los vehículos que pasan
  más días de los esperados en una fase de logística, y alimenta la cifra de
  «trabados». En China se llama igual, **nace apagada** y avisa a quien puede mover la
  unidad desde esa fase («Unidad China trabada»), como mucho una vez cada 72 horas
  por unidad y por persona. El umbral se pone por fase en el inspector, en «días en
  la fase»: vacío usa el valor general y 0 apaga la alerta en esa fase. Repuestos no
  tiene esta regla.
- Las otras reglas de USA («Participación en logística», «Vitrina del sitio», «Portal
  del cliente») dicen qué fases salen en las pantallas de logística, en el sitio y en
  el portal. En China y Repuestos dicen «No disponible en este flujo».

#### Ajustes del flujo: la oferta de transporte

«Transporte» → «Editar la oferta» → «Oferta de transporte». Elegí qué «Puertos de
origen», «Puertos de destino» y «Navieras» ofrecen los selectores de ese flujo. Una
lista vacía dice «Sin restricción: se ofrece todo lo disponible.» USA y Repuestos
pueden compartir la oferta («De quién es la oferta» → «Usar la oferta de …»). Lo que
ya está guardado en cada vehículo se respeta aunque salga de la oferta.

Las navieras salen de Contactos: si ninguna categoría está marcada como «Naviera»,
se ofrecen todas las empresas compartidas.

#### Ajustes del flujo: las conexiones

«Conexiones» muestra las esperas en los dos sentidos («Este flujo espera a…» y
«Esperan a este flujo…») y, en USA y China, la «Fase de llegada del vehículo» (o «de
la unidad»): la fase que el módulo de repuestos toma como llegada, de donde sale la
fecha que ve cada proyecto y lo que cumple «Llegó el vehículo».

#### «Revisar»

No es un botón: es una franja de avisos que se calcula sola debajo de los ajustes.
Rojo es alerta, azul es informativo y verde es que está bien. Un clic en un aviso que
nombra una fase abre esa fase. Algunos de los que vas a ver:

- «Ninguna fase quedó sin salida» (verde) o «… no tiene salida» (rojo).
- «Esperas cruzadas: …»: dos flujos que se esperan entre sí y se traban.
- «… pide «Contenedor» y «Booking / BL» para entrar, pero ninguna fase del camino
  hasta ahí deja asignar contenedor»: apagaste el interruptor en todas las fases
  anteriores.
- «Falta la fase de llegada para el cliente: …»: falta elegir la «Llegada para el
  cliente».
- ««En patio/warehouse USA»: 15 vehículos fuera de regla»: una línea por fase con
  gente fuera de regla.

#### «Fuera de regla»

Un vehículo, unidad o repuesto está **fuera de regla** cuando está en una fase sin
cumplir lo que la fase pide de forma bloqueante. Pasa cuando se agrega un requisito
con gente adentro. No se lo saca de la fase ni se lo frena: se lo lista hasta que lo
cumpla.

- En el inspector de la fase, la sección «Fuera de regla» lista a cada uno con
  «Falta: …» y un enlace a su ficha.
- En la ficha aparece el aviso «Fuera de regla en «…»», con lo que falta y cómo
  resolverlo, y la aclaración «Sigue en esta fase y se puede editar con normalidad:
  nada se frena por esto.»

### 1.3 Armar los roles

Un rol es un conjunto de permisos. Toda persona tiene un **rol base** (Dueño,
Administrador o Asesor) y puede tener **roles adicionales**, que suman permisos y no
quitan ninguno. Los roles que se crean son siempre adicionales: se le dan, por
ejemplo, a un asesor.

**Crear el rol** (solo el dueño):

1. Configuración → «Roles y permisos» → «Nuevo rol».
2. «Nombre visible *», por ejemplo «Encargado de logística». La «Clave» se completa
   sola y no se puede cambiar después.
3. Prendé los permisos en «Permisos del rol nuevo» (ver abajo) y «Crear rol».
4. Para cambiar permisos después, elegí el rol en la lista, cambiá los interruptores y
   «Guardar cambios».

**Asignarlo** (dueño o admin): Configuración → «Equipo» → clic en la persona → en
«Roles adicionales», «+ Rol adicional…» y elegí el rol. Desde ahí la persona ve las
secciones que abren sus permisos (puede necesitar recargar la página).

No se puede dar un permiso que uno no tiene, ni tocar un rol que tenga permisos que
uno no tiene.

#### Encargado de logística

| Permiso (como lo muestra Roles)           | Para qué                                                                                                                     |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| «Entrar a la sección Logística»           | **Imprescindible.** Abre Bandeja del día, La cadena, ¿Dónde está?, Embarques, Declaraciones y Archivos, en lectura           |
| «Ver la logística de todos los vehículos» | Ver todos los vehículos, no solo los propios. Además abre Medición                                                           |
| «Editar el transporte del vehículo»       | Naviera, puertos, contenedor, referencia y fechas. Crear embarques, sumar o sacar vehículos y editar el transporte del grupo |
| «Mover vehículos USA en cualquier fase»   | Mover de fase sin depender de la lista de roles de cada fase. Los requisitos frenan igual                                    |
| «Gestionar declaraciones de aduana»       | Crear y editar declaraciones y sus vehículos. Recibe el aviso de plazo de tributos                                           |
| «Registrar gastos del vehículo»           | Gastos, «Registrar pago» de tributos y «Prorratear flete»                                                                    |
| «Gestionar documentos del vehículo»       | Subir, aprobar, rechazar y borrar documentos. Sin este permiso la ficha es de solo lectura                                   |

Opcionales: «Ver el margen del vehículo» (información económica sensible) y «Editar
catálogos de logística» (tipos de documento y categorías de gasto, que afectan a todos
los vehículos).

Qué ve con esto: en el menú aparece «Logística»; adentro, todas las pantallas. Sin
«Ver la logística de todos los vehículos» solo ve los vehículos propios (los de sus
clientes o los que registró él) y no ve Medición. Sin «Mover vehículos USA en
cualquier fase» puede mover solo por las transiciones donde su rol figura en «Roles
adicionales» (de la fase o de la transición), y solo desde la ficha: los botones
«Avanzar» de la Bandeja y de La cadena son para dueño, admin o quien tiene ese
permiso. «Cambiar estado» solo le ofrece las fases a las que puede mover.

En Roles, el bloque «Flujos» resume lo que el rol puede: ver, configurar y mover en
cada flujo, y debajo «Logística» con «Sección», «Transporte», «Embarques» y
«Declaraciones». Debería decir «Este rol entra.»

#### Rol de Repuestos

| Permiso                                | Para qué                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| «Ver repuestos»                        | **Imprescindible.** Abre la sección Repuestos                                       |
| «Crear y editar proyectos y repuestos» | Crear proyectos, cargar repuestos, «Viaja con el vehículo», cerrar proyectos, stock |
| «Mover repuestos de fase»              | Mover repuestos (uno, en lote o con «Marcar llegó»)                                 |
| «Gestionar documentos de repuestos»    | Subir, aprobar y rechazar archivos de un repuesto                                   |

Opcionales: «Ver costos de repuestos» y «Registrar compras y pagos» (compras, pagos
del cliente y margen), «Cotizar repuestos», «Editar catálogos de repuestos». Para
vincular un proyecto a una unidad China hace falta además «Ver unidades China».

Qué ve: el menú «Repuestos» con «Pedidos», «Contenedores» y «Stock» («Compras» solo
con «Ver costos de repuestos»).

#### Rol de China

| Permiso                                  | Para qué                                                          |
| ---------------------------------------- | ----------------------------------------------------------------- |
| «Ver unidades China»                     | **Imprescindible.** Abre la sección China                         |
| «Crear y editar unidades China»          | Crear las unidades de una venta, editar sus datos y su transporte |
| «Mover unidades China de fase»           | Mover unidades (una, en lote o con «Marcar llegó»)                |
| «Gestionar documentos de unidades China» | Subir, aprobar y rechazar los archivos de una unidad              |

Opcional: «Editar tipos de documento China». Qué ve: el menú «China» con «Unidades» y
«Contenedores».

Un rol puede llevar las dos cosas (Repuestos y China) si la misma persona hace las dos.

### 1.4 Qué conviene revisar cada día

1. **La campanita.** «Vehículo trabado» y «Unidad China trabada» (demoras), y los
   avisos de tributos: «Tributos por vencer», «Los tributos vencen hoy» y «Plazo de
   tributos VENCIDO».
2. **La franja «Revisar»** de cada pestaña de `/configuracion/flujos`, sobre todo las
   líneas rojas de fuera de regla y de fases sin salida.
3. **Logística → «Bandeja del día»**: «Bloqueado por un documento» y «Listo para
   avanzar».
4. **Logística → «Declaraciones»**: el contador rojo «… vencida» en el menú y la columna
   «Plazo de tributos».
5. **Logística → «Archivos»**: «Por revisar» (documentos subidos que nadie aprobó) y
   «Rechazados».
6. **Logística → «Medición»**: «Trabados +15 d» y «Cuello de botella».

### 1.5 Cuando algo no te deja avanzar

| Mensaje                                                                                                            | Qué hacer                                                                                              |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| «No se puede borrar «…»: …» con «Jubilar en su lugar»                                                              | La fase tiene historial, gente adentro o una espera que la nombra. Jubilala                            |
| «Es el último rol con «…»: nadie podría volver a otorgarla. Dásela primero a otro rol y después quitásela a este.» | Ese permiso de configuración tiene que quedar en algún rol. Dáselo a otro antes                        |
| «No podés otorgar un permiso que vos no tenés.»                                                                    | Pedíselo al dueño                                                                                      |
| «El rol está asignado a … persona(s): quitáselo a todas antes de borrarlo.»                                        | En «Equipo», quitale el rol a cada persona                                                             |
| «Desmarcá … antes de apagar … de ….»                                                                               | Para apagar una regla hay que desmarcar primero las fases que la usan                                  |
| «… ya se usa como Tributos aduaneros. Desmarcala primero.»                                                         | Solo una categoría puede ser la de tributos. Desmarcá la otra                                          |
| «Nadie puede mover … hasta «…»: …»                                                                                 | Elegiste roles que no tiene nadie con permiso de mover. Asigná el rol a alguien o quitá la restricción |
| «La fase «…» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.»    | Otra persona cambió lo mismo. «Recargar» y repetí el cambio si sigue haciendo falta                    |
| «Solo una persona puede administrar permisos.»                                                                     | Aviso, no error: conviene que dos personas tengan «Crear y editar roles» y «Asignar roles a personas»  |

---

## 2. Encargado de logística

Todo está en el menú «Logística»: «Bandeja del día», «La cadena», «¿Dónde está?»,
«Embarques», «Declaraciones», «Archivos» y, si tenés el permiso, «Medición». El botón
«Cómo funciona la logística» explica el recorrido.

### 2.1 La cadena

Todos los vehículos en importación, agrupados por la fase donde están. Columnas
«Vehículo», «En la fase» (días), «Documentos», «Pertenece a» (embarque y declaración)
y «Siguiente».

- **Avanzar**: en «Siguiente», el botón con el nombre de la fase siguiente mueve el
  vehículo **con un clic, sin confirmación**. Si falta algo, en vez del botón aparece
  un candado con «Falta … para entrar a …». El botón solo lo tienen dueño, admin y
  quien tiene «Mover vehículos USA en cualquier fase»; los demás ven el nombre de la
  fase como texto y mueven desde la ficha.
- **Filtros**: «Fase», «Antigüedad en el estado», «Embarque», «Nacionalización»
  («Declaración» y «Canal de aforo») y «Documentos por revisar».
- La cinta de arriba cuenta cuántos hay por fase y cuántos están «trabados».

La «Bandeja del día» es lo mismo ordenado por lo que tenés que hacer hoy: «Bloqueado
por un documento» (con «Subir …») y «Listo para avanzar» (con «Avanzar»). «¿Dónde
está?» busca un vehículo por lote, VIN o nombre y arma la respuesta para el cliente.

### 2.2 Embarques

Un embarque son **los vehículos que comparten la misma referencia (booking / BL)**.
Naviera, puertos y fechas son los del transporte de cada vehículo: no hay un dato del
embarque aparte.

**Crear un embarque**: «Nuevo embarque» → «Referencia (booking / BL) *» → «Primer
vehículo *» → «Crear embarque».

**Meter un vehículo**: abrí el embarque y usá «Buscar vehículo para agregar al
embarque…». Solo se ofrecen vehículos en fases donde se puede asignar contenedor y
referencia. Si el vehículo ya estaba en otro embarque, el sistema pregunta «Pasar de
embarque». Para sacarlo, el ícono «Quitar» de su fila: se vacía su referencia y el
resto de su transporte se conserva.

**Editar el transporte del grupo**: «Editar transporte» abre «Transporte del embarque
…» con «Naviera», «Puerto de origen», «Puerto de destino», «Fecha de salida» y
«Llegada estimada». Se aplica a todos los vehículos en curso del embarque. Solo se
guarda lo que toques; donde los vehículos difieren el campo dice «Varía» y queda como
está. **Es todo o nada**: si un vehículo no admite el cambio, no se cambia ninguno y
el mensaje dice cuál. El contenedor es de cada vehículo y se edita en su ficha.

**Marcar llegó**: «Marcar llegó» (o, con vehículos tildados, «Marcar llegó (N)») →
elegí la «Fase destino *» (solo aparecen las que el flujo permite) → «Ver vista
previa». La vista previa valida sin mover nada: «N pueden avanzar, M no.», con el
motivo de cada bloqueado. «Avanzar con N vehículo(s)» mueve solo a los que pueden; los
bloqueados se quedan en su fase. Después pide una nota opcional: si la dejás vacía se
guarda «Llegó en el embarque …».

> **La nota es opcional, el movimiento no.** En «Marcar llegó», «Avanzar en lote» y
> «Cambiar estado», antes de mover se abre la ventana de la nota con «Confirmar» y
> «Mover sin nota». «Cancelar» (o cerrar la ventana) **no mueve nada**: el vehículo
> se queda donde estaba.

En el mismo embarque están «Prorratear flete» (reparte un gasto de flete entre los
vehículos), «Documento común» (sube un archivo una vez y lo registra en todos) y
«Avanzar en lote».

### 2.3 Declaraciones

La lista se abre con cuatro contadores: «Sin número de DUI», «Tributos vencidos o por
pagar», «En trámite, dentro del plazo» y «Pagadas, listas para cerrar». La columna
«Siguiente» propone la acción que toca: «Cargar número», «Registrar pago» o «Cerrar
DUI». Las declaraciones terminadas se ven con «Ver las … terminadas».

**La DUI**: «Nueva declaración» → «Número de DUI» (se puede dejar vacío mientras el
trámite está en curso), «Despachante de aduana», «Canal de aforo», «Fecha de
aceptación», «Plazo de pago de tributos», «Recinto aduanero» → «Guardar declaración».

**Sus vehículos**: en la declaración, «Buscar vehículo para asignar…». Solo se ofrecen
vehículos en fases donde se puede meter o sacar de una declaración, y que no estén en
otra. **Una vez que la aduana asignó el canal de aforo, ya no se agregan ni se quitan
vehículos.**

**Registrar el pago**: «Registrar pago» abre «Registrar pago de tributos». Cargá el
monto de cada vehículo (no se reparte en partes iguales), la moneda y la fecha, y
opcionalmente el comprobante, que se adjunta a cada vehículo como «Comprobante de pago
de tributos aduaneros». La declaración cuenta como pagada cuando todos sus vehículos
tienen su tributo cargado.

**El aviso de plazo**: si tenés «Gestionar declaraciones de aduana», la campanita te
avisa «Tributos por vencer», «Los tributos vencen hoy» o «Plazo de tributos VENCIDO»,
como mucho una vez por día por declaración. En pantalla, la columna «Plazo de
tributos» dice «Vence en … d», «Vence hoy» o «Vencido hace … d» (en rojo), y el menú
muestra «… vencida» en rojo junto a «Declaraciones».

**Cerrar la DUI**: «Cerrar DUI» abre el mismo paso en lote que «Marcar llegó», para
pasar los vehículos a la fase siguiente.

### 2.4 Archivos

No es un explorador: es una lista de tareas, ordenada por lo que le falta a cada
vehículo.

- «Falta y bloquea»: el vehículo no avanza hasta que esté cargado y aprobado.
- «Por revisar»: subidos y esperando aprobación. **Sin aprobar siguen contando como
  faltantes.**
- «Rechazados»: alguien los rechazó y nadie volvió a cargarlos.

Los botones «Subir», «Revisar» y «Pedir de nuevo» llevan a la ficha del vehículo: ahí
se sube, se aprueba y se rechaza. Para buscar un archivo concreto, «Ver carpetas»
(«Por vehículo» o «Por tipo»).

### 2.5 La ficha del vehículo

Se abre desde cualquier lista de logística. De arriba hacia abajo:

- **Arriba**: la fase actual y «Cambiar estado», con las «Transiciones disponibles:»;
  las que no se pueden muestran un candado y «Falta: …».
- **«Antes», «Ahora» y «Sigue»**: de dónde viene, cuántos días lleva y qué sigue.
- **El aviso «Fuera de regla en «…»»**, si la fase actual pide algo que el vehículo no
  tiene.
- **«Para continuar»**: qué pide la fase siguiente y qué falta. «Avanzar a …» (o
  «Destrabar y avanzar», si falta algo) abre el «Paso guiado», donde podés subir y
  aprobar lo que falta y «Confirmar y mover a …». Mientras falte algo bloqueante, ese
  botón queda deshabilitado.
- **«Esperas a Repuestos»**, si la fase siguiente espera repuestos.
- **Cuatro cajones**: «Documentos» (subir, aprobar, rechazar con «Motivo del
  rechazo»), «Plata» (gastos), «Relaciones» (cliente y cotizaciones) y «Bitácora»
  (historial de fases).
- **«Transporte»**: «Completar transporte» o «Editar» abre «Transporte del vehículo».
  Un campo que la fase pide muestra «Lo pide la fase «…»: no se puede dejar vacío.»
  Si la fase no deja asignar contenedor, contenedor y referencia quedan de solo
  lectura.
- **«Pertenece a»**: su embarque y su declaración, con el plazo de tributos.

### 2.6 Cuando algo no te deja avanzar

| Mensaje (ejemplo de la base de prueba)                                                                                                                                                                                                                                                                                                     | Qué hacer                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| «Falta … para entrar a …» (en La cadena, la Bandeja, la ficha o la vista previa de un lote)                                                                                                                                                                                                                                                | Cargá lo que falta: «Para continuar», en la ficha, lista cada cosa                                                      |
| «Faltan documentos obligatorios para "Embarcado (naviera)": Bill of Lading. Faltan datos obligatorios: Naviera, Puerto de destino, Puerto de origen»                                                                                                                                                                                       | Subí y aprobá el documento, y cargá los datos en «Transporte». Después volvé a mover                                    |
| «Faltan esperas obligatorias para "…": Repuestos en «Instalado» (llegaron 0 de 2)»                                                                                                                                                                                                                                                         | La fase espera a que lleguen los repuestos. Avisale a Repuestos; mirá «Esperas a Repuestos» en la ficha                 |
| «Transición no permitida entre esos estados»                                                                                                                                                                                                                                                                                               | El flujo no tiene ese salto. Pasá por la fase intermedia o pedile al dueño o al admin que agregue la salida             |
| «Tu rol no tiene esta transición habilitada. «Cambiar estado», arriba, sigue disponible.» En un lote: «Tu rol no tiene permiso para esta transición»                                                                                                                                                                                       | Tu rol no puede mover hasta esa fase. Pedí el permiso o que lo mueva otra persona                                       |
| «El vehículo «Kia Sportage» (lote 56005617) está en «Embarcado (naviera)», que pide el dato Naviera: no se puede dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro valor, o mové el vehículo de fase antes.»                                                                                                       | No se puede vaciar lo que la fase pide. Si el valor está mal, cambialo por el correcto en vez de borrarlo               |
| «El vehículo «Toyota RAV4» (lote 56000137) está en «En patio/warehouse USA», una fase donde no se asigna contenedor: no se puede poner la referencia (booking / BL). Lo que ya tiene se conserva. No se guardó el cambio. Pasalo a una fase donde se pueda, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).» | El vehículo todavía no está en una fase de embarque. Movelo primero, o pedí que se encienda el interruptor en esa fase  |
| «No se puede editar el transporte de este embarque entero: hay … en una fase donde no se asigna contenedor ni referencia …»                                                                                                                                                                                                                | Un vehículo del grupo está en una fase apagada. Movelo o sacalo del embarque, y volvé a editar                          |
| «No se puede editar el transporte de este embarque entero: hay … en curso fuera de tu alcance de logística …»                                                                                                                                                                                                                              | El embarque tiene vehículos que no ves. Pedile la edición a quien ve todo el embarque                                   |
| «El vehículo «Mazda CX-5» (lote 56007261) está en «En tránsito terrestre a Bolivia», una fase donde no se arma la declaración de aduana: no se puede meterlo en una declaración. …»                                                                                                                                                        | Esperá a que el vehículo llegue a una fase de declaración, o pedí que se encienda el interruptor                        |
| «El vehículo «Kia Sportage» (lote 56007535) está en «En nacionalización (aduana Bolivia)», que pide «Tiene DUI»: este cambio se lo quitaría, y no se puede mientras siga en esa fase. …»                                                                                                                                                   | No se puede sacar el vehículo de su DUI ni vaciar el número mientras esté en esa fase. Movelo antes                     |
| «La declaración ya tiene canal de aforo asignado: no se pueden agregar más vehículos.»                                                                                                                                                                                                                                                     | La composición quedó fija cuando la aduana asignó el canal. Armá otra declaración                                       |
| «Ese vehículo ya está en otra declaración activa.»                                                                                                                                                                                                                                                                                         | Un vehículo va en una sola declaración. Buscá la suya en «Pertenece a»                                                  |
| «Ninguna categoría de gasto se usa como Tributos aduaneros. …»                                                                                                                                                                                                                                                                             | Falta marcar la categoría de tributos. Pedíselo al dueño o al admin                                                     |
| «La llegada estimada no puede ser anterior a la salida.»                                                                                                                                                                                                                                                                                   | Revisá las dos fechas                                                                                                   |
| «El embarque "…" cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la página para ver cómo quedó.»                                                                                                                                                                                                                   | Otra persona lo cambió a la vez. Recargá y repetí lo que haga falta                                                     |
| «Otro usuario ya lo movió a «…». No se tocó.»                                                                                                                                                                                                                                                                                              | En un lote, ese vehículo ya lo había movido otra persona                                                                |
| «Este vehículo no está a tu alcance.»                                                                                                                                                                                                                                                                                                      | No es un vehículo tuyo y tu rol no ve todos. Pedí «Ver la logística de todos los vehículos» o que lo mueva otra persona |
| «Página no encontrada»                                                                                                                                                                                                                                                                                                                     | Esa pantalla no la abre tu rol (por ejemplo «Medición» sin el permiso de ver todos)                                     |

---

## 3. Repuestos o China

### 3.1 Proyectos de repuestos y su flujo

Cada vehículo USA o unidad China tiene **un solo** proyecto de repuestos. Se crea con
«Nuevo proyecto» (en «Pedidos») o con «Crear proyecto de repuestos» desde la tarjeta
«Repuestos» de la ficha del vehículo o de la unidad. En «Nuevo proyecto de
repuestos», «Vehículo» puede ser «Del inventario», «Unidad China» o «Vehículo
externo».

En la hoja del proyecto:

- **Cargar un repuesto**: escribí en «Agregar un repuesto: escribí y Enter». Si el
  flujo tiene más de una fase inicial, pregunta «¿En qué fase entra?».
- **Editar**: cada celda se edita y se guarda al salir de ella. Un clic en la fila
  abre el panel del repuesto, con sus grupos («El repuesto», «Pedido», «Transporte»,
  «Destino», «Observaciones»), sus documentos y su «Línea de tiempo».
- **Mover de fase**: en la celda de fase de la hoja, o en el panel con «Mover a» →
  «Mover» (y una «Nota del movimiento (opcional)»). Para mover varios a la vez, desde
  «Pedidos»: tildá los repuestos y usá «Mover a la fase…» → «Mover»; el resultado dice
  «Se movieron» y «No se movieron», con el motivo de cada uno.
- **Pasar a stock**: en el panel, «Pasar a stock», con «¿Por qué pasa a stock? *
  (obligatorio)». El repuesto sale del trabajo del proyecto y aparece en «Stock», donde
  se puede «Reasignar», «Vender suelto» o «Devolver».

En China, las unidades **se crean desde la venta**: en Cotizaciones, abrí la
cotización China final → panel «Unidades China» → «Crear unidades China». Si el
flujo tiene más de una fase inicial, pide además la «Fase inicial». La cotización
tiene que estar activa y tener un cliente vinculado. Después cada unidad se ve en
China → «Unidades» y tiene su ficha, con «Fase actual»,
«Avanzar a» y «Mover», sus documentos, su «Transporte» y su historial.

### 3.2 «Viaja con el vehículo»

En el panel del repuesto, grupo «Transporte», el interruptor «Viaja con el vehículo»
hace que el repuesto use el transporte de su vehículo o su unidad: «Naviera», «Puerto
origen», «Puerto destino», «N° contenedor», «Fecha salida» y «Llegada estimada».
Mientras está prendido, esos seis campos no se editan en el repuesto: si cambian en la
ficha del vehículo, cambian acá. «Vía de transporte» y «Transportista» siguen siendo
del repuesto. Al apagarlo, el repuesto se separa y se queda con una copia del
transporte de ese momento.

- Un proyecto de vehículo externo o una venta suelta no tiene con qué viajar.
- Si el vehículo todavía no tiene transporte, se ve «No hay transporte del vehículo
  para mostrar: …». Y si la fase del repuesto pide naviera o puertos, el repuesto no
  avanza hasta que **el vehículo** los tenga cargados: pedíselo a logística.

### 3.3 Las hojas de contenedores

Repuestos → «Contenedores» y China → «Contenedores» agrupan por número de contenedor
lo que está en curso. El número se carga en el repuesto o en el transporte de la
unidad.

- **«Editar transporte»** (solo China) cambia naviera, puertos, referencia y fechas de
  **todas las unidades en curso** del contenedor. Es todo o nada.
- **«Marcar llegó»** abre un panel en la tarjeta: todo viene tildado; destildá lo que
  no llegó (en Repuestos podés dejarle una nota), elegí «Pasan a la fase *» (solo las
  fases a las que el flujo deja ir) y «Confirmar llegada». Lo que no puede entrar a la
  fase se queda donde está, con su motivo.

### 3.4 Las esperas con el vehículo o la unidad

Una espera ata un flujo a otro. Hay dos sentidos:

- **El vehículo o la unidad espera a sus repuestos.** Por ejemplo, el vehículo no
  entra a «Chapería finalizada / control de calidad» hasta que todos sus repuestos en
  curso estén «Instalado». En la ficha del vehículo o la unidad, el panel «Esperas a
  Repuestos» dice «Frena: Repuestos en «Instalado» (llegaron 0 de 2)» o «Se cumple: …».
  Los repuestos en stock no cuentan.
- **El repuesto espera a su vehículo o a su unidad.** Por ejemplo, un repuesto no
  pasa a «En tránsito marítimo» hasta que su vehículo llegue a cierta fase. Se ve en el
  panel del repuesto, en «Documentos», como «Espera para pasar a «…»», con «Cumplida»,
  «Frena» o «Solo avisa». La tarjeta «Llegada del vehículo» del proyecto dice si llegó
  y cuándo.

Una espera se mira **al entrar a la fase**. Si después aparece un repuesto nuevo, no
saca a nadie de la fase: el panel lo avisa («Hoy faltan … : se agregó o volvió un
repuesto que todavía no llegó. …»).

### 3.5 Qué avisa la pantalla al cerrar un proyecto

«Cerrar proyecto» archiva el proyecto. Si un vehículo o una unidad estaba esperando
esos repuestos, **cerrarlo lo destraba**, y el sistema lo dice antes de confirmar:

> «Destraba al vehículo Nissan Sentra · 56006576, que espera «Instalado» para pasar a
> «Chapería finalizada / control de calidad»: llegaron 0 de 2.»

Y agrega «Esto destraba a los que están en la lista: sus esperas dejan de frenar, y el
vehículo o la unidad queda registrado en la bitácora.» Lo mismo pasa con «Pasar a
stock» si el repuesto era el que faltaba. Si confirmás, el vehículo puede avanzar sin
esos repuestos, y en su ficha la espera queda como «No aplica: el proyecto de
repuestos se cerró …».

Cerrá un proyecto solo cuando de verdad terminó. Se puede «Reabrir proyecto».

### 3.6 Cuando algo no te deja avanzar

| Mensaje (ejemplo de la base de prueba)                                                                                                     | Qué hacer                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| «El flujo de repuestos no tiene una fase inicial activa: se arma en Flujo de fases antes de cargar repuestos.»                             | Falta armar el flujo. Pedíselo al dueño o al admin                                         |
| «El flujo China no tiene una fase inicial activa: configurala en Configuración → Flujos antes de crear unidades.»                          | Ídem, para China                                                                           |
| «La cotización no tiene un cliente (lead) vinculado: vinculalo antes de crear unidades, porque cada unidad lleva el nombre de su cliente.» | Vinculá el cliente en la cotización                                                        |
| «Ese vehículo ya tiene un proyecto de repuestos. Cada vehículo tiene uno solo: abrí el que existe en vez de crear otro.»                   | Abrí el proyecto existente desde la ficha del vehículo                                     |
| «Faltan datos obligatorios para "Embarcado": Naviera, Puerto de destino, Puerto de origen»                                                 | Cargá el transporte (en la unidad, o en el repuesto) y volvé a mover                       |
| «Faltan esperas obligatorias para "En tránsito marítimo": Vehículo en «En tránsito terrestre a Bolivia»»                                   | El repuesto espera a que el vehículo llegue a esa fase. Esperá, o hablá con logística      |
| «Faltan documentos obligatorios para "Nacionalización": DUI. Faltan esperas obligatorias: Repuestos en «Instalado» (llegaron 0 de 1)»      | Subí y aprobá el documento, y esperá a que lleguen los repuestos                           |
| «La unidad «BYD BYD Atto 3 2025» está en «Producción», una fase donde no se asigna contenedor: no se puede poner el contenedor. …»         | Mové la unidad a una fase de embarque antes de cargarle contenedor                         |
| «En «…» no se asigna contenedor, así que no se puede pasar a «Viaja con el vehículo»: …»                                                   | Pasar a viajar con el vehículo le cambiaría el contenedor al repuesto. Hacelo en otra fase |
| «La unidad «BYD BYD Atto 3 2025» está en «Embarcado», que pide el dato Naviera: no se puede dejar vacío mientras siga en esa fase. …»      | No se vacía lo que la fase pide. Cambialo por el valor correcto                            |
| «Este repuesto viaja con su vehículo: su transporte se carga en la ficha del vehículo. Para cargar uno propio, separalo del vehículo.»     | Apagá «Viaja con el vehículo» o pedí el cambio en la ficha del vehículo                    |
| «Tu rol no tiene permiso para mover repuestos hasta "…"» o «Tu rol no tiene permiso para mover unidades hasta "…"»                         | La fase está restringida a otros roles. Pedí el rol o que la mueva otra persona            |
| «No tenés permiso para mover repuestos de fase.» o «No tenés permiso para mover unidades China de fase.»                                   | Te falta el permiso de mover                                                               |
| «Alguien lo movió antes que vos. Recargá la hoja para ver dónde está ahora.»                                                               | Otra persona lo movió a la vez. «Recargar la hoja»                                         |
| «Desde las fases de estos repuestos el flujo no deja ir a ninguna fase.»                                                                   | En «Marcar llegó» no hay a dónde mover. Pedí que se agregue la salida en el flujo          |
| «No se puede borrar el repuesto «…»: ya tiene historial (…). Movelo a una fase final para sacarlo del camino.»                             | Un repuesto con historia no se borra: movelo a una fase final o pasalo a stock             |
| «El proyecto «…» está cerrado: reabrilo antes de mover un repuesto ahí.»                                                                   | «Reabrir proyecto» y volvé a intentar                                                      |

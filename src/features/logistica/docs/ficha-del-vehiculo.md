# La ficha logística (`/logistica/vehiculo/[id]`)

Parte de [`logistica`](../README.md).

Riel de tres fases (anterior, actual, siguiente; `lib/phase-rail.ts`), tarjeta de decisión, cuatro cajones (Documentos · Plata ·
Relaciones · Bitácora), y las tarjetas de transporte, chapería y declaración. La cabecera conserva `StateChanger` para cualquier
destino. El cuerpo (`VehicleLogisticsDetail`) vive en `vehiculos`.

## Tarjeta de decisión y paso guiado (`AdvancePanel`)

- El bloqueo que se muestra es el de la fase **destino**, no el de la actual. El texto `Falta: A, B` de `computeTransitionBlock` es
  contrato (la Bandeja lo pluraliza): para nombrar la fase se usa `nameTransitionBlock`, no se cambia el helper.
- El panel trabaja sobre un solo destino, el del camino feliz. **Nada se mueve hasta confirmar**; un rechazo de la RPC se muestra
  dentro del panel sin cerrarlo ni perder la nota.
- **Subir no destraba; aprobar sí**: la subida nace `uploaded` y la RPC exige `approved`. Por eso ofrece también «Aprobar».
- Un requisito que no sea «mínimo 1 y máximo 1» (`isMultiFileRequirement`) lista todos sus archivos y frena hasta que los aprobados
  lleguen a `min_files`, o si pasan de `max_files` (`isDocumentRequirementCovered`).
- El riel nombra la fase siguiente aunque no esté entre los destinos permitidos; el botón sólo aparece si está
  (`isAdvanceTargetReachable`).
- Bajo `lg`: el riel pasa a filas, cajones y paso guiado son hojas inferiores y los toques miden 44 px. El `side` del `Drawer` se
  elige con `useMediaQuery` (monta por portal).

## Documentos: una regla, un medidor

`lib/document-progress.ts` es el único lugar de `aprobados/esperados`; el medidor es `@/components/ui/documents-progress-meter`.

- «Aprobado» = existe un documento aprobado y vivo de ese tipo, no que el último lo esté. Re-subir no des-aprueba.
- Se esperan los requisitos de las fases hasta la actual. Fuera de la cadena da `0/0` y se pinta «—».
- El candado de cada fila del checklist usa `sort_order`: fuera de la cadena también se sube.
- **Un aprobado vencido no cuenta** (vehículos USA; «hoy» es La Paz). La condición está copiada en cada cuenta de documentos, en SQL
  y en `lib/document-expiry.ts`: se cambian juntas.
- Un tipo marcado «Vence» exige la fecha al subir y al aprobar, también en el documento común (una fecha para las N filas). Campos y
  validación: `components/shared/document-expiry-fields.tsx`. «Pedir renovación» (`request_vehicle_document_renewal`) avisa a una
  persona y deja nota en la Bitácora.

## Fuera de regla

Un vehículo que ya no cumple lo que su fase pide (requisito agregado con él adentro, documento rechazado o vencido, devolución de un
pago) **no se mueve**: la ficha lo lista (`getVehicleOutOfRule()`, `PhaseOutOfRuleNotice`). El vencido se dice «venció», no «falta»
(`vehicle_out_of_rule_expired_docs`). Al revés, lo que la fase pide y está cumplido **no se vacía** desde la tarjeta (trigger, 23514).

## Transporte (`vehicle_transport`)

1:1 con el vehículo y fuente única de naviera, puertos, contenedor, referencia, fechas y embarques; también la leen los repuestos que
viajan con él. `VehicleTransportCard` se monta acá y en `/vehiculos/usa/[id]`; sin `logistics.transport.write` es de sólo lectura.
`parts.project.read` puede leer la fila de un vehículo con proyecto de repuestos, sólo esa.

- Los selectores ofrecen la oferta del flujo USA **más lo guardado en el vehículo**: sin eso, guardar sin tocar lo pisaría con `null`.
- **Ventana de contenedor**: con `allows_container_assignment` apagada en la fase, la base rechaza poner, cambiar o vaciar contenedor
  y referencia. El modal los deja `readOnly`, **nunca `disabled`**: un campo deshabilitado no viaja en el `FormData` y la action lo
  guardaría como `NULL`.
- **Llegadas reales** («a Chile» y «al chapista») son fechas cargadas a mano: salida ≤ Chile ≤ chapista, nada futuro (hora de La
  Paz). El trigger manda y `lib/transport-real-dates.ts` avisa antes.
- La tarjeta no tiene `PT409`: gana la última escritura.

## Chapería

`VehicleBodyworkCard`: presupuesto, moneda, chapista (empresa `taller` de Contactos, leído, no copiado) y «Pagado X %» sólo a quien
lee esos pagos. Se escribe por `set_vehicle_bodywork` y se lee por `vehicle_bodywork_status`. «Pagado» lo define
`_vehicle_bodywork_truth`; la casilla «Es pago de chapería» está en Pagos de la ficha comercial. Como requisito, los espejos TS leen
`vehicle_bodywork_facts` y pasan el umbral de la fila; `lib/bodywork.ts` agrega el detalle al motivo.

## Declaración

`VehicleCustomsCard` crea una DUI que ya incluye el vehículo (`create_customs_declaration_with_vehicle`, todo o nada), lo suma a una
abierta, la edita o lo saca; borrarla es sólo desde Declaraciones. Las reglas están en
[`embarques-y-declaraciones.md`](embarques-y-declaraciones.md). Editar revalida las fichas de todos los vehículos que ampara.

## Esperas a repuestos

`kind = 'wait'`: la base evalúa (`change_vehicle_state`, `_vehicle_parts_wait`) y TypeScript **no recalcula**: pide `vehicle_waits()`
(`getVehicleWaitFacts`) y lo pasa a `computeTransitionBlock`. Un error de lectura no es «sin esperas».

El panel (`getVehicleWaitEntries` → `vehicle_wait_status`, `buildWaitEntries` de `src/lib/entity-waits.ts`) muestra sólo lo que la
ficha no dice: la que frena, la que dejó de aplicar (proyecto cerrado o repuestos a stock) y la fase ya pisada con repuestos
pendientes. Sin eso no renderiza nada.

## Relaciones

Ficha comercial, cliente y cotizaciones **reemplazan** el contenido del cajón (`QuoteMasterDetail`): un `Drawer` no se apila sobre
otro. Las sub-vistas viven en la URL (`rel`, `ftab`, `fcot`, `ltab`, `qtab`, `qhist`), así «Editar» vuelve al mismo lugar.
«Cotizaciones del vehículo» es USA por construcción; China y Oficina se ven por el cliente.

## Bitácora y notas

El cajón _Bitácora_ lleva el recorrido y `VehicleNotesBlock`: cambios de fase con su nota más notas sueltas, con documentos
(`getVehicleTimeline` → `lib/vehicle-timeline.ts`).

- Nota de 1 a 2000 caracteres; sólo su autor la edita o borra (suave), y lo exige la base. No hay clave propia: se escribe con
  `can_access_vehicle_logistics`.
- La nota de un cambio de fase se copia a `vehicle_notes`; el historial y la auditoría no se editan.
- Los adjuntos son `vehicle_documents` normales (nacen por revisar) y piden `logistics.document.write`. La subida es del navegador
  (`saveNoteWithFiles`): si algo falla después de guardar, **la nota queda** y el error lo dice. Borrar la nota no borra documentos.

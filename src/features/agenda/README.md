# Agenda

Calendario del equipo (`/agenda`): eventos y tareas en vistas Mes, Semana y Día, con visibilidad resuelta en la base.

## Propósito

Reuniones, visitas y compromisos del equipo. Desde `/agenda` se ven, crean, editan y cambian de estado eventos y tareas; los eventos además
se duplican y se borran. Los drawers de ver y editar los reusa `chat` para sus fichas.

## Dónde está cada cosa

- `actions.ts`: alta, edición, estado y borrado de eventos; alta, edición, estado y reasignación de tareas.
- `queries/`: `agenda-calendar.ts` (eventos y conteos del header), `agenda-tasks.ts`, `event-recipients.client.ts`.
- `lib/`: `calendar-grid` (grillas, rangos, posiciones), permisos, estados y visibilidad, y `personal-agenda` (espejo en TS de «esto entra
  en mi agenda»). Color y etiqueta de cada estado salen sólo de `event-status` y `task-status`.
- `components/`: `agenda-calendar/` (pantalla y vistas; `AgendaCalendarScreen` es dueño del estado), `event-quick-drawer/`,
  `task-quick-drawer/`, `agenda-parts/` (campos de formulario).

`/agenda` lee `?vista=`, `?fecha=`, `?evento=` y `?tarea=` de `searchParams`, sin nuqs. El día es el de **La Paz** (`boliviaDateKey`, nunca
la hora del navegador o del servidor) y entre servidor y cliente viajan strings, no `Date`.

## Quién ve un evento

- **Las listas de eventos de esta feature salen de la vista `events_agenda`, nunca de `events`.** La policy `events: leer` es compartida y
  tiene una rama de `chat` (`can_access_event`): leer `events` a secas mete en el calendario eventos privados ajenos. La vista deja creador,
  admin/owner, `public` y destinatarios de `selected`. El chat sí consulta `events`, para resolver sus fichas
  ([`DECISIONES.md`](../../../docs/DECISIONES.md) › «Leads, agenda, chat y avisos»).
- **Una tarea está en la agenda de su responsable y de su creador, de nadie más** (sin rama admin/owner: el título puede citar un mensaje
  directo). `tasks: leer` también admite `can_access_task`, así que `getAgendaTasksData` agrega el `.or()` explícito; no quitarlo.
- **Gestionar**: un evento, su creador o admin/owner; una tarea, responsable, creador o quien la alcanza por chat. `canManageEvent` y
  `canManageTask` espejan las policies para deshabilitar con motivo; la RLS es la que protege.
- **`assignee_id` otorga lectura**: no está en el `GRANT UPDATE` y sólo cambia por la RPC `reassign_task`. Editar toca título, notas,
  vencimiento y estado.
- **Borrar un evento va por la RPC `delete_event`**: un `.update({ deleted_at })` directo da `42501`, también para admin
  ([`DECISIONES.md`](../../../docs/DECISIONES.md) › «Base, RLS y permisos»).
- Un usuario bloqueado no lee eventos ni tareas.

## Reglas de la pantalla

- La consulta trae por `starts_at` dentro del rango visible: un evento de varios días figura sólo el día en que empieza.
- No se filtra por `status`: completados y cancelados siguen en su fecha, atenuados o tachados.
- El chip «N hoy · N esta semana» cuenta **sólo eventos** y siempre el hoy real, no el período navegado.
- **`due_at` es obligatorio en las actions de agenda y nullable en la columna** (las tareas del chat pueden no tenerlo). El calendario las
  excluye; `TaskQuickDrawer` sí acepta `null` y muestra «Sin vencimiento.».
- **«Vencida» es sólo visual** (`resolveTaskVisualStatus`: pendiente con `due_at` pasado) y es el único estado en rojo; no existe en la base.
- **`useNow` cachea su snapshot.** `getSnapshot` con `new Date()` cambia en cada lectura y `useSyncExternalStore` entra en bucle.
- **Semana: un evento es un rango y una tarea un punto** (`computeWeekPointLayout`, alto fijo): no estirarla como un bloque, parecería una
  cita. El riel va de 07:00 a 20:00 como piso y `computeWeekViewHourRange` lo estira con eventos **y** tareas; otra fuente de la vista tiene
  que pasar por ahí o queda recortada.
- `?evento=` y `?tarea=` abren el drawer sólo si el registro está entre los cargados para esa vista y fecha.

## Trampas de formularios y overlays

- **Puentes de `FormData`** (para `DateTimePicker`): input de texto controlado con `onChange={() => {}}`, **nunca `readOnly`**, que lo saca de
  la validación nativa (`required` y `setCustomValidity` dejan de bloquear).
- **React 19 resetea el `<form action>` al terminar, haya fallado o no.** Un `value` controlado sobrevive; `defaultValue`, `checked` y
  `defaultChecked` no, y el resaltado (pintado desde estado) lo disimula. Radios y checkboxes van sin el `name` que lee el servidor: el dato
  viaja en inputs de texto controlados.
- **Un overlay casero dentro de un `Drawer`** (el menú «⋯») se registra con `registerOpenModal`/`unregisterOpenModal` mientras está abierto;
  si no, un Escape cierra los dos.

## Drawers reusados por `chat`

- Aceptan un `Pick<>` de la fila, no la fila entera, y un `viewExtra` bajo la vista.
- Las capacidades son props opcionales: sin `onUpdate`, `onDelete` o `onDuplicate`, el control no aparece.
- **`EventQuickDrawer` sin `currentProfile` no gatea nada**: pasarlo siempre. En `TaskQuickDrawer` es obligatorio y `canAccessViaChat` es
  `false` por defecto (más restrictivo que la RLS, nunca más permisivo).

## Límites conocidos

- Sin UI para reasignar, cancelar o borrar una tarea (`reassignAgendaTask` existe y no tiene quien la llame).
- `setEventStatus` y `setTaskStatus` no comprueban filas afectadas: una escritura que la RLS deja en cero filas se informa como éxito.
- `createEvent` guarda los destinatarios en una segunda escritura, fuera de la transacción del evento.
- `NewEventForm` (`agenda-parts/index.tsx`) y `EventCard` no tienen consumidores.
- Sin filtro por asesor ni vínculo de un evento con un vehículo o un lead (no hay columna).
- En Semana los eventos simultáneos se superponen.

## Dependencias

- **La consume `chat`** (nunca al revés): `EventQuickDrawer`, `TaskQuickDrawer`, `setEventStatus`, `setTaskStatus`, `useNow`,
  `personal-agenda`, `event-status`, `amIEventRecipient` y `types`. Cambiar sus props es cambiar las fichas del [chat](../chat/README.md).
- **Lee `chat_messages`** (la tabla, sin importar de `chat`) para el enlace «Volver a la conversación» de una tarea nacida ahí.
- **`auth`**: `requireProfile()`, sin gate de rol.
- Genéricos: `components/ui` (`Drawer`, `Modal`, `DateTimePicker`, `Switch`, `useConfirm`), `lib/dates`, hooks de `src/hooks/`.

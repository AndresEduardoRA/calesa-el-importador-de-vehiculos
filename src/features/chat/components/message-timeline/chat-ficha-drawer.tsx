'use client'

import { useCallback, useEffect, useState } from 'react'
import { boliviaDateKey } from '@/lib/dates'
import { setEventStatus, setTaskStatus } from '@/features/agenda/actions'
import { EventQuickDrawer } from '@/features/agenda/components/event-quick-drawer'
import { TaskQuickDrawer } from '@/features/agenda/components/task-quick-drawer'
import { useNow } from '@/features/agenda/hooks/use-now'
import {
  isEventInPersonalAgenda,
  isTaskInPersonalAgenda,
} from '@/features/agenda/lib/personal-agenda'
import { amIEventRecipient } from '@/features/agenda/queries/event-recipients.client'
import type { ActionResult } from '@/features/agenda/types'
import type { ChatFichaStatusChange } from '@/features/chat/hooks/use-chat-realtime'
import type {
  ChatMessageEventRef,
  ChatMessageTaskRef,
  ChatMessageWithRefs,
} from '@/features/chat/types'
import type { FollowUpStatus, Profile } from '@/types/database'
import { ChatVehicleView } from './chat-vehicle-view'
import { ChatLeadView } from './chat-lead-view'
import { ChatQuoteView } from './chat-quote-view'

const NOT_IN_PERSONAL_AGENDA = 'No aparece en tu agenda personal.'

/**
 * "Ver en agenda", o el mismo texto neutro que ya usan los drawers para un
 * botón sin permiso (`disabledReason`) cuando el evento/tarea no va a
 * aparecer en la agenda de quien mira — nunca un link que aterriza en un
 * día vacío.
 */
function ViewInAgendaLink({ href }: { href: string | null }) {
  if (!href) {
    return (
      <p className="text-sm text-(--color-ink-faint)">
        {NOT_IN_PERSONAL_AGENDA}
      </p>
    )
  }
  return (
    <a
      href={href}
      className="text-sm font-medium text-(--color-copper-dark) hover:underline"
    >
      Ver en agenda →
    </a>
  )
}

/**
 * Host de las fichas de evento/tarea del chat: decide evento vs. tarea a
 * partir del mensaje abierto y monta el mismo `EventQuickDrawer`/
 * `TaskQuickDrawer` de `/agenda` — no una vista nueva. Ambos quedan siempre
 * montados (mismo patrón que `AgendaCalendarScreen`), cada uno cerrado
 * salvo que su mitad de `message` esté poblada; como un mensaje es de un
 * solo `kind`, nunca hay dos abiertos a la vez.
 *
 * Los dos drawers reciben `currentProfile` siempre — exactamente igual que
 * `AgendaCalendarScreen` — porque el gate real de cada uno vive en su
 * propio cálculo (`canManageEvent`/`canManageTask`), no en si esta prop
 * está o no presente. Lo que decide qué puede hacer de verdad quien mira
 * (ver README de `chat`, sección "Fichas operables") es:
 *
 * - **Evento**: `canManageEvent` ya refleja 1:1 el alcance real de
 *   `"events: editar"` (creador o admin/owner, sin rama de chat) — nada que
 *   agregar acá.
 * - **Tarea**: `canManageTask` necesita una tercera pieza que no puede
 *   deducir de `task` sola — `canAccessViaChat`, la rama `can_access_task`
 *   de `"tasks: editar"`. Se le pasa `true` sin volver a consultar nada:
 *   `"tasks: leer"` tiene las MISMAS tres ramas que `"tasks: editar"`
 *   (`assignee_id`/`created_by`/`can_access_task`), así que si `task`
 *   resolvió con datos para este viewer, una de esas tres ya dio `true` —
 *   y si no fue por ser responsable/creador (que `canManageTask` ya
 *   comprueba con los datos que tiene), tuvo que ser por `can_access_task`.
 *   `task-permissions.sql-parity.test.ts` fija esa equivalencia contra la
 *   RLS real para que no se reabra en silencio si una migración futura la
 *   toca.
 */
export function ChatFichaDrawer({
  message,
  currentProfile,
  onClose,
  onChanged,
}: {
  message: ChatMessageWithRefs | null
  currentProfile: Pick<Profile, 'id' | 'role'>
  onClose: () => void
  onChanged: (change: ChatFichaStatusChange) => void
}) {
  const nowISO = useNow()
  const event: ChatMessageEventRef | null =
    message?.kind !== 'task' ? (message?.event ?? null) : null
  const task: ChatMessageTaskRef | null =
    message?.kind === 'task' ? (message?.task ?? null) : null

  const ambiguousEventId =
    event &&
    event.visibility === 'selected' &&
    event.created_by !== currentProfile.id &&
    currentProfile.role !== 'admin' &&
    currentProfile.role !== 'owner'
      ? event.id
      : null

  const [isRecipient, setIsRecipient] = useState(false)
  // Reinicia sincrónicamente durante el render cuando cambia de evento
  // ambiguo — mismo criterio que `trackedEventId` en `EventQuickDrawer`: un
  // ajuste de render, no un `setState` síncrono dentro del cuerpo del
  // efecto (evita el re-render en cascada que eso dispara). El efecto de
  // abajo solo hace la parte async: pedir el RPC y aplicar su resultado.
  const [trackedAmbiguousEventId, setTrackedAmbiguousEventId] =
    useState(ambiguousEventId)
  if (ambiguousEventId !== trackedAmbiguousEventId) {
    setTrackedAmbiguousEventId(ambiguousEventId)
    setIsRecipient(false)
  }

  useEffect(() => {
    if (!ambiguousEventId) {
      return
    }
    let cancelled = false
    amIEventRecipient(ambiguousEventId).then((result) => {
      if (!cancelled) {
        setIsRecipient(result)
      }
    })
    return () => {
      cancelled = true
    }
  }, [ambiguousEventId])

  const handleEventStatus = useCallback(
    async (id: string, status: FollowUpStatus): Promise<ActionResult> => {
      const res = await setEventStatus(id, status)
      if (!res.error) {
        onChanged({ kind: 'event', id, status })
      }
      return res
    },
    [onChanged],
  )

  const handleTaskStatus = useCallback(
    async (id: string, status: FollowUpStatus): Promise<ActionResult> => {
      const res = await setTaskStatus(id, status)
      if (!res.error) {
        onChanged({ kind: 'task', id, status })
      }
      return res
    },
    [onChanged],
  )

  const eventHref =
    event && isEventInPersonalAgenda(currentProfile, event, isRecipient)
      ? `/agenda?vista=dia&fecha=${boliviaDateKey(event.starts_at)}&evento=${event.id}`
      : null

  const taskHref =
    task && task.due_at != null && isTaskInPersonalAgenda(currentProfile, task)
      ? `/agenda?vista=dia&fecha=${boliviaDateKey(task.due_at)}&tarea=${task.id}`
      : null

  return (
    <>
      <EventQuickDrawer
        event={event}
        onClose={onClose}
        onStatus={handleEventStatus}
        currentProfile={currentProfile}
        creatorName={event ? (message?.sender_name ?? null) : null}
        viewExtra={<ViewInAgendaLink href={eventHref} />}
      />
      <TaskQuickDrawer
        task={task}
        onClose={onClose}
        onStatus={handleTaskStatus}
        currentProfile={currentProfile}
        canAccessViaChat={task != null}
        nowISO={nowISO}
        assigneeName={task?.assignee_name ?? null}
        creatorName={task ? (message?.sender_name ?? null) : null}
        viewExtra={<ViewInAgendaLink href={taskHref} />}
      />
      {/*
        vehicle/lead/quote NO siguen el molde "los dos siempre montados,
        cerrados por dato ausente" de arriba: `VehicleQuickDrawer`/
        `LeadQuickDrawer`/`QuoteQuickDrawer` son cascarones `Drawer`
        completos (con su propio "ver página completa"), no cuerpos que
        acepten `null` y degraden solos — así que se monta condicionalmente
        SOLO el que corresponde al mensaje abierto, y cada `Chat*View` hace su
        propio fetch on-open (ver esos archivos: la hidratación de la lista
        solo trae lo mínimo para la tarjeta, no el registro completo).
      */}
      {message?.kind === 'vehicle' && message.vehicle_id && (
        <ChatVehicleView
          key={message.id}
          vehicleId={message.vehicle_id}
          currentUserId={currentProfile.id}
          currentUserRole={currentProfile.role}
          onClose={onClose}
        />
      )}
      {message?.kind === 'lead' && message.lead_id && (
        <ChatLeadView
          key={message.id}
          leadId={message.lead_id}
          currentProfileId={currentProfile.id}
          currentProfileRole={currentProfile.role}
          onClose={onClose}
        />
      )}
      {message?.kind === 'quote' && message.quote_id && (
        <ChatQuoteView
          key={message.id}
          quoteId={message.quote_id}
          currentUserId={currentProfile.id}
          currentUserRole={currentProfile.role}
          onClose={onClose}
        />
      )}
    </>
  )
}

import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getDisplayRole } from '@/features/auth/lib/roles'
import { getLiveMode } from '@/lib/layout/live'
import { getHelpLinks } from '@/lib/layout/help-links'
import { getExchangeRates } from '@/features/configuracion/queries/exchange-rates'
import { getChatUnreadTotal } from '@/features/chat/queries/chat-conversations'
import { getVisitedInit } from '@/lib/visited-queries'
import { LiveProvider } from '@/features/live/components/live-provider'
import { LiveCameraOverlay } from '@/features/live/components/live-camera-overlay'
import { LiveParticles } from '@/features/live/components/live-particles'
import { LiveFrame } from '@/features/live/components/live-frame'
import { LiveRouteAnimation } from '@/features/live/components/live-route-animation'
import { Sidebar } from '@/components/layout/sidebar'
import { TopbarApp } from '@/components/layout/topbar-app'
import { NotificationsProvider } from '@/features/notificaciones/components/notifications-provider'
import { ChatProvider } from '@/features/chat/components/chat-provider'
import { ChatWidgetLauncher } from '@/features/chat/components/widget/chat-widget-launcher'
import { ProfileProvider } from '@/features/auth/components/profile-provider'
import { getMyAvailability } from '@/features/perfil/queries/advisor-queue'
import { AvailabilityBanner } from '@/features/perfil/components/availability-banner'
import { cn } from '@/lib/utils'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const profile = await requireProfile()
  const { role: perspective, allowed, simulating } = await getPerspective()
  const live = await getLiveMode()

  // El chrome no decide permisos: los recibe ya resueltos por la puerta única.
  // Hoy solo alimentan los items de nav restringidos por clave.
  const permissions = [...(await getEffectivePermissions())]

  // Con multi-rol la insignia muestra el rol aditivo de mayor sort_order, no
  // necesariamente profiles.role. Caída al rol base si no hay ninguno.
  const display = await getDisplayRole()
  const displayRole = {
    key: display?.key ?? profile.role,
    name: display?.name ?? profile.role,
    color: display?.color ?? null,
  }

  const { links: helpLinks, hiddenIds: hiddenLinkIds } = await getHelpLinks()

  // El tipo de cambio es chrome desde que salió del panel de inicio: se ve en
  // todas las rutas del grupo, así que se lee acá y no en una página.
  const exchangeRates = await getExchangeRates()

  const { entries: initialVisited, ttlHours: visitedTtlHours } =
    await getVisitedInit()

  // Solo el total, vía `chat_unread_total()` (RPC) — no
  // `getChatConversations()`, que trae la vista completa (nombre/preview de
  // cada conversación) solo para sumar una columna en cada página del
  // dashboard. `ChatProvider` la usa como seed inicial y la mantiene al día
  // por realtime a partir de acá (ver `use-chat-realtime.ts`).
  const chatUnread = await getChatUnreadTotal()
  const canCreateEveryoneChat =
    profile.role === 'admin' || profile.role === 'owner'

  // Recordatorio de "me apagué y me olvidé": visible en todo el chrome, no
  // solo en /perfil, que nadie vuelve a abrir después de apagarse.
  const showAvailabilityBanner =
    profile.role === 'advisor' && !(await getMyAvailability(profile.id))

  return (
    <ProfileProvider
      profileId={profile.id}
      initialVisited={initialVisited}
      visitedTtlHours={visitedTtlHours}
    >
      <LiveProvider initialLive={live}>
        <NotificationsProvider userId={profile.id}>
          <ChatProvider userId={profile.id} initialUnread={chatUnread}>
            <div className={cn('flex min-h-screen', live && 'live-cursor')}>
              <Sidebar
                profile={profile}
                perspective={perspective}
                allowed={allowed}
                simulating={simulating}
                displayRole={displayRole}
                permissions={permissions}
                live={live}
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <TopbarApp
                  profile={profile}
                  perspective={perspective}
                  allowed={allowed}
                  simulating={simulating}
                  displayRole={displayRole}
                  permissions={permissions}
                  live={live}
                  helpLinks={helpLinks}
                  hiddenLinkIds={hiddenLinkIds}
                  exchangeRates={exchangeRates}
                />
                {showAvailabilityBanner && <AvailabilityBanner />}
                <main className="flex-1 px-4 py-6 sm:px-6">
                  <div className="mx-auto w-full space-y-6">{children}</div>
                </main>
              </div>
            </div>
            <ChatWidgetLauncher
              currentProfileId={profile.id}
              currentProfileRole={profile.role}
              currentProfileIsBlocked={profile.is_blocked}
              canCreateEveryone={canCreateEveryoneChat}
            />
          </ChatProvider>
        </NotificationsProvider>
        {live && <LiveParticles />}
        {live && <LiveFrame />}
        {live && <LiveRouteAnimation />}
        {live && (
          <LiveCameraOverlay
            advisor={{
              fullName: profile.full_name,
              phone: profile.phone,
              website: profile.website,
              handle: profile.handle,
              ig: profile.social_ig,
              tiktok: profile.social_tiktok,
              wa: profile.social_wa,
              x: profile.social_x,
              fb: profile.social_fb,
              yt: profile.social_yt,
            }}
          />
        )}
      </LiveProvider>
    </ProfileProvider>
  )
}

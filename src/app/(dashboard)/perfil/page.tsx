import { Tag, History } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getRoleContext } from '@/features/auth/lib/roles'
import { Card } from '@/components/ui/ui'
import { ProfileHeader } from '@/features/perfil/components/profile-header'
import { PerfilScreen } from '@/features/perfil/components/perfil-screen'
import { updateProfile, updateSocial } from '@/features/perfil/actions/actions'
import { getMyTags } from '@/features/perfil/queries/tags'
import { getMyAvailability } from '@/features/perfil/queries/advisor-queue'
import { MyTagsManager } from '@/features/perfil/components/my-tags-manager'
import { ClearVisited } from '@/features/perfil/components/clear-visited'

export const dynamic = 'force-dynamic'

export default async function PerfilPage() {
  const profile = await requireProfile()
  const myTags = await getMyTags()
  const isAvailable =
    profile.role === 'advisor' ? await getMyAvailability(profile.id) : null

  // Todos los roles asignados, en píldoras: el rol base primero y después los
  // aditivos. Hoy cada persona tiene exactamente uno, así que se ve igual que
  // antes; con multi-rol la lista crece sola.
  const myRoles = (await getRoleContext())
    .filter((r) => r.isAssigned)
    .sort(
      (a, b) =>
        Number(b.isPrimary) - Number(a.isPrimary) || b.sortOrder - a.sortOrder,
    )

  return (
    <div className="space-y-6">
      <ProfileHeader profile={profile} roles={myRoles} />

      <PerfilScreen
        profile={profile}
        siteUrl={process.env.NEXT_PUBLIC_SITE_URL!}
        updateProfile={updateProfile}
        updateSocial={updateSocial}
        isAvailable={isAvailable}
      />

      {/* ── Mis etiquetas ── */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 kicker">
          <Tag size={14} /> Mis etiquetas
        </h2>
        <Card className="p-6">
          <p className="mb-4 text-sm text-(--color-ink-soft)">
            Las etiquetas son personales: solo tú las ves y puedes asignarlas a
            tus leads.
          </p>
          <MyTagsManager initialTags={myTags} />
        </Card>
      </section>

      {/* ── Historial de vistos ── */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 kicker">
          <History size={14} /> Historial de vistos
        </h2>
        <Card className="p-6">
          <ClearVisited variant="section" />
        </Card>
      </section>
    </div>
  )
}

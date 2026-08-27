import { requireProfile } from '@/features/auth/lib/auth'
import { getRoleContext } from '@/features/auth/lib/roles'
import { Card, RoleBadge } from '@/components/ui/ui'
import {
  ProfilePersonalForm,
  ProfileSocialForm,
} from '@/features/perfil/components/profile-form'
import { updateProfile, updateSocial } from '@/features/perfil/actions/actions'
import { getMyTags } from '@/features/perfil/queries/tags'
import { MyTagsManager } from '@/features/perfil/components/my-tags-manager'
import { ClearVisitedSection } from '@/features/perfil/components/clear-visited-section'
import {
  Tag,
  Mail,
  Phone,
  MapPin,
  Globe,
  Calendar,
  MessageCircle,
  Key,
  CheckCircle2,
  ExternalLink,
  History,
} from 'lucide-react'
import {
  FaFacebook,
  FaInstagram,
  FaXTwitter,
  FaYoutube,
  FaTiktok,
} from 'react-icons/fa6'
import { initials } from '@/lib/utils'
import type { ReactNode } from 'react'

export const dynamic = 'force-dynamic'

function SectionCard({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="p-6" id={id}>
        {children}
      </div>
    </Card>
  )
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: ReactNode
  label: string
  value: ReactNode
}) {
  return (
    <div className="flex items-start gap-3 border-b border-(--color-line) py-3.5 last:border-0">
      <span className="mt-0.5 shrink-0 text-(--color-ink-faint)">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-(--color-ink-faint)">
          {label}
        </p>
        <div className="mt-0.5 break-all text-sm text-(--color-ink)">
          {value}
        </div>
      </div>
    </div>
  )
}

function SocialLink({ href, icon }: { href: string | null; icon: ReactNode }) {
  if (!href) {
    return null
  }
  const url = href.startsWith('http') ? href : `https://${href}`
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 rounded-lg border border-(--color-line) px-3 py-2 text-sm text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
    >
      <span className="shrink-0">{icon}</span>
      <span className="flex-1 truncate">{href}</span>
      <ExternalLink size={12} className="shrink-0 opacity-50" />
    </a>
  )
}

export default async function PerfilPage() {
  const profile = await requireProfile()
  const myTags = await getMyTags()

  // Todos los roles asignados, en píldoras: el rol base primero y después los
  // aditivos. Hoy cada persona tiene exactamente uno, así que se ve igual que
  // antes; con multi-rol la lista crece sola.
  const myRoles = (await getRoleContext())
    .filter((r) => r.isAssigned)
    .sort(
      (a, b) =>
        Number(b.isPrimary) - Number(a.isPrimary) || b.sortOrder - a.sortOrder,
    )

  const hasSocials =
    profile.social_fb ||
    profile.social_ig ||
    profile.social_x ||
    profile.social_wa ||
    profile.social_yt ||
    profile.social_tiktok ||
    profile.website

  return (
    <div className="space-y-6">
      {/* ── Main Grid ── */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left column (col-span-2) */}
        <div className="space-y-6 lg:col-span-2">
          {/* Personal Info */}
          <SectionCard id="personal">
            <ProfilePersonalForm
              profile={profile}
              action={updateProfile}
              siteUrl={process.env.NEXT_PUBLIC_SITE_URL!}
            />
          </SectionCard>

          {/* Social Networks */}
          <SectionCard>
            {hasSocials && (
              <div className="mb-6 grid gap-2 sm:grid-cols-2">
                <SocialLink href={profile.website} icon={<Globe size={14} />} />
                <SocialLink
                  href={profile.social_wa}
                  icon={<MessageCircle size={14} />}
                />
                <SocialLink
                  href={profile.social_fb}
                  icon={<FaFacebook size={14} />}
                />
                <SocialLink
                  href={profile.social_ig}
                  icon={<FaInstagram size={14} />}
                />
                <SocialLink
                  href={profile.social_x}
                  icon={<FaXTwitter size={14} />}
                />
                <SocialLink
                  href={profile.social_tiktok}
                  icon={<FaTiktok size={14} />}
                />
                <SocialLink
                  href={profile.social_yt}
                  icon={<FaYoutube size={14} />}
                />
              </div>
            )}
            <ProfileSocialForm profile={profile} action={updateSocial} />
          </SectionCard>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          {/* Account Info */}
          <SectionCard>
            {/* Profile summary */}
            <div className="mb-4 flex items-center gap-3 border-b border-(--color-line) pb-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--color-surface-2) text-base font-bold text-(--color-ink-soft)">
                {profile.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials(profile.full_name)
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate font-semibold text-(--color-ink)">
                    {profile.full_name}
                  </p>
                  {myRoles.map((r) => (
                    <RoleBadge key={r.key} role={r} />
                  ))}
                </div>
                {profile.handle && (
                  <p className="text-xs text-(--color-ink-faint)">
                    {profile.handle}
                  </p>
                )}
              </div>
            </div>

            {profile.bio && (
              <p className="mb-4 border-b border-(--color-line) pb-4 text-sm leading-relaxed text-(--color-ink-soft)">
                {profile.bio}
              </p>
            )}

            <div className="-mx-1">
              <InfoRow
                icon={<Mail size={14} />}
                label="Correo electrónico"
                value={profile.email}
              />
              {profile.phone && (
                <InfoRow
                  icon={<Phone size={14} />}
                  label="Teléfono"
                  value={profile.phone}
                />
              )}
              {profile.address && (
                <InfoRow
                  icon={<MapPin size={14} />}
                  label="Ubicación"
                  value={profile.address}
                />
              )}
              {profile.website && (
                <InfoRow
                  icon={<Globe size={14} />}
                  label="Sitio web"
                  value={
                    <a
                      href={
                        profile.website.startsWith('http')
                          ? profile.website
                          : `https://${profile.website}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-(--color-copper) hover:underline"
                    >
                      {profile.website}
                    </a>
                  }
                />
              )}
              <InfoRow
                icon={<CheckCircle2 size={14} />}
                label="Estado"
                value={
                  profile.is_active ? (
                    <span className="flex items-center gap-1.5 text-pine">
                      <span className="h-1.5 w-1.5 rounded-full bg-pine" />
                      Activo
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-(--color-ink-faint)">
                      <span className="h-1.5 w-1.5 rounded-full bg-(--color-ink-faint)" />
                      Inactivo
                    </span>
                  )
                }
              />
              <InfoRow
                icon={<Calendar size={14} />}
                label="Miembro desde"
                value={new Date(profile.created_at).toLocaleDateString(
                  'es-BO',
                  {
                    timeZone: 'America/La_Paz',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  },
                )}
              />
              <InfoRow
                icon={<Key size={14} />}
                label="ID de cuenta"
                value={
                  <span className="font-mono text-xs text-(--color-ink-faint)">
                    {profile.id.slice(0, 8)}…
                  </span>
                }
              />
            </div>
          </SectionCard>
        </div>
      </div>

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
          <ClearVisitedSection />
        </Card>
      </section>
    </div>
  )
}

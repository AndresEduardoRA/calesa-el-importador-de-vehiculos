import Image from 'next/image'
import { Phone, MessageCircle, Globe } from 'lucide-react'

// Datos de identidad del asesor autenticado (el que transmite). NO es dato
// sensible → CTA, no se enmascara.
export interface LiveAdvisor {
  fullName: string
  phone: string | null
  website: string | null
  handle: string | null
  ig: string | null
  tiktok: string | null
  wa: string | null
  x: string | null
  fb: string | null
  yt: string | null
}

// Construye un href absoluto: si el valor ya es URL, lo usa; si no, lo antepone
// con la base de la red.
function socialHref(base: string, value: string): string {
  const v = value.trim()
  if (/^https?:\/\//i.test(v)) {
    return v
  }
  return base + v.replace(/^@/, '')
}

function waHref(value: string): string {
  const v = value.trim()
  if (/^https?:\/\//i.test(v)) {
    return v
  }
  return `https://wa.me/${v.replace(/[^\d]/g, '')}`
}

const chip =
  'inline-flex items-center gap-1 rounded-full border border-(--color-line) bg-(--color-surface) px-2 py-1 text-[11px] font-medium text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)'

export function LiveMarketing({ advisor }: { advisor: LiveAdvisor }) {
  const socials: {
    key: string
    href: string
    content: React.ReactNode
    label: string
  }[] = []
  if (advisor.ig) {
    socials.push({
      key: 'ig',
      href: socialHref('https://instagram.com/', advisor.ig),
      content: 'IG',
      label: 'Instagram',
    })
  }
  if (advisor.tiktok) {
    socials.push({
      key: 'tiktok',
      href: socialHref('https://tiktok.com/@', advisor.tiktok),
      content: 'TikTok',
      label: 'TikTok',
    })
  }
  if (advisor.yt) {
    socials.push({
      key: 'yt',
      href: socialHref('https://youtube.com/', advisor.yt),
      content: 'YouTube',
      label: 'YouTube',
    })
  }
  if (advisor.fb) {
    socials.push({
      key: 'fb',
      href: socialHref('https://facebook.com/', advisor.fb),
      content: 'Facebook',
      label: 'Facebook',
    })
  }
  if (advisor.x) {
    socials.push({
      key: 'x',
      href: socialHref('https://x.com/', advisor.x),
      content: 'X',
      label: 'X',
    })
  }
  if (advisor.website) {
    socials.push({
      key: 'web',
      href: socialHref('https://', advisor.website),
      content: (
        <>
          <Globe size={13} /> Web
        </>
      ),
      label: 'Web',
    })
  }

  return (
    <div className="space-y-2 border-t border-(--color-line) bg-(--color-surface-2) px-3 py-3">
      {/* Logo pulsante */}
      <div className="live-logo-pulse flex justify-center">
        <Image
          className="block h-auto w-30 dark:hidden"
          src="/img/logo-text.png"
          alt="Logo"
          width={120}
          height={32}
        />
        <Image
          className="hidden h-auto w-30 dark:block"
          src="/img/logo-text-dark.png"
          alt="Logo"
          width={120}
          height={30}
        />
      </div>

      {/* Nombre del asesor */}
      <p className="text-center text-sm font-semibold text-foreground">
        {advisor.fullName}
      </p>

      {/* Teléfono / WhatsApp como CTA */}
      {(advisor.phone || advisor.wa) && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {advisor.phone && (
            <a
              href={`tel:${advisor.phone.replace(/\s+/g, '')}`}
              className={chip}
            >
              <Phone size={13} /> {advisor.phone}
            </a>
          )}
          {advisor.wa && (
            <a
              href={waHref(advisor.wa)}
              target="_blank"
              rel="noopener noreferrer"
              className={chip}
            >
              <MessageCircle size={13} /> WhatsApp
            </a>
          )}
        </div>
      )}

      {/* Redes */}
      {socials.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {socials.map((s) => (
            <a
              key={s.key}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={s.label}
              className={chip}
            >
              {s.content}
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

import { ThemeToggle } from '@/components/layout/theme-toggle'
import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { authLinkRedirectFromRoot } from '@/features/auth/lib/invitation'

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // Si Auth no reconoce el `redirectTo` de una invitación o de una recuperación de contraseña cae a la Site URL: el enlace llega
  // acá, con el token, y se lo reenvía a su pantalla.
  const toLinkPage = authLinkRedirectFromRoot(await searchParams)
  if (toLinkPage) {
    redirect(toLinkPage)
  }

  return (
    <main
      className="relative flex min-h-screen flex-col items-center justify-center px-6"
      style={{ backgroundColor: 'var(--color-paper)' }}
    >
      {/* Subtle radial glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-120 w-120 rounded-full opacity-[0.07] blur-3xl"
          style={{ backgroundColor: 'var(--color-copper)' }}
        />
      </div>

      {/* Card */}
      <div
        className="fade-up relative z-10 flex flex-col items-center gap-8 rounded-2xl border p-10 text-center shadow-theme-lg"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-line)',
          maxWidth: 400,
          width: '100%',
        }}
      >
        <ThemeToggle />
        {/* Logo */}
        <div className="relative h-9 w-44">
          <Image
            src="/img/logo-text.png"
            alt="El Importador"
            fill
            className="object-contain dark:hidden"
            priority
          />
          <Image
            src="/img/logo-text-dark.png"
            alt="El Importador"
            fill
            className="hidden object-contain dark:block"
            priority
          />
        </div>

        {/* Copy */}
        <div className="flex flex-col gap-2">
          <span className="kicker">CRM · Gestión de vehículos</span>
          <p
            className="text-sm leading-relaxed"
            style={{ color: 'var(--color-ink-faint)' }}
          >
            Lleva el control de leads, inventario y cotizaciones desde un solo
            lugar.
          </p>
        </div>

        {/* CTA */}
        <Link
          href="/auth/login"
          className="btn btn-copper w-full py-2.5 text-sm"
        >
          Entrar al sistema
        </Link>
      </div>

      {/* Footer */}
      <p
        className="fade-up mt-8 text-xs"
        style={{
          color: 'var(--color-ink-faint)',
          animationDelay: '80ms',
        }}
      >
        © {new Date().getFullYear()} El Importador · Todos los derechos
        reservados
      </p>
    </main>
  )
}

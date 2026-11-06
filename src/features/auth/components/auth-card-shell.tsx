import { Logo } from '@/components/ui/logo'
import { ThemeToggle } from '@/components/layout/theme-toggle'

/**
 * El cascarón de las pantallas públicas de auth que se abren desde un correo o desde el login (invitación, pedir el enlace de
 * recuperación, restablecer): logo, tema y una tarjeta con título. Sin `layout.tsx` en `(auth)`, cada página lo repetía.
 */
export function AuthCardShell({
  kicker,
  title,
  children,
}: {
  kicker: string
  title: string
  children: React.ReactNode
}) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 py-16">
      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>

        <div className="overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) shadow-2xl">
          <div className="border-b border-(--color-line) bg-(--color-surface-2) px-8 py-5">
            <p className="kicker">{kicker}</p>
            <h1 className="mt-1 text-xl font-bold">{title}</h1>
          </div>
          <div className="px-8 py-7">{children}</div>
        </div>
      </div>
    </main>
  )
}

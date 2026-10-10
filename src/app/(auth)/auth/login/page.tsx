import { Suspense } from 'react'
import type { Metadata } from 'next'
import { Logo } from '@/components/ui/logo'
import { AdvisorLoginForm } from '../../../../features/auth/components/panel-form'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata: Metadata = {
  title: 'Acceso asesores — Importadora',
  description:
    'Panel de acceso para asesores. Ingresa con tu correo o cuenta Google.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      'max-video-preview': -1,
      'max-image-preview': 'none',
      'max-snippet': -1,
    },
  },
}

export default async function PanelLoginPage() {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (user) {
    redirect('/dashboard')
  }

  const { data } = await supabase.rpc('get_registration_open')
  const registrationOpen = data ?? false

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 py-16">
      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="pointer-events-none absolute -right-40 -top-40 h-125 w-125 rounded-full bg-brand-500/8 blur-3xl" />
      <div className="pointer-events-none absolute -left-32 bottom-0 h-87.5 w-87.5 rounded-full bg-brand-400/5 blur-3xl" />

      <div
        className="relative z-10 w-full max-w-md"
        style={{ animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both' }}
      >
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>

        <div className="overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) shadow-2xl">
          <div className="border-b border-(--color-line) bg-(--color-surface-2) px-8 py-5">
            <p className="kicker">Asesores</p>
            <h1 className="mt-1 text-xl font-bold">Acceso al panel</h1>
          </div>

          <div className="px-8 py-7">
            <Suspense fallback={<div className="h-60" />}>
              <AdvisorLoginForm registrationOpen={registrationOpen} />
            </Suspense>
          </div>
        </div>
      </div>
    </main>
  )
}

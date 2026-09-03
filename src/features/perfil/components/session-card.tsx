'use client'

import { useRef } from 'react'
import { LogOut } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { ThemeSegmented } from '@/components/layout/theme-segmented'

/**
 * Card "Sesión": selector de tema + cerrar sesión. El logout pega al mismo
 * `/auth/signout` que usa `TopbarApp` (mismo `<form method="post">`) —
 * solo cambia la confirmación, que acá usa `useConfirm()` en vez del modal
 * manual inline del topbar.
 */
export function SessionCard() {
  const { confirm, dialog } = useConfirm()
  const formRef = useRef<HTMLFormElement>(null)

  async function handleSignOut() {
    const ok = await confirm('Vas a ser desconectado de tu cuenta.', {
      title: '¿Cerrar sesión?',
      confirmLabel: 'Cerrar sesión',
    })
    if (ok) {
      formRef.current?.requestSubmit()
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg) shadow-theme-sm">
      <div className="border-b border-(--color-line) bg-(--color-surface) px-4.5 py-3.5">
        <p className="text-[13px] font-semibold">Sesión</p>
      </div>
      <div className="space-y-3.5 p-4.5">
        <div>
          <p className="mb-1.5 text-xs text-(--color-ink-soft)">Tema</p>
          <ThemeSegmented />
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="btn inline-flex items-center justify-center gap-1.5 border border-(--color-rust)/30 bg-(--color-rust-soft) text-(--color-rust-ink)"
        >
          <LogOut size={14} />
          Cerrar sesión
        </button>
        <form
          ref={formRef}
          action="/auth/signout"
          method="post"
          className="hidden"
        />
      </div>
      {dialog}
    </div>
  )
}

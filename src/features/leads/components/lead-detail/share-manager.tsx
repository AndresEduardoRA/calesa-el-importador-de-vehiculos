'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, X, UserPlus } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { Profile } from '@/types/database'
import type { ActionResult } from '@/features/leads/types'

export function ShareManager({
  advisors: initialAdvisors,
  sharedWith: initialSharedWith,
  onShare,
  onUnshare,
}: {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  sharedWith: { advisor_id: string; name: string }[]
  onShare: (advisorId: string) => Promise<ActionResult>
  onUnshare: (advisorId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [sharedWith, setSharedWith] = useState(initialSharedWith)
  const [candidates, setCandidates] = useState(initialAdvisors)

  async function share(advisorId: string) {
    const picked = candidates.find((a) => a.id === advisorId)
    if (!picked) {
      return
    }
    setSharedWith((prev) => [
      ...prev,
      { advisor_id: advisorId, name: picked.full_name },
    ])
    setCandidates((prev) => prev.filter((a) => a.id !== advisorId))
    setBusy(true)
    const res = await onShare(advisorId)
    setBusy(false)
    if (res.error) {
      setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId))
      setCandidates((prev) =>
        [...prev, picked].sort((a, b) =>
          a.full_name.localeCompare(b.full_name),
        ),
      )
      toast.error(res.error)
      return
    }
    toast.success('Acceso compartido')
    setPicking(false)
    router.refresh()
  }

  async function unshare(advisorId: string) {
    const removed = sharedWith.find((s) => s.advisor_id === advisorId)
    if (!removed) {
      return
    }
    setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId))
    setCandidates((prev) =>
      [...prev, { id: advisorId, full_name: removed.name }].sort((a, b) =>
        a.full_name.localeCompare(b.full_name),
      ),
    )
    setBusy(true)
    const res = await onUnshare(advisorId)
    setBusy(false)
    if (res.error) {
      setSharedWith((prev) => [...prev, removed])
      setCandidates((prev) => prev.filter((a) => a.id !== advisorId))
      toast.error(res.error)
      return
    }
    toast.success('Acceso revocado')
    router.refresh()
  }

  return (
    <div className="space-y-2">
      {sharedWith.length > 0 ? (
        <ul className="space-y-1.5">
          {sharedWith.map((s) => (
            <li
              key={s.advisor_id}
              className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
            >
              {s.name}
              <button
                onClick={() => unshare(s.advisor_id)}
                disabled={busy}
                className="text-(--color-ink-faint) hover:text-(--color-rust)"
                aria-label="Quitar acceso"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          No compartido con nadie.
        </p>
      )}

      <button onClick={() => setPicking(true)} className="btn btn-ghost btn-sm">
        <UserPlus size={14} /> Compartir con asesor
      </button>

      <Modal
        open={picking}
        onClose={() => setPicking(false)}
        title="Compartir con asesor"
        size="sm"
      >
        <div className="max-h-64 overflow-y-auto">
          {candidates.length === 0 ? (
            <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
              No hay más asesores disponibles.
            </p>
          ) : (
            candidates.map((a) => (
              <button
                key={a.id}
                onClick={() => share(a.id)}
                disabled={busy}
                className="flex w-full items-center gap-2 rounded px-2 py-2.5 text-left text-sm hover:bg-(--color-surface-2)"
              >
                {busy && (
                  <Loader2
                    size={13}
                    className="animate-spin text-(--color-ink-faint)"
                  />
                )}
                {a.full_name}
              </button>
            ))
          )}
        </div>
      </Modal>
    </div>
  )
}

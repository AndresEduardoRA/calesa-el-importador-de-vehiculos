'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import type { EquipoActionResult } from '@/features/configuracion/actions/equipo-actions'
import type { Profile } from '@/types/database'

/** Ex-mitad "El Importador" de `usuarios/components/advisor-reassign.tsx`, ahora en un modal en vez de una sección siempre visible. */
export function ImporterModal({
  open,
  onClose,
  advisors,
  currentImporterId,
  onSetImporter,
}: {
  open: boolean
  onClose: () => void
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  currentImporterId: string | null
  onSetImporter: (profileId: string | null) => Promise<EquipoActionResult>
}) {
  const router = useRouter()
  const [value, setValue] = useState(currentImporterId ?? '')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function handleSave() {
    setSaving(true)
    setMsg(null)
    const res = await onSetImporter(value || null)
    setSaving(false)
    if (res.error) {
      setMsg(res.error)
      return
    }
    setMsg('Guardado.')
    router.refresh()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="El Importador"
      subtitle="Perfil receptor de leads"
      size="sm"
    >
      <p className="mb-3 text-xs text-(--color-ink-soft)">
        Al dar de baja un asesor, sus leads se transfieren a este perfil. Si no
        se define, se usa el dueño más antiguo.
      </p>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Perfil receptor">
            <select
              className="select"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            >
              <option value="">— Usar dueño por antigüedad —</option>
              {advisors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="btn btn-copper btn-sm shrink-0"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          Guardar
        </button>
      </div>
      {msg && <p className="mt-2 text-xs text-(--color-ink-soft)">{msg}</p>}
    </Modal>
  )
}

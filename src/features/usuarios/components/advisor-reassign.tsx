'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, UserMinus, Settings2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import type { Profile } from '@/types/database'

type ActionResult = {
  ok?: boolean
  error?: string
  result?: { leads_transferred: number }
}

export function AdvisorReassignPanel({
  advisors,
  currentImporterId,
  onReassign,
  onSetImporter,
}: {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  currentImporterId: string | null
  onReassign: (
    advisorId: string,
    toAdvisorId: string | null,
  ) => Promise<ActionResult>
  onSetImporter: (profileId: string | null) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [importerSaving, setImporterSaving] = useState(false)
  const [importerVal, setImporterVal] = useState(currentImporterId ?? '')
  const [importerMsg, setImporterMsg] = useState<string | null>(null)

  const [selectedAdvisor, setSelectedAdvisor] = useState('')
  const [targetAdvisor, setTargetAdvisor] = useState('')
  const [reassignSaving, setReassignSaving] = useState(false)
  const [reassignMsg, setReassignMsg] = useState<{
    ok?: boolean
    text: string
  } | null>(null)

  async function handleSaveImporter() {
    setImporterSaving(true)
    setImporterMsg(null)
    const res = await onSetImporter(importerVal || null)
    setImporterSaving(false)
    if (res.error) {
      setImporterMsg(res.error)
      return
    }
    setImporterMsg('Guardado.')
    router.refresh()
  }

  async function handleReassign() {
    if (!selectedAdvisor) {
      return
    }
    setReassignSaving(true)
    setReassignMsg(null)
    const res = await onReassign(selectedAdvisor, targetAdvisor || null)
    setReassignSaving(false)
    if (res.error) {
      setReassignMsg({ text: res.error })
      return
    }
    setReassignMsg({
      ok: true,
      text: `Reasignados ${res.result?.leads_transferred ?? 0} lead(s) correctamente.`,
    })
    setSelectedAdvisor('')
    setTargetAdvisor('')
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {/* Importer profile */}
      <div className="rounded-xl border border-(--color-line) p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Settings2 size={15} className="text-(--color-copper)" />
          El Importador (perfil receptor)
        </h3>
        <p className="mb-3 text-xs text-(--color-ink-soft)">
          Al dar de baja un asesor, sus leads se transfieren a este perfil. Si
          no se define, se usa el dueño más antiguo.
        </p>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Perfil receptor">
              <select
                className="select"
                value={importerVal}
                onChange={(e) => setImporterVal(e.target.value)}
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
            onClick={handleSaveImporter}
            disabled={importerSaving}
            className="btn btn-copper btn-sm shrink-0"
          >
            {importerSaving && <Loader2 size={13} className="animate-spin" />}
            Guardar
          </button>
        </div>
        {importerMsg && (
          <p className="mt-1 text-xs text-(--color-ink-soft)">{importerMsg}</p>
        )}
      </div>

      {/* Reassign advisor */}
      <div className="rounded-xl border border-(--color-line) p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <UserMinus size={15} className="text-(--color-rust)" />
          Dar de baja / Reasignar asesor
        </h3>
        <p className="mb-3 text-xs text-(--color-ink-soft)">
          Transfiere todos los leads activos del asesor saliente al importador
          (o al perfil elegido) y revoca sus accesos.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Asesor saliente *">
            <select
              className="select"
              value={selectedAdvisor}
              onChange={(e) => setSelectedAdvisor(e.target.value)}
            >
              <option value="">— Elegir asesor —</option>
              {advisors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Destino (opcional)">
            <select
              className="select"
              value={targetAdvisor}
              onChange={(e) => setTargetAdvisor(e.target.value)}
            >
              <option value="">— Usar El Importador —</option>
              {advisors
                .filter((a) => a.id !== selectedAdvisor)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name}
                  </option>
                ))}
            </select>
          </Field>
        </div>
        {reassignMsg && (
          <p
            className={`mt-2 text-xs ${reassignMsg.ok ? 'text-(--color-pine)' : 'text-(--color-rust)'}`}
          >
            {reassignMsg.text}
          </p>
        )}
        <button
          type="button"
          onClick={handleReassign}
          disabled={!selectedAdvisor || reassignSaving}
          className="btn btn-sm mt-3"
          style={{
            background: 'var(--color-rust)',
            color: '#fff',
            opacity: !selectedAdvisor ? 0.5 : 1,
          }}
        >
          {reassignSaving && <Loader2 size={13} className="animate-spin" />}
          Reasignar y dar de baja
        </button>
      </div>
    </div>
  )
}

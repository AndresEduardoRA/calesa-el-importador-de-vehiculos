'use client'

import { useId, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { useConfirm } from '@/components/ui/use-confirm'
import { acceptForMimeTypes } from '@/features/configuracion/lib/document-mime-groups'
import {
  formatRequirementCaption,
  requirementProgress,
  requirementsForNextPhases,
  validateDocumentFile,
  waitsForNextPhases,
  warnIfOverCap,
  type DocumentRequirement,
  type DocumentTypeOption,
  type PartDocument,
  type ProjectWait,
} from '../../../lib/item-documents'
import {
  deletePartDocument,
  fetchPartDocumentUrl,
  setPartDocumentStatus,
  uploadPartDocument,
} from '../../../queries/item-documents.client'
import type { PartTransition, PedidoState, ProjectItem } from '../../../types'
import { DocumentFileRow } from './document-file-row'
import { DocumentRequirementRow } from './document-requirement-row'
import { DocumentUploadForm, type StagedFile } from './document-upload-form'

const DEFAULT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif'

/** El tipo para el que está abierto el formulario de subida (y su requisito, si lo hay). */
interface OpenForm {
  typeId: string
  typeName: string
  requirement: DocumentRequirement | null
}

/**
 * Los documentos de **un repuesto**, en el drawer: lo que pide la próxima fase
 * (con «PDF · 2 a 4» y cuánto hay aprobado), los archivos de cada tipo, y —con
 * `parts.document.write`— subir, aprobar, rechazar y borrar.
 *
 * Es el dueño del estado de la subida: qué tipo tiene el formulario abierto, qué
 * archivos están elegidos y cuál acción está en vuelo. Los archivos elegidos viven
 * **acá** y se suben al confirmar (capa 1 de .claude/rules/imagenes.md); lo que pasa después —el
 * rollback, el refcount— es de `queries/item-documents.client.ts`.
 *
 * **Qué se ve de «la próxima fase»**: los requisitos de documento de cada fase a la
 * que el repuesto puede ir desde donde está (`requirementsForNextPhases`). Con un
 * flujo lineal es una sola; si hay varias con requisitos, cada una es un grupo. Los
 * archivos de un tipo que ninguna pide van en «Otros documentos».
 */
export function ItemDocumentsPanel({
  projectId,
  item,
  states,
  transitions,
  requirements,
  waits = [],
  documentTypes,
  documents,
  canWrite,
  onChanged,
}: {
  projectId: string
  item: ProjectItem
  states: readonly PedidoState[]
  transitions: readonly PartTransition[]
  requirements: readonly DocumentRequirement[]
  /** Las esperas de las fases al vehículo del proyecto (E2): lo que la base evalúa al entrar. */
  waits?: readonly ProjectWait[]
  documentTypes: readonly DocumentTypeOption[]
  /** Los archivos de ESTE repuesto. */
  documents: readonly PartDocument[]
  canWrite: boolean
  /** Algo cambió en el servidor: hay que releer. */
  onChanged: () => void
}) {
  const { confirm, dialog } = useConfirm()
  const otherSelectId = useId()
  const [form, setForm] = useState<OpenForm | null>(null)
  const [staged, setStaged] = useState<StagedFile[]>([])
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [otherTypeId, setOtherTypeId] = useState('')

  const groups = useMemo(
    () =>
      requirementsForNextPhases(
        item.stateId,
        states,
        transitions,
        requirements,
      ),
    [item.stateId, states, transitions, requirements],
  )
  const waitGroups = useMemo(
    () => waitsForNextPhases(item.stateId, states, transitions, waits),
    [item.stateId, states, transitions, waits],
  )
  const requiredTypeIds = useMemo(
    () =>
      new Set(
        groups.flatMap((g) => g.requirements.map((r) => r.documentTypeId)),
      ),
    [groups],
  )
  const typeName = (id: string) =>
    documentTypes.find((t) => t.id === id)?.name ??
    requirements.find((r) => r.documentTypeId === id)?.documentTypeName ??
    'Documento'
  const others = documents.filter((d) => !requiredTypeIds.has(d.documentTypeId))

  function openForm(next: OpenForm) {
    setForm(next)
    setStaged([])
  }

  function closeForm() {
    setForm(null)
    setStaged([])
  }

  function pick(files: File[]) {
    if (!form) {
      return
    }
    setStaged((prev) => [
      ...prev,
      ...files.map((file) => ({
        key: crypto.randomUUID(),
        file,
        error: validateDocumentFile(file, form.requirement),
      })),
    ])
  }

  async function submit() {
    if (!form || uploading) {
      return
    }
    const todo = staged.filter((s) => s.error == null)
    if (todo.length === 0) {
      return
    }
    setUploading(true)
    const failed: StagedFile[] = []
    let uploaded = 0
    // De a uno: si algo falla a mitad, lo ya subido es un documento válido y lo que
    // falló queda a la vista para reintentar.
    for (const s of todo) {
      const result = await uploadPartDocument({
        projectId,
        itemId: item.id,
        documentTypeId: form.typeId,
        file: s.file,
        requirement: form.requirement,
      })
      if (result.error) {
        failed.push({ ...s, error: result.error })
      } else {
        uploaded += 1
      }
    }
    setUploading(false)
    if (uploaded > 0) {
      toast.success(
        uploaded === 1 ? 'Archivo subido.' : `${uploaded} archivos subidos.`,
      )
      onChanged()
    }
    // Quedan a la vista los que fallaron (con su motivo) y los inválidos (con el
    // suyo): nada se descarta en silencio. Sin restos, el formulario se cierra.
    const remaining = [...failed, ...staged.filter((s) => s.error != null)]
    if (remaining.length === 0) {
      closeForm()
    } else {
      setStaged(remaining)
    }
  }

  async function review(doc: PartDocument, status: 'approved' | 'rejected') {
    setBusyId(doc.id)
    const result = await setPartDocumentStatus(doc.id, status)
    setBusyId(null)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success(
      status === 'approved' ? 'Documento aprobado.' : 'Documento rechazado.',
    )
    onChanged()
  }

  async function remove(doc: PartDocument) {
    const ok = await confirm(
      `¿Borrar «${doc.filename ?? 'este archivo'}»? Deja de contar para los requisitos; el archivo se conserva como respaldo.`,
      { title: 'Borrar documento', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    setBusyId(doc.id)
    const result = await deletePartDocument(doc.id)
    setBusyId(null)
    if (result.error) {
      toastError(result.error)
      return
    }
    toast.success('Documento borrado.')
    onChanged()
  }

  async function open(doc: PartDocument) {
    const result = await fetchPartDocumentUrl(doc.id)
    if (result.error || !result.url) {
      toast.error(result.error ?? 'No se pudo abrir el archivo.')
      return
    }
    window.open(result.url, '_blank', 'noopener,noreferrer')
  }

  function fileList(list: readonly PartDocument[]) {
    if (list.length === 0) {
      return null
    }
    return (
      <ul className="m-0 mt-2 list-none p-0">
        {list.map((d) => (
          <DocumentFileRow
            key={d.id}
            doc={d}
            canWrite={canWrite}
            busy={busyId === d.id}
            onOpen={(doc) => void open(doc)}
            onReview={(doc, status) => void review(doc, status)}
            onDelete={(doc) => void remove(doc)}
          />
        ))}
      </ul>
    )
  }

  function uploadForm(of: OpenForm) {
    const progress = of.requirement
      ? requirementProgress(of.requirement, documents)
      : null
    const uploadable = staged.filter((s) => s.error == null).length
    return (
      <DocumentUploadForm
        typeName={of.typeName}
        accept={
          acceptForMimeTypes(of.requirement?.allowedMimeTypes ?? null) ??
          DEFAULT_ACCEPT
        }
        captionHint={
          of.requirement ? formatRequirementCaption(of.requirement) : null
        }
        staged={staged}
        warning={
          of.requirement && progress
            ? warnIfOverCap(of.requirement, progress, uploadable)
            : null
        }
        uploading={uploading}
        onPick={pick}
        onRemove={(key) =>
          setStaged((prev) => prev.filter((s) => s.key !== key))
        }
        onSubmit={() => void submit()}
        onCancel={closeForm}
      />
    )
  }

  const pickableTypes = documentTypes
  const nothingToShow =
    groups.length === 0 && documents.length === 0 && !canWrite

  return (
    <section aria-label="Documentos" className="space-y-4">
      <h3 className="m-0 text-[11px] font-semibold tracking-[0.08em] text-(--color-ink-faint) uppercase">
        Documentos
      </h3>

      {nothingToShow && (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          Este repuesto no tiene documentos.
        </p>
      )}

      {waitGroups.map((g) => (
        <div key={`espera-${g.state.id}`} className="space-y-2">
          <p className="m-0 text-[12.5px] text-(--color-ink-soft)">
            Espera para pasar a <strong>«{g.state.name}»</strong>
          </p>
          <ul className="m-0 list-none space-y-1.5 p-0">
            {g.waits.map((w) => (
              <li
                key={w.label}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5 text-[13px] ${
                  w.met || !w.isBlocking
                    ? 'border-(--color-line) bg-(--color-surface)'
                    : 'border-(--color-rust-ink)/35 bg-(--color-rust-soft)'
                }`}
              >
                <span className="text-(--color-ink)">{w.label}</span>
                <span
                  className={`shrink-0 text-[10.5px] font-semibold tracking-[0.09em] uppercase ${
                    w.met
                      ? 'text-(--color-pine-ink)'
                      : w.isBlocking
                        ? 'text-(--color-rust-ink)'
                        : 'text-(--color-ink-faint)'
                  }`}
                >
                  {w.met ? 'Cumplida' : w.isBlocking ? 'Frena' : 'Solo avisa'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {groups.length === 0 && (documents.length > 0 || canWrite) && (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          La próxima fase no pide documentos.
        </p>
      )}

      {groups.map((g) => (
        <div key={g.state.id} className="space-y-2">
          <p className="m-0 text-[12.5px] text-(--color-ink-soft)">
            Para pasar a <strong>«{g.state.name}»</strong>
          </p>
          <ul className="m-0 list-none space-y-2 p-0">
            {g.requirements.map((r) => {
              const progress = requirementProgress(r, documents)
              const ofType = documents.filter(
                (d) => d.documentTypeId === r.documentTypeId,
              )
              const formOpen =
                form?.typeId === r.documentTypeId &&
                form.requirement?.stateId === r.stateId
              return (
                <DocumentRequirementRow
                  key={`${r.stateId}-${r.documentTypeId}`}
                  requirement={r}
                  progress={progress}
                  canWrite={canWrite}
                  formOpen={formOpen}
                  onAdd={() =>
                    openForm({
                      typeId: r.documentTypeId,
                      typeName: r.documentTypeName,
                      requirement: r,
                    })
                  }
                >
                  {fileList(ofType)}
                  {formOpen && form && uploadForm(form)}
                </DocumentRequirementRow>
              )
            })}
          </ul>
        </div>
      ))}

      {(others.length > 0 || canWrite) && (
        <div className="space-y-2">
          <p className="m-0 text-[12.5px] text-(--color-ink-soft)">
            Otros documentos
          </p>
          {others.length > 0 ? (
            <div className="rounded-lg border border-(--color-line) bg-(--color-surface) px-3 py-1">
              {others.map((d) => (
                <div key={d.id}>
                  <p className="m-0 pt-2 text-[11.5px] text-(--color-ink-faint)">
                    {typeName(d.documentTypeId)}
                  </p>
                  <ul className="m-0 list-none p-0">
                    <DocumentFileRow
                      doc={d}
                      canWrite={canWrite}
                      busy={busyId === d.id}
                      onOpen={(doc) => void open(doc)}
                      onReview={(doc, status) => void review(doc, status)}
                      onDelete={(doc) => void remove(doc)}
                    />
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
              Ninguno todavía.
            </p>
          )}

          {canWrite && (
            <div>
              {form && form.requirement == null ? (
                uploadForm(form)
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-44 flex-1">
                    <label
                      htmlFor={otherSelectId}
                      className="mb-1 block text-[12px] text-(--color-ink-soft)"
                    >
                      Agregar un documento de otro tipo
                    </label>
                    <select
                      id={otherSelectId}
                      value={otherTypeId}
                      onChange={(e) => setOtherTypeId(e.target.value)}
                      className="h-9 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-sm"
                    >
                      <option value="">Elegí el tipo…</option>
                      {pickableTypes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={!otherTypeId}
                    onClick={() => {
                      openForm({
                        typeId: otherTypeId,
                        typeName: typeName(otherTypeId),
                        requirement: null,
                      })
                      setOtherTypeId('')
                    }}
                    className="btn btn-ghost btn-sm"
                  >
                    Agregar
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {dialog}
    </section>
  )
}

'use client'

import { useId, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { useConfirm } from '@/components/ui/use-confirm'
import { acceptForMimeTypes } from '@/features/configuracion/lib/document-mime-groups'
import {
  formatRequirementCaption,
  requirementProgress,
  validateDocumentFile,
  warnIfOverCap,
  type DocumentRequirement,
  type DocumentTypeOption,
} from '@/features/repuestos/lib/item-documents'
import { DocumentFileRow } from '@/features/repuestos/components/proyecto/documentos/document-file-row'
import { DocumentRequirementRow } from '@/features/repuestos/components/proyecto/documentos/document-requirement-row'
import {
  DocumentUploadForm,
  type StagedFile,
} from '@/features/repuestos/components/proyecto/documentos/document-upload-form'
import {
  requirementsForNextPhases,
  type ChinaDocument,
} from '../../../lib/unit-documents'
import {
  deleteChinaDocument,
  fetchChinaDocumentUrl,
  setChinaDocumentStatus,
  uploadChinaDocument,
} from '../../../queries/unit-documents.client'
import type { ChinaState, ChinaTransition } from '../../../types'

const DEFAULT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif'

/** El tipo para el que está abierto el formulario de subida (y su requisito, si lo hay). */
interface OpenForm {
  typeId: string
  typeName: string
  requirement: DocumentRequirement | null
}

/**
 * Los documentos de **una unidad China**, en su ficha (C5, docs/flujos-por-origen.md §2.6): lo que
 * pide la próxima fase (con «PDF · 2 a 4» y cuánto hay aprobado), los archivos de cada tipo y —con
 * `china.document.write`— subir, aprobar, rechazar y borrar. Es la gemela de `ItemDocumentsPanel` de
 * repuestos y **comparte con ella** la fila de archivo, el renglón de requisito y el formulario de
 * subida (presentacionales: los importa de `repuestos`), y la cuenta de cada requisito.
 *
 * Es el dueño del estado de la subida: qué tipo tiene el formulario abierto, qué archivos están
 * elegidos y cuál acción está en vuelo. Los archivos elegidos viven **acá** y se suben al confirmar
 * (capa 1 de CLAUDE.md); lo que pasa después —el rollback, el refcount— es de
 * `queries/unit-documents.client.ts`.
 *
 * **La autoridad es la base**: `change_china_unit_state` cuenta lo mismo al mover. Acá se anticipa.
 */
export function UnitDocumentsCard({
  unitId,
  currentStateId,
  states,
  transitions,
  requirements,
  documentTypes,
  documents,
  canWrite,
}: {
  unitId: string
  currentStateId: string
  states: readonly ChinaState[]
  transitions: readonly ChinaTransition[]
  /** Los requisitos de documento de todas las fases (la configuración es chica y abierta). */
  requirements: readonly DocumentRequirement[]
  /** Los tipos activos del catálogo de China: lo que se ofrece al subir. */
  documentTypes: readonly DocumentTypeOption[]
  /** Los archivos vivos de ESTA unidad. */
  documents: readonly ChinaDocument[]
  canWrite: boolean
}) {
  const router = useRouter()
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
        currentStateId,
        states,
        transitions,
        requirements,
      ),
    [currentStateId, states, transitions, requirements],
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
    // De a uno: si algo falla a mitad, lo ya subido es un documento válido y lo que falló queda a la
    // vista para reintentar.
    for (const s of todo) {
      const result = await uploadChinaDocument({
        unitId,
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
      router.refresh()
    }
    // Quedan a la vista los que fallaron (con su motivo) y los inválidos (con el suyo): nada se
    // descarta en silencio. Sin restos, el formulario se cierra.
    const remaining = [...failed, ...staged.filter((s) => s.error != null)]
    if (remaining.length === 0) {
      closeForm()
    } else {
      setStaged(remaining)
    }
  }

  async function review(doc: ChinaDocument, status: 'approved' | 'rejected') {
    setBusyId(doc.id)
    const result = await setChinaDocumentStatus(doc.id, status)
    setBusyId(null)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success(
      status === 'approved' ? 'Documento aprobado.' : 'Documento rechazado.',
    )
    router.refresh()
  }

  async function remove(doc: ChinaDocument) {
    const ok = await confirm(
      `¿Borrar «${doc.filename ?? 'este archivo'}»? Deja de contar para los requisitos; el archivo se conserva como respaldo.`,
      { title: 'Borrar documento', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    setBusyId(doc.id)
    const result = await deleteChinaDocument(doc.id)
    setBusyId(null)
    if (result.error) {
      toastError(result.error)
      return
    }
    toast.success('Documento borrado.')
    router.refresh()
  }

  async function open(doc: ChinaDocument) {
    const result = await fetchChinaDocumentUrl(doc.id)
    if (result.error || !result.url) {
      toast.error(result.error ?? 'No se pudo abrir el archivo.')
      return
    }
    window.open(result.url, '_blank', 'noopener,noreferrer')
  }

  function fileList(list: readonly ChinaDocument[]) {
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

  const nothingToShow =
    groups.length === 0 && documents.length === 0 && !canWrite

  return (
    <section aria-label="Documentos" className="card space-y-4 p-5">
      <h2 className="m-0 text-sm font-semibold text-(--color-ink)">
        Documentos
      </h2>

      {nothingToShow && (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          Esta unidad no tiene documentos.
        </p>
      )}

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
              ) : documentTypes.length === 0 ? (
                <p className="m-0 text-[12px] text-(--color-ink-faint)">
                  No hay tipos de documento cargados: se crean en «Tipos de
                  documento».
                </p>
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
                      className="select h-9 w-full"
                    >
                      <option value="">Elegí el tipo…</option>
                      {documentTypes.map((t) => (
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

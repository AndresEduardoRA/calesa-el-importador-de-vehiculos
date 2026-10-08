'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { useConfirm, usePrompt } from '@/components/ui/use-confirm'
import {
  isDocumentInForce,
  latestApprovedExpiry,
  type DocumentTypeExpiry,
  type DocumentTypeInfo,
} from '@/features/logistica/lib/document-expiry'
import {
  deleteVehicleDocument,
  setVehicleDocumentClientVisible,
  setVehicleDocumentExpiry,
  setVehicleDocumentStatus,
  uploadVehicleDocument,
} from '@/features/vehiculos/queries/vehicle-documents.client'
import { requestDocumentRenewal } from '@/features/vehiculos/actions/document-renewal-actions'
import { DocumentApproveDialog } from '@/features/vehiculos/components/vehicle-detail/document-approve-dialog'
import { DocumentExpiryDialog } from '@/features/vehiculos/components/vehicle-detail/document-expiry-dialog'
import { DocumentUploadDialog } from '@/features/vehiculos/components/vehicle-detail/document-upload-dialog'
import { DocumentRenewalRequestDialog } from '@/features/vehiculos/components/vehicle-detail/document-renewal-request-dialog'
import type { VehicleDocumentRow } from '@/features/vehiculos/queries/vehicle-logistics'

/**
 * Lo que el hook necesita saber de la pantalla para decidir si aprobar abre un diálogo (paso 4 de
 * «chapería, llegadas y vencimientos») y si subir pide la fecha (paso 5). Sin esto, aprobar y subir
 * son un clic, como siempre.
 */
export interface VehicleDocumentsContext {
  /** Los documentos vivos del vehículo, como los muestra la pantalla. */
  documents?: readonly VehicleDocumentRow[]
  /** Tipos que algún requisito pide como «un archivo» (`oneFileTypeIds`): ahí, aprobar uno nuevo
   *  con otro vigente ofrece «Archivar el anterior». */
  oneFileTypeIds?: ReadonlySet<string>
  /** Paso 5: los tipos por id, con su nombre y si vencen (`documentTypeInfoMap`). Subir un tipo que
   *  vence sin fecha abre `DocumentUploadDialog`; aprobarlo exige la fecha. */
  types?: ReadonlyMap<string, DocumentTypeInfo>
}

interface PendingUpload {
  documentTypeId: string
  documentTypeName: string
  typeExpiry: DocumentTypeExpiry
  file: File | null
  isClientVisible: boolean
  title: string
}

interface PendingRenewalRequest {
  documentTypeId: string
  documentTypeName: string
  expiresOn: string | null
}

/**
 * Subida, revisión y borrado de documentos de un vehículo. Las mutaciones
 * (storage + tabla) viven en `queries/vehicle-documents.client` porque tocan
 * Storage directamente desde el browser — mismo patrón que
 * `use-quote-attachments.ts` en cotizaciones.
 *
 * `onChanged` lo usa el resumen del drawer (fetch cliente propio, no depende
 * de `router.refresh()`); la ficha completa no lo pasa y usa el refresh.
 *
 * Paso 4 (vencimientos): aprobar abre `DocumentApproveDialog` sólo cuando hay algo que mostrar —el
 * documento trae «Vence el», o hay otro aprobado y vigente del mismo tipo en un requisito de un
 * archivo—; si no, sigue siendo un clic. «Corregir vencimiento» abre `DocumentExpiryDialog`.
 *
 * Paso 5 (qué vence): subir un tipo que vence sin «Vence el» no sube todavía: abre
 * `DocumentUploadDialog` con el archivo ya elegido y la fecha prellenada (así valen los botones de un
 * gesto del checklist y del paso guiado). «Renovar» abre el mismo diálogo sin archivo; «Pedir
 * renovación» abre `DocumentRenewalRequestDialog`. Aprobar un tipo que vence siempre pasa por el
 * diálogo, con la fecha obligatoria (la base la exige igual).
 */
export function useVehicleDocuments(
  vehicleId: string,
  onChanged?: (() => void) | undefined,
  context: VehicleDocumentsContext = {},
) {
  const router = useRouter()
  const [uploadingTypeId, setUploadingTypeId] = useState<string | null>(null)
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [approving, setApproving] = useState<{
    document: VehicleDocumentRow
    previous: VehicleDocumentRow | null
  } | null>(null)
  const [correcting, setCorrecting] = useState<VehicleDocumentRow | null>(null)
  const [savingExpiry, setSavingExpiry] = useState(false)
  const [pendingUpload, setPendingUpload] = useState<PendingUpload | null>(null)
  const [renewalRequest, setRenewalRequest] =
    useState<PendingRenewalRequest | null>(null)
  const [requesting, setRequesting] = useState(false)
  const { confirm, dialog: confirmDialog } = useConfirm()
  const { promptText, dialog: promptDialog } = usePrompt()

  function afterChange() {
    if (onChanged) {
      onChanged()
    } else {
      router.refresh()
    }
  }

  function typeInfo(documentTypeId: string): DocumentTypeInfo | null {
    return (
      context.types?.get(documentTypeId) ??
      (() => {
        const d = context.documents?.find(
          (x) => x.document_type_id === documentTypeId,
        )
        return d
          ? { name: d.document_type_name, expiry: d.document_type_expiry }
          : null
      })()
    )
  }

  async function handleUpload(
    documentTypeId: string,
    file: File,
    isClientVisible = false,
    expiresOn: string | null = null,
    issuedOn: string | null = null,
  ): Promise<{ error?: string; documentId?: string }> {
    const info = typeInfo(documentTypeId)
    // Paso 5: un tipo que vence no sube sin «Vence el». El archivo ya elegido espera en el diálogo.
    if (!expiresOn && info?.expiry) {
      setPendingUpload({
        documentTypeId,
        documentTypeName: info.name,
        typeExpiry: info.expiry,
        file,
        isClientVisible,
        title: 'Subir documento',
      })
      return {}
    }
    setUploadingTypeId(documentTypeId)
    const res = await uploadVehicleDocument({
      vehicleId,
      documentTypeId,
      file,
      isClientVisible,
      ...(expiresOn ? { expiresOn } : {}),
      ...(issuedOn ? { issuedOn } : {}),
    })
    setUploadingTypeId(null)
    if (res.error) {
      toast.error(res.error)
      return res
    }
    toast.success('Documento subido')
    afterChange()
    return res
  }

  /** «Renovar» (tipos que vencen en modo «Renovar»): la subida con el tipo ya elegido. */
  function handleRenew(documentTypeId: string) {
    const info = typeInfo(documentTypeId)
    if (!info?.expiry) {
      return
    }
    setPendingUpload({
      documentTypeId,
      documentTypeName: info.name,
      typeExpiry: info.expiry,
      file: null,
      isClientVisible: false,
      title: 'Renovar documento',
    })
  }

  async function confirmPendingUpload(choice: {
    file: File
    expiresOn: string
    issuedOn: string | null
  }) {
    if (!pendingUpload) {
      return
    }
    const res = await handleUpload(
      pendingUpload.documentTypeId,
      choice.file,
      pendingUpload.isClientVisible,
      choice.expiresOn,
      choice.issuedOn,
    )
    if (!res.error) {
      setPendingUpload(null)
    }
  }

  /** «Pedir renovación» (tipos que vencen en modo «Pedir la renovación»). */
  function handleRequestRenewal(documentTypeId: string) {
    const info = typeInfo(documentTypeId)
    if (info?.expiry?.mode !== 'request') {
      return
    }
    setRenewalRequest({
      documentTypeId,
      documentTypeName: info.name,
      expiresOn: latestApprovedExpiry(context.documents ?? [], documentTypeId),
    })
  }

  async function confirmRenewalRequest(choice: {
    recipientId: string
    recipientName: string
    note: string
  }) {
    if (!renewalRequest) {
      return
    }
    setRequesting(true)
    const res = await requestDocumentRenewal(
      vehicleId,
      renewalRequest.documentTypeId,
      choice.recipientId,
      choice.note,
    )
    setRequesting(false)
    if ('error' in res) {
      toast.error(res.error)
      return
    }
    setRenewalRequest(null)
    if (res.notified) {
      toast.success(
        `Le pediste la renovación a ${choice.recipientName} · quedó en la Bitácora`,
      )
    } else {
      toast.info(
        `Ya se lo habías pedido a ${choice.recipientName} en las últimas 24 h: no se repite el aviso.`,
      )
    }
    afterChange()
  }

  /** El aprobado y vigente del mismo tipo que quedaría de más si se aprueba `document`. */
  function previousInForce(
    document: VehicleDocumentRow,
  ): VehicleDocumentRow | null {
    if (!context.oneFileTypeIds?.has(document.document_type_id)) {
      return null
    }
    return (
      context.documents?.find(
        (d) =>
          d.id !== document.id &&
          d.document_type_id === document.document_type_id &&
          d.status === 'approved' &&
          isDocumentInForce(d.expires_on),
      ) ?? null
    )
  }

  /**
   * Al rechazar, pide el motivo antes de mutar (2.4.3 del rediseño de
   * logística) — un `notes` vacío se guarda como `undefined`, no como cadena
   * vacía, y cancelar el prompt no llama a la mutación.
   */
  async function handleReview(id: string, status: 'approved' | 'rejected') {
    let notes: string | undefined
    if (status === 'rejected') {
      const reason = await promptText('Motivo del rechazo', {
        title: 'Rechazar documento',
        placeholder: 'Ej: DUI ilegible',
        confirmLabel: 'Rechazar',
      })
      // Cancelar (`null`) y enviar vacío (`''`) no rechazan: el motivo se pide.
      if (!reason) {
        return
      }
      notes = reason
    } else {
      const document = context.documents?.find((d) => d.id === id)
      const previous = document ? previousInForce(document) : null
      if (
        document &&
        (document.expires_on != null ||
          previous ||
          document.document_type_expiry != null)
      ) {
        setApproving({ document, previous })
        return
      }
    }
    setReviewingId(id)
    const res = await setVehicleDocumentStatus(id, status, notes)
    setReviewingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      status === 'approved' ? 'Documento aprobado' : 'Documento rechazado',
    )
    afterChange()
  }

  /** Aprobar desde el diálogo: el nuevo primero (con la fecha si cambió) y DESPUÉS el anterior. */
  async function confirmApprove({
    expiresOn,
    archivePreviousId,
  }: {
    expiresOn: string | null
    archivePreviousId: string | null
  }) {
    if (!approving) {
      return
    }
    const { document } = approving
    setReviewingId(document.id)
    const res = await setVehicleDocumentStatus(
      document.id,
      'approved',
      undefined,
      expiresOn === document.expires_on ? undefined : expiresOn,
    )
    if (res.error) {
      setReviewingId(null)
      toast.error(res.error)
      return
    }
    let archived = false
    if (archivePreviousId) {
      const del = await deleteVehicleDocument(archivePreviousId)
      if (del.error) {
        toastError(
          `Se aprobó, pero no se pudo archivar el anterior: ${del.error}`,
        )
      } else {
        archived = true
      }
    }
    setReviewingId(null)
    setApproving(null)
    toast.success(
      archived
        ? 'Documento aprobado · el anterior quedó archivado'
        : 'Documento aprobado',
    )
    afterChange()
  }

  function handleCorrectExpiry(id: string) {
    const document = context.documents?.find((d) => d.id === id)
    if (document) {
      setCorrecting(document)
    }
  }

  async function confirmExpiry(expiresOn: string | null) {
    if (!correcting) {
      return
    }
    setSavingExpiry(true)
    const res = await setVehicleDocumentExpiry(correcting.id, expiresOn)
    setSavingExpiry(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setCorrecting(null)
    toast.success(expiresOn ? 'Vencimiento guardado' : 'Vencimiento quitado')
    afterChange()
  }

  async function handleSetClientVisible(id: string, visible: boolean) {
    const res = await setVehicleDocumentClientVisible(id, visible)
    if (res.error) {
      toast.error(res.error)
      return
    }
    afterChange()
  }

  async function handleDelete(id: string) {
    if (!(await confirm('¿Eliminar este documento?'))) {
      return
    }
    setDeletingId(id)
    const res = await deleteVehicleDocument(id)
    setDeletingId(null)
    if (res.error) {
      toastError(res.error)
      return
    }
    toast.success('Documento eliminado')
    afterChange()
  }

  return {
    uploadingTypeId,
    reviewingId,
    deletingId,
    handleUpload,
    handleReview,
    handleCorrectExpiry,
    handleRenew,
    handleRequestRenewal,
    handleSetClientVisible,
    handleDelete,
    dialog: (
      <>
        {confirmDialog}
        {promptDialog}
        {approving && (
          <DocumentApproveDialog
            document={approving.document}
            previous={approving.previous}
            typeExpiry={approving.document.document_type_expiry}
            busy={reviewingId === approving.document.id}
            onCancel={() => setApproving(null)}
            onConfirm={(choice) => void confirmApprove(choice)}
          />
        )}
        {correcting && (
          <DocumentExpiryDialog
            document={correcting}
            busy={savingExpiry}
            onCancel={() => setCorrecting(null)}
            onSave={(expiresOn) => void confirmExpiry(expiresOn)}
          />
        )}
        {pendingUpload && (
          <DocumentUploadDialog
            title={pendingUpload.title}
            documentTypeName={pendingUpload.documentTypeName}
            typeExpiry={pendingUpload.typeExpiry}
            initialFile={pendingUpload.file}
            busy={uploadingTypeId === pendingUpload.documentTypeId}
            onCancel={() => setPendingUpload(null)}
            onUpload={(choice) => void confirmPendingUpload(choice)}
          />
        )}
        {renewalRequest && (
          <DocumentRenewalRequestDialog
            vehicleId={vehicleId}
            documentTypeName={renewalRequest.documentTypeName}
            expiresOn={renewalRequest.expiresOn}
            busy={requesting}
            onCancel={() => setRenewalRequest(null)}
            onConfirm={(choice) => void confirmRenewalRequest(choice)}
          />
        )}
      </>
    ),
  }
}

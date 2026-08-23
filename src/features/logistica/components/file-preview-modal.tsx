'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, ExternalLink, File, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import {
  fetchLogisticsFileUrl,
  invalidateLogisticsFileUrl,
} from '../queries/logistics-file-url.client'
import { fmtBytes } from './file-card'
import type { LogisticsFileRow, SignedLogisticsFile } from '../types'

/**
 * Cuánto del tiempo restante de una firma se deja pasar antes de renovarla
 * sola. Al 90 % queda un 10 % de colchón: con el TTL de una hora, el refresco
 * ocurre a los ~54 minutos y sobran ~6 para que la request nueva llegue.
 */
const REFRESH_AT = 0.9

/** Piso del temporizador, para no entrar en un bucle de refrescos si por lo
 *  que sea llega una firma casi vencida. */
const MIN_REFRESH_MS = 30_000

/**
 * Previsualización de un archivo del explorador.
 *
 * **La URL se firma acá, al abrir, y no en la grilla**: una página de 24
 * tarjetas no debe gastar 24 firmas que caducan en una hora aunque nadie abra
 * ninguna.
 *
 * **Y una firma caducada no deja la preview rota.** Tres capas:
 *
 * 1. `fetchLogisticsFileUrl` solo reusa una URL cacheada si le quedan más de 5
 *    minutos — abrir el mismo archivo tres horas después refirma.
 * 2. Mientras el modal está abierto, un temporizador al 90 % del tiempo
 *    restante pide una URL nueva y actualiza el `src`. Es el caso real de
 *    "dejé la preview abierta y me fui": se resuelve solo y de forma
 *    determinista, sin depender de que el navegador avise.
 * 3. Si aun así el navegador falla al cargar, `onError` invalida el caché,
 *    refirma y reintenta UNA vez. Si vuelve a fallar, error visible con botón
 *    de reintento — nunca una imagen rota y muda.
 *
 * No usa `PhotoSwipeViewer` (que es lo que abre las fotos de catálogo) porque
 * su `useEffect` tiene deps `[]` y no expone hook de error: no puede cambiar de
 * `src` ni recuperarse de una URL vencida, que es justo lo que acá hace falta.
 */
export function FilePreviewModal({
  file,
  onClose,
}: {
  file: LogisticsFileRow | null
  onClose: () => void
}) {
  const [signed, setSigned] = useState<SignedLogisticsFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const documentId = file?.id ?? null
  /** Qué documento está abierto AHORA. Sin esto, la firma de un archivo que se
   *  cerró rápido puede resolver después de abrir otro y pintar el que no es. */
  const currentIdRef = useRef<string | null>(null)
  /** El reintento por `onError` es uno solo: si la URL recién firmada tampoco
   *  carga, el problema no es la caducidad y reintentar en bucle no ayuda. */
  const retriedRef = useRef(false)

  /** Publica el resultado de una firma, salvo que mientras tanto se haya
   *  abierto otro archivo. */
  const settle = useCallback(
    (id: string, next: SignedLogisticsFile | null, message: string | null) => {
      if (currentIdRef.current !== id) {
        return
      }
      setSigned(next)
      setError(message)
      setLoading(false)
    },
    [],
  )

  /**
   * Pide la firma. No toca el estado de forma sincrónica a propósito: el
   * indicador de carga lo enciende quien llama (el reset derivado al abrir, o
   * el botón de reintento), así el refresco proactivo de la capa 2 pasa en
   * silencio en vez de tapar con un spinner una imagen que se está viendo
   * perfectamente.
   */
  const load = useCallback(
    (id: string, force: boolean) => {
      fetchLogisticsFileUrl(id, { force })
        .then((next) => settle(id, next, null))
        .catch((e: unknown) =>
          settle(
            id,
            null,
            e instanceof Error ? e.message : 'No se pudo abrir el archivo.',
          ),
        )
    },
    [settle],
  )

  // Reset al cambiar de archivo, derivado DURANTE el render y no en un efecto:
  // limpiar el estado del archivo anterior en un `useEffect` haría que el modal
  // se pintara un frame con la URL del archivo que ya no está seleccionado.
  // Mismo criterio que la resincronización de `OperationsBoard`.
  const [openedId, setOpenedId] = useState<string | null>(null)
  if (openedId !== documentId) {
    setOpenedId(documentId)
    setSigned(null)
    setError(null)
    setLoading(documentId != null)
  }

  useEffect(() => {
    currentIdRef.current = documentId
    retriedRef.current = false
    if (!documentId) {
      return
    }
    load(documentId, false)
  }, [documentId, load])

  // Capa 2: renovación proactiva mientras el modal sigue abierto.
  useEffect(() => {
    if (!documentId || !signed) {
      return
    }
    const remaining = signed.expiresAt - Date.now()
    const delay = Math.max(MIN_REFRESH_MS, Math.floor(remaining * REFRESH_AT))
    const timer = setTimeout(() => {
      load(documentId, true)
    }, delay)
    return () => clearTimeout(timer)
  }, [documentId, signed, load])

  // Capa 3: red de seguridad si el navegador no puede cargar el archivo.
  function handleLoadError() {
    if (!documentId || retriedRef.current) {
      setError('No se pudo cargar el archivo.')
      return
    }
    retriedRef.current = true
    setLoading(true)
    invalidateLogisticsFileUrl(documentId)
    load(documentId, true)
  }

  function retry() {
    if (!documentId) {
      return
    }
    retriedRef.current = false
    setLoading(true)
    setError(null)
    invalidateLogisticsFileUrl(documentId)
    load(documentId, true)
  }

  const label = file?.filename ?? 'Archivo'
  const isImage = file?.mimeType?.startsWith('image/') === true
  const isPdf = file?.mimeType === 'application/pdf'

  return (
    <Modal
      open={file != null}
      onClose={onClose}
      title={label}
      size="full"
      noPadding
    >
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-(--color-surface-2) p-4">
        {loading && !signed ? (
          <span className="flex items-center gap-2 text-sm text-(--color-ink-faint)">
            <Loader2 size={16} className="animate-spin" />
            Abriendo…
          </span>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex items-center gap-2 rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
              <AlertTriangle size={15} className="shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={retry}
              className="btn btn-ghost btn-sm"
            >
              Reintentar
            </button>
          </div>
        ) : !signed ? null : isImage ? (
          /* eslint-disable-next-line @next/next/no-img-element -- URL firmada
             de un bucket privado, con dominio y token variables: no puede pasar
             por el optimizador de imágenes de Next. */
          <img
            src={signed.url}
            alt={label}
            onError={handleLoadError}
            // Una carga exitosa rearma el reintento: si más adelante la capa 2
            // renueva la firma y ESA falla, vuelve a haber un intento
            // disponible en vez de quedarse en el error del fallo anterior.
            onLoad={() => {
              retriedRef.current = false
            }}
            className="max-h-full max-w-full object-contain"
          />
        ) : isPdf ? (
          <iframe
            src={signed.url}
            title={label}
            className="h-full w-full rounded border border-(--color-line) bg-(--color-surface)"
          />
        ) : (
          /* Ni imagen ni PDF. El bucket admite `image/heic` y `image/heif`, que
             Chrome y Firefox no renderizan: intentar pintarlos daría una
             pantalla en blanco o una descarga sorpresa. Mejor decir qué es y
             ofrecer abrirlo. */
          <div className="flex flex-col items-center gap-2 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-(--color-surface) text-(--color-ink-faint)">
              <File size={28} />
            </span>
            <p className="text-sm font-semibold">{label}</p>
            <p className="text-xs text-(--color-ink-faint)">
              {file?.mimeType ?? 'Tipo desconocido'} ·{' '}
              {fmtBytes(file?.sizeBytes ?? null)}
            </p>
            <p className="max-w-xs text-xs text-(--color-ink-faint)">
              El navegador no puede mostrar este formato. Abrilo en una pestaña
              nueva para verlo o descargarlo.
            </p>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-(--color-line) px-4 py-3">
        <p className="min-w-0 truncate text-xs text-(--color-ink-faint)">
          {file?.documentTypeName}
          {file?.vehicle ? ` · ${file.vehicle.lot} — ${file.vehicle.name}` : ''}
        </p>
        {signed && (
          <a
            href={signed.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost btn-sm shrink-0"
          >
            <ExternalLink size={14} />
            Abrir en pestaña nueva
          </a>
        )}
      </div>
    </Modal>
  )
}

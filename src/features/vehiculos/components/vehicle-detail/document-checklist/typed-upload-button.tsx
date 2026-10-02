'use client'

import { useRef } from 'react'
import { Loader2, Upload } from 'lucide-react'

/**
 * El botón de subir un documento **de un tipo ya elegido**.
 *
 * Es la plumbing que antes vivía dentro de `DocumentChecklistRow` y que ahora
 * comparten las dos superficies que suben documentos por tipo: el checklist
 * completo y la tarjeta `Ahora` de la página de logística. Se extrajo cuando la
 * segunda apareció, para no tener dos inputs de archivo con dos listas de
 * `accept` que se despeguen con el tiempo.
 *
 * **Un input oculto por botón, y el `documentTypeId` fijo en el `onChange`.**
 * Nunca hay un `<select>` de tipo al lado del archivo (2.4.2 del rediseño de
 * logística): elegir el archivo y elegir para qué sirve en el mismo gesto es
 * cómo se terminan subiendo títulos de propiedad clasificados como facturas.
 *
 * El `accept` es la misma lista que valida `validateVehicleDocumentFile` del
 * lado de la mutación. Acá filtra el diálogo del sistema; la validación de
 * verdad, la que corre igual si alguien arrastra otra cosa, sigue allá.
 */
export function TypedUploadButton({
  documentTypeId,
  label,
  onUpload,
  uploading = false,
  className = 'btn btn-ghost btn-sm',
  icon = false,
  accept,
}: {
  documentTypeId: string
  /** Nodo y no `string`: el checklist antepone «Subir» al nombre del tipo, y
   *  ese nombre se esconde por debajo de `lg` —donde la fila mide 390 px y el
   *  botón se comería el ancho del texto que tiene al lado— sin cambiar una
   *  letra de lo que se lee en escritorio. */
  label: React.ReactNode
  onUpload: (documentTypeId: string, file: File) => void
  uploading?: boolean
  className?: string
  /** Antepone el icono de subida — para botones angostos donde el texto se recorta. */
  icon?: boolean
  /** A6: `acceptForMimeTypes(requirement.allowedMimeTypes)` cuando el requisito
   *  restringe formato. Sin esto cae a la lista fija de siempre. */
  accept?: string
}) {
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept={accept ?? '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif'}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) {
            onUpload(documentTypeId, file)
          }
          // Se limpia para que volver a elegir el MISMO archivo dispare el
          // `change` de nuevo (tras un rechazo, es el caso normal).
          e.target.value = ''
        }}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={uploading}
        className={className}
      >
        {uploading ? (
          <Loader2 size={13} className="animate-spin" aria-hidden />
        ) : icon ? (
          <Upload size={13} aria-hidden />
        ) : null}
        {label}
      </button>
    </>
  )
}

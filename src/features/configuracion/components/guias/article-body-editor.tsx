'use client'

import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { Image } from '@tiptap/extension-image'
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@tiptap/extension-table'
import { X } from 'lucide-react'
import {
  readWebArticleImageDimensions,
  validateWebArticleImageFile,
} from '@/features/configuracion/queries/web-article-cover.client'
import { BodyToolbar } from './body-toolbar'

/**
 * Editor de `web_articles.body_html` (Tiptap). Guarda HTML; la sanitización
 * autoritativa vive en el servidor (`sanitizeArticleHtml` de
 * `@/features/configuracion/lib/web-articles-html.server`), nunca acá.
 *
 * Hermano de `@/components/ui/rich-text-editor.tsx`, no una variante suya:
 * las guías necesitan títulos H2/H3, tabla e imágenes, que ese editor (el de
 * `follow_ups`) no tiene ni puede ganar por efecto colateral — ver
 * docs/DECISIONES.md, 2026-09-15. La barra de botones está alineada 1:1 con
 * el allowlist de `web-articles-html.server.ts`: un formato sin botón acá
 * tampoco sobrevive al guardado (sin cursiva, subrayado, tachado ni código,
 * a propósito: no se pidieron).
 *
 * **Imágenes intercaladas** (commit diferido, igual que la portada de
 * `article-form.tsx`): al insertar —botón, archivo pegado del portapapeles,
 * o el `data:` que llega en un pegado de Word— el `<img>` entra con una URL
 * `blob:` de `URL.createObjectURL(file)` y el archivo ORIGINAL (sin
 * comprimir) queda registrado vía `onRegisterPendingImage` en el
 * `Map<blobUrl, File>` que vive en `article-form.tsx`. Recién al confirmar el
 * formulario se comprimen y suben (`resolveWebArticleBodyImages`) y se
 * reescriben los `src`. Un `<img src>` remoto pegado desde un documento (p.
 * ej. Google Docs) se descarta con un aviso en pantalla: no se descarga ni
 * del browser ni del servidor — ver docs/DECISIONES.md.
 *
 * La superficie editable lleva la clase `cuerpo-guia`: es la única "vista
 * previa" que hay — lo que se ve mientras se tipea es, tal cual, lo que
 * `getHTML()` va a mandar a sanitizar y guardar.
 *
 * Pesado (ProseMirror): importarlo con `next/dynamic` + `ssr: false` desde
 * quien lo use.
 */
export function ArticleBodyEditor({
  value,
  onChange,
  onTextChange,
  onRegisterPendingImage,
  placeholder,
  ariaLabel,
  editable = true,
}: {
  value: string
  onChange: (html: string) => void
  /** `editor.getText()` en cada cambio — para la estimación de lectura en
   * vivo (`computeReadingMinutes`), sin volver a leer HTML del lado cliente. */
  onTextChange?: (text: string) => void
  /** Se llama cada vez que se inserta una imagen nueva en el cuerpo, con el
   * archivo ORIGINAL (sin comprimir) que hay detrás de su `blob:` — quien
   * guarda usa este mapa para subirlas recién al confirmar. */
  onRegisterPendingImage: (blobUrl: string, file: File) => void
  placeholder?: string
  ariaLabel?: string
  /** `false` en la pestaña Sitio: mismo documento de Tiptap, sin barra de
   * formato ni edición. */
  editable?: boolean
}) {
  const [imageError, setImageError] = useState<string | null>(null)
  const [pasteWarning, setPasteWarning] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        italic: false,
        strike: false,
        underline: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true },
      }),
      Image,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder: placeholder ?? '' }),
    ],
    content: value,
    editable,
    // Obligatorio en Next: sin esto Tiptap renderiza en SSR y descuadra la
    // hidratación.
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'cuerpo-guia article-body-editor-content',
        ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
      },
      // Copiar un archivo/captura directo (sin HTML de por medio, p. ej.
      // desde una herramienta de captura de pantalla): llega en
      // `clipboardData.files`, no en `clipboardData.getData('text/html')`.
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          f.type.startsWith('image/'),
        )
        if (files.length === 0) {
          return false
        }
        event.preventDefault()
        for (const file of files) {
          void insertImageFile(file)
        }
        return true
      },
      // Pegado con HTML de por medio (Word, Google Docs...): Word manda la
      // imagen como `<img src="data:...">`; Docs, como una URL remota que
      // expira. Se procesan ACÁ (antes de que Tiptap arme los nodos) para
      // que lo demás del pegado (títulos, negrita, listas) siga su camino
      // normal — este hook solo reescribe/descarta los `<img>`.
      transformPastedHTML: (html) => {
        if (typeof DOMParser === 'undefined') {
          return html
        }
        const doc = new DOMParser().parseFromString(html, 'text/html')
        let strippedRemote = false
        doc.querySelectorAll('img').forEach((img) => {
          const src = img.getAttribute('src') ?? ''
          if (src.startsWith('data:')) {
            const file = dataUrlToFile(src)
            if (file) {
              const blobUrl = URL.createObjectURL(file)
              onRegisterPendingImage(blobUrl, file)
              img.setAttribute('src', blobUrl)
              // El tamaño que traía del documento de origen no corresponde
              // al blob nuevo (puede ser un % o un px de pantalla ajeno):
              // mejor sin atributo que con uno mentiroso.
              img.removeAttribute('width')
              img.removeAttribute('height')
              return
            }
          }
          img.remove()
          strippedRemote = true
        })
        if (strippedRemote) {
          setPasteWarning(true)
        }
        return doc.body.innerHTML
      },
    },
    onUpdate: ({ editor: e }) => {
      onChange(e.getHTML())
      onTextChange?.(e.getText())
    },
    // Sin esto, el hint de minutos de lectura arranca en "≈1 min" al editar
    // una guía existente hasta el primer tipeo: `onUpdate` no dispara solo.
    onCreate: ({ editor: e }) => onTextChange?.(e.getText()),
  })

  // `editable` en la config de `useEditor` solo aplica en la creación: pasar
  // de Escribir a Sitio y volver no recrea el editor (mismo documento, sin
  // remontar — `docs/DECISIONES.md` › «Sitio público y portal»), así que alternar de verdad requiere
  // `setEditable`. El segundo argumento (`emitUpdate = false`) es
  // obligatorio: por defecto emite `update` → `onChange` → `touch()`, y
  // cambiar de pestaña prendería "Cambios sin guardar" sin que nadie haya
  // escrito nada.
  useEffect(() => {
    editor?.setEditable(editable, false)
  }, [editor, editable])

  // Formulario de enlace inline en vez de `window.prompt` (prohibido por
  // `no-alert`, y además el editor se usa dentro de un `<form>`).
  const [linkDraft, setLinkDraft] = useState<string | null>(null)

  // Sin `useCallback`: el React Compiler activo en este repo memoiza estas
  // funciones solo — envolverlas a mano acá adentro chocaba con su análisis
  // de dependencias y apagaba la memoización automática del componente.
  function toggleLink() {
    if (!editor) {
      return
    }
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run()
      return
    }
    const previous: unknown = editor.getAttributes('link').href
    setLinkDraft(typeof previous === 'string' ? previous : 'https://')
  }

  function applyLink() {
    if (!editor || linkDraft == null) {
      return
    }
    const href = linkDraft.trim()
    setLinkDraft(null)
    if (href === '' || href === 'https://') {
      editor.chain().focus().unsetLink().run()
      return
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
  }

  // Igual patrón que el enlace: formulario inline en vez de `window.prompt`.
  // A diferencia del enlace, acá se guarda también la POSICIÓN del nodo
  // (`altImagePos`): el input vive fuera del contenteditable, y entre
  // abrirlo y aplicarlo el foco viaja afuera del editor — `updateAttributes`
  // opera sobre la selección actual, y no hay garantía de que siga siendo la
  // imagen cuando se confirma. Editar el nodo directo por posición no
  // depende de esa garantía.
  const [altDraft, setAltDraft] = useState<string | null>(null)
  const [altImagePos, setAltImagePos] = useState<number | null>(null)

  /** Si no se pasa `pos`, lo toma de la selección actual (click del dueño
   * sobre una imagen ya insertada — ahí sí hay una selección real y
   * confiable de por medio). */
  function openAltEditor(pos?: number) {
    if (!editor) {
      return
    }
    const at = pos ?? editor.state.selection.from
    const node = editor.state.doc.nodeAt(at)
    if (!node || node.type.name !== 'image') {
      return
    }
    const current: unknown = node.attrs.alt
    setAltDraft(typeof current === 'string' ? current : '')
    setAltImagePos(at)
  }

  function applyAlt() {
    if (!editor || altDraft == null || altImagePos == null) {
      return
    }
    editor
      .chain()
      .focus()
      .command(({ tr, dispatch }) => {
        const node = tr.doc.nodeAt(altImagePos)
        if (!node || node.type.name !== 'image') {
          return false
        }
        if (dispatch) {
          tr.setNodeMarkup(altImagePos, undefined, {
            ...node.attrs,
            alt: altDraft,
          })
        }
        return true
      })
      .run()
    setAltDraft(null)
    setAltImagePos(null)
  }

  async function insertImageFile(file: File) {
    const invalid = validateWebArticleImageFile(file)
    if (invalid) {
      setImageError(invalid)
      return
    }
    if (!editor) {
      return
    }
    setImageError(null)
    try {
      const { width, height } = await readWebArticleImageDimensions(file)
      const blobUrl = URL.createObjectURL(file)
      onRegisterPendingImage(blobUrl, file)
      editor
        .chain()
        .focus()
        .setImage({ src: blobUrl, alt: '', width, height })
        .run()
      // La posición del cursor ANTES de insertar no sirve para ubicar la
      // imagen después: al insertar un nodo de bloque dentro de un párrafo
      // (típicamente vacío, recién creada la guía), Tiptap puede recolocarlo
      // — no queda garantizado en el mismo offset que tenía la selección.
      // Se la busca por `src` (única: acaba de generarse), no por posición.
      const imagePos = findNodePosBySrc(editor.state.doc, 'image', blobUrl)
      if (imagePos != null) {
        // `setImage` deja el cursor DESPUÉS de la imagen (no seleccionada):
        // se selecciona a mano el nodo recién insertado para poder abrir el
        // editor de alt de una, sin que el dueño tenga que volver a
        // clickearla.
        editor.chain().setNodeSelection(imagePos).run()
        openAltEditor(imagePos)
      }
    } catch (imageProcessError) {
      setImageError(
        imageProcessError instanceof Error
          ? imageProcessError.message
          : 'No se pudo procesar la imagen.',
      )
    }
  }

  function onPickImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) {
      return
    }
    void insertImageFile(file)
  }

  if (!editor) {
    return (
      <div className="h-40 animate-pulse rounded-lg bg-(--color-surface-2)" />
    )
  }

  return (
    <div>
      {editable && (
        <>
          <BodyToolbar
            editor={editor}
            onInsertImageClick={() => fileInputRef.current?.click()}
            linkDraft={linkDraft}
            onLinkDraftChange={setLinkDraft}
            onApplyLink={applyLink}
            onCancelLink={() => setLinkDraft(null)}
            onToggleLink={toggleLink}
            altDraft={altDraft}
            onAltDraftChange={setAltDraft}
            onApplyAlt={applyAlt}
            onCancelAlt={() => setAltDraft(null)}
            onOpenAltEditor={() => openAltEditor()}
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={onPickImageFile}
          />
        </>
      )}

      {editable && imageError && (
        <p className="mb-3 text-xs text-(--color-rust-ink)">{imageError}</p>
      )}

      {editable && pasteWarning && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-xs text-(--color-ink-soft)">
          <span>
            Se descartó una imagen pegada desde otro sitio: insertala con el
            botón de imagen.
          </span>
          <button
            type="button"
            onClick={() => setPasteWarning(false)}
            aria-label="Descartar aviso"
            className="flex size-11 shrink-0 items-center justify-center rounded transition hover:bg-(--color-surface-3) lg:size-8"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <EditorContent editor={editor} />
    </div>
  )
}

/**
 * Posición del primer nodo `nodeTypeName` cuyo `src` sea exactamente `src`,
 * o `null` si no está. Sirve para ubicar la imagen recién insertada: la
 * posición del cursor ANTES de insertar no sirve después (ver
 * `insertImageFile`), pero el `blobUrl` que se le puso de `src` es único.
 */
function findNodePosBySrc(
  doc: ProseMirrorNode,
  nodeTypeName: string,
  src: string,
): number | null {
  let found: number | null = null
  doc.descendants((node, pos) => {
    if (found != null) {
      return false
    }
    if (node.type.name === nodeTypeName && node.attrs.src === src) {
      found = pos
      return false
    }
    return true
  })
  return found
}

/** `data:<mime>;base64,<...>` → `File`, o `null` si no matchea ese formato
 * (p. ej. un `data:` no-base64, rarísimo para imágenes). */
function dataUrlToFile(dataUrl: string): File | null {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl)
  const mime = match?.[1]
  const base64 = match?.[2]
  if (!mime || !base64) {
    return null
  }
  try {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return new File([bytes], 'pegado.png', { type: mime })
  } catch {
    return null
  }
}

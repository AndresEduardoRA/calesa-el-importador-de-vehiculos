'use client'

import { useRef, useState } from 'react'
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
import {
  Bold,
  Check,
  Columns3,
  Heading2,
  Heading3,
  ImagePlus,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Quote,
  RemoveFormatting,
  Rows3,
  Table as TableIcon,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import {
  readWebArticleImageDimensions,
  validateWebArticleImageFile,
} from '@/features/configuracion/queries/web-article-cover.client'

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

  const inTable = editor.isActive('table')
  const inImage = editor.isActive('image')

  return (
    <div className="rounded-lg border border-gray-200 bg-white transition focus-within:border-(--color-brand-500) dark:border-gray-800 dark:bg-gray-dark">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-200 px-1.5 py-1 dark:border-gray-800">
        <ToolbarButton
          label="Título H2"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          <Heading2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Título H3"
          active={editor.isActive('heading', { level: 3 })}
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 3 }).run()
          }
        >
          <Heading3 size={14} />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-(--color-line)" />

        <ToolbarButton
          label="Negrita"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Cita"
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote size={14} />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-(--color-line)" />

        <ToolbarButton
          label="Lista con viñetas"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Lista numerada"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={14} />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-(--color-line)" />

        <ToolbarButton
          label={editor.isActive('link') ? 'Quitar enlace' : 'Insertar enlace'}
          active={editor.isActive('link')}
          onClick={toggleLink}
        >
          {editor.isActive('link') ? (
            <Link2Off size={14} />
          ) : (
            <Link2 size={14} />
          )}
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-(--color-line)" />

        <ToolbarButton
          label="Insertar imagen"
          active={false}
          onClick={() => fileInputRef.current?.click()}
        >
          <ImagePlus size={14} />
        </ToolbarButton>
        {inImage && (
          <ToolbarButton
            label="Texto alternativo"
            active={altDraft != null}
            onClick={() => openAltEditor()}
          >
            <Type size={14} />
          </ToolbarButton>
        )}

        <span className="mx-1 h-4 w-px bg-(--color-line)" />

        <ToolbarButton
          label="Insertar tabla"
          active={false}
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
        >
          <TableIcon size={14} />
        </ToolbarButton>
        {inTable && (
          <>
            <ToolbarButton
              label="Agregar fila"
              active={false}
              onClick={() => editor.chain().focus().addRowAfter().run()}
            >
              <Rows3 size={14} />
            </ToolbarButton>
            <ToolbarButton
              label="Agregar columna"
              active={false}
              onClick={() => editor.chain().focus().addColumnAfter().run()}
            >
              <Columns3 size={14} />
            </ToolbarButton>
            <ToolbarButton
              label="Eliminar fila"
              active={false}
              onClick={() => editor.chain().focus().deleteRow().run()}
            >
              <Trash2 size={14} />
            </ToolbarButton>
            <ToolbarButton
              label="Eliminar tabla"
              active={false}
              onClick={() => editor.chain().focus().deleteTable().run()}
            >
              <TableIcon size={14} />
            </ToolbarButton>
          </>
        )}

        <span className="mx-1 h-4 w-px bg-(--color-line)" />

        <ToolbarButton
          label="Quitar formato"
          active={false}
          onClick={() =>
            editor.chain().focus().unsetAllMarks().clearNodes().run()
          }
        >
          <RemoveFormatting size={14} />
        </ToolbarButton>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onPickImageFile}
      />

      {linkDraft != null && (
        <div className="flex items-center gap-1.5 border-b border-gray-200 px-1.5 py-1.5 dark:border-gray-800">
          <input
            type="url"
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              // Sin esto, Enter enviaría el formulario de la página.
              if (e.key === 'Enter') {
                e.preventDefault()
                applyLink()
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setLinkDraft(null)
              }
            }}
            placeholder="https://ejemplo.com"
            aria-label="URL del enlace"
            className="input h-8 py-1 text-xs"
            autoFocus
          />
          <button
            type="button"
            onClick={applyLink}
            title="Aplicar enlace"
            aria-label="Aplicar enlace"
            className="rounded p-1.5 text-(--color-pine) transition hover:bg-(--color-surface-2)"
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            onClick={() => setLinkDraft(null)}
            title="Cancelar"
            aria-label="Cancelar enlace"
            className="rounded p-1.5 text-(--color-ink-soft) transition hover:bg-(--color-surface-2)"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {altDraft != null && (
        <div className="flex items-center gap-1.5 border-b border-gray-200 px-1.5 py-1.5 dark:border-gray-800">
          <input
            type="text"
            value={altDraft}
            onChange={(e) => setAltDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                applyAlt()
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setAltDraft(null)
              }
            }}
            placeholder="Describí la imagen para quien no puede verla"
            aria-label="Texto alternativo de la imagen"
            className="input h-8 py-1 text-xs"
            autoFocus
          />
          <button
            type="button"
            onClick={applyAlt}
            title="Aplicar texto alternativo"
            aria-label="Aplicar texto alternativo"
            className="rounded p-1.5 text-(--color-pine) transition hover:bg-(--color-surface-2)"
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            onClick={() => setAltDraft(null)}
            title="Cancelar"
            aria-label="Cancelar texto alternativo"
            className="rounded p-1.5 text-(--color-ink-soft) transition hover:bg-(--color-surface-2)"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {imageError && (
        <p className="border-b border-gray-200 px-3 py-1.5 text-xs text-(--color-rust-ink) dark:border-gray-800">
          {imageError}
        </p>
      )}

      {pasteWarning && (
        <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-(--color-surface-2) px-3 py-1.5 text-xs text-(--color-ink-soft) dark:border-gray-800">
          <span>
            Se descartó una imagen pegada desde otro sitio: insertala con el
            botón de imagen.
          </span>
          <button
            type="button"
            onClick={() => setPasteWarning(false)}
            aria-label="Descartar aviso"
            className="rounded p-1 transition hover:bg-(--color-surface-3)"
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

function ToolbarButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`rounded p-1.5 transition ${
        active
          ? 'bg-(--color-copper) text-white'
          : 'text-(--color-ink-soft) hover:bg-(--color-surface-2)'
      }`}
    >
      {children}
    </button>
  )
}

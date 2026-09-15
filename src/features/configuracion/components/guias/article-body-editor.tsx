'use client'

import { useCallback, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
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
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Quote,
  RemoveFormatting,
  Rows3,
  Table as TableIcon,
  Trash2,
  X,
} from 'lucide-react'

/**
 * Editor de `web_articles.body_html` (Tiptap). Guarda HTML; la sanitización
 * autoritativa vive en el servidor (`sanitizeArticleHtml` de
 * `@/features/configuracion/lib/web-articles-html.server`), nunca acá.
 *
 * Hermano de `@/components/ui/rich-text-editor.tsx`, no una variante suya:
 * las guías necesitan títulos H2/H3 y tabla, que ese editor (el de
 * `follow_ups`) no tiene ni puede ganar por efecto colateral — ver
 * docs/DECISIONES.md, 2026-09-15. La barra de botones está alineada 1:1 con
 * el allowlist de `web-articles-html.server.ts`: un formato sin botón acá
 * tampoco sobrevive al guardado (sin cursiva, subrayado, tachado ni código,
 * a propósito: no se pidieron).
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
  placeholder,
  ariaLabel,
}: {
  value: string
  onChange: (html: string) => void
  /** `editor.getText()` en cada cambio — para la estimación de lectura en
   * vivo (`computeReadingMinutes`), sin volver a leer HTML del lado cliente. */
  onTextChange?: (text: string) => void
  placeholder?: string
  ariaLabel?: string
}) {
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

  const toggleLink = useCallback(() => {
    if (!editor) {
      return
    }
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run()
      return
    }
    const previous: unknown = editor.getAttributes('link').href
    setLinkDraft(typeof previous === 'string' ? previous : 'https://')
  }, [editor])

  const applyLink = useCallback(() => {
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
  }, [editor, linkDraft])

  if (!editor) {
    return (
      <div className="h-40 animate-pulse rounded-lg bg-(--color-surface-2)" />
    )
  }

  const inTable = editor.isActive('table')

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

      <EditorContent editor={editor} />
    </div>
  )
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

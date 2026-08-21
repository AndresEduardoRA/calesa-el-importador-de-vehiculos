'use client'

import { useCallback, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,
  Italic,
  Check,
  Link2,
  Link2Off,
  X,
  List,
  ListOrdered,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
} from 'lucide-react'

/**
 * Editor de texto enriquecido (Tiptap). Guarda HTML; la sanitización
 * autoritativa vive en el servidor (`sanitizeRichText` de `@/lib/rich-text`),
 * nunca en este componente.
 *
 * La barra de botones está alineada 1:1 con el allowlist del sanitizador: un
 * formato que no tenga botón acá tampoco sobrevive al guardado.
 *
 * Pesado (ProseMirror): importarlo con `next/dynamic` + `ssr: false` desde
 * quien lo use, para que no entre en el bundle inicial.
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  ariaLabel?: string
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true },
      }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
    ],
    content: value,
    // Obligatorio en Next: sin esto Tiptap renderiza en SSR y descuadra la
    // hidratación.
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'rich-text rich-text-editor-content',
        ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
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
      <div className="h-28 animate-pulse rounded-lg bg-(--color-surface-2)" />
    )
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white transition focus-within:border-(--color-brand-500) dark:border-gray-800 dark:bg-gray-dark">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-200 px-1.5 py-1 dark:border-gray-800">
        <ToolbarButton
          label="Negrita"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Cursiva"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Subrayado"
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Tachado"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={14} />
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
              // Sin esto, Enter enviaría el formulario del modal.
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

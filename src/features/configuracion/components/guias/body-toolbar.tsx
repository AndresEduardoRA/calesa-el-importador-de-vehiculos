'use client'

import type { Editor } from '@tiptap/react'
import {
  Bold,
  Columns3,
  Heading2,
  Heading3,
  ImagePlus,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  RemoveFormatting,
  Rows3,
  Table as TableIcon,
  Trash2,
  Type,
} from 'lucide-react'
import { InlinePrompt } from './inline-prompt'

/**
 * Barra de formato de `article-body-editor.tsx`: sticky (no burbuja) y
 * alineada 1:1 con el allowlist de `web-articles-html.server.ts` — un
 * formato sin botón acá tampoco sobrevive al guardado (`guias-plan.md` §4.d).
 * `top-0` queda justo debajo del encabezado porque este vive fuera del
 * contenedor que scrollea (`article-form.tsx`).
 */
export function BodyToolbar({
  editor,
  onInsertImageClick,
  linkDraft,
  onLinkDraftChange,
  onApplyLink,
  onCancelLink,
  onToggleLink,
  altDraft,
  onAltDraftChange,
  onApplyAlt,
  onCancelAlt,
  onOpenAltEditor,
}: {
  editor: Editor
  onInsertImageClick: () => void
  linkDraft: string | null
  onLinkDraftChange: (value: string) => void
  onApplyLink: () => void
  onCancelLink: () => void
  onToggleLink: () => void
  altDraft: string | null
  onAltDraftChange: (value: string) => void
  onApplyAlt: () => void
  onCancelAlt: () => void
  onOpenAltEditor: () => void
}) {
  const inTable = editor.isActive('table')
  const inImage = editor.isActive('image')

  return (
    <div className="sticky top-0 z-10 mb-5 flex flex-col overflow-hidden rounded-xl border border-(--color-line) bg-(--color-paper-soft)/92 backdrop-blur-sm">
      {/* Una sola fila con scroll horizontal, no varias filas envueltas: a
          44 px por botón, tres filas se comerían un tercio de la pantalla
          con el teclado en pantalla abierto (`guias-plan.md` §7). */}
      <div className="flex items-center gap-0.5 overflow-x-auto p-1.5">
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
        <ToolbarButton
          label="Párrafo"
          active={editor.isActive('paragraph')}
          onClick={() => editor.chain().focus().setParagraph().run()}
        >
          <Pilcrow size={14} />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />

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

        <span className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />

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

        <span className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />

        <ToolbarButton
          label={editor.isActive('link') ? 'Quitar enlace' : 'Insertar enlace'}
          active={editor.isActive('link')}
          onClick={onToggleLink}
        >
          {editor.isActive('link') ? (
            <Link2Off size={14} />
          ) : (
            <Link2 size={14} />
          )}
        </ToolbarButton>

        <span className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />

        <ToolbarButton
          label="Insertar imagen"
          active={false}
          onClick={onInsertImageClick}
        >
          <ImagePlus size={14} />
        </ToolbarButton>
        {inImage && (
          <ToolbarButton
            label="Texto alternativo"
            active={altDraft != null}
            onClick={onOpenAltEditor}
          >
            <Type size={14} />
          </ToolbarButton>
        )}

        <span className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />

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

        <span className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />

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
        <InlinePrompt
          type="url"
          value={linkDraft}
          onChange={onLinkDraftChange}
          onApply={onApplyLink}
          onCancel={onCancelLink}
          placeholder="https://ejemplo.com"
          ariaLabel="URL del enlace"
        />
      )}

      {altDraft != null && (
        <InlinePrompt
          value={altDraft}
          onChange={onAltDraftChange}
          onApply={onApplyAlt}
          onCancel={onCancelAlt}
          placeholder="Describí la imagen para quien no puede verla"
          ariaLabel="Texto alternativo de la imagen"
        />
      )}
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
      className={`flex size-11 shrink-0 items-center justify-center rounded transition lg:size-8 ${
        active
          ? 'bg-(--color-copper) text-white'
          : 'text-(--color-ink-soft) hover:bg-(--color-surface-2)'
      }`}
    >
      {children}
    </button>
  )
}

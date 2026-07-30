'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { HelpCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Drawer } from '@/components/ui/drawer'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useConfirm } from '@/components/ui/use-confirm'
import { HelpLinksList } from '@/components/layout/help-drawer/help-links-list'
import { HelpManageSection } from '@/components/layout/help-drawer/help-manage-section'
import { HelpLinkFormModal } from '@/components/layout/help-drawer/help-link-form-modal'
import {
  createMyHelpLink,
  updateMyHelpLink,
  deleteMyHelpLink,
  setGlobalLinkHidden,
  type ActionResult,
} from '@/lib/layout/help-link-actions'
import type { HelpLink } from '@/types/database'

/** Id sintético para el estado `busy` del formulario en modo creación. */
const NEW = '__new__'

const VIEWS = [
  { value: 'links', label: 'Links' },
  { value: 'manage', label: 'Personalizar' },
] as const

/**
 * Botón Ayuda del topbar + drawer de links. Disponible en todas las
 * perspectivas y modos (incluido live). `links` ya viene mezclado por la RLS
 * (globales + personales del usuario) y ordenado por sort_order; `hiddenIds`
 * son los globales que este usuario ocultó (filas en help_link_hidden).
 *
 * Dueño de todo el estado de UI: el drawer sólo consulta/gestiona, y cada
 * mutación vive en su propio modal o botón (los hijos son presentacionales).
 */
export function HelpButton({
  links,
  hiddenIds,
}: {
  links: HelpLink[]
  hiddenIds: string[]
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'links' | 'manage'>('links')
  const [formOpen, setFormOpen] = useState(false)
  const [formLink, setFormLink] = useState<HelpLink | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const hidden = useMemo(() => new Set(hiddenIds), [hiddenIds])
  const globals = links.filter((l) => l.owner_id === null)
  const personal = links.filter((l) => l.owner_id !== null)
  const visible = links.filter((l) => l.owner_id !== null || !hidden.has(l.id))

  async function run(
    id: string,
    fn: () => Promise<ActionResult>,
    okMsg: string,
    after?: () => void,
  ) {
    setBusyId(id)
    const res = await fn()
    setBusyId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(okMsg)
    after?.()
    router.refresh()
  }

  function closeDrawer() {
    setOpen(false)
    setView('links')
  }

  function closeForm() {
    setFormOpen(false)
    setFormLink(null)
  }

  function openCreate() {
    setFormLink(null)
    setFormOpen(true)
  }

  function openEdit(link: HelpLink) {
    setFormLink(link)
    setFormOpen(true)
  }

  function submitForm(formData: FormData) {
    const editing = formLink
    if (editing) {
      void run(
        editing.id,
        () => updateMyHelpLink(editing.id, formData),
        'Link actualizado',
        closeForm,
      )
      return
    }
    void run(NEW, () => createMyHelpLink(formData), 'Link creado', closeForm)
  }

  async function handleDelete(link: HelpLink) {
    const yes = await confirm(`¿Eliminar el link «${link.name}»?`, {
      confirmLabel: 'Eliminar',
    })
    if (yes) {
      await run(link.id, () => deleteMyHelpLink(link.id), 'Link eliminado')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ayuda"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-(--color-line-strong) bg-(--color-surface) text-foreground transition-colors hover:bg-(--color-surface-2)"
      >
        <HelpCircle size={18} />
      </button>

      <Drawer
        open={open}
        onClose={closeDrawer}
        title="Ayuda"
        side="right"
        size="md"
      >
        {dialog}

        <SegmentedControl
          className="mb-4"
          size="sm"
          value={view}
          onChange={(v) => setView(v as 'links' | 'manage')}
          options={VIEWS}
          ariaLabel="Vista de ayuda"
        />

        {view === 'links' ? (
          <HelpLinksList links={visible} />
        ) : (
          <HelpManageSection
            globals={globals}
            personal={personal}
            hidden={hidden}
            busyId={busyId}
            onToggleHidden={(link, hide) =>
              run(
                link.id,
                () => setGlobalLinkHidden(link.id, hide),
                hide ? 'Link oculto' : 'Link visible',
              )
            }
            onAdd={openCreate}
            onEdit={openEdit}
            onDelete={handleDelete}
          />
        )}
      </Drawer>

      <HelpLinkFormModal
        open={formOpen}
        link={formLink}
        busy={busyId === (formLink?.id ?? NEW)}
        onClose={closeForm}
        onSubmit={submitForm}
      />
    </>
  )
}

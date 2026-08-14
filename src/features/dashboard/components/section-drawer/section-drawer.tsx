'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { useUrlState } from '@/hooks/use-url-state'
import { PANEL_PARAM } from './panel-param'

/**
 * Drawer de detalle de una sección del panel, por la izquierda.
 *
 * `children` es el contenido ya renderizado en el servidor: la vista se lo pasa
 * como prop, así que el detalle sigue siendo un Server Component y se reutilizan
 * los mismos componentes de la sección en vez de duplicarlos para el drawer.
 *
 * `href` es la página propia de la sección. Las que no tienen una —los dos
 * bloques de plata del dueño— no llevan pie: el detalle ampliado vive acá
 * adentro, que es el único lugar donde existe.
 */
export function SectionDrawer({
  id,
  title,
  href,
  size = '2xl',
  children,
}: {
  id: string
  title: string
  href?: string
  size?: 'lg' | 'xl' | '2xl'
  children: React.ReactNode
}) {
  const [open, setOpen] = useUrlState(PANEL_PARAM, { history: 'push' })

  return (
    <Drawer
      open={open === id}
      onClose={() => setOpen(null)}
      title={title}
      side="left"
      size={size}
      {...(href
        ? {
            footer: (
              <Link
                href={href}
                className="btn btn-copper w-full justify-center gap-2"
              >
                Ver más detalles <ArrowUpRight size={15} />
              </Link>
            ),
          }
        : {})}
    >
      {children}
    </Drawer>
  )
}

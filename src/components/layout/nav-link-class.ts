import { cn } from '@/lib/utils'

/** Clases de un item de nav. Vive aparte porque ahora las comparten tres
 *  superficies: el sidebar de escritorio, el drawer móvil del topbar y el
 *  `NavAccordion` (que las usa tanto en su `<summary>` como en sus hijos). */
export function navLinkClass({
  active,
  collapsed = false,
  nested = false,
}: {
  active: boolean
  collapsed?: boolean
  nested?: boolean
}) {
  return cn(
    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
    collapsed && 'justify-center px-0',
    nested && !collapsed && 'py-1.5',
    active
      ? 'bg-brand-50 text-brand-700 font-medium dark:bg-brand-500/15 dark:text-brand-400'
      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white/90',
  )
}

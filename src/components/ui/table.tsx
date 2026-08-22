import type {
  HTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
  ReactNode,
} from 'react'

/**
 * Tiny className joiner. Si ya tienes `cn` en "@/lib/utils",
 * puedes borrar esto e importarlo desde ahí.
 */
function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/* -------------------------------------------------------------------------- */
/*  TableContainer                                                            */
/*  Envuelve la tabla con el scroll horizontal. Úsalo dentro de tu <Card>.    */
/* -------------------------------------------------------------------------- */

export function TableContainer({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('overflow-x-auto', className)} {...props}>
      {children}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Table                                                                     */
/* -------------------------------------------------------------------------- */

export function Table({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLTableElement>) {
  return (
    <table className={cx('w-full text-sm', className)} {...props}>
      {children}
    </table>
  )
}

/* -------------------------------------------------------------------------- */
/*  TableHeader (thead)                                                        */
/* -------------------------------------------------------------------------- */

export function TableHeader({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={className} {...props}>
      {children}
    </thead>
  )
}

/* -------------------------------------------------------------------------- */
/*  TableBody (tbody)                                                          */
/* -------------------------------------------------------------------------- */

export function TableBody({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody className={className} {...props}>
      {children}
    </tbody>
  )
}

/* -------------------------------------------------------------------------- */
/*  TableHeadRow — la fila del thead con su borde y estilo de cabecera         */
/* -------------------------------------------------------------------------- */

export function TableHeadRow({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cx(
        'border-b border-(--color-line) text-left text-xs text-(--color-ink-faint)',
        className,
      )}
      {...props}
    >
      {children}
    </tr>
  )
}

/* -------------------------------------------------------------------------- */
/*  TableRow — fila del cuerpo con hover. `interactive` para filas clickeables */
/* -------------------------------------------------------------------------- */

interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  interactive?: boolean
}

export function TableRow({
  className,
  interactive = true,
  children,
  ...props
}: TableRowProps) {
  return (
    <tr
      className={cx(
        'border-b border-(--color-line)/60',
        interactive && 'hover:bg-(--color-surface-2)',
        className,
      )}
      {...props}
    >
      {children}
    </tr>
  )
}

/* -------------------------------------------------------------------------- */
/*  TableHead (th)                                                             */
/* -------------------------------------------------------------------------- */

export function TableHead({
  className,
  children,
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th className={cx('px-4 py-3 font-medium', className)} {...props}>
      {children}
    </th>
  )
}

/* -------------------------------------------------------------------------- */
/*  TableCell (td)                                                             */
/*  variant controla el color/estilo del texto para los casos que repites.    */
/* -------------------------------------------------------------------------- */

type CellVariant = 'default' | 'soft' | 'faint' | 'mono'

const CELL_VARIANTS: Record<CellVariant, string> = {
  default: '',
  soft: 'text-(--color-ink-soft)',
  faint: 'text-(--color-ink-faint)',
  mono: 'font-mono text-xs text-(--color-ink-faint)',
}

interface TableCellProps extends TdHTMLAttributes<HTMLTableCellElement> {
  variant?: CellVariant | undefined
  /** Aplica whitespace-nowrap (útil para fechas). */
  nowrap?: boolean | undefined
  /** Trunca el contenido con max-w-xs (útil para columnas de detalle). */
  truncate?: boolean | undefined
}

export function TableCell({
  className,
  variant = 'default',
  nowrap = false,
  truncate = false,
  children,
  ...props
}: TableCellProps) {
  return (
    <td
      className={cx(
        'px-4 py-3',
        CELL_VARIANTS[variant],
        nowrap && 'whitespace-nowrap',
        truncate && 'max-w-xs truncate',
        className,
      )}
      {...props}
    >
      {children}
    </td>
  )
}

/* -------------------------------------------------------------------------- */
/*  DataTable — opcional: tabla declarativa por columnas.                      */
/*  Si prefieres no escribir thead/tbody a mano, defines columnas y filas.     */
/* -------------------------------------------------------------------------- */

export interface Column<T> {
  key: string
  header: ReactNode
  /** Cómo renderizar la celda a partir de la fila. */
  cell: (row: T) => ReactNode
  variant?: CellVariant
  nowrap?: boolean
  truncate?: boolean
  className?: string
  headClassName?: string
}

interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  /** Clave única por fila. */
  rowKey: (row: T) => string | number
  /** Se dispara al hacer click en una fila (la vuelve interactiva). */
  onRowClick?: (row: T) => void
  /** Clases extra por fila, para pintar el estado de la fila entera. */
  rowClassName?: (row: T) => string | undefined
  className?: string
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  rowClassName,
  className,
}: DataTableProps<T>) {
  return (
    <TableContainer>
      <Table className={className}>
        <TableHeader>
          <TableHeadRow>
            {columns.map((col) => (
              <TableHead key={col.key} className={col.headClassName}>
                {col.header}
              </TableHead>
            ))}
          </TableHeadRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={rowKey(row)}
              interactive={!!onRowClick}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cx(
                onRowClick && 'cursor-pointer',
                rowClassName?.(row),
              )}
            >
              {columns.map((col) => (
                <TableCell
                  key={col.key}
                  variant={col.variant}
                  nowrap={col.nowrap}
                  truncate={col.truncate}
                  className={col.className}
                >
                  {col.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}

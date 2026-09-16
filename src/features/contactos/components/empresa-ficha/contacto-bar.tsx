'use client'

import { Copy, Mail, MessageSquare, Phone } from 'lucide-react'
import { toast } from 'sonner'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

/**
 * Texto plano, una línea por dato y nada más: nombre, rubros, teléfono,
 * email, dirección, ciudad y país — los campos ausentes se omiten, no se
 * escribe una línea vacía.
 */
function buildCopyText(
  empresa: EmpresaWithCategories,
  categorias: ContactCategory[],
): string {
  const rubros = empresa.categoryIds
    .map((id) => categorias.find((c) => c.id === id)?.name)
    .filter((name): name is string => name != null)

  return [
    empresa.name,
    rubros.length > 0 ? rubros.join(', ') : null,
    empresa.phone,
    empresa.email,
    empresa.address,
    empresa.city,
    empresa.country,
  ]
    .filter((line): line is string => line != null && line !== '')
    .join('\n')
}

async function copiarDatos(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Copiado')
  } catch {
    toast.error('No se pudo copiar')
  }
}

export function ContactoBar({
  empresa,
  categorias,
}: {
  empresa: EmpresaWithCategories
  categorias: ContactCategory[]
}) {
  const waHref = empresa.phone
    ? `https://wa.me/${empresa.phone.replace(/\D/g, '')}`
    : null

  return (
    // Apilada y a ancho completo en teléfono (el teléfono es la acción
    // primaria, el resto va debajo); en fila desde `md:` — mismo breakpoint
    // que usa `empresas-screen.tsx` para lista+ficha vs. apilado.
    <div className="flex flex-col gap-2 border-b border-(--color-line) p-4 md:flex-row md:flex-wrap md:items-center">
      {empresa.phone ? (
        <a
          href={`tel:${empresa.phone}`}
          className="btn btn-copper h-11 w-full justify-center md:h-auto md:w-auto md:justify-start"
        >
          <Phone size={14} /> {empresa.phone}
        </a>
      ) : empresa.email ? (
        <a
          href={`mailto:${empresa.email}`}
          className="btn btn-copper h-11 w-full justify-center md:h-auto md:w-auto md:justify-start"
        >
          <Mail size={14} /> {empresa.email}
        </a>
      ) : (
        <span className="text-sm text-(--color-ink-faint)">
          Sin teléfono ni email cargado
        </span>
      )}

      {waHref && (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost h-11 w-full justify-center md:h-auto md:w-auto md:justify-start"
        >
          <MessageSquare size={14} /> WhatsApp
        </a>
      )}

      {empresa.phone && empresa.email && (
        <a
          href={`mailto:${empresa.email}`}
          className="btn btn-ghost h-11 w-full justify-center md:h-auto md:w-auto md:justify-start"
        >
          <Mail size={14} /> {empresa.email}
        </a>
      )}

      <button
        type="button"
        onClick={() => copiarDatos(buildCopyText(empresa, categorias))}
        className="btn btn-ghost h-11 w-full justify-center md:ml-auto md:h-auto md:w-auto md:justify-start"
      >
        <Copy size={14} /> Copiar datos
      </button>
    </div>
  )
}

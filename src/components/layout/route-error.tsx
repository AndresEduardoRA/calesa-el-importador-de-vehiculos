'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'

interface RouteErrorProps {
  error: Error & { digest?: string }
  /** Lo pasa Next a los `error.tsx` (`unstable_retry` hasta 16.2; `retry` desde 16.3). */
  retry: () => void
  /**
   * `true` cuando el boundary está por encima del chrome (el layout mismo
   * falló, p. ej. al resolver permisos): ocupa la pantalla. `false` dentro del
   * chrome, donde sólo reemplaza el contenido de la página.
   */
  fullScreen?: boolean
}

/**
 * Pantalla de error de rutas autenticadas. La usan los `error.tsx` de
 * `app/` y de los route groups con chrome.
 *
 * Existe sobre todo para las lecturas de permisos y roles: cuando
 * `my_effective_permissions()` o `my_role_context()` siguen fallando tras su
 * reintento, `getEffectivePermissions()`/`getRoleContext()` lanzan en vez de
 * devolver «sin permisos», y esto es lo que ve la persona. El botón vuelve a
 * pedir el contenido al servidor (`retry`), no sólo repinta.
 *
 * En producción Next oculta el mensaje de un error del servidor y deja sólo el
 * `digest`, que es lo que se muestra para poder buscarlo en los logs.
 */
export function RouteError({
  error,
  retry,
  fullScreen = false,
}: RouteErrorProps) {
  useEffect(() => {
    console.error(error)
  }, [error])

  // Dentro del chrome los layouts ya aportan el `<main>`.
  const Wrapper = fullScreen ? 'main' : 'div'

  return (
    <Wrapper
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center px-4 py-16 text-center',
        fullScreen ? 'min-h-screen' : 'min-h-[60vh]',
      )}
    >
      <p className="kicker mb-4">Error</p>
      <h1 className="text-2xl font-bold text-(--color-ink) sm:text-3xl">
        No pudimos cargar esta página
      </h1>
      <p className="mt-3 max-w-sm text-base text-(--color-ink-soft)">
        Puede ser un fallo momentáneo de conexión. Tus datos no se tocaron:
        reintenta en unos segundos.
      </p>

      <div className="mt-8 flex w-full max-w-xs flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => retry()}
        >
          Reintentar
        </button>
        <Link href="/dashboard" className="btn btn-secondary">
          Volver al inicio
        </Link>
      </div>

      {error.digest ? (
        <p className="mt-8 text-xs text-(--color-ink-faint)">
          Código: {error.digest}
        </p>
      ) : null}
    </Wrapper>
  )
}

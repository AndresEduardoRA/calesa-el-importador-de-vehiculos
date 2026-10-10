'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search } from 'lucide-react'
import { countries as rawCountries } from 'country-codes-flags-phone-codes'

export interface CountryItem {
  name: string
  code: string // ISO 3166-1 alpha-2
  dialCode: string
  flag?: string
}

const COUNTRIES = [...(rawCountries as CountryItem[])].sort((a, b) =>
  a.name.localeCompare(b.name, 'es'),
)

const PANEL_WIDTH = 320
const PANEL_GAP = 6
const PANEL_EST_HEIGHT = 360

/** ¿El botón sigue a la vista? Se recorta contra el viewport y contra cada
 *  ancestro con overflow (el body del Modal hace scroll con `overflow-y-auto`,
 *  así que el botón puede quedar tapado sin salir del viewport). */
function isTriggerVisible(el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  let top = 0
  let bottom = window.innerHeight
  let left = 0
  let right = window.innerWidth
  for (
    let parent = el.parentElement;
    parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(parent)
    if (overflowX === 'visible' && overflowY === 'visible') {
      continue
    }
    const clip = parent.getBoundingClientRect()
    top = Math.max(top, clip.top)
    bottom = Math.min(bottom, clip.bottom)
    left = Math.max(left, clip.left)
    right = Math.min(right, clip.right)
  }
  return (
    rect.bottom > top &&
    rect.top < bottom &&
    rect.right > left &&
    rect.left < right
  )
}

function flagEmojiFromCountryCode(code: string) {
  const clean = code.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(clean)) {
    return '🏳️'
  }
  return String.fromCodePoint(
    ...clean.split('').map((char) => 127397 + char.charCodeAt(0)),
  )
}

/** Splits a phone string into a matched country and the remaining local digits.
 *  Falls back to Bolivia for numbers without a recognizable + prefix. */
export function parseDialCode(phone: string): {
  country: CountryItem
  local: string
} {
  const defaultCountry = COUNTRIES.find((c) => c.code === 'BO') ?? COUNTRIES[0]!
  const normalized = phone.trim()

  if (!normalized) {
    return { country: defaultCountry, local: '' }
  }
  if (!normalized.startsWith('+')) {
    return { country: defaultCountry, local: normalized }
  }

  const sorted = [...COUNTRIES].sort(
    (a, b) => b.dialCode.length - a.dialCode.length,
  )
  for (const c of sorted) {
    if (normalized.startsWith(c.dialCode)) {
      return {
        country: c,
        local: normalized.slice(c.dialCode.length).trimStart(),
      }
    }
  }

  return { country: defaultCountry, local: normalized }
}

interface CountryDialCodeSelectProps {
  value: string
  onChange: (country: CountryItem) => void
  className?: string
  disabled?: boolean
  placeholder?: string
}

interface PanelPosition {
  left: number
  top?: number
  bottom?: number
}

export function CountryDialCodeSelect({
  value,
  onChange,
  className = '',
  disabled = false,
  placeholder = 'Buscar país o código',
}: CountryDialCodeSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState<PanelPosition | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const selectedCountry =
    COUNTRIES.find((c) => c.code === value) ?? COUNTRIES[0]!

  // Posiciona el panel (portado a document.body) contra el botón trigger, en
  // vez de `absolute` dentro del árbol: así no queda recortado por el
  // `overflow` del Modal ni empuja su scrollHeight (lo que causaba el salto
  // de layout al abrir).
  function updatePosition() {
    const btn = buttonRef.current
    if (!btn) {
      return
    }
    const rect = btn.getBoundingClientRect()
    const left = Math.min(
      Math.max(8, rect.left),
      window.innerWidth - PANEL_WIDTH - 8,
    )
    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top
    if (spaceBelow < PANEL_EST_HEIGHT && spaceAbove > spaceBelow) {
      setPosition({ left, bottom: window.innerHeight - rect.top + PANEL_GAP })
    } else {
      setPosition({ left, top: rect.bottom + PANEL_GAP })
    }
  }

  useLayoutEffect(() => {
    if (!open) {
      return
    }
    updatePosition()
  }, [open])

  // Cierra al hacer click fuera del botón O del panel portado (el panel ya no
  // es descendiente de rootRef en el DOM) o al presionar Escape. Con scroll
  // (en captura, así que llega el de cualquier contenedor) o resize lo
  // reposiciona contra el botón; sólo lo cierra si el botón quedó fuera de
  // vista. El scroll de la propia lista del panel se ignora.
  useLayoutEffect(() => {
    if (!open) {
      return
    }

    function onDown(e: MouseEvent) {
      const target = e.target as Node
      if (
        rootRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    function onReposition(e: Event) {
      if (e.target instanceof Node && panelRef.current?.contains(e.target)) {
        return
      }
      const btn = buttonRef.current
      if (!btn || !isTriggerVisible(btn)) {
        setOpen(false)
        return
      }
      updatePosition()
    }

    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onReposition, true)
    window.addEventListener('resize', onReposition)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onReposition, true)
      window.removeEventListener('resize', onReposition)
    }
  }, [open])

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return COUNTRIES
    }

    return COUNTRIES.filter((country) => {
      return (
        country.name.toLowerCase().includes(q) ||
        country.code.toLowerCase().includes(q) ||
        country.dialCode.toLowerCase().includes(q)
      )
    })
  }, [query])

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:hover:bg-white/5"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="text-base leading-none">
          {selectedCountry.flag?.trim() ||
            flagEmojiFromCountryCode(selectedCountry.code)}
        </span>
        <span className="font-medium">{selectedCountry.dialCode}</span>
        <ChevronDown size={16} className="ml-auto opacity-60" />
      </button>

      {open &&
        !disabled &&
        position &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: 'fixed',
              left: position.left,
              top: position.top,
              bottom: position.bottom,
              width: PANEL_WIDTH,
            }}
            className="z-10000 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-dark"
          >
            <div className="border-b border-gray-200 p-2 dark:border-gray-800">
              <div className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 dark:border-gray-800">
                <Search size={14} className="shrink-0 opacity-60" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={placeholder}
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            <div className="max-h-72 overflow-auto p-1">
              {filteredCountries.length > 0 ? (
                filteredCountries.map((country) => (
                  <button
                    key={country.code}
                    type="button"
                    onClick={() => {
                      onChange(country)
                      setOpen(false)
                      setQuery('')
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-gray-50 dark:hover:bg-white/5"
                    title={country.name}
                    aria-label={`${country.name} ${country.dialCode}`}
                  >
                    <span className="text-base leading-none">
                      {country.flag?.trim() ||
                        flagEmojiFromCountryCode(country.code)}
                    </span>
                    <span className="font-medium">{country.dialCode}</span>
                    <span className="sr-only">{country.name}</span>
                  </button>
                ))
              ) : (
                <div className="px-3 py-4 text-sm text-gray-500 dark:text-gray-400">
                  Sin resultados.
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

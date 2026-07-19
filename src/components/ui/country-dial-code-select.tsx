'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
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

export function CountryDialCodeSelect({
  value,
  onChange,
  className = '',
  disabled = false,
  placeholder = 'Buscar país o código',
}: CountryDialCodeSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  const selectedCountry =
    COUNTRIES.find((c) => c.code === value) ?? COUNTRIES[0]!

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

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

      {open && !disabled && (
        <div className="absolute z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-dark">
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
        </div>
      )}
    </div>
  )
}

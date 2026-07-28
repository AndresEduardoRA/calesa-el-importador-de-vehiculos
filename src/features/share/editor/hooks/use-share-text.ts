'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { ShareableQuote } from '../../quote-share'
import { BRAND, type Network } from '../../social'
import {
  buildShareUrl,
  buildVehicleText,
  formatForNetwork,
  isClipboardOnlyNetwork,
  type ShareZoneKey,
} from '../../share'

/** `raw` = el texto base sin IA; una red = el copy generado para esa red. */
export type TextSelection = Network | 'raw'

export interface ShareTextApi {
  selection: TextSelection
  text: string
  zone: ShareZoneKey
  generating: boolean
  aiLoading: boolean
  select: (next: TextSelection) => void
  setText: (value: string) => void
  setZone: (zone: ShareZoneKey) => void
  regenerate: () => void
  runAi: (instruction: string) => void
  copy: () => void
  shareTo: () => void
}

/**
 * Estado del redactor de texto para compartir.
 *
 * Es la misma funcionalidad del tab de texto del `ShareModal` — texto base por
 * zona horaria, copy por red generado con IA y reescritura libre — extraída a un
 * hook para que la página pueda darle una UI mejor sin duplicar la lógica ni
 * tocar el modal.
 *
 * El texto de cada selección se cachea: cambiar de red y volver no vuelve a
 * gastar una llamada al modelo.
 */
export function useShareText(
  quote: ShareableQuote,
  advisorName: string | null,
): ShareTextApi {
  const [zone, setZone] = useState<ShareZoneKey>('bolivia')
  const [selection, setSelection] = useState<TextSelection>('raw')
  const [text, setTextState] = useState('')
  const [generating, setGenerating] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)

  const cacheRef = useRef<Partial<Record<TextSelection, string>>>({})

  const vehicleText = useMemo(
    () => buildVehicleText(quote, zone, advisorName),
    [quote, zone, advisorName],
  )

  // En modo "raw" el texto sigue a la zona horaria. Se ajusta durante el render
  // (patrón del ShareModal) en vez de en un efecto, para no encadenar renders.
  const [prevKey, setPrevKey] = useState({ vehicleText, selection })
  if (vehicleText !== prevKey.vehicleText || selection !== prevKey.selection) {
    setPrevKey({ vehicleText, selection })
    if (selection === 'raw') {
      setTextState(vehicleText)
    }
  }
  useEffect(() => {
    if (selection === 'raw') {
      cacheRef.current.raw = vehicleText
    }
  }, [vehicleText, selection])

  const generateFor = useCallback(
    async (net: Network) => {
      setGenerating(true)
      try {
        const resp = await fetch('/api/share/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            network: net,
            vehicle: cacheRef.current.raw ?? '',
            referenceUrl: quote.reference_url ?? '',
          }),
        })
        const data = (await resp.json()) as { text?: string; error?: string }
        if (!resp.ok || !data.text) {
          // Sin IA no se deja al usuario con la pantalla vacía: cae al texto base.
          const fallback = formatForNetwork(cacheRef.current.raw ?? '').text
          cacheRef.current[net] = fallback
          setTextState(fallback)
          toast.error(data.error ?? 'No se pudo generar el texto')
          return
        }
        cacheRef.current[net] = data.text
        setTextState(data.text)
      } catch {
        const fallback = formatForNetwork(cacheRef.current.raw ?? '').text
        cacheRef.current[net] = fallback
        setTextState(fallback)
        toast.error('Error al conectar con el asistente')
      } finally {
        setGenerating(false)
      }
    },
    [quote.reference_url],
  )

  const select = useCallback(
    (next: TextSelection) => {
      if (generating) {
        return
      }
      setSelection(next)
      const cached = cacheRef.current[next]
      if (cached !== undefined) {
        setTextState(cached)
        return
      }
      if (next === 'raw') {
        setTextState(vehicleText)
        cacheRef.current.raw = vehicleText
        return
      }
      void generateFor(next)
    },
    [generating, generateFor, vehicleText],
  )

  const setText = useCallback(
    (value: string) => {
      setTextState(value)
      cacheRef.current[selection] = value
    },
    [selection],
  )

  const regenerate = useCallback(() => {
    if (selection !== 'raw') {
      void generateFor(selection)
    }
  }, [selection, generateFor])

  const runAi = useCallback(
    async (instruction: string) => {
      const trimmed = instruction.trim()
      if (!trimmed || aiLoading || !text.trim()) {
        return
      }
      setAiLoading(true)
      try {
        const resp = await fetch('/api/share/rewrite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, instruction: trimmed }),
        })
        const data = (await resp.json()) as { text?: string; error?: string }
        if (!resp.ok || !data.text) {
          toast.error(data.error ?? 'No se pudo reescribir el texto')
          return
        }
        setTextState(data.text)
        cacheRef.current[selection] = data.text
        toast.success('Texto actualizado')
      } catch {
        toast.error('Error al conectar con el asistente')
      } finally {
        setAiLoading(false)
      }
    },
    [aiLoading, text, selection],
  )

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Texto copiado')
    } catch {
      toast.error('No se pudo copiar el texto')
    }
  }, [text])

  const shareTo = useCallback(async () => {
    if (selection === 'raw') {
      return
    }
    const url = buildShareUrl(selection, text, quote.reference_url ?? '')
    if (!url) {
      // Redes sin intent web (Estado de WhatsApp, TikTok): se copia y se pega.
      try {
        await navigator.clipboard.writeText(text)
        toast.success(`Texto copiado. Pégalo en ${BRAND[selection].label}.`)
      } catch {
        toast.error('No se pudo copiar el texto')
      }
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }, [selection, text, quote.reference_url])

  return {
    selection,
    text,
    zone,
    generating,
    aiLoading,
    select,
    setText,
    setZone,
    regenerate,
    runAi,
    copy,
    shareTo,
  }
}

export { isClipboardOnlyNetwork }

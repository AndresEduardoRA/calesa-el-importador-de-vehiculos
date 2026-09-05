'use client'

import { MessageCircle } from 'lucide-react'
import { useChatContext } from '../chat-provider'

/**
 * Burbuja de 56px del prototipo (`Chat Interno.dc.html:260-265`) —
 * `ref` reenviada para que `ChatWidgetLauncher` le devuelva el foco al
 * minimizar el panel.
 */
export function ChatWidgetBubble({
  onOpen,
  buttonRef,
}: {
  onOpen: () => void
  buttonRef: React.RefObject<HTMLButtonElement | null>
}) {
  const { unreadTotal } = useChatContext()

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onOpen}
      aria-label={
        unreadTotal > 0
          ? `Abrir chat, ${unreadTotal} mensajes sin leer`
          : 'Abrir chat'
      }
      className="fixed right-6 bottom-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand-500 text-white shadow-lg transition-colors hover:bg-brand-600"
    >
      <MessageCircle size={23} />
      {unreadTotal > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-(--color-paper) bg-(--color-copper) px-1 text-[0.6rem] font-bold text-white">
          {unreadTotal > 9 ? '9+' : unreadTotal}
        </span>
      )}
    </button>
  )
}

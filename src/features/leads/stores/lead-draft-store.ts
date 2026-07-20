import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import {
  EMPTY_LEAD_DRAFT,
  type LeadDraft,
} from '@/features/leads/lib/lead-draft'

// Borrador del formulario de CREAR lead, persistido en sessionStorage (sobrevive
// cerrar/reabrir el modal y recargar la pestaña; se limpia al cerrar la pestaña).
// EXCLUSIVO de crear: el modo editar nunca lee ni escribe este store.

interface LeadDraftState {
  draft: LeadDraft
  save: (draft: LeadDraft) => void
  clear: () => void
}

// Storage neutro para SSR (cuando no hay window/sessionStorage).
const noopStorage: Storage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {},
  key: () => null,
  length: 0,
}

export const useLeadDraftStore = create<LeadDraftState>()(
  persist(
    (set) => ({
      draft: EMPTY_LEAD_DRAFT,
      save: (draft) => set({ draft }),
      clear: () => set({ draft: EMPTY_LEAD_DRAFT }),
    }),
    {
      name: 'lead-create-draft',
      storage: createJSONStorage(() =>
        typeof window !== 'undefined' ? window.sessionStorage : noopStorage,
      ),
      partialize: (s) => ({ draft: s.draft }),
    },
  ),
)

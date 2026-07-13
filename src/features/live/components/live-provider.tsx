"use client";

import { createContext, useContext } from "react";

const LiveContext = createContext<boolean>(false);

// El valor refleja directamente el prop del server (leído de la cookie en el
// layout), así que no hay flash en el primer paint y se mantiene sincronizado:
// al alternar el Modo Live, router.refresh() re-renderiza el server y actualiza
// initialLive. No necesita estado local.
export function LiveProvider({
  initialLive,
  children,
}: {
  initialLive: boolean;
  children: React.ReactNode;
}) {
  return (
    <LiveContext.Provider value={initialLive}>{children}</LiveContext.Provider>
  );
}

export function useLive(): boolean {
  return useContext(LiveContext);
}

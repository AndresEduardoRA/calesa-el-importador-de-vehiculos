'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'

/**
 * Estado y handlers para una lista reordenable por drag & drop, con "mover al
 * frente" (índice 0, p. ej. imagen principal). Agnóstico del tipo de ítem: solo
 * gestiona los índices y reordena el array vía el setter recibido.
 */
export function useReorderableList<T>(setItems: Dispatch<SetStateAction<T[]>>) {
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  function onDragStart(i: number) {
    setDragIndex(i)
  }

  function onDragOver(e: React.DragEvent, i: number) {
    e.preventDefault()
    setOverIndex(i)
  }

  function onDrop(e: React.DragEvent, i: number) {
    e.preventDefault()
    const from = dragIndex
    setDragIndex(null)
    setOverIndex(null)
    if (from === null || from === i) {
      return
    }
    setItems((prev) => {
      const next = [...prev]
      const [item] = next.splice(from, 1)
      if (item === undefined) {
        return prev
      }
      next.splice(i, 0, item)
      return next
    })
  }

  function onDragEnd() {
    setDragIndex(null)
    setOverIndex(null)
  }

  function moveToFront(i: number) {
    if (i === 0) {
      return
    }
    setItems((prev) => {
      const next = [...prev]
      const [item] = next.splice(i, 1)
      if (item === undefined) {
        return prev
      }
      next.unshift(item)
      return next
    })
  }

  return {
    dragIndex,
    overIndex,
    onDragStart,
    onDragOver,
    onDrop,
    onDragEnd,
    moveToFront,
  }
}

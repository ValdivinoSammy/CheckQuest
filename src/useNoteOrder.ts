import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'

export function useNoteOrder(ids: string[], onMove: (from: string, to: string) => void) {
  const grid = useRef<HTMLDivElement>(null)
  const stopGesture = useRef<(() => void) | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [target, setTarget] = useState<string | null>(null)

  useEffect(() => () => stopGesture.current?.(), [])

  function start(event: PointerEvent<HTMLButtonElement>, id: string) {
    const container = grid.current
    if (!container || !event.isPrimary || event.button !== 0 || ids.length < 2) return

    stopGesture.current?.()
    const pointerId = event.pointerId
    const listeners = new AbortController()
    const startX = event.clientX
    const startY = event.clientY
    let cursor: { x: number; y: number } | null = null
    let frame = 0
    const handle = event.currentTarget
    handle.setPointerCapture(pointerId)

    function stop() {
      listeners.abort()
      cancelAnimationFrame(frame)
      stopGesture.current = null
      setDragging(null)
      setTarget(null)
    }

    const destination = (x: number, y: number) => {
      const bounds = container.getBoundingClientRect()
      if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null
      let closest: string | null = null
      let best = Infinity
      for (const card of Array.from(container.querySelectorAll<HTMLElement>('[data-sort-note]'))) {
        const rect = card.getBoundingClientRect()
        const dx = Math.max(rect.left - x, x - rect.right, 0)
        const dy = Math.max(rect.top - y, y - rect.bottom, 0)
        const distance = dx * dx + dy * dy
        if (distance < best) {
          best = distance
          closest = card.dataset.sortNote ?? null
        }
      }
      return closest
    }

    function scroll() {
      if (!cursor) return
      const edge = 55
      const velocity = cursor.y < edge ? -8 : cursor.y > window.innerHeight - edge ? 8 : 0
      if (velocity) {
        window.scrollBy(0, velocity)
        setTarget(destination(cursor.x, cursor.y))
      }
      frame = requestAnimationFrame(scroll)
    }

    stopGesture.current = stop
    const options = { signal: listeners.signal }
    window.addEventListener('pointermove', (move) => {
      if (move.pointerId !== pointerId) return
      if (!cursor) {
        if (Math.hypot(move.clientX - startX, move.clientY - startY) < 5) return
        setDragging(id)
        frame = requestAnimationFrame(scroll)
      }
      cursor = { x: move.clientX, y: move.clientY }
      setTarget(destination(cursor.x, cursor.y))
    }, options)
    window.addEventListener('pointerup', (end) => {
      if (end.pointerId !== pointerId) return
      const to = cursor && destination(end.clientX, end.clientY)
      stop()
      if (to && to !== id) onMove(id, to)
    }, options)
    window.addEventListener('pointercancel', (cancel) => {
      if (cancel.pointerId === pointerId) stop()
    }, options)
    window.addEventListener('blur', stop, options)
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.key === 'Escape') {
      stopGesture.current?.()
      return
    }
    if (!grid.current) return
    const columns = getComputedStyle(grid.current).gridTemplateColumns.split(' ').length
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }
    if (!Object.hasOwn(offsets, event.key)) return
    event.preventDefault()
    const to = ids[ids.indexOf(id) + offsets[event.key]]
    if (to) onMove(id, to)
  }

  return { grid, dragging, target, start, keyDown }
}

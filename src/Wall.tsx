import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { Icon } from './Icon'
import type { Note, Point, Reminder, WallPlacement } from './workspace'

const gap = 18
const noteHeight = 204
const minSize = 65
const maxStoredSize = 500
const previousSizes = [80, 100, 125, 150]
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const directions: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

type Dimensions = { width: number; height: number }
type NoteBounds = Point & Dimensions
type PositionKey = 'position' | 'mobilePosition'

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function savedPosition(point: Point | undefined) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.y >= 0 && point.x <= 100_000 && point.y <= 100_000 ? point : undefined
}

function sizePercent(note: WallPlacement, maxSize: number) {
  if (typeof note.wallScale === 'number' && Number.isFinite(note.wallScale)) {
    return clamp(Math.round(note.wallScale), minSize, maxSize)
  }
  return Math.min(maxSize, previousSizes[note.wallSize ?? 1] ?? 100)
}

function sizeOf(noteWidth: number, percent: number): Dimensions {
  return {
    width: noteWidth * percent / 100,
    height: noteHeight * percent / 100,
  }
}

function fitX(x: number, width: number, availableWidth: number) {
  return clamp(x, 0, Math.max(0, Math.floor(availableWidth - width - gap)))
}

function arrangeNotes(notes: WallPlacement[], noteWidth: number, viewportWidth: number, maxSize: number, key: PositionKey) {
  const compact = key === 'mobilePosition'
  const columns = Math.max(1, Math.floor((viewportWidth - gap) / (noteWidth + gap)))
  const entries = notes.map((note) => {
    const dimensions = sizeOf(noteWidth, sizePercent(note, maxSize))
    const position = savedPosition(note[key])
    return {
      ...dimensions,
      position,
    }
  })
  const occupied: NoteBounds[] = entries.flatMap(({ position, width, height }) =>
    position ? [{ ...position, width, height }] : [])
  if (compact) occupied.sort((first, second) => first.y - second.y)

  let nextY = gap
  return entries.map(({ position, width, height }) => {
    if (position) return { ...position, width, height }
    if (compact) {
      let y = nextY
      for (const other of occupied) {
        if (y < other.y + other.height + gap && other.y < y + height + gap) {
          y = other.y + other.height + gap
        }
      }
      nextY = y + height + gap
      return { x: gap, y, width, height }
    }
    let slot = 0
    while (true) {
      const x = gap + (slot % columns) * (noteWidth + gap)
      const y = gap + Math.floor(slot / columns) * (noteHeight + gap)
      slot += 1
      if (x !== gap && x + width + gap > viewportWidth) continue
      if (!occupied.some((other) =>
        x < other.x + other.width + 6 && other.x < x + width + 6 &&
        y < other.y + other.height + 6 && other.y < y + height + 6)) {
        const bounds = { x, y, width, height }
        occupied.push(bounds)
        return bounds
      }
    }
  })
}

type WallItem = Note | Reminder

export function Wall({ notes: pinnedNotes, reminders, now, renderNote, notebookTitle, onMove, onResize,
  onAddReminder, onRemoveReminder }: {
  notes: Note[]
  reminders: Reminder[]
  now: number
  renderNote: (note: Note) => ReactNode
  notebookTitle: (id: string) => string
  onMove: (id: string, point: Point, key: PositionKey) => Promise<boolean>
  onResize: (id: string, size: number, position: Point, key: PositionKey) => Promise<boolean>
  onAddReminder: (body: string, dueAt?: number) => Promise<boolean>
  onRemoveReminder: (id: string) => Promise<boolean>
}) {
  const notes: WallItem[] = [...pinnedNotes, ...reminders]
  const viewportRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const gesture = useRef<AbortController | null>(null)
  const [viewport, setViewport] = useState({ width: 280, height: 480 })
  const [zoom, setZoom] = useState<number | 'fit' | null>(null)
  const [preview, setPreview] = useState<{ id: string; point: Point } | null>(null)
  const [sizePreview, setSizePreview] = useState<{ id: string; percent: number } | null>(null)
  const [gesturing, setGesturing] = useState(false)
  const [raised, setRaised] = useState<string | null>(null)
  const [addingReminder, setAddingReminder] = useState(false)
  const addReminderButton = useRef<HTMLButtonElement>(null)

  function closeReminderForm() {
    setAddingReminder(false)
    addReminderButton.current?.focus()
  }

  async function saveReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const body = String(fields.get('body') ?? '').trim()
    const delay = fields.get('minutes')
    const minutes = delay ? Number(delay) : undefined
    if (!body || (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440))) return
    const dueAt = minutes === undefined ? undefined : Date.now() + minutes * 60_000
    if (await onAddReminder(body, dueAt)) closeReminderForm()
  }

  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const measure = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      if (width > 0 && height > 0) {
        setViewport((previous) => previous.width === width && previous.height === height ? previous : { width, height })
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => gesture.current?.abort(), [])

  const keepInWidth = viewport.width <= 780
  const positionKey: PositionKey = keepInWidth ? 'mobilePosition' : 'position'
  const availableWidth = viewport.width - gap * 2
  const noteWidth = keepInWidth ? Math.min(264, Math.floor(availableWidth * 0.75)) : 264
  const screenLimit = Math.floor(100 * availableWidth / noteWidth)
  const maxSize = keepInWidth ? screenLimit : clamp(screenLimit, 175, maxStoredSize)
  const originalBounds = arrangeNotes(notes, noteWidth, viewport.width, maxSize, positionKey)
  const bounds = originalBounds.map((frame, index) => sizePreview?.id === notes[index].id
    ? resizeFrame(frame, sizePreview.percent)
    : frame)
  const extent = bounds.reduce((extent, note) => ({
    width: Math.max(extent.width, note.x + note.width + gap),
    height: Math.max(extent.height, note.y + note.height + gap),
  }), { width: 1, height: 1 })
  const maxZoom = Math.min(1.6, keepInWidth ? viewport.width / extent.width : 1.6)
  const fitZoom = Math.min(1, viewport.width / extent.width, viewport.height / extent.height)
  const minZoom = Math.min(0.4, maxZoom / 2, fitZoom)
  const scale = clamp(zoom === 'fit' ? fitZoom : zoom ?? 1, minZoom, maxZoom)
  const zoomPercent = Math.max(1, Math.round(scale * 100))
  const stageWidth = keepInWidth ? viewport.width : Math.max(viewport.width, Math.ceil(extent.width * scale))
  const stageHeight = Math.max(viewport.height, Math.ceil(extent.height * scale))
  const width = stageWidth / scale
  const height = stageHeight / scale

  function resizeFrame(frame: NoteBounds, percent: number): NoteBounds {
    const dimensions = sizeOf(noteWidth, Math.min(percent, maxSize))
    return { ...frame, ...dimensions }
  }

  function adjustZoom(value: number) {
    setZoom(clamp(value, minZoom, maxZoom))
  }

  function fitWall() {
    setZoom('fit')
    viewportRef.current?.scrollTo(0, 0)
  }

  function bounded(point: Point, dimensions: Dimensions) {
    const maxY = Math.max(0, Math.floor(height - dimensions.height - gap))
    return { x: fitX(Math.round(point.x), dimensions.width, width),
      y: clamp(Math.round(point.y), 0, maxY) }
  }

  function trackPointer(
    event: PointerEvent<HTMLElement>,
    change: (event: globalThis.PointerEvent) => void,
    finish: (event?: globalThis.PointerEvent) => void,
  ) {
    const pointer = event.pointerId
    const active = new AbortController()
    gesture.current?.abort()
    gesture.current = active
    event.currentTarget.setPointerCapture(pointer)
    setGesturing(true)

    function end(event?: globalThis.PointerEvent) {
      active.abort()
      gesture.current = null
      setGesturing(false)
      finish(event)
    }

    const options = { signal: active.signal }
    window.addEventListener('pointermove', (event) => {
      if (event.pointerId === pointer) change(event)
    }, options)
    window.addEventListener('pointerup', (event) => {
      if (event.pointerId === pointer) end(event)
    }, options)
    window.addEventListener('pointercancel', (event) => {
      if (event.pointerId === pointer) end()
    }, options)
    window.addEventListener('blur', () => end(), options)
  }

  function startZoom(event: PointerEvent<HTMLInputElement>) {
    if (!event.isPrimary || event.button !== 0) return
    const slider = event.currentTarget
    const rect = slider.getBoundingClientRect()
    const thumbRadius = 8
    const updateFromPointer = (pointer: { clientX: number }) => {
      const progress = (pointer.clientX - rect.left - thumbRadius) / (rect.width - thumbRadius * 2)
      adjustZoom(minZoom + progress * (maxZoom - minZoom))
    }
    event.preventDefault()
    slider.focus({ preventScroll: true })
    updateFromPointer(event)
    trackPointer(event, updateFromPointer, (end) => {
      if (end) updateFromPointer(end)
    })
  }

  function startMove(event: PointerEvent<HTMLButtonElement>, id: string, origin: NoteBounds) {
    const canvas = canvasRef.current
    if (!event.isPrimary || event.button !== 0 || !canvas) return
    const rect = canvas.getBoundingClientRect()
    const visualScale = rect.width / width
    const offset = { x: (event.clientX - rect.left) / visualScale - origin.x, y: (event.clientY - rect.top) / visualScale - origin.y }
    setRaised(id)
    setPreview({ id, point: origin })

    const pointAt = (event: globalThis.PointerEvent) => {
      const currentRect = canvas.getBoundingClientRect()
      const currentScale = currentRect.width / width
      return bounded({
        x: (event.clientX - currentRect.left) / currentScale - offset.x,
        y: (event.clientY - currentRect.top) / currentScale - offset.y,
      }, origin)
    }

    trackPointer(event, (move) => setPreview({ id, point: pointAt(move) }), (end) => {
      const point = end ? pointAt(end) : origin
      if (point.x === origin.x && point.y === origin.y) {
        setPreview(null)
        return
      }
      setPreview({ id, point })
      void onMove(id, point, positionKey).finally(() => setPreview((current) => current?.id === id ? null : current))
    })
  }

  function commitSize(note: WallItem, frame: NoteBounds, size: number) {
    const percent = clamp(Math.round(size), minSize, maxSize)
    if (percent === sizePercent(note, maxSize)) {
      setSizePreview(null)
      return
    }
    setRaised(note.id)
    setSizePreview({ id: note.id, percent })
    const { x, y } = resizeFrame(frame, percent)
    void onResize(note.id, percent, { x, y }, positionKey).finally(() => {
      setSizePreview((current) => current?.id === note.id && current.percent === percent ? null : current)
    })
  }

  function startResize(event: PointerEvent<HTMLButtonElement>, note: WallItem, frame: NoteBounds) {
    const canvas = canvasRef.current
    if (!event.isPrimary || event.button !== 0 || !canvas) return
    const origin = { x: event.clientX, y: event.clientY }
    const visualScale = canvas.getBoundingClientRect().width / width
    const startSize = sizePercent(note, maxSize)
    const diagonalSquared = noteWidth ** 2 + noteHeight ** 2
    const percentAt = (event: globalThis.PointerEvent) => {
      const distance = (event.clientX - origin.x) * noteWidth + (event.clientY - origin.y) * noteHeight
      return clamp(Math.round(startSize + 100 * distance / (visualScale * diagonalSquared)), minSize, maxSize)
    }
    setRaised(note.id)
    trackPointer(event, (move) => setSizePreview({ id: note.id, percent: percentAt(move) }), (end) => {
      if (end) commitSize(note, frame, percentAt(end))
      else setSizePreview(null)
    })
  }

  function moveWithKeys(event: KeyboardEvent<HTMLButtonElement>, id: string, origin: NoteBounds) {
    if (!Object.hasOwn(directions, event.key)) return
    event.preventDefault()
    const direction = directions[event.key]
    const step = event.shiftKey ? 40 : 10
    const next = bounded({ x: origin.x + direction.x * step, y: origin.y + direction.y * step }, origin)
    if (next.x === origin.x && next.y === origin.y) return
    setRaised(id)
    void onMove(id, next, positionKey).then(() => {
      canvasRef.current?.querySelector<HTMLElement>('[data-raised="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }

  return (
    <section className="wall-section" aria-labelledby="wall-title" data-gesturing={gesturing}>
      <header className="wall-heading">
        <div className="wall-heading-copy">
          <h1 id="wall-title">Mural</h1>
          {notes.length > 0 && <p id="wall-instructions">Use o alfinete para mover e o canto para redimensionar.</p>}
        </div>
        <div className="wall-controls">
          <button type="button" ref={addReminderButton} className="button primary wall-add-reminder"
            aria-expanded={addingReminder} aria-controls={addingReminder ? 'wall-reminder-form' : undefined}
            onClick={() => setAddingReminder((open) => !open)}><Icon name="plus" />Lembrete</button>
          {notes.length > 0 && (
            <div className="wall-zoom" role="group" aria-label="Zoom do mural">
              <button type="button" className="icon-button" aria-label="Diminuir zoom" title="Diminuir zoom"
                disabled={scale <= minZoom + 0.001} onClick={() => adjustZoom(scale - 0.05)}><Icon name="minus" /></button>
              <input type="range" aria-label="Ajustar zoom do mural" aria-valuetext={`${zoomPercent}%`}
                min={minZoom} max={maxZoom} step="any" value={scale}
                onPointerDown={startZoom}
                onChange={(event) => adjustZoom(event.currentTarget.valueAsNumber)}
                onKeyDown={(event) => {
                  if (!Object.hasOwn(directions, event.key)) return
                  event.preventDefault()
                  const { x, y } = directions[event.key]
                  adjustZoom(scale + (x - y) * (event.shiftKey ? 0.05 : 0.01))
                }} />
              <output aria-label="Zoom atual">{zoomPercent}%</output>
              <button type="button" className="icon-button" aria-label="Aumentar zoom" title="Aumentar zoom"
                disabled={scale >= maxZoom - 0.001} onClick={() => adjustZoom(scale + 0.05)}><Icon name="plus" /></button>
              <button type="button" className="icon-button zoom-fit" aria-label="Ajustar mural à tela" title="Ajustar mural à tela"
                onClick={fitWall}><Icon name="fit" /></button>
            </div>
          )}
        </div>
      </header>
      {addingReminder && (
        <form id="wall-reminder-form" className="wall-reminder-form" onSubmit={saveReminder}>
          <label>O que você quer lembrar?
            <textarea name="body" rows={2} maxLength={280} required autoFocus
              onInput={(event) => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Escreva o lembrete.')} />
          </label>
          <label>Avisar em (minutos)
            <input name="minutes" type="number" min={1} max={1440} step={1} placeholder="Opcional" />
            <small>O aviso aparece com o CheckQuest aberto.</small>
          </label>
          <div className="wall-reminder-actions">
            <button type="button" className="button secondary" onClick={closeReminderForm}>Cancelar</button>
            <button type="submit" className="button primary">Adicionar</button>
          </div>
        </form>
      )}
      <div className="wall-viewport" data-fit-width={keepInWidth} ref={viewportRef}>
        {notes.length ? (
          <div className="wall-stage" style={{ width: stageWidth, height: stageHeight }}>
            <div className="wall-canvas" ref={canvasRef} style={{ width, height, transform: `scale(${scale})` }}>
              <span className="sr-only" id="wall-resize-instructions">Arraste o canto da nota ou use as setas para alterar seu tamanho.</span>
              {notes.map((note, index) => {
                const frame = bounds[index]
                const moving = preview?.id === note.id
                const point = moving ? preview.point : frame
                const size = sizePreview?.id === note.id ? Math.min(sizePreview.percent, maxSize) : sizePercent(note, maxSize)
                const task = 'folderId' in note
                const title = task ? notebookTitle(note.folderId) : 'Lembrete'
                const itemName = task ? `nota ${note.title}` : `lembrete: ${note.body}`
                return (
                  <div key={note.id} className={`wall-note${moving ? ' is-moving' : ''}`}
                    data-raised={raised === note.id}
                    data-reminder={!task}
                    style={{ width: frame.width, height: frame.height, left: point.x, top: point.y }}>
                    <div className="wall-note-bar">
                      <button type="button" className="wall-handle" aria-label={`Mover ${itemName}`}
                        aria-describedby={`wall-notebook-${note.id} wall-instructions`} title={title}
                        onPointerDown={(event) => startMove(event, note.id, frame)}
                        onKeyDown={(event) => moveWithKeys(event, note.id, frame)}>
                        <span id={`wall-notebook-${note.id}`} className="wall-notebook-title">{title}</span>
                        <Icon name="pin" />
                      </button>
                      <button type="button" className="icon-button note-size" aria-label={`Diminuir tamanho de ${itemName}`}
                        title="Diminuir 5%" disabled={size <= minSize} onClick={() => commitSize(note, frame, size - 5)}>
                        <Icon name="minus" />
                      </button>
                      <span className="note-size-value" aria-hidden="true">{size}%</span>
                      <button type="button" className="icon-button note-size" aria-label={`Aumentar tamanho de ${itemName}`}
                        title="Aumentar 5%" disabled={size >= maxSize} onClick={() => commitSize(note, frame, size + 5)}>
                        <Icon name="plus" />
                      </button>
                    </div>
                    {task ? renderNote(note) : (
                      <div className="wall-reminder-card">
                        <p>{note.body}</p>
                        <div className="wall-reminder-footer">
                          {note.dueAt !== undefined && (
                            <time dateTime={new Date(note.dueAt).toISOString()} data-due={note.dueAt <= now}>
                              {note.dueAt <= now ? 'Hora do lembrete' : dateFormat.format(note.dueAt)}
                            </time>
                          )}
                          <button type="button" className="icon-button trash-button" title="Remover lembrete"
                            aria-label={`Remover lembrete: ${note.body}`} onClick={() => void onRemoveReminder(note.id)}>
                            <Icon name="trash" />
                          </button>
                        </div>
                      </div>
                    )}
                    <button type="button" className="icon-button note-resize" aria-label={`Redimensionar ${itemName}`}
                      aria-describedby="wall-resize-instructions" title="Arraste para redimensionar"
                      onPointerDown={(event) => startResize(event, note, frame)}
                      onKeyDown={(event) => {
                        if (!Object.hasOwn(directions, event.key)) return
                        event.preventDefault()
                        const direction = directions[event.key]
                        commitSize(note, frame, size + (direction.x + direction.y) * (event.shiftKey ? 5 : 1))
                      }}>
                      <Icon name="resize" />
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="wall-empty">
            <Icon name="pin" />
            <h2>O mural está vazio</h2>
            <p>Adicione um lembrete ou fixe uma tarefa.</p>
          </div>
        )}
      </div>
    </section>
  )
}

import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Icon } from './Icon'

const linkPattern = /\b(?:https?:\/\/|www\.)[^\s<>"]+/giu

function linkText(match: string, preceding?: string) {
  let value = match.replace(/[.,!?;:]+$/u, '')
  while (value.endsWith(')') && value.split(')').length > value.split('(').length) value = value.slice(0, -1)
  const closingQuote = preceding === "'" ? "'" : preceding === '‘' ? '’' : undefined
  if (closingQuote && value.endsWith(closingQuote)) value = value.slice(0, -1)
  return value
}

export function TaskDescription({ body }: { body: string }) {
  const parts: ReactNode[] = []
  let start = 0
  for (const match of body.matchAll(linkPattern)) {
    const text = linkText(match[0], body[match.index - 1])
    let url: URL
    try {
      url = new URL(/^www\./iu.test(text) ? `https://${text}` : text)
    } catch {
      continue
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
    parts.push(body.slice(start, match.index))
    parts.push(
      <a key={match.index} className="description-link" href={url.href} target="_blank" rel="noopener noreferrer"
        aria-label={`Abrir link ${text}`} title={text}><Icon name="external" /></a>,
    )
    start = match.index + text.length
  }
  parts.push(body.slice(start))
  return <p>{parts}</p>
}

export function QuickListEntry({ title, onAdd }: {
  title: string
  onAdd: (item: string) => Promise<boolean>
}) {
  const field = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [adding, setAdding] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const item = value.trim()
    if (!item || adding) return
    setAdding(true)
    try {
      if (await onAdd(item)) setValue('')
    } finally {
      setAdding(false)
      requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
    }
  }

  return (
    <form className="list-entry" onSubmit={submit} aria-label={`Adicionar item em ${title}`}>
      <input ref={field} type="text" placeholder="Novo item" aria-label={`Novo item em ${title}`}
        value={value} maxLength={120} disabled={adding} onChange={(event) => setValue(event.currentTarget.value)} />
      <button type="submit" className="icon-button" aria-label="Adicionar item" title="Adicionar item"
        disabled={adding || !value.trim()}><Icon name="plus" /></button>
    </form>
  )
}

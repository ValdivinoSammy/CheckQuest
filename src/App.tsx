import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { Icon } from './Icon'
import { QuickListEntry, TaskDescription } from './NoteContents'
import { AuthScreen } from './AuthScreen'
import { Avatar, ProfileEditor } from './ProfilePhoto'
import { useAccount } from './useAccount'
import type { Account } from './useAccount'
import { Wall } from './Wall'
import { Finance } from './Finance'
import { CategoryRemovalConflict, emptyFinance } from './financeData'
import type { CategoryRemoval } from './financeData'
import { useNoteOrder } from './useNoteOrder'
import { folderBranch, indexFolders, newFolder, normalize, workspaceStorage } from './workspace'
import type { Folder, Note, WallPlacement, Workspace } from './workspace'
import './App.css'

type DialogState =
  | { type: 'folder'; parentId?: string }
  | { type: 'rename-folder'; folder: Folder }
  | { type: 'note'; note?: Note; folderId?: string }
  | { type: 'delete-folder'; folder: Folder }
  | { type: 'delete-note'; note: Note }

const filters = [
  { id: 'all', label: 'Em aberto' },
  { id: 'done', label: 'Concluídas' },
] as const

function tint(folder: Folder): CSSProperties {
  return { '--hue': folder.hue } as CSSProperties
}

function countLabel(count: number, list = false) {
  if (list) return count === 1 ? '1 item' : `${count} itens`
  return count === 1 ? '1 tarefa' : `${count} tarefas`
}

const stampFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function TimeStamp({ value, label }: { value?: string | null; label: string }) {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return <span className="entry-time">{label} <time dateTime={value}>{stampFormat.format(date)}</time></span>
}

function readWorkspace() {
  try {
    return { workspace: workspaceStorage.load(), error: '' }
  } catch {
    return {
      workspace: { folders: [], notes: [] },
      error: 'Não foi possível carregar as notas salvas neste navegador.',
    }
  }
}

function Editor({ state, folders, currentFolder, busy, error, onClose, onSave }: {
  state: DialogState
  folders: Folder[]
  currentFolder?: Folder
  busy: boolean
  error: string
  onClose: () => void
  onSave: (form: FormData) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const renameInput = useRef<HTMLInputElement>(null)
  const editing = state.type === 'note' ? state.note : undefined
  const renaming = state.type === 'rename-folder' ? state.folder : undefined
  const targetFolder = state.type === 'delete-note'
    ? folders.find((folder) => folder.id === state.note.folderId)
    : currentFolder
  const list = targetFolder?.kind === 'list'
  const deleting = state.type === 'delete-folder' || state.type === 'delete-note'
  const hasSubnotes = state.type === 'delete-folder' && folders.some((folder) => folder.parentId === state.folder.id)
  const title = {
    folder: state.type === 'folder' && state.parentId ? 'Nova subnota' : 'Nova nota',
    'rename-folder': 'Renomear nota',
    note: list ? 'Editar item' : editing ? 'Editar tarefa' : 'Nova tarefa',
    'delete-folder': 'Excluir nota',
    'delete-note': list ? 'Excluir item' : 'Excluir tarefa',
  }[state.type]

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    renameInput.current?.focus()
    renameInput.current?.select()
    return () => dialog?.close()
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const input = event.currentTarget.elements.namedItem('title')
    if (input instanceof HTMLInputElement && !input.value.trim()) {
      input.setCustomValidity('Informe um título.')
      input.reportValidity()
      return
    }
    onSave(form)
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={(event) => {
      if (busy) event.preventDefault()
      else onClose()
    }}>
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button" aria-label="Fechar" disabled={busy} onClick={onClose}><Icon name="close" /></button>
      </div>
      <form onSubmit={submit}>
        {deleting ? (
          <p className="delete-copy">
            {state.type === 'delete-folder'
              ? <>Excluir <strong>{state.folder.title}</strong>{hasSubnotes ? ', suas tarefas e todas as subnotas?' : ' e seu conteúdo?'}</>
              : <>Excluir <strong>{state.note.title}</strong>?</>}
          </p>
        ) : (
          <>
            <label>Título
              <input ref={renaming ? renameInput : undefined} name="title" required maxLength={state.type === 'folder' || renaming ? 60 : 120} autoFocus
                defaultValue={renaming?.title ?? editing?.title} onInput={(event) => event.currentTarget.setCustomValidity('')} />
            </label>
            {state.type === 'folder' && !state.parentId && (
              <fieldset className="note-type">
                <legend>Tipo de nota</legend>
                <label><input type="radio" name="kind" value="tasks" defaultChecked /> <Icon name="book" />Tarefas</label>
                <label><input type="radio" name="kind" value="list" /> <Icon name="list" />Lista</label>
              </fieldset>
            )}
            {state.type === 'note' && !list && (
              <>
                <label>Nota
                  <select name="folder" required defaultValue={editing?.folderId ?? currentFolder?.id ?? folders[0]?.id}>
                    {folders.filter((folder) => folder.kind !== 'list').map((folder) => <option key={folder.id} value={folder.id}>{folder.title}</option>)}
                  </select>
                </label>
                <label>Descrição <span className="optional">opcional</span>
                  <textarea name="body" rows={4} maxLength={3000} defaultValue={editing?.body} />
                </label>
              </>
            )}
          </>
        )}
        {error && <p className="storage-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose} autoFocus={deleting}>Cancelar</button>
          <button className={`button ${deleting ? 'danger' : 'primary'}`} type="submit" disabled={busy}>
            {busy ? 'Salvando…' : deleting ? 'Excluir' : renaming ? 'Salvar nome' : state.type === 'folder' ? 'Criar nota' : list ? 'Salvar item' : 'Salvar tarefa'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function NoteCard({ note, folder, onToggle, onPin, onEdit, onDelete }: {
  note: Note
  folder: Folder
  onToggle: () => void
  onPin: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const list = folder.kind === 'list'
  const entryLabel = list ? 'item' : 'tarefa'
  return (
    <article className={`note-card${note.done ? ' note-done' : ''}${list ? ' list-item' : ''}`} style={tint(folder)}>
      <button type="button" className="note-check" aria-pressed={note.done}
        aria-label={`${note.done ? 'Reabrir' : 'Concluir'} ${entryLabel} ${note.title}`} onClick={onToggle}>
        {note.done && <Icon name="check" />}
      </button>
      <div className="note-copy">
        <h3>{note.title}</h3>
        {note.body && <TaskDescription body={note.body} />}
        <TimeStamp value={note.createdAt} label={list ? 'Adicionado em' : 'Criada em'} />
        {note.done && <TimeStamp value={note.completedAt} label={list ? 'Marcado em' : 'Concluída em'} />}
      </div>
      <div className="note-actions">
        {!list && !note.done && <button type="button" className="icon-button pin-button" aria-pressed={note.pinned}
          aria-label={note.pinned ? `Retirar do mural: ${note.title}` : `Fixar no mural: ${note.title}`}
          title={note.pinned ? 'Retirar do mural' : 'Fixar no mural'} onClick={onPin}><Icon name="pin" /></button>}
        <button type="button" className="icon-button" aria-label={`Editar ${entryLabel} ${note.title}`}
          title={`Editar ${entryLabel}`} onClick={onEdit}><Icon name="edit" /></button>
        <button type="button" className="icon-button trash-button" aria-label={`Excluir ${entryLabel} ${note.title}`}
          title={`Excluir ${entryLabel}`} onClick={onDelete}><Icon name="trash" /></button>
      </div>
    </article>
  )
}

export default function App() {
  const session = useAccount()
  const [authOpen, setAuthOpen] = useState(false)
  const [darkTheme, setDarkTheme] = useState(() => {
    try { return localStorage.getItem('checkquest.theme') === 'dark' } catch { return false }
  })

  useLayoutEffect(() => {
    const theme = darkTheme ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', darkTheme ? '#1e1a21' : '#f1ebe5')
    try { localStorage.setItem('checkquest.theme', theme) } catch { /* The current page can still use the theme. */ }
  }, [darkTheme])

  if (session.connecting && !authOpen) {
    return (
      <main className="loading-screen" aria-labelledby="loading-title">
        <div className="loading-sheets" aria-hidden="true">
          <span className="loading-sheet"><Icon name="app" /></span>
        </div>
        <h1 id="loading-title">CheckQuest</h1>
        <p role="status">Carregando seu espaço…</p>
        <div className="loading-track" aria-hidden="true" />
      </main>
    )
  }

  if (authOpen && !session.account) {
    return <AuthScreen pending={session.pending} error={session.error} onSubmit={session.submit}
      onBack={() => setAuthOpen(false)} onClear={() => session.setError('')} />
  }

  return (
    <Organizer key={session.account?.uid ?? 'guest'} account={session.account} pending={session.pending}
      darkTheme={darkTheme} onThemeToggle={() => setDarkTheme((dark) => !dark)}
      sessionError={session.error} onLogin={() => setAuthOpen(true)} onSaveProfile={session.saveProfile} onLogout={() => {
        setAuthOpen(false)
        void session.logout()
      }} />
  )
}

function Organizer({ account, pending, sessionError, darkTheme, onThemeToggle, onLogin, onLogout, onSaveProfile }: {
  account: Account | null
  pending: boolean
  sessionError: string
  darkTheme: boolean
  onThemeToggle: () => void
  onLogin: () => void
  onLogout: () => void
  onSaveProfile: (name: string, photo: string | null) => Promise<void>
}) {
  const [initial] = useState(() => account ? { workspace: account.workspace, error: '' } : readWorkspace())
  const [workspace, setWorkspace] = useState(initial.workspace)
  const [storageError, setStorageError] = useState(initial.error)
  const [view, setView] = useState<'overview' | 'wall' | 'finance'>('overview')
  const board = view === 'wall'
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<typeof filters[number]['id']>('all')
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [collapsed, setCollapsed] = useState(new Set<string>())
  const [profileEditorOpen, setProfileEditorOpen] = useState(false)
  const writePending = useRef(false)
  const { folders, notes } = workspace
  const reminders = workspace.reminders ?? []
  const nextReminder = reminders.reduce((next, reminder) =>
    reminder.dueAt !== undefined && reminder.dueAt > now ? Math.min(next, reminder.dueAt) : next, Infinity)
  const dueReminder = reminders.filter((reminder) => reminder.dueAt !== undefined && reminder.dueAt <= now)
    .sort((first, second) => (second.dueAt ?? 0) - (first.dueAt ?? 0))[0]

  useEffect(() => {
    if (!Number.isFinite(nextReminder)) return
    const refresh = () => setNow(Date.now())
    const timeout = window.setTimeout(refresh, Math.min(2_147_483_647, Math.max(0, nextReminder - Date.now()) + 5))
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [nextReminder, now])

  const search = normalize(query.trim())
  const listIds = new Set(folders.filter((folder) => folder.kind === 'list').map((folder) => folder.id))
  const isListItem = (note: Note) => listIds.has(note.folderId)
  const pinned = notes.filter((note) => note.pinned && !note.done && !isListItem(note))
  const matching = search ? notes.filter((note) => {
    const notebook = folders.find((item) => item.id === note.folderId)
    return normalize(`${note.title} ${note.body} ${notebook?.title ?? ''}`).includes(search)
  }) : notes
  const completed = matching.filter((note) => note.done && !isListItem(note))
  const open = matching.filter((note) => !note.done || isListItem(note))
  const pendingCount = open.filter((note) => !note.done).length
  const filtered = filter === 'done' ? completed : open
  const children = indexFolders(folders)
  const branches = new Map(folders.map((folder) => [folder.id, {
    entries: [] as Note[],
    total: 0,
    done: 0,
    visible: filter === 'all' && (!search || normalize(folder.title).includes(search)),
  }]))
  for (const note of filtered) {
    const branch = branches.get(note.folderId)!
    branch.entries.push(note)
    branch.visible = true
  }
  for (const note of notes) {
    if (isListItem(note)) continue
    const branch = branches.get(note.folderId)!
    branch.total++
    if (note.done) branch.done++
  }
  for (const folder of folderBranch(children).reverse()) {
    if (!folder.parentId) continue
    const branch = branches.get(folder.id)!
    const parent = branches.get(folder.parentId)!
    parent.total += branch.total
    parent.done += branch.done
    parent.visible ||= branch.visible
  }
  const roots = (children.get(undefined) ?? []).filter((folder) => branches.get(folder.id)!.visible)
  const canReorder = filter === 'all' && !search && roots.length > 1
  const noteOrder = useNoteOrder(canReorder ? roots.map((folder) => folder.id) : [], moveFolder)
  const canAdd = filter === 'all'

  function moveFolder(from: string, to: string) {
    const index = folders.findIndex((folder) => folder.id === from)
    const destination = folders.findIndex((folder) => folder.id === to)
    if (index < 0 || destination < 0 || index === destination) return
    const ordered = [...folders]
    const [moved] = ordered.splice(index, 1)
    ordered.splice(destination, 0, moved)
    const position = ordered.filter((folder) => !folder.parentId).findIndex((folder) => folder.id === from) + 1
    void commit({ ...workspace, folders: ordered }, `Nota ${moved.title} movida para a posição ${position}.`)
  }

  async function commit(next: Workspace, message: string, categoryRemoval?: CategoryRemoval) {
    if (writePending.current) return false
    if (account) {
      writePending.current = true
      setSaving(true)
      setStorageError('')
      setWorkspace(next)
      try {
        const { saveAccountWorkspace } = await import('./firebase')
        setWorkspace(await saveAccountWorkspace(account.uid, workspace, next, categoryRemoval))
        setStatus(message)
        return true
      } catch (error) {
        setWorkspace(workspace)
        const denied = error instanceof Error && 'code' in error && error.code === 'permission-denied'
        setStorageError(error instanceof CategoryRemovalConflict ? error.message : denied
          ? 'O Firestore recusou o salvamento. Verifique as permissões da conta e as regras publicadas do projeto.'
          : 'Não foi possível salvar na conta. Verifique a conexão e tente novamente.')
        return false
      } finally {
        writePending.current = false
        setSaving(false)
      }
    }
    try {
      workspaceStorage.save(next)
      setStorageError('')
    } catch {
      setStorageError('As alterações estão nesta página, mas o navegador não conseguiu salvá-las.')
    }
    setWorkspace(next)
    setStatus(message)
    return true
  }

  function updateNote(id: string, changes: Partial<Note>, message: string) {
    return commit({ ...workspace, notes: notes.map((note) => note.id === id ? { ...note, ...changes } : note) }, message)
  }

  function updateWallItem(id: string, changes: WallPlacement, message: string) {
    if (!reminders.some((reminder) => reminder.id === id)) return updateNote(id, changes, message)
    return commit({
      ...workspace,
      reminders: reminders.map((reminder) => reminder.id === id ? { ...reminder, ...changes } : reminder),
    }, message)
  }

  function addReminder(body: string, dueAt?: number) {
    const reminder = {
      id: crypto.randomUUID(), body,
      ...(dueAt !== undefined && { dueAt }),
    }
    return commit({ ...workspace, reminders: [...reminders, reminder] }, 'Lembrete adicionado ao mural.')
  }

  function removeReminder(id: string) {
    return commit({ ...workspace, reminders: reminders.filter((reminder) => reminder.id !== id) }, 'Lembrete removido.')
  }

  function addEntry(folderId: string, title: string, body: string, message: string) {
    const note = { id: crypto.randomUUID(), folderId, title, body, done: false, pinned: false, createdAt: new Date().toISOString() }
    return commit({ ...workspace, notes: [...notes, note] }, message)
  }

  async function saveDialog(form: FormData) {
    if (!dialog) return
    const title = String(form.get('title') ?? '').trim()

    switch (dialog.type) {
      case 'folder': {
        const kind = !dialog.parentId && form.get('kind') === 'list' ? 'list' : 'tasks'
        const created = newFolder(title, folders, kind, dialog.parentId)
        if (!await commit({ ...workspace, folders: [...folders, created] }, 'Nota criada.')) return
        setQuery('')
        setFilter('all')
        break
      }
      case 'note': {
        if (dialog.note && isListItem(dialog.note)) {
          if (!await updateNote(dialog.note.id, { title }, 'Item atualizado.')) return
          break
        }
        const folderId = String(form.get('folder') ?? '')
        if (!folders.some((item) => item.id === folderId && item.kind !== 'list')) return
        const body = String(form.get('body') ?? '').trim()
        if (dialog.note) {
          if (!await updateNote(dialog.note.id, { folderId, title, body }, 'Tarefa atualizada.')) return
        } else {
          if (!await addEntry(folderId, title, body, 'Tarefa criada.')) return
          setQuery('')
          setFilter('all')
        }
        break
      }
      case 'rename-folder': {
        const { id } = dialog.folder
        const updated = folders.map((folder) => folder.id === id ? { ...folder, title } : folder)
        if (!await commit({ ...workspace, folders: updated }, 'Nota renomeada.')) return
        break
      }
      case 'delete-note':
        if (!await commit({ ...workspace, notes: notes.filter((item) => item.id !== dialog.note.id) },
          isListItem(dialog.note) ? 'Item excluído.' : 'Tarefa excluída.')) return
        break
      case 'delete-folder': {
        const id = dialog.folder.id
        const removed = new Set([id, ...folderBranch(children, id).map((folder) => folder.id)])
        if (!await commit({ ...workspace, folders: folders.filter((item) => !removed.has(item.id)), notes: notes.filter((item) => !removed.has(item.folderId)) }, 'Nota excluída.')) return
        break
      }
    }
    setDialog(null)
  }

  function renderNote(note: Note) {
    const notebook = folders.find((item) => item.id === note.folderId)
    if (!notebook) return null
    const list = notebook.kind === 'list'
    return <NoteCard key={note.id} note={note} folder={notebook}
      onToggle={() => updateNote(note.id, {
        done: !note.done, pinned: false, completedAt: note.done ? null : new Date().toISOString(),
      },
        list ? (note.done ? 'Item reaberto.' : 'Item marcado.') : (note.done ? 'Tarefa reaberta.' : 'Tarefa concluída.'))}
      onPin={() => updateNote(note.id, { pinned: !note.pinned }, note.pinned ? 'Tarefa retirada do mural.' : 'Tarefa fixada no mural.')}
      onEdit={() => setDialog({ type: 'note', note })}
      onDelete={() => setDialog({ type: 'delete-note', note })} />
  }

  function renderEntries(folder: Folder, subnotes?: ReactNode) {
    return (
      <>
        {branches.get(folder.id)!.entries.map(renderNote)}
        {subnotes}
        {canAdd && (folder.kind === 'list' ? (
          <QuickListEntry title={folder.title} onAdd={(item) => addEntry(folder.id, item, '', 'Item adicionado.')} />
        ) : (
          <div className="note-add-actions">
            <button type="button" className="add-note" aria-label={`Nova tarefa em ${folder.title}`}
              onClick={() => setDialog({ type: 'note', folderId: folder.id })}>
              <Icon name="plus" />Nova tarefa
            </button>
            <button type="button" className="add-note" aria-label={`Nova nota em ${folder.title}`}
              onClick={() => setDialog({ type: 'folder', parentId: folder.id })}>
              <Icon name="plus" />Nova nota
            </button>
          </div>
        ))}
      </>
    )
  }

  function renderSubnotes(root: Folder) {
    const visible: { folder: Folder; depth: number }[] = []
    const pending = (children.get(root.id) ?? []).map((folder) => ({ folder, depth: 1 })).reverse()
    while (pending.length) {
      const { folder, depth } = pending.pop()!
      if (!branches.get(folder.id)!.visible) continue
      visible.push({ folder, depth })
      if (!collapsed.has(folder.id)) {
        for (const child of children.get(folder.id) ?? []) pending.push({ folder: child, depth: depth + 1 })
      }
    }

    const cards = new Map<string, ReactNode>()
    function cardList(parent: Folder) {
      const items = (children.get(parent.id) ?? []).map((folder) => cards.get(folder.id)).filter(Boolean)
      return items.length > 0 && <div className="subnote-tree">{items}</div>
    }

    for (const { folder, depth } of visible.reverse()) {
      const branch = branches.get(folder.id)!
      const expanded = !collapsed.has(folder.id)
      const percent = branch.total ? Math.round(100 * branch.done / branch.total) : 0
      cards.set(folder.id,
        <section key={folder.id} className="subnote" aria-labelledby={`notebook-${folder.id}`}
          style={{ ...tint(folder), '--indent': depth > 1 && depth <= 5 ? 1 : 0 } as CSSProperties}>
          <header className="subnote-header">
            <h3>
              <button type="button" className="subnote-toggle" aria-expanded={expanded}
                onClick={() => setCollapsed((previous) => {
                  const next = new Set(previous)
                  if (next.has(folder.id)) next.delete(folder.id)
                  else next.add(folder.id)
                  return next
                })}>
                <Icon name="chevron" /><span id={`notebook-${folder.id}`}>{folder.title}</span>
              </button>
            </h3>
            {expanded && <>
              <span className="subnote-progress" title={`${branch.done} de ${branch.total} tarefas concluídas`}>{percent}%</span>
              {canAdd && <button type="button" className="icon-button trash-button"
                aria-label={`Excluir nota ${folder.title}`}
                onClick={() => setDialog({ type: 'delete-folder', folder })}><Icon name="trash" /></button>}
            </>}
          </header>
          {expanded && <div className="subnote-entries">
            <TimeStamp value={folder.createdAt} label="Criada em" />
            {renderEntries(folder, cardList(folder))}
          </div>}
        </section>,
      )
    }
    return cardList(root)
  }

  return (
    <div className={`shell${board ? ' mural-mode' : ''}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand" aria-label="CheckQuest, visão geral" onClick={() => setView('overview')}>
            <span className="brand-icon"><Icon name="app" /></span><span>CheckQuest</span>
          </button>
          <nav aria-label="Área de trabalho" className="nav">
            <button type="button" className="nav-button nav-overview" aria-label="Visão geral" title="Visão geral"
              aria-current={view === 'overview' ? 'page' : undefined} onClick={() => setView('overview')}>
              <Icon name="grid" /><span>Visão geral</span>
            </button>
            <button type="button" className="nav-button nav-mural" aria-label="Mural" title="Mural"
              aria-current={board ? 'page' : undefined} onClick={() => setView('wall')}>
              <Icon name="pin" /><span>Mural</span>
            </button>
            <button type="button" className="nav-button nav-finance" aria-label="Gestão financeira" title="Gestão financeira"
              aria-current={view === 'finance' ? 'page' : undefined} onClick={() => setView('finance')}>
              <Icon name="finance" /><span>Financeiro</span>
            </button>
          </nav>
          {view === 'overview' && (
            <div className="search-box">
              <Icon name="search" />
              <input type="search" aria-label="Buscar notas, tarefas e itens" placeholder="Buscar nas notas"
                value={query} onChange={(event) => {
                  setQuery(event.target.value)
                  setCollapsed(new Set())
                }} />
              {query && <button type="button" className="icon-button" aria-label="Limpar busca" onClick={() => setQuery('')}>
                <Icon name="close" />
              </button>}
            </div>
          )}
          <div className="menu-end">
            <button type="button" className="icon-button theme-toggle"
              aria-label={darkTheme ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={darkTheme ? 'Ativar tema claro' : 'Ativar tema escuro'} onClick={onThemeToggle}>
              <Icon name={darkTheme ? 'sun' : 'moon'} />
            </button>
          {account ? (
            <div className="profile signed-profile">
              <button type="button" className="profile-summary" aria-label={`Editar perfil de ${account.name}`}
                aria-haspopup="dialog" title="Editar perfil" disabled={pending || saving}
                onClick={() => setProfileEditorOpen(true)}>
                <Avatar photo={account.photo} /><span className="profile-name">{account.name}</span>
              </button>
              <button type="button" className="icon-button" aria-label="Sair da conta" title="Sair da conta"
                disabled={pending || saving} onClick={onLogout}><Icon name="logout" /></button>
            </div>
          ) : (
            <button type="button" className="profile login-button" disabled={pending} onClick={onLogin}>
              <Avatar photo={null} /><span>Login</span>
            </button>
          )}
          </div>
        </div>
      </header>

      <main className={board ? 'mural-main' : 'content'} inert={pending || saving} aria-busy={pending || saving}>
        {(!dialog || !account) && storageError && <p className="storage-error" role="alert">{storageError}</p>}
        {sessionError && <p className="storage-error" role="alert">{sessionError}</p>}
        {dueReminder && (
          <div className="reminder-due-banner">
            <p role="alert"><strong>Hora do lembrete</strong> {dueReminder.body}</p>
            <button type="button" className="button secondary" onClick={() => {
              if (board) void removeReminder(dueReminder.id)
              else setView('wall')
            }}>{board ? 'Remover lembrete' : 'Abrir mural'}</button>
          </div>
        )}
        {board ? (
          <Wall notes={pinned} reminders={reminders} now={now} renderNote={renderNote}
            notebookTitle={(id) => folders.find((folder) => folder.id === id)?.title ?? ''}
            onMove={(id, position, key) => updateWallItem(id, { [key]: position }, 'Posição atualizada.')}
            onResize={(id, wallScale, position, key) => updateWallItem(id, { wallScale, [key]: position }, 'Tamanho atualizado.')}
            onAddReminder={addReminder} onRemoveReminder={removeReminder} />
        ) : view === 'finance' ? (
          <Finance data={workspace.finance ?? emptyFinance} viewer={account?.uid ?? 'guest'}
            onSave={(finance, message, categoryRemoval) => commit({ ...workspace, finance }, message, categoryRemoval)} />
        ) : (
          <>
            <header className="page-heading">
              <div>
                <h1>{search ? 'Resultados da busca' : 'Minhas notas'}</h1>
                {search && <p>{filtered.length} {filtered.length === 1 ? 'resultado' : 'resultados'} para “{query.trim()}”</p>}
              </div>
              <button type="button" className="button primary" onClick={() => setDialog({ type: 'folder' })}>
                <Icon name="plus" />Nova nota
              </button>
            </header>
            {folders.length > 0 && (
              <div className="filters" role="group" aria-label="Filtrar por situação">
                {filters.map((item, index) => (
                  <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>
                    {item.label} <span>{index === 0 ? pendingCount : completed.length}</span>
                  </button>
                ))}
              </div>
            )}
            {roots.length ? (
              <div className="notebooks" ref={noteOrder.grid}>
                {canReorder && <p id="note-order-instructions" className="sr-only">Arraste ou use as setas para mudar a posição na grade.</p>}
                {roots.map((notebook) => (
                  <section key={notebook.id} className="notebook" style={tint(notebook)} aria-labelledby={`notebook-${notebook.id}`}
                    data-sort-note={notebook.id} data-reordering={noteOrder.dragging === notebook.id}
                    data-drop-target={noteOrder.dragging !== notebook.id && noteOrder.target === notebook.id}>
                    <header className="notebook-heading">
                      <span className="notebook-icon"><Icon name={notebook.kind === 'list' ? 'list' : 'book'} /></span>
                      <div>
                        <h2 id={`notebook-${notebook.id}`}>{notebook.title}</h2>
                        <p>{countLabel(branches.get(notebook.id)!.entries.length, notebook.kind === 'list')}</p>
                        <TimeStamp value={notebook.createdAt} label="Criada em" />
                      </div>
                      <div className="notebook-actions">
                        {canReorder && <button type="button" className="icon-button notebook-grip"
                          aria-label={`Reordenar nota ${notebook.title}`} title="Reordenar nota"
                          aria-describedby="note-order-instructions"
                          onPointerDown={(event) => noteOrder.start(event, notebook.id)}
                          onKeyDown={(event) => noteOrder.keyDown(event, notebook.id)}>
                          <Icon name="grip" />
                        </button>}
                        <button type="button" className="icon-button" aria-label={`Renomear nota ${notebook.title}`}
                          title="Renomear nota" onClick={() => setDialog({ type: 'rename-folder', folder: notebook })}>
                          <Icon name="edit" />
                        </button>
                        {filter === 'all' && <button type="button" className="icon-button trash-button" aria-label={`Excluir nota ${notebook.title}`}
                          title="Excluir nota" onClick={() => setDialog({ type: 'delete-folder', folder: notebook })}>
                          <Icon name="trash" />
                        </button>}
                      </div>
                    </header>
                    <div className="notebook-pages">
                      {renderEntries(notebook, renderSubnotes(notebook))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <section className="empty">
                <span className="empty-icon"><Icon name={search ? 'search' : 'book'} /></span>
                <h2>{search ? 'Nenhum resultado encontrado' : filter === 'done' ? 'Nenhuma tarefa concluída' : 'Nenhuma nota criada'}</h2>
                <p>{search ? 'Tente buscar pelo título ou pela descrição.'
                  : filter === 'done' ? 'As tarefas marcadas como concluídas aparecem aqui.' : 'Crie uma nota de tarefas ou uma lista para começar.'}</p>
              </section>
            )}
          </>
        )}
      </main>
      <p className="sr-only" role="status">{status}</p>
      {account && profileEditorOpen && <ProfileEditor name={account.name} photo={account.photo}
        onSave={onSaveProfile} onClose={() => setProfileEditorOpen(false)} />}
      {dialog && <Editor state={dialog} folders={folders}
        currentFolder={dialog.type === 'note' ? folders.find((item) => item.id === (dialog.note?.folderId ?? dialog.folderId)) : undefined}
        busy={saving} error={account ? storageError : ''}
        onClose={() => setDialog(null)} onSave={saveDialog} />}
    </div>
  )
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { Icon } from './Icon'
import { QuickListEntry, TaskDescription } from './NoteContents'
import { AuthScreen } from './AuthScreen'
import { Avatar, ProfileEditor } from './ProfilePhoto'
import { useAccount } from './useAccount'
import type { Account } from './useAccount'
import { Wall } from './Wall'
import { useNoteOrder } from './useNoteOrder'
import { newFolder, normalize, workspaceStorage } from './workspace'
import type { Folder, Note, Workspace } from './workspace'
import './App.css'

type DialogState =
  | { type: 'folder' }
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

function Editor({ state, folders, notes, currentFolder, busy, error, onClose, onSave }: {
  state: DialogState
  folders: Folder[]
  notes: Note[]
  currentFolder?: Folder
  busy: boolean
  error: string
  onClose: () => void
  onSave: (form: FormData) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const editing = state.type === 'note' ? state.note : undefined
  const targetFolder = state.type === 'delete-note'
    ? folders.find((folder) => folder.id === state.note.folderId)
    : currentFolder
  const list = targetFolder?.kind === 'list'
  const deleting = state.type === 'delete-folder' || state.type === 'delete-note'
  const title = {
    folder: 'Nova nota',
    note: list ? 'Editar item' : editing ? 'Editar tarefa' : 'Nova tarefa',
    'delete-folder': 'Excluir nota',
    'delete-note': list ? 'Excluir item' : 'Excluir tarefa',
  }[state.type]

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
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
              ? <>Excluir <strong>{state.folder.title}</strong> e seu conteúdo ({countLabel(notes.filter((note) => note.folderId === state.folder.id).length, state.folder.kind === 'list')})?</>
              : <>Excluir <strong>{state.note.title}</strong>?</>}
          </p>
        ) : (
          <>
            <label>Título
              <input name="title" required maxLength={state.type === 'folder' ? 60 : 120} autoFocus
                defaultValue={editing?.title} onInput={(event) => event.currentTarget.setCustomValidity('')} />
            </label>
            {state.type === 'folder' && (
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
            {busy ? 'Salvando…' : deleting ? 'Excluir' : state.type === 'folder' ? 'Criar nota' : list ? 'Salvar item' : 'Salvar tarefa'}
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
  const [board, setBoard] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<typeof filters[number]['id']>('all')
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [profileEditorOpen, setProfileEditorOpen] = useState(false)
  const writePending = useRef(false)
  const { folders, notes } = workspace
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
  const grouped = folders.map((notebook) => ({
    notebook,
    entries: filtered.filter((note) => note.folderId === notebook.id),
  })).filter(({ notebook, entries }) =>
    entries.length > 0 || (filter === 'all' && (!search || normalize(notebook.title).includes(search))),
  )
  const canReorder = filter === 'all' && !search && folders.length > 1
  const noteOrder = useNoteOrder(canReorder ? folders.map((folder) => folder.id) : [], moveFolder)

  function moveFolder(from: string, to: string) {
    const index = folders.findIndex((folder) => folder.id === from)
    const destination = folders.findIndex((folder) => folder.id === to)
    if (index < 0 || destination < 0 || index === destination) return
    const ordered = [...folders]
    const [moved] = ordered.splice(index, 1)
    ordered.splice(destination, 0, moved)
    void commit({ ...workspace, folders: ordered }, `Nota ${moved.title} movida para a posição ${destination + 1}.`)
  }

  async function commit(next: Workspace, message: string) {
    if (writePending.current) return false
    if (account) {
      writePending.current = true
      setSaving(true)
      setStorageError('')
      setWorkspace(next)
      try {
        const { saveAccountWorkspace } = await import('./firebase')
        setWorkspace(await saveAccountWorkspace(account.uid, workspace, next))
        setStatus(message)
        return true
      } catch {
        setWorkspace(workspace)
        setStorageError('Não foi possível salvar na conta. Verifique a conexão e tente novamente.')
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

  function addEntry(folderId: string, title: string, body: string, message: string) {
    const note = { id: crypto.randomUUID(), folderId, title, body, done: false, pinned: false }
    return commit({ ...workspace, notes: [...notes, note] }, message)
  }

  async function saveDialog(form: FormData) {
    if (!dialog) return
    const title = String(form.get('title') ?? '').trim()

    switch (dialog.type) {
      case 'folder': {
        const kind = form.get('kind') === 'list' ? 'list' : 'tasks'
        const created = newFolder(title, folders, kind)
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
      case 'delete-note':
        if (!await commit({ ...workspace, notes: notes.filter((item) => item.id !== dialog.note.id) },
          isListItem(dialog.note) ? 'Item excluído.' : 'Tarefa excluída.')) return
        break
      case 'delete-folder': {
        const id = dialog.folder.id
        if (!await commit({ folders: folders.filter((item) => item.id !== id), notes: notes.filter((item) => item.folderId !== id) }, 'Nota excluída.')) return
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
      onToggle={() => updateNote(note.id, { done: !note.done, pinned: false },
        list ? (note.done ? 'Item reaberto.' : 'Item marcado.') : (note.done ? 'Tarefa reaberta.' : 'Tarefa concluída.'))}
      onPin={() => updateNote(note.id, { pinned: !note.pinned }, note.pinned ? 'Tarefa retirada do mural.' : 'Tarefa fixada no mural.')}
      onEdit={() => setDialog({ type: 'note', note })}
      onDelete={() => setDialog({ type: 'delete-note', note })} />
  }

  return (
    <div className={`shell${board ? ' mural-mode' : ''}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand" aria-label="CheckQuest, visão geral" onClick={() => setBoard(false)}>
            <span className="brand-icon"><Icon name="app" /></span><span>CheckQuest</span>
          </button>
          <nav aria-label="Área de trabalho" className="nav">
            <button type="button" className="nav-button nav-overview" aria-label="Visão geral" title="Visão geral"
              aria-current={!board ? 'page' : undefined} onClick={() => setBoard(false)}>
              <Icon name="grid" /><span>Visão geral</span>
            </button>
            <button type="button" className="nav-button" aria-current={board ? 'page' : undefined} onClick={() => setBoard(true)}>
              <Icon name="pin" />Mural
            </button>
          </nav>
          {!board && (
            <div className="search-box">
              <Icon name="search" />
              <input type="search" aria-label="Buscar notas, tarefas e itens" placeholder="Buscar nas notas"
                value={query} onChange={(event) => setQuery(event.target.value)} />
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
        {board ? (
          <Wall notes={pinned} renderNote={renderNote}
            notebookTitle={(id) => folders.find((folder) => folder.id === id)?.title ?? ''}
            onMove={(id, position, key) => updateNote(id, { [key]: position }, 'Posição da nota atualizada.')}
            onResize={(id, wallScale, position, key) => updateNote(id, { wallScale, [key]: position }, 'Tamanho da nota atualizado.')} />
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
            {grouped.length ? (
              <div className="notebooks" ref={noteOrder.grid}>
                {canReorder && <p id="note-order-instructions" className="sr-only">Arraste ou use as setas para mudar a posição na grade.</p>}
                {grouped.map(({ notebook, entries }) => (
                  <section key={notebook.id} className="notebook" style={tint(notebook)} aria-labelledby={`notebook-${notebook.id}`}
                    data-sort-note={notebook.id} data-reordering={noteOrder.dragging === notebook.id}
                    data-drop-target={noteOrder.dragging !== notebook.id && noteOrder.target === notebook.id}>
                    <header className="notebook-heading">
                      <span className="notebook-icon"><Icon name={notebook.kind === 'list' ? 'list' : 'book'} /></span>
                      <div>
                        <h2 id={`notebook-${notebook.id}`}>{notebook.title}</h2>
                        <p>{countLabel(entries.length, notebook.kind === 'list')}</p>
                      </div>
                      {canReorder && <button type="button" className="icon-button notebook-grip"
                        aria-label={`Reordenar nota ${notebook.title}`} title="Reordenar nota"
                        aria-describedby="note-order-instructions"
                        onPointerDown={(event) => noteOrder.start(event, notebook.id)}
                        onKeyDown={(event) => noteOrder.keyDown(event, notebook.id)}>
                        <Icon name="grip" />
                      </button>}
                      {filter === 'all' && <button type="button" className="icon-button trash-button" aria-label={`Excluir nota ${notebook.title}`}
                        title="Excluir nota" onClick={() => setDialog({ type: 'delete-folder', folder: notebook })}>
                        <Icon name="trash" />
                      </button>}
                    </header>
                    <div className="notebook-pages">
                      {entries.map(renderNote)}
                      {filter === 'all' && (notebook.kind === 'list' ? (
                        <QuickListEntry title={notebook.title} onAdd={(item) => addEntry(notebook.id, item, '', 'Item adicionado.')} />
                      ) : (
                        <button type="button" className="add-note" aria-label={`Nova tarefa em ${notebook.title}`}
                          onClick={() => setDialog({ type: 'note', folderId: notebook.id })}>
                          <Icon name="plus" />Nova tarefa
                        </button>
                      ))}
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
      {dialog && <Editor state={dialog} folders={folders} notes={notes}
        currentFolder={dialog.type === 'note' ? folders.find((item) => item.id === (dialog.note?.folderId ?? dialog.folderId)) : undefined}
        busy={saving} error={account ? storageError : ''}
        onClose={() => setDialog(null)} onSave={saveDialog} />}
    </div>
  )
}

export interface Folder {
  id: string
  title: string
  hue: number
  kind?: 'tasks' | 'list'
}

export interface Note {
  id: string
  folderId: string
  title: string
  body: string
  done: boolean
  pinned: boolean
  position?: Point
  mobilePosition?: Point
  wallSize?: number
  wallScale?: number
}

export interface Point {
  x: number
  y: number
}

export interface Workspace {
  folders: Folder[]
  notes: Note[]
}

export function clearCompletedPins(workspace: Workspace): Workspace {
  return { ...workspace, notes: workspace.notes.map((note) => note.done && note.pinned ? { ...note, pinned: false } : note) }
}

const key = 'checkquest.workspace.v1'

export function parseWorkspace(value: unknown): Workspace {
  const data = value as Workspace | null
  if (
    !Array.isArray(data?.folders) || !Array.isArray(data.notes) ||
    !data.folders.every((folder) => typeof folder?.id === 'string' && typeof folder.title === 'string' && Number.isFinite(folder.hue) &&
      (folder.kind === undefined || folder.kind === 'tasks' || folder.kind === 'list')) ||
    !data.notes.every((note) => typeof note?.id === 'string' && typeof note.title === 'string' &&
      typeof note.body === 'string' && typeof note.pinned === 'boolean' && typeof note.done === 'boolean' &&
      data.folders.some((folder) => folder.id === note.folderId))
  ) throw new Error('Dados inválidos')
  return clearCompletedPins(data)
}

export const emptyWorkspace: Workspace = { folders: [], notes: [] }

export const workspaceStorage = {
  load(): Workspace {
    return this.loadSaved() ?? emptyWorkspace
  },
  loadSaved(): Workspace | null {
    const raw = localStorage.getItem(key)
    return raw === null ? null : parseWorkspace(JSON.parse(raw))
  },
  save(workspace: Workspace) {
    localStorage.setItem(key, JSON.stringify(workspace))
  },
}

export function newFolder(title: string, folders: Folder[], kind: NonNullable<Folder['kind']>): Folder {
  const colors = [262, 154, 40, 338, 208, 19, 187, 300]
  let hue = colors.find((color) => folders.every((folder) => folder.hue !== color))
  if (hue === undefined) {
    hue = (folders.length * 137.508) % 360
    while (folders.some((folder) => folder.hue === hue)) hue = (hue + 137.508) % 360
  }
  return { id: crypto.randomUUID(), title, hue, kind }
}

export function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
}

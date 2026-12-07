import { parseFinance } from './financeData'
import type { Category, FinanceData } from './financeData'

export interface Folder {
  id: string
  title: string
  hue: number
  kind?: 'tasks' | 'list'
  parentId?: string
  createdAt?: string
}

export interface WallPlacement {
  position?: Point
  mobilePosition?: Point
  wallSize?: number
  wallScale?: number
}

export interface Reminder extends WallPlacement {
  id: string
  body: string
  dueAt?: number
}

export interface Note extends WallPlacement {
  id: string
  folderId: string
  title: string
  body: string
  done: boolean
  pinned: boolean
  createdAt?: string
  completedAt?: string | null
}

export interface Point {
  x: number
  y: number
}

export interface Workspace {
  folders: Folder[]
  notes: Note[]
  reminders?: Reminder[]
  finance?: FinanceData
}

export function indexFolders(folders: Folder[]) {
  const children = new Map<string | undefined, Folder[]>()
  for (const folder of folders) {
    const siblings = children.get(folder.parentId)
    if (siblings) siblings.push(folder)
    else children.set(folder.parentId, [folder])
  }
  return children
}

export function folderBranch(index: ReturnType<typeof indexFolders>, id?: string) {
  const branch = [...(index.get(id) ?? [])]
  for (let i = 0; i < branch.length; i++) {
    for (const child of index.get(branch[i].id) ?? []) branch.push(child)
  }
  return branch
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
      (folder.kind === undefined || folder.kind === 'tasks' || folder.kind === 'list') &&
      (folder.parentId === undefined || typeof folder.parentId === 'string')) ||
    !data.notes.every((note) => typeof note?.id === 'string' && typeof note.title === 'string' &&
      typeof note.body === 'string' && typeof note.pinned === 'boolean' && typeof note.done === 'boolean' &&
      data.folders.some((folder) => folder.id === note.folderId)) ||
    (data.reminders !== undefined && (!Array.isArray(data.reminders) || !data.reminders.every((reminder) =>
      typeof reminder?.id === 'string' && typeof reminder.body === 'string' &&
      (reminder.dueAt === undefined ||
        (typeof reminder.dueAt === 'number' && Number.isSafeInteger(reminder.dueAt) &&
          reminder.dueAt > 0 && reminder.dueAt <= 8.64e15)))))
  ) throw new Error('Dados inválidos')
  const ids = new Set(data.folders.map((folder) => folder.id))
  if (ids.size !== data.folders.length || folderBranch(indexFolders(data.folders)).length !== ids.size) {
    throw new Error('Hierarquia de notas inválida')
  }
  return clearCompletedPins(data.finance === undefined ? data : { ...data, finance: parseFinance(data.finance) })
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

export function newFolder(title: string, folders: Folder[], kind: NonNullable<Folder['kind']>, parentId?: string): Folder {
  const colors = [262, 154, 40, 338, 208, 19, 187, 300]
  let hue = colors.find((color) => folders.every((folder) => folder.hue !== color))
  if (hue === undefined) {
    hue = (folders.length * 137.508) % 360
    while (folders.some((folder) => folder.hue === hue)) hue = (hue + 137.508) % 360
  }
  const folder = { id: crypto.randomUUID(), title, hue, kind, createdAt: new Date().toISOString() }
  return parentId === undefined ? folder : { ...folder, parentId }
}

export function categoryNameError(categories: Category[], name: string, editingId?: string) {
  if (!name) return 'Informe o nome da categoria.'
  const normalized = normalize(name)
  if (categories.some((category) => category.id !== editingId && normalize(category.name) === normalized)) {
    return 'Já existe uma categoria com esse nome.'
  }
  return ''
}

export function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
}

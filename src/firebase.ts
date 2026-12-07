import { initializeApp } from 'firebase/app'
import { createUserWithEmailAndPassword, getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth'
import { deleteDoc, doc, getDoc, getFirestore, runTransaction, setDoc } from 'firebase/firestore/lite'
import type { AuthInput } from './AuthScreen'
import { emptyWorkspace, parseWorkspace, workspaceStorage } from './workspace'
import type { Workspace } from './workspace'
import { emptyFinance, removeCategory } from './financeData'
import type { CategoryRemoval, FinanceData } from './financeData'

const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
})
const auth = getAuth(app)
const db = getFirestore(app)
export async function authenticate(input: AuthInput) {
  if (input.mode === 'login') {
    await signInWithEmailAndPassword(auth, input.email, input.password)
    return
  }

  const { user } = await createUserWithEmailAndPassword(auth, input.email, input.password)
  await updateProfile(user, { displayName: input.username })
  return { uid: user.uid, name: input.username }
}

export function watchAccount(listener: (account: { uid: string; name: string } | null) => void) {
  return onAuthStateChanged(auth, (user) => listener(user ? {
    uid: user.uid,
    get name() { return user.displayName || user.email || 'Minha conta' },
  } : null))
}

export function logOut() {
  return signOut(auth)
}

export function saveProfileName(uid: string, name: string) {
  const user = auth.currentUser
  if (!user || user.uid !== uid) throw new Error('Sessão inválida.')
  return updateProfile(user, { displayName: name })
}

export async function loadProfilePhoto(uid: string) {
  const snapshot = await getDoc(doc(db, 'profilePhotos', uid))
  const photo: unknown = snapshot.data()?.image
  return typeof photo === 'string' && photo.startsWith('data:image/jpeg;base64,') ? photo : null
}

export function saveProfilePhoto(uid: string, photo: string | null) {
  const reference = doc(db, 'profilePhotos', uid)
  return photo === null ? deleteDoc(reference) : setDoc(reference, { image: photo })
}

function reconcileItems<T extends { id: string }>(remote: T[], before: T[], after: T[]) {
  const originals = new Map(before.map((item) => [item.id, item]))
  const items = new Map(remote.map((item) => [item.id, item]))
  const kept = new Set(after.map((item) => item.id))

  for (const item of before) {
    if (!kept.has(item.id)) items.delete(item.id)
  }
  for (const item of after) {
    const original = originals.get(item.id)
    if (original === item) continue
    const latest = items.get(item.id)
    if (!original) items.set(item.id, item)
    else if (latest) {
      const changes = Object.fromEntries(Object.entries(item).filter(([key, value]) => original[key as keyof T] !== value))
      items.set(item.id, { ...latest, ...changes })
    }
  }
  const result = [...items.values()]
  if (before.length !== after.length || !after.every((item) => originals.has(item.id)) ||
      after.every((item, index) => item.id === before[index].id)) return result

  const ordered = after.flatMap((item) => {
    const entry = items.get(item.id)
    return entry ? [entry] : []
  })
  let index = 0
  return result.map((item) => originals.has(item.id) ? ordered[index++] : item)
}

function reconcileFinance(remote: FinanceData, before: FinanceData, after: FinanceData): FinanceData {
  const incomeIdsBefore = new Set(before.incomes?.map((item) => item.id))
  const pendingIdsBefore = new Set(before.receivables?.map((item) => item.id))
  const latestPending = new Map(remote.receivables?.map((item) => [item.id, item]))
  const incoming = (after.incomes ?? []).flatMap((item) => {
    if (incomeIdsBefore.has(item.id) || !pendingIdsBefore.has(item.id)) return [item]
    // A receipt can only consume a pending item once, using its latest saved amount.
    const pending = latestPending.get(item.id)
    return pending ? [{ ...pending, dateTime: item.dateTime }] : []
  })
  const incomes = reconcileItems(remote.incomes ?? [], before.incomes ?? [], incoming)
  const incomeIds = new Set(incomes.map((item) => item.id))
  const receivables = reconcileItems(remote.receivables ?? [], before.receivables ?? [], after.receivables ?? [])
    .filter((item) => !incomeIds.has(item.id))
  return {
    categories: reconcileItems(remote.categories, before.categories, after.categories),
    expenses: reconcileItems(remote.expenses, before.expenses, after.expenses),
    ...(remote.incomes || after.incomes ? { incomes } : {}),
    ...(remote.receivables || after.receivables ? { receivables } : {}),
    balances: reconcileItems(remote.balances, before.balances, after.balances),
  }
}

function changeWorkspace(uid: string, apply: (latest: Workspace) => Workspace) {
  const reference = doc(db, 'workspaces', uid)
  return runTransaction(db, async (transaction) => {
    const document = await transaction.get(reference)
    const current = document.exists() ? parseWorkspace(document.data()) : emptyWorkspace
    const updated = apply(current)
    if (updated !== current) {
      const clean = parseWorkspace(updated)
      transaction.set(reference, clean)
      return clean
    }
    return updated
  })
}

export async function loadAccountWorkspace(uid: string) {
  let guest: Workspace | null = null
  try { guest = workspaceStorage.loadSaved() } catch { /* Guest storage may be unavailable. */ }

  const imported = guest
  const result = await changeWorkspace(uid, (remote) => {
    if (!imported || (!imported.folders.length && !imported.notes.length && !imported.reminders?.length && !imported.finance)) return remote
    const localFinance = imported.finance
    const remoteFinance = remote.finance ?? emptyFinance
    return {
      ...remote,
      folders: reconcileItems(imported.folders, [], remote.folders),
      notes: reconcileItems(imported.notes, [], remote.notes),
      ...(imported.reminders?.length && { reminders: reconcileItems(imported.reminders, [], remote.reminders ?? []) }),
      ...(localFinance && { finance: reconcileFinance(localFinance, emptyFinance, remoteFinance) }),
    }
  })

  // Uma falha ou uma alteração local feita durante a migração mantém a cópia.
  if (imported) {
    try {
      if (JSON.stringify(workspaceStorage.loadSaved()) === JSON.stringify(imported)) {
        workspaceStorage.save(emptyWorkspace)
      }
    } catch { /* A conta já tem a cópia salva em nuvem. */ }
  }
  return result
}

export function saveAccountWorkspace(uid: string, before: Workspace, after: Workspace, categoryRemoval?: CategoryRemoval) {
  return changeWorkspace(uid, (latest) => {
    const folders = reconcileItems(latest.folders, before.folders, after.folders)
    const ids = new Set(folders.map((folder) => folder.id))
    const previousFinance = before.finance ?? emptyFinance
    const currentFinance = latest.finance ?? emptyFinance
    const changedFinance = after.finance
    return {
      ...latest,
      folders,
      notes: reconcileItems(latest.notes, before.notes, after.notes).filter((note) => ids.has(note.folderId)),
      ...(after.reminders && after.reminders !== before.reminders && {
        reminders: reconcileItems(latest.reminders ?? [], before.reminders ?? [], after.reminders),
      }),
      ...(changedFinance && changedFinance !== before.finance && {
        finance: categoryRemoval
          ? removeCategory(currentFinance, categoryRemoval)
          : reconcileFinance(currentFinance, previousFinance, changedFinance),
      }),
    }
  })
}

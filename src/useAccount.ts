import { useEffect, useState } from 'react'
import type { AuthInput } from './AuthScreen'
import type { Workspace } from './workspace'

const configured = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID && import.meta.env.VITE_FIREBASE_APP_ID,
)

export type Account = {
  uid: string
  name: string
  photo: string | null
  workspace: Workspace
}

function authError(error: unknown) {
  const code = (error as { code?: string } | null)?.code
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-email':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Confira seu e-mail e sua senha.'
    case 'auth/email-already-in-use':
      return 'Já existe uma conta com esse e-mail.'
    case 'auth/weak-password':
      return 'Use uma senha com pelo menos 8 caracteres.'
    case 'auth/too-many-requests':
      return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
    case 'auth/operation-not-allowed':
      return 'O login por e-mail e senha precisa ser habilitado no Firebase.'
    default:
      return 'Não foi possível conectar à conta. Tente novamente.'
  }
}

export function useAccount() {
  const [account, setAccount] = useState<Account | null>(null)
  const [connecting, setConnecting] = useState(configured)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!configured) return
    let disposed = false
    let generation = 0
    let unsubscribe: (() => void) | undefined

    void import('./firebase').then((service) => {
      if (disposed) return
      unsubscribe = service.watchAccount(async (user) => {
        const version = ++generation
        if (!user) {
          setAccount(null)
          setConnecting(false)
          return
        }

        setConnecting(true)
        try {
          const [workspace, photo] = await Promise.all([
            service.loadAccountWorkspace(user.uid),
            service.loadProfilePhoto(user.uid).catch(() => null),
          ])
          if (!disposed && generation === version) {
            setAccount({ ...user, workspace, photo })
            setError('')
            setConnecting(false)
          }
        } catch {
          if (!disposed && generation === version) {
            setAccount(null)
            setError('Não foi possível abrir os dados da conta. Seus dados locais continuam neste dispositivo.')
            try {
              await service.logOut()
            } catch {
              setConnecting(false)
            }
          }
        }
      })
    }).catch(() => {
      if (!disposed) {
        setError('Não foi possível iniciar a conexão com o Firebase.')
        setConnecting(false)
      }
    })
    return () => {
      disposed = true
      unsubscribe?.()
    }
  }, [])

  async function submit(input: AuthInput) {
    setError('')
    if (!configured) {
      setError('A conexão com o Firebase ainda precisa ser configurada.')
      return
    }
    setSubmitting(true)
    try {
      const profile = await (await import('./firebase')).authenticate(input)
      if (profile) {
        setAccount((current) => current?.uid === profile.uid ? { ...current, name: profile.name } : current)
      }
    } catch (error) {
      setError(authError(error))
    } finally {
      setSubmitting(false)
    }
  }

  async function logout() {
    setError('')
    setSubmitting(true)
    try {
      await (await import('./firebase')).logOut()
    } catch {
      setError('Não foi possível sair da conta. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  async function saveProfile(name: string, photo: string | null) {
    if (!account) throw new Error('Entre na sua conta para editar o perfil.')
    const { uid } = account
    const service = await import('./firebase')
    if (name !== account.name) {
      try {
        await service.saveProfileName(uid, name)
      } catch {
        throw new Error('Não foi possível salvar o nome de usuário. Tente novamente.')
      }
      setAccount((current) => current?.uid === uid ? { ...current, name } : current)
    }
    if (photo !== account.photo) {
      try {
        await service.saveProfilePhoto(uid, photo)
      } catch {
        throw new Error('Não foi possível salvar a foto. Tente novamente.')
      }
      setAccount((current) => current?.uid === uid ? { ...current, photo } : current)
    }
  }

  return { account, connecting, pending: submitting || connecting, error, setError, submit, logout, saveProfile }
}

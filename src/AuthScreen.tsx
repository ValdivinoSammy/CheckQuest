import { useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from './Icon'

export type AuthInput =
  | { mode: 'login'; email: string; password: string }
  | { mode: 'register'; username: string; email: string; password: string }

export function AuthScreen({ pending, error, onSubmit, onBack, onClear }: {
  pending: boolean
  error: string
  onSubmit: (input: AuthInput) => void
  onBack: () => void
  onClear: () => void
}) {
  const [mode, setMode] = useState<AuthInput['mode']>('login')
  const register = mode === 'register'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    if (mode === 'register') {
      const username = String(data.get('username') ?? '').trim()
      onSubmit({ mode, username, email, password })
    } else {
      onSubmit({ mode, email, password })
    }
  }

  return (
    <main className="auth-page" aria-labelledby="auth-title">
      <button type="button" className="auth-back button" disabled={pending} onClick={onBack}>
        <Icon name="back" />Voltar às notas
      </button>
      <section className="auth-card">
        <div className="auth-mark"><Icon name="user" /></div>
        <h1 id="auth-title">{register ? 'Crie sua conta' : 'Entre na sua conta'}</h1>
        <p className="auth-intro">Acesse suas notas e seu mural em outros dispositivos.</p>

        <div className="auth-switch" role="group" aria-label="Acesso à conta">
          <button type="button" aria-pressed={!register} disabled={pending} onClick={() => { setMode('login'); onClear() }}>Login</button>
          <button type="button" aria-pressed={register} disabled={pending} onClick={() => { setMode('register'); onClear() }}>Criar conta</button>
        </div>

        <form className="auth-form" key={mode} onSubmit={submit}>
          <fieldset disabled={pending}>
            {register && (
              <>
                <label>Nome de usuário
                  <input name="username" autoComplete="nickname" autoCapitalize="none" spellCheck={false}
                    required minLength={3} maxLength={24} pattern="[a-zA-Z0-9._]+" aria-describedby="username-hint" />
                </label>
                <small id="username-hint">De 3 a 24 caracteres. Use letras de A a Z, números, ponto ou sublinhado.</small>
              </>
            )}
            <label>E-mail
              <input name="email" type="email" autoComplete={register ? 'email' : 'username'}
                autoCapitalize="none" spellCheck={false} required maxLength={254} />
            </label>
            <label>Senha
              <input name="password" type="password" required minLength={register ? 8 : undefined}
                maxLength={128} autoComplete={register ? 'new-password' : 'current-password'}
                aria-describedby={register ? 'password-hint' : undefined} />
            </label>
            {register && <small id="password-hint">Use pelo menos 8 caracteres.</small>}
          </fieldset>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="button primary" disabled={pending}>
            {pending ? 'Conectando…' : register ? 'Criar minha conta' : 'Entrar'}
          </button>
        </form>
        <p className="auth-foot">As notas deste dispositivo serão adicionadas à conta ao entrar.</p>
      </section>
    </main>
  )
}

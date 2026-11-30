import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Icon } from './Icon'

const photoSide = 256
const maxFileSize = 10 * 1024 * 1024
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

async function prepareImage(file: File) {
  if (!allowedTypes.has(file.type)) throw new Error('Escolha uma imagem JPG, PNG ou WebP.')
  if (file.size > maxFileSize) throw new Error('Escolha uma imagem de até 10 MB.')

  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = objectUrl
    await image.decode()

    const canvas = document.createElement('canvas')
    canvas.width = photoSide
    canvas.height = photoSide
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Não foi possível preparar a imagem.')
    const side = Math.min(image.naturalWidth, image.naturalHeight)
    context.fillStyle = '#f7f2ed'
    context.fillRect(0, 0, photoSide, photoSide)
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
      side, side, 0, 0, photoSide, photoSide)
    return canvas.toDataURL('image/jpeg', 0.84)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function Avatar({ photo }: { photo: string | null }) {
  return (
    <span className="avatar" aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : <Icon name="user" />}
    </span>
  )
}

export function ProfileEditor({ name, photo, onClose, onSave }: {
  name: string
  photo: string | null
  onClose: () => void
  onSave: (name: string, photo: string | null) => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState(photo)
  const [draftName, setDraftName] = useState(name)
  const [busy, setBusy] = useState<'preparing' | 'saving' | null>(null)
  const [error, setError] = useState('')
  const changed = draftName.trim() !== name || preview !== photo

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setBusy('preparing')
    setError('')
    try {
      setPreview(await prepareImage(file))
    } catch (error) {
      setError(error instanceof Error && error.name === 'Error' ? error.message : 'Não foi possível abrir essa imagem.')
    } finally {
      setBusy(null)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !changed) return
    setBusy('saving')
    setError('')
    try {
      await onSave(draftName.trim(), preview)
      onClose()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Não foi possível salvar o perfil.')
      setBusy(null)
    }
  }

  return (
    <dialog ref={dialog} className="dialog photo-dialog" aria-labelledby="profile-title" onCancel={(event) => {
      if (busy) event.preventDefault()
      else onClose()
    }}>
      <div className="dialog-head">
        <h2 id="profile-title">Editar perfil</h2>
        <button type="button" className="icon-button" aria-label="Fechar" disabled={!!busy} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <form onSubmit={save}>
        <div className="photo-preview"><Avatar photo={preview} /></div>
        <div className="photo-picker">
          <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden
            disabled={!!busy} onChange={selectPhoto} />
          <button type="button" className="button secondary" disabled={!!busy}
            onClick={() => picker.current?.click()}>
            {busy === 'preparing' ? 'Preparando…' : preview ? 'Trocar foto' : 'Escolher foto'}
          </button>
          {preview && <button type="button" className="button photo-remove" disabled={!!busy}
            onClick={() => { setPreview(null); setError('') }}>Remover foto</button>}
        </div>
        <p className="photo-help">JPG, PNG ou WebP de até 10 MB. A imagem é recortada pelo centro.</p>
        <label>Nome de usuário
          <input name="username" type="text" value={draftName} required minLength={3} maxLength={24}
            pattern={draftName === name ? undefined : '[a-zA-Z0-9._]{3,24}'}
            autoComplete="nickname" autoCapitalize="none" spellCheck={false}
            disabled={!!busy} aria-describedby="profile-name-hint"
            onChange={(event) => { setDraftName(event.target.value); setError('') }} />
        </label>
        <p id="profile-name-hint" className="profile-name-hint">De 3 a 24 caracteres. Use letras de A a Z, números, ponto ou sublinhado.</p>
        {error && <p className="storage-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose} disabled={!!busy}>Cancelar</button>
          <button type="submit" className="button primary" disabled={!!busy || !changed}>
            {busy === 'saving' ? 'Salvando…' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

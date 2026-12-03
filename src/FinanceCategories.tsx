import { useState } from 'react'
import type { FormEvent } from 'react'
import { categoryUsage, removeCategory } from './financeData'
import type { CategoryRemoval, FinanceData } from './financeData'
import { Icon } from './Icon'
import { categoryNameError } from './workspace'

export type SaveFinance = (data: FinanceData, message: string, categoryRemoval?: CategoryRemoval) => Promise<boolean>

export function FinanceCategories({ data, onSave, onRemove }: {
  data: FinanceData
  onSave: SaveFinance
  onRemove: (removal: CategoryRemoval) => void
}) {
  const [operation, setOperation] = useState<{ id: string; kind: 'edit' | 'delete' } | null>(null)
  const [error, setError] = useState('')
  const category = data.categories.find((item) => item.id === operation?.id)
  const deleting = operation?.kind === 'delete'
  const usage = deleting && category ? categoryUsage(data, category.id) : 0
  const alternatives = data.categories.filter((item) => item.id !== category?.id)
  const needsAlternative = deleting && usage > 0 && alternatives.length === 0

  function select(next: typeof operation) {
    setOperation(next)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!category) return
    const fields = new FormData(event.currentTarget)
    if (deleting) {
      const replacementId = String(fields.get('replacement') ?? '')
      if (usage > 0 && !alternatives.some((item) => item.id === replacementId)) {
        setError('Escolha a nova categoria dos lançamentos.')
        return
      }
      const removal = { id: category.id, replacementId: replacementId || undefined }
      if (await onSave(removeCategory(data, removal), 'Categoria excluída.', removal)) {
        onRemove(removal)
        select(null)
      }
      return
    }
    const name = String(fields.get('categoryName') ?? '').trim()
    const invalid = categoryNameError(data.categories, name, category.id)
    if (invalid) return setError(invalid)
    const categories = data.categories.map((item) => item.id === category.id ? { ...item, name } : item)
    if (await onSave({ ...data, categories }, 'Categoria atualizada.')) select(null)
  }

  return (
    <section className="finance-category-manager" id="finance-category-manager" aria-labelledby="finance-category-title">
      <h3 id="finance-category-title">Gerenciar categorias</h3>
      {data.categories.length === 0 && <p className="finance-hint">Nenhuma categoria cadastrada.</p>}
      <ul className="finance-category-list">
        {data.categories.map((item) => (
          <li key={item.id}>
            <span>{item.name}</span>
            <button type="button" className="icon-button" aria-label={`Editar categoria ${item.name}`}
              title="Editar categoria" onClick={() => select({ id: item.id, kind: 'edit' })}><Icon name="edit" /></button>
            <button type="button" className="icon-button trash-button" aria-label={`Excluir categoria ${item.name}`}
              title="Excluir categoria" onClick={() => select({ id: item.id, kind: 'delete' })}><Icon name="trash" /></button>
          </li>
        ))}
      </ul>
      {category && operation && (
        <form className="finance-category-edit" key={category.id + operation.kind} onSubmit={submit}
          onChange={() => setError('')}>
          {deleting ? (
            <>
              <p>Excluir a categoria <strong>{category.name}</strong>?</p>
              {needsAlternative ? <p className="finance-hint">Crie outra categoria para mover os lançamentos vinculados.</p>
                : usage > 0 && (
                  <label>Mover lançamentos para
                    <select name="replacement" required autoFocus>
                      <option value="">Selecione uma categoria</option>
                      {alternatives.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                )}
            </>
          ) : (
            <label>Novo nome da categoria
              <input name="categoryName" required autoFocus maxLength={48} defaultValue={category.name} />
            </label>
          )}
          {error && <p className="finance-error" role="alert">{error}</p>}
          <div className="finance-category-actions">
            <button type="button" className="button secondary" onClick={() => select(null)}>Cancelar</button>
            <button type="submit" className={`button ${deleting ? 'danger' : 'primary'}`} disabled={needsAlternative}>
              {deleting ? 'Excluir categoria' : 'Salvar nome'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

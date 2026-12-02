import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from './Icon'
import {
  balancePeriodId, calendarRange, currency, displayDate, displayExpenseDate, includesDate,
  localDateTime, parseMoney, validExpenseDate, validRange,
} from './financeData'
import type { DateRange, Expense, FinanceData } from './financeData'
import { normalize } from './workspace'
import './Finance.css'

type Save = (data: FinanceData, message: string) => Promise<boolean>

const moneyInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')
const moneyLabel = (cents: number) => currency.format(cents / 100)
const percentLabel = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const moneyError = 'Informe um valor em reais com até duas casas decimais, sem separador de milhar.'

function Distribution({ data, expenses, total }: { data: FinanceData; expenses: Expense[]; total: number }) {
  const totals = new Map<string, number>()
  for (const expense of expenses) {
    totals.set(expense.categoryId, (totals.get(expense.categoryId) ?? 0) + expense.cents)
  }
  let cumulative = 0
  const parts = []
  for (const [index, category] of data.categories.entries()) {
    const amount = totals.get(category.id)
    if (!amount) continue
    const start = cumulative / total * 100
    const share = amount / total
    cumulative += amount
    const end = cumulative / total * 100
    const hue = (265 + index * 137.508) % 360
    const color = 'hsl(' + hue + ' 47% 64%)'
    parts.push({ ...category, share, amount, color, stop: color + ' ' + start + '% ' + end + '%' })
  }
  return (
    <section className="finance-panel" aria-labelledby="finance-distribution">
      <h2 id="finance-distribution">Gastos por categoria</h2>
      {parts.length > 0 ? (
        <div className="finance-distribution">
          <div className="finance-pie" aria-hidden="true"
            style={{ backgroundImage: 'conic-gradient(' + parts.map((part) => part.stop).join(', ') + ')' }} />
          <ul className="finance-legend">
            {parts.map((part) => (
              <li key={part.id}>
                <span className="finance-swatch" style={{ backgroundColor: part.color }} />
                <span>{part.name}<small>{moneyLabel(part.amount)}</small></span>
                <strong>{percentLabel.format(part.share)}</strong>
              </li>
            ))}
          </ul>
        </div>
      ) : <p className="finance-hint">O gráfico aparece quando houver gastos no período.</p>}
    </section>
  )
}

function ExpenseForm({ data, range, custom, editing, onSave, onFinish }: {
  data: FinanceData
  range: DateRange
  custom: boolean
  editing?: Expense
  onSave: Save
  onFinish: (month?: string) => void
}) {
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const [categoryOpen, setCategoryOpen] = useState(data.categories.length === 0)
  const [categoryError, setCategoryError] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const now = localDateTime()
  const start = includesDate(range, now) ? now : range.start + 'T' + now.slice(11)

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = String(new FormData(form).get('categoryName') ?? '').trim()
    if (!name || data.categories.some((category) => normalize(category.name) === normalize(name))) {
      setCategoryError(name ? 'Já existe uma categoria com esse nome.' : 'Informe o nome da categoria.')
      return
    }
    const category = { id: crypto.randomUUID(), name }
    if (await onSave({ ...data, categories: [...data.categories, category] }, 'Categoria criada.')) {
      setCategoryId(category.id)
      setCategoryError('')
      setCategoryOpen(false)
      form.reset()
    }
  }

  async function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const description = String(fields.get('description') ?? '').trim()
    const cents = parseMoney(String(fields.get('amount') ?? ''))
    const dateTime = String(fields.get('dateTime') ?? '')
    if (!description) return setError('Informe uma descrição.')
    if (!data.categories.some((category) => category.id === categoryId)) return setError('Escolha uma categoria.')
    if (cents === null) return setError(moneyError)
    if (cents <= 0) return setError('O valor do gasto deve ser maior que zero.')
    if (!validExpenseDate(dateTime)) return setError('Informe uma data e hora válidas.')
    if (custom && !includesDate(range, dateTime)) return setError('Escolha uma data dentro do período exibido.')
    const expense = { id: editing?.id ?? crypto.randomUUID(), description, categoryId, cents, dateTime }
    const expenses = editing
      ? data.expenses.map((item) => item.id === editing.id ? expense : item)
      : [...data.expenses, expense]
    if (await onSave({ ...data, expenses }, editing ? 'Gasto atualizado.' : 'Gasto registrado.')) {
      setError('')
      form.reset()
      onFinish(dateTime.slice(0, 7))
    }
  }

  async function deleteExpense() {
    if (!editing) return
    if (await onSave({ ...data, expenses: data.expenses.filter((item) => item.id !== editing.id) }, 'Gasto excluído.')) {
      onFinish()
    }
  }

  return (
    <section className="finance-panel" aria-labelledby="finance-entry">
      <header className="finance-panel-heading">
        <h2 id="finance-entry">{editing ? 'Editar gasto' : 'Registrar gasto'}</h2>
        <button type="button" className="button secondary" aria-expanded={categoryOpen}
          aria-controls={categoryOpen ? 'finance-category-form' : undefined}
          onClick={() => setCategoryOpen(!categoryOpen)}><Icon name="plus" />Nova categoria</button>
      </header>
      {categoryOpen && (
        <form className="finance-category-form" id="finance-category-form" onSubmit={addCategory}>
          <label>Nome da categoria
            <input name="categoryName" maxLength={48} required onChange={() => setCategoryError('')} />
          </label>
          <button className="button secondary" type="submit">Criar categoria</button>
          {categoryError && <p className="finance-error" role="alert">{categoryError}</p>}
        </form>
      )}
      <form className="finance-expense-form" onSubmit={saveExpense} onChange={() => setError('')}>
        <label>Descrição
          <input name="description" maxLength={120} required defaultValue={editing?.description} autoFocus={!!editing} />
        </label>
        <label>Categoria
          <select name="category" required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">Selecione</option>
            {data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label>Valor (R$)
          <input name="amount" required inputMode="decimal" placeholder="0,00" maxLength={12}
            defaultValue={editing && moneyInput(editing.cents)} />
        </label>
        <label>Data e hora
          <input type="datetime-local" name="dateTime" required defaultValue={editing?.dateTime ?? start}
            min={custom ? range.start + 'T00:00' : undefined} max={custom ? range.end + 'T23:59' : undefined} />
        </label>
        <div className="finance-form-actions">
          <button className="button primary" type="submit" disabled={!data.categories.length}>
            <Icon name={editing ? 'check' : 'plus'} />{editing ? 'Salvar gasto' : 'Adicionar gasto'}
          </button>
          {editing && <button type="button" className="button secondary" onClick={() => onFinish()}>Cancelar</button>}
          {editing && <button type="button" className="button secondary" onClick={() => setDeleting(!deleting)}>Excluir</button>}
        </div>
        {error && <p className="finance-error" role="alert">{error}</p>}
        {deleting && <div className="finance-delete">
          <p>Excluir “{editing?.description}”?</p>
          <button type="button" className="button danger" onClick={deleteExpense}>Confirmar exclusão</button>
        </div>}
      </form>
    </section>
  )
}

export function Finance({ data, onSave, viewer }: { data: FinanceData; onSave: Save; viewer: string }) {
  const [month, setMonth] = useState(() => localDateTime().slice(0, 7))
  const monthInput = useRef<HTMLInputElement>(null)
  const preferenceKey = 'checkquest.finance.period.' + viewer
  const [customRange, setCustomRange] = useState<DateRange | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(preferenceKey) ?? 'null')
      return validRange(saved) ? saved : null
    } catch {
      return null
    }
  })
  const [rangeError, setRangeError] = useState('')
  const [editingId, setEditingId] = useState('')
  const [balanceError, setBalanceError] = useState('')
  const range = customRange ?? calendarRange(month)
  const periodId = balancePeriodId(range)
  const periodLabel = customRange ? 'período' : 'mês'
  const expenses = data.expenses.filter((item) => includesDate(range, item.dateTime))
    .sort((a, b) => b.dateTime.localeCompare(a.dateTime))
  const categories = new Map(data.categories.map((category) => [category.id, category.name]))
  const total = expenses.reduce((sum, expense) => sum + expense.cents, 0)
  const balance = data.balances.find((item) => item.id === periodId)
  const remaining = balance ? balance.cents - total : null

  async function saveBalance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cents = parseMoney(String(new FormData(event.currentTarget).get('balance') ?? ''))
    if (cents === null) return setBalanceError(moneyError)
    const entry = { id: periodId, cents }
    const balances = balance ? data.balances.map((item) => item.id === periodId ? entry : item) : [...data.balances, entry]
    if (await onSave({ ...data, balances }, 'Saldo atualizado.')) setBalanceError('')
  }

  function resetPeriodForms() {
    setEditingId('')
    setBalanceError('')
  }

  function selectMonth(value: string) {
    setMonth(value)
    if (monthInput.current && monthInput.current.value !== value) monthInput.current.value = value
    resetPeriodForms()
  }

  function selectCustomRange(value: DateRange | null) {
    setCustomRange(value)
    setRangeError('')
    resetPeriodForms()
    try {
      if (value) localStorage.setItem(preferenceKey, JSON.stringify(value))
      else localStorage.removeItem(preferenceKey)
    } catch { /* The selected period remains available on this page. */ }
  }

  function applyRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const nextRange = { start: String(fields.get('start')), end: String(fields.get('end')) }
    if (!validRange(nextRange)) {
      setRangeError('Informe datas válidas. A data inicial deve ser igual ou anterior à final.')
      return
    }
    selectCustomRange(nextRange)
  }

  return (
    <div className="finance">
      <header className="page-heading finance-heading">
        <h1>Gestão financeira</h1>
        <div className="finance-period-options">
          <label>Referência
            <select value={customRange ? 'custom' : 'calendar'} onChange={(event) => {
              selectCustomRange(event.target.value === 'custom' ? calendarRange(month) : null)
            }}>
              <option value="calendar">Mês do calendário</option>
              <option value="custom">Período personalizado</option>
            </select>
          </label>
          {!customRange && <label>Mês de referência
            <input ref={monthInput} type="month" defaultValue={month} placeholder="AAAA-MM" onChange={(event) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) selectMonth(event.target.value)
            }} onBlur={(event) => {
              event.currentTarget.value = month
            }} />
          </label>}
        </div>
      </header>
      {customRange && (
        <form className="finance-panel finance-period-form" onSubmit={applyRange} onChange={() => setRangeError('')}>
          <label>Data inicial<input type="date" name="start" required defaultValue={customRange.start} /></label>
          <label>Data final<input type="date" name="end" required defaultValue={customRange.end} /></label>
          <button type="submit" className="button secondary">Aplicar período</button>
          {rangeError && <p className="finance-error" role="alert">{rangeError}</p>}
        </form>
      )}
      <div className="finance-summary">
        <section className="finance-panel" aria-labelledby="finance-balance">
          <h2 id="finance-balance">Resumo do {periodLabel}</h2>
          {customRange && <p className="finance-period-dates" role="status">
            {displayDate(range.start)} a {displayDate(range.end)}
          </p>}
          <form className="finance-balance-form" key={periodId + ':' + balance?.cents} onSubmit={saveBalance}>
            <label>Saldo total do {periodLabel} (R$)
              <input name="balance" inputMode="decimal" placeholder="0,00" maxLength={12} required
                defaultValue={balance && moneyInput(balance.cents)} onChange={() => setBalanceError('')} />
            </label>
            <button className="button secondary" type="submit">Salvar saldo</button>
            {balanceError && <p className="finance-error" role="alert">{balanceError}</p>}
          </form>
          <dl className="finance-totals">
            <div><dt>Total de gastos</dt><dd>{moneyLabel(total)}</dd></div>
            <div><dt>Saldo restante</dt>
              <dd className={remaining !== null && remaining < 0 ? 'finance-negative' : undefined}>
                {remaining === null ? 'Informe o saldo total' : moneyLabel(remaining)}
              </dd>
            </div>
          </dl>
        </section>
        <Distribution data={data} expenses={expenses} total={total} />
      </div>
      <ExpenseForm key={periodId + ':' + (customRange ? 'custom' : 'month') + ':' + editingId}
        data={data} range={range} custom={!!customRange}
        editing={data.expenses.find((item) => item.id === editingId)} onSave={onSave} onFinish={(nextMonth) => {
          if (!customRange && nextMonth && nextMonth !== month) selectMonth(nextMonth)
          else setEditingId('')
        }} />
      <section className="finance-panel" aria-labelledby="finance-expenses">
        <h2 id="finance-expenses">Gastos do {periodLabel}</h2>
        {expenses.length === 0 && <p className="finance-hint">Nenhum gasto registrado para este {periodLabel}.</p>}
        <table className="finance-table" aria-labelledby="finance-expenses">
          <thead>
            <tr>
              <th scope="col">Descrição</th><th scope="col">Categoria</th><th scope="col">Data e hora</th>
              <th scope="col">Valor</th><th scope="col"><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((expense) => (
              <tr key={expense.id}>
                <th scope="row">{expense.description}</th>
                <td>{categories.get(expense.categoryId)}</td>
                <td><time dateTime={expense.dateTime}>{displayExpenseDate(expense.dateTime)}</time></td>
                <td className="finance-amount">{moneyLabel(expense.cents)}</td>
                <td><button type="button" className="icon-button" aria-label={'Editar gasto ' + expense.description}
                  title="Editar gasto" onClick={() => setEditingId(expense.id)}><Icon name="edit" /></button></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th colSpan={3} scope="row">Total do {periodLabel}</th><td className="finance-amount" colSpan={2}>{moneyLabel(total)}</td></tr></tfoot>
        </table>
      </section>
    </div>
  )
}

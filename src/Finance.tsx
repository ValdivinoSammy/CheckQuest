import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from './Icon'
import {
  balancePeriodId, calendarRange, currency, displayDate, displayTransactionDate, includesDate,
  localDateTime, parseMoney, validTransactionDate, validRange,
} from './financeData'
import type { DateRange, FinanceData, Transaction } from './financeData'
import { normalize } from './workspace'
import './Finance.css'

type Save = (data: FinanceData, message: string) => Promise<boolean>
type TransactionKind = 'expenses' | 'incomes'

const moneyLabel = (cents: number) => currency.format(cents / 100)
const percentLabel = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const moneyError = 'Informe um valor em reais com até duas casas decimais, sem separador de milhar.'

function Distribution({ categories, transactions, total, label }: {
  categories: FinanceData['categories']
  transactions: Transaction[]
  total: number
  label: string
}) {
  const totals = new Map<string, number>()
  for (const transaction of transactions) {
    totals.set(transaction.categoryId, (totals.get(transaction.categoryId) ?? 0) + transaction.cents)
  }
  let cumulative = 0
  const parts = []
  for (const [index, category] of categories.entries()) {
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
      <h2 id="finance-distribution">{label} por categoria</h2>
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
      ) : <p className="finance-hint">O gráfico aparece quando houver {label.toLowerCase()} no período.</p>}
    </section>
  )
}

function TransactionForm({ data, kind, range, custom, editing, onSave, onFinish }: {
  data: FinanceData
  kind: TransactionKind
  range: DateRange
  custom: boolean
  editing?: Transaction
  onSave: Save
  onFinish: (month?: string) => void
}) {
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const [categoryOpen, setCategoryOpen] = useState(data.categories.length === 0)
  const [categoryError, setCategoryError] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const transactions = data[kind] ?? []
  const entry = kind === 'incomes' ? 'ganho' : 'gasto'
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

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const description = String(fields.get('description') ?? '').trim()
    const cents = parseMoney(String(fields.get('amount') ?? ''))
    const dateTime = String(fields.get('dateTime') ?? '')
    if (!description) return setError('Informe uma descrição.')
    if (!data.categories.some((category) => category.id === categoryId)) return setError('Escolha uma categoria.')
    if (cents === null) return setError(moneyError)
    if (cents <= 0) return setError('O valor deve ser maior que zero.')
    if (!validTransactionDate(dateTime)) return setError('Informe uma data e hora válidas.')
    if (custom && !includesDate(range, dateTime)) return setError('Escolha uma data dentro do período exibido.')
    const transaction = { id: editing?.id ?? crypto.randomUUID(), description, categoryId, cents, dateTime }
    const updated = editing
      ? transactions.map((item) => item.id === editing.id ? transaction : item)
      : [...transactions, transaction]
    const label = kind === 'incomes' ? 'Ganho' : 'Gasto'
    if (await onSave({ ...data, [kind]: updated }, label + (editing ? ' atualizado.' : ' registrado.'))) {
      setError('')
      form.reset()
      onFinish(dateTime.slice(0, 7))
    }
  }

  async function deleteTransaction() {
    if (!editing) return
    const updated = transactions.filter((item) => item.id !== editing.id)
    if (await onSave({ ...data, [kind]: updated }, kind === 'incomes' ? 'Ganho excluído.' : 'Gasto excluído.')) {
      onFinish()
    }
  }

  return (
    <section className="finance-panel" aria-labelledby="finance-entry">
      <header className="finance-panel-heading">
        <h2 id="finance-entry">{editing ? 'Editar ' + entry : 'Registrar ' + entry}</h2>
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
      <form className="finance-transaction-form" onSubmit={saveTransaction} onChange={() => setError('')}>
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
            defaultValue={editing && (editing.cents / 100).toFixed(2).replace('.', ',')} />
        </label>
        <label>Data e hora
          <input type="datetime-local" name="dateTime" required defaultValue={editing?.dateTime ?? start}
            min={custom ? range.start + 'T00:00' : undefined} max={custom ? range.end + 'T23:59' : undefined} />
        </label>
        <div className="finance-form-actions">
          <button className="button primary" type="submit" disabled={!data.categories.length}>
            <Icon name={editing ? 'check' : 'plus'} />{editing ? 'Salvar ' + entry : 'Adicionar ' + entry}
          </button>
          {editing && <button type="button" className="button secondary" onClick={() => onFinish()}>Cancelar</button>}
          {editing && <button type="button" className="button secondary" onClick={() => setDeleting(!deleting)}>Excluir</button>}
        </div>
        {error && <p className="finance-error" role="alert">{error}</p>}
        {deleting && <div className="finance-delete">
          <p>Excluir “{editing?.description}”?</p>
          <button type="button" className="button danger" onClick={deleteTransaction}>Confirmar exclusão</button>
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
  const [kind, setKind] = useState<TransactionKind>('expenses')
  const range = customRange ?? calendarRange(month)
  const periodId = balancePeriodId(range)
  const periodLabel = customRange ? 'período' : 'mês'
  const expenses = data.expenses.filter((item) => includesDate(range, item.dateTime))
  const incomes = (data.incomes ?? []).filter((item) => includesDate(range, item.dateTime))
  const showingIncome = kind === 'incomes'
  const transactionLabel = showingIncome ? 'Ganhos' : 'Gastos'
  const transactions = (showingIncome ? incomes : expenses).sort((a, b) => b.dateTime.localeCompare(a.dateTime))
  const entry = showingIncome ? 'ganho' : 'gasto'
  const categories = new Map(data.categories.map((category) => [category.id, category.name]))
  const spent = expenses.reduce((sum, expense) => sum + expense.cents, 0)
  const earned = incomes.reduce((sum, income) => sum + income.cents, 0)
  const transactionTotal = showingIncome ? earned : spent
  const balance = data.balances.find((item) => item.id === periodId)
  const remaining = (balance?.cents ?? 0) + earned - spent

  async function saveBalance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cents = parseMoney(String(new FormData(event.currentTarget).get('balance') ?? ''))
    if (cents === null) return setBalanceError(moneyError)
    const entry = { id: periodId, cents }
    const balances = balance
      ? data.balances.map((item) => item.id === periodId ? entry : item)
      : [...data.balances, entry]
    if (await onSave({ ...data, balances }, 'Saldo inicial atualizado.')) setBalanceError('')
  }

  function selectMonth(value: string) {
    setMonth(value)
    if (monthInput.current && monthInput.current.value !== value) monthInput.current.value = value
    setEditingId('')
    setBalanceError('')
  }

  function selectCustomRange(value: DateRange | null) {
    setCustomRange(value)
    setRangeError('')
    setEditingId('')
    setBalanceError('')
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

  function selectKind(value: TransactionKind) {
    if (value === kind) return
    setKind(value)
    setEditingId('')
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
            <label>Saldo inicial (R$)
              <input name="balance" inputMode="decimal" placeholder="0,00" maxLength={12} required
                defaultValue={balance && (balance.cents / 100).toFixed(2).replace('.', ',')}
                onChange={() => setBalanceError('')} />
            </label>
            <button className="button secondary" type="submit">Salvar saldo</button>
            {balanceError && <p className="finance-error" role="alert">{balanceError}</p>}
          </form>
          <dl className="finance-totals">
            <div><dt>Total de ganhos</dt><dd>{moneyLabel(earned)}</dd></div>
            <div><dt>Total de gastos</dt><dd>{moneyLabel(spent)}</dd></div>
            <div className="finance-remaining"><dt>Saldo restante</dt>
              <dd className={remaining < 0 ? 'finance-negative' : undefined}>
                {moneyLabel(remaining)}
              </dd>
            </div>
          </dl>
        </section>
        <Distribution categories={data.categories} transactions={transactions} total={transactionTotal} label={transactionLabel} />
      </div>
      <div className="filters finance-entry-types" role="group" aria-label="Tipo de lançamento">
        <button type="button" aria-pressed={!showingIncome} onClick={() => selectKind('expenses')}>Gastos</button>
        <button type="button" aria-pressed={showingIncome} onClick={() => selectKind('incomes')}>Ganhos</button>
      </div>
      <TransactionForm key={[range.start, range.end, !!customRange, kind, editingId].join(':')}
        data={data} kind={kind} range={range} custom={!!customRange}
        editing={transactions.find((item) => item.id === editingId)} onSave={onSave} onFinish={(nextMonth) => {
          if (!customRange && nextMonth && nextMonth !== month) selectMonth(nextMonth)
          else setEditingId('')
        }} />
      <section className="finance-panel" aria-labelledby="finance-transactions">
        <h2 id="finance-transactions">{transactionLabel} do {periodLabel}</h2>
        {transactions.length === 0 && <p className="finance-hint">Nenhum {entry} registrado para este {periodLabel}.</p>}
        <table className="finance-table" aria-labelledby="finance-transactions">
          <thead>
            <tr>
              <th scope="col">Descrição</th><th scope="col">Categoria</th><th scope="col">Data e hora</th>
              <th scope="col">Valor</th><th scope="col"><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((transaction) => (
              <tr key={transaction.id}>
                <th scope="row">{transaction.description}</th>
                <td>{categories.get(transaction.categoryId)}</td>
                <td><time dateTime={transaction.dateTime}>{displayTransactionDate(transaction.dateTime)}</time></td>
                <td className="finance-amount">{moneyLabel(transaction.cents)}</td>
                <td><button type="button" className="icon-button" aria-label={'Editar ' + entry + ' ' + transaction.description}
                  title={'Editar ' + entry} onClick={() => setEditingId(transaction.id)}><Icon name="edit" /></button></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th colSpan={3} scope="row">Total do {periodLabel}</th>
            <td className="finance-amount" colSpan={2}>{moneyLabel(transactionTotal)}</td></tr></tfoot>
        </table>
      </section>
    </div>
  )
}

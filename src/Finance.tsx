import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from './Icon'
import {
  balancePeriodId, calendarRange, currency, displayDate, displayTransactionDate, includesDate,
  localDateTime, parseMoney, validTransactionDate, validRange,
} from './financeData'
import type { DateRange, FinanceData, Transaction } from './financeData'
import { FinanceCategories } from './FinanceCategories'
import type { SaveFinance } from './FinanceCategories'
import { categoryNameError } from './workspace'
import './Finance.css'

const transactionTypes = {
  expenses: { tab: 'Gastos', label: 'Gastos', entry: 'gasto' },
  incomes: { tab: 'Ganhos', label: 'Ganhos', entry: 'ganho' },
  receivables: { tab: 'A receber', label: 'Valores a receber', entry: 'valor a receber' },
} as const
type TransactionKind = keyof typeof transactionTypes
const transactionKinds = Object.keys(transactionTypes) as TransactionKind[]

const moneyLabel = (cents: number) => currency.format(cents / 100)
const percentLabel = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const moneyError = 'Informe um valor em reais com até duas casas decimais, sem separador de milhar.'
const uncategorized = { id: '', name: 'Sem categoria' }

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
  onSave: SaveFinance
  onFinish: (month?: string) => void
}) {
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const [categoryPanel, setCategoryPanel] = useState<'new' | 'manage' | null>(data.categories.length === 0 ? 'new' : null)
  const [categoryError, setCategoryError] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const transactions = data[kind] ?? []
  const { entry } = transactionTypes[kind]
  const planned = kind === 'receivables'
  const categoryRequired = !planned && !(kind === 'incomes' && editing?.categoryId === '')
  const now = localDateTime()
  const start = includesDate(range, now) ? now : range.start + 'T' + now.slice(11)

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = String(new FormData(form).get('categoryName') ?? '').trim()
    const invalid = categoryNameError(data.categories, name)
    if (invalid) return setCategoryError(invalid)
    const category = { id: crypto.randomUUID(), name }
    if (await onSave({ ...data, categories: [...data.categories, category] }, 'Categoria criada.')) {
      setCategoryId(category.id)
      setCategoryError('')
      setCategoryPanel(null)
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
    if (!planned && (categoryRequired || categoryId) && !data.categories.some((category) => category.id === categoryId)) {
      return setError('Escolha uma categoria.')
    }
    if (cents === null) return setError(moneyError)
    if (cents <= 0) return setError('O valor deve ser maior que zero.')
    if (!validTransactionDate(dateTime)) return setError('Informe uma data e hora válidas.')
    if (custom && !includesDate(range, dateTime)) return setError('Escolha uma data dentro do período exibido.')
    const transaction = {
      ...editing, id: editing?.id ?? crypto.randomUUID(), description, cents, dateTime,
      categoryId: planned ? editing?.categoryId ?? '' : categoryId,
    }
    const updated = editing
      ? transactions.map((item) => item.id === editing.id ? transaction : item)
      : [...transactions, transaction]
    const label = entry[0].toUpperCase() + entry.slice(1)
    if (await onSave({ ...data, [kind]: updated }, label + (editing ? ' atualizado.' : ' registrado.'))) {
      setError('')
      form.reset()
      onFinish(dateTime.slice(0, 7))
    }
  }

  async function deleteTransaction() {
    if (!editing) return
    const updated = transactions.filter((item) => item.id !== editing.id)
    if (await onSave({ ...data, [kind]: updated }, 'Lançamento excluído.')) {
      onFinish()
    }
  }

  return (
    <section className="finance-panel" aria-labelledby="finance-entry">
      <header className="finance-panel-heading">
        <h2 id="finance-entry">{editing ? 'Editar ' + entry : 'Registrar ' + entry}</h2>
        {!planned && <div className="finance-category-actions">
          <button type="button" className="button secondary" aria-expanded={categoryPanel === 'manage'}
            aria-controls={categoryPanel === 'manage' ? 'finance-category-manager' : undefined}
            onClick={() => setCategoryPanel(categoryPanel === 'manage' ? null : 'manage')}>Gerenciar categorias</button>
          <button type="button" className="button secondary" aria-expanded={categoryPanel === 'new'}
            aria-controls={categoryPanel === 'new' ? 'finance-category-form' : undefined}
            onClick={() => setCategoryPanel(categoryPanel === 'new' ? null : 'new')}><Icon name="plus" />Nova categoria</button>
        </div>}
      </header>
      {!planned && categoryPanel === 'manage' && (
        <FinanceCategories data={data} onSave={onSave} onRemove={({ id, replacementId }) => {
          setCategoryId((current) => current === id ? replacementId ?? '' : current)
        }} />
      )}
      {!planned && categoryPanel === 'new' && (
        <form className="finance-category-form" id="finance-category-form" onSubmit={addCategory}>
          <label>Nome da categoria
            <input name="categoryName" maxLength={48} required onChange={() => setCategoryError('')} />
          </label>
          <button className="button secondary" type="submit">Criar categoria</button>
          {categoryError && <p className="finance-error" role="alert">{categoryError}</p>}
        </form>
      )}
      <form className="finance-transaction-form" data-planned={planned} onSubmit={saveTransaction} onChange={() => setError('')}>
        <label>Descrição
          <input name="description" maxLength={120} required defaultValue={editing?.description} autoFocus={!!editing} />
        </label>
        {!planned && <label>Categoria
          <select name="category" required={categoryRequired} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">{categoryRequired ? 'Selecione' : uncategorized.name}</option>
            {data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>}
        <label>Valor (R$)
          <input name="amount" required inputMode="decimal" placeholder="0,00" maxLength={12}
            defaultValue={editing && (editing.cents / 100).toFixed(2).replace('.', ',')} />
        </label>
        <label>{planned ? 'Previsão de recebimento' : 'Data e hora'}
          <input type="datetime-local" name="dateTime" required defaultValue={editing?.dateTime ?? start}
            min={custom ? range.start + 'T00:00' : undefined} max={custom ? range.end + 'T23:59' : undefined} />
        </label>
        <div className="finance-form-actions">
          <button className="button primary" type="submit" disabled={categoryRequired && !data.categories.length}>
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

export function Finance({ data, onSave, viewer }: { data: FinanceData; onSave: SaveFinance; viewer: string }) {
  const [month, setMonth] = useState(() => localDateTime().slice(0, 7))
  const monthInput = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const entryTypes = useRef<HTMLDivElement>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)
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
  const inPeriod = (items: Transaction[] = []) => items.filter((item) => includesDate(range, item.dateTime))
  const periodTransactions = {
    expenses: inPeriod(data.expenses),
    incomes: inPeriod(data.incomes),
    receivables: inPeriod(data.receivables),
  }
  const showingReceivables = kind === 'receivables'
  const showingExpenses = kind === 'expenses'
  const { label: transactionLabel, entry } = transactionTypes[kind]
  const transactions = periodTransactions[kind].sort((a, b) => b.dateTime.localeCompare(a.dateTime))
  const categories = new Map(data.categories.map((category) => [category.id, category.name]))
  const chartCategories = kind === 'incomes' ? [...data.categories, uncategorized] : data.categories
  const sum = (items: Transaction[]) => items.reduce((total, item) => total + item.cents, 0)
  const spent = sum(periodTransactions.expenses)
  const earned = sum(periodTransactions.incomes)
  const pending = sum(periodTransactions.receivables)
  const totals = { expenses: spent, incomes: earned, receivables: pending }
  const transactionTotal = totals[kind]
  const balance = data.balances.find((item) => item.id === periodId)
  const remaining = (balance?.cents ?? 0) + earned + pending - spent

  useEffect(() => {
    const types = entryTypes.current
    if (!types) return
    const update = () => setShowBackToTop(types.getBoundingClientRect().bottom <= 0)
    const observer = new IntersectionObserver(update)
    observer.observe(types)
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  function backToTop() {
    heading.current?.focus({ preventScroll: true })
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
  }

  async function markReceived(transaction: Transaction) {
    const receivables = (data.receivables ?? []).filter((item) => item.id !== transaction.id)
    const incomes = [...(data.incomes ?? []), { ...transaction, dateTime: localDateTime() }]
    if (await onSave({ ...data, receivables, incomes }, 'Recebimento registrado em Ganhos.')) {
      if (editingId === transaction.id) setEditingId('')
    }
  }

  function setExpensePaid(id: string, paid: boolean) {
    const expenses = data.expenses.map((item) => item.id === id ? { ...item, paid } : item)
    void onSave({ ...data, expenses }, paid ? 'Gasto marcado como pago.' : 'Marcação de pagamento removida.')
  }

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
        <h1 ref={heading} tabIndex={-1}>Gestão financeira</h1>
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
      <div className="finance-summary" data-chart={!showingReceivables}>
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
            <div><dt>A receber</dt><dd>{moneyLabel(pending)}</dd></div>
            <div><dt>{pending > 0 ? 'Saldo previsto' : 'Saldo restante'}</dt>
              <dd className={remaining < 0 ? 'finance-negative' : undefined}>
                {moneyLabel(remaining)}
              </dd>
            </div>
          </dl>
        </section>
        {!showingReceivables && (
          <Distribution categories={chartCategories} transactions={transactions} total={transactionTotal} label={transactionLabel} />
        )}
      </div>
      <div ref={entryTypes} className="filters finance-entry-types" role="group" aria-label="Tipo de lançamento">
        {transactionKinds.map((type) => (
          <button key={type} type="button" aria-pressed={kind === type} onClick={() => selectKind(type)}>
            {transactionTypes[type].tab}
          </button>
        ))}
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
        {showingReceivables && transactions.length > 0 && (
          <p className="finance-hint">Ao marcar como recebido, o valor entra em Ganhos na data de hoje.</p>
        )}
        <table className="finance-table" role="table" data-receivables={showingReceivables} aria-labelledby="finance-transactions">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Descrição</th>
              {!showingReceivables && <th scope="col" role="columnheader">Categoria</th>}
              <th scope="col" role="columnheader">{showingReceivables ? 'Previsão' : 'Data e hora'}</th>
              <th scope="col" role="columnheader">Valor</th>
              <th scope="col" role="columnheader"><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {transactions.map((transaction) => (
              <tr key={transaction.id} role="row">
                <th scope="row" role="rowheader" className="finance-description">
                  {transaction.description}
                  {showingExpenses && <label className="finance-paid">
                    <input type="checkbox" checked={transaction.paid === true}
                      aria-label={`Pago: ${transaction.description}`}
                      onChange={(event) => setExpensePaid(transaction.id, event.target.checked)} />
                    <span>Pago</span>
                  </label>}
                </th>
                {!showingReceivables && <td role="cell" className="finance-category">
                  <span className="finance-cell-label" aria-hidden="true">Categoria</span>
                  {categories.get(transaction.categoryId) ?? uncategorized.name}
                </td>}
                <td role="cell" className="finance-date">
                  <span className="finance-cell-label" aria-hidden="true">{showingReceivables ? 'Previsão' : 'Data e hora'}</span>
                  <time dateTime={transaction.dateTime}>{displayTransactionDate(transaction.dateTime)}</time>
                </td>
                <td role="cell" className="finance-amount">{moneyLabel(transaction.cents)}</td>
                <td role="cell" className="finance-actions">
                  <div className="finance-row-actions">
                    {showingReceivables && (
                      <button type="button" className="icon-button finance-receive"
                        aria-label={`Marcar como recebido: ${transaction.description}`}
                        title="Marcar como recebido" onClick={() => void markReceived(transaction)}>
                        <Icon name="check" />
                      </button>
                    )}
                    <button type="button" className="icon-button" aria-label={'Editar ' + entry + ' ' + transaction.description}
                      title={'Editar ' + entry} onClick={() => setEditingId(transaction.id)}><Icon name="edit" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot role="rowgroup"><tr role="row">
            <th colSpan={showingReceivables ? 2 : 3} scope="row" role="rowheader">Total do {periodLabel}</th>
            <td className="finance-amount" colSpan={2} role="cell">{moneyLabel(transactionTotal)}</td>
          </tr></tfoot>
        </table>
      </section>
      {showBackToTop && (
        <button type="button" className="button primary finance-back-to-top" onClick={backToTop}>
          <Icon name="back" />Voltar ao topo
        </button>
      )}
    </div>
  )
}

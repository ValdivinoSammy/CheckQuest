export interface Category {
  id: string
  name: string
}

export interface Transaction {
  id: string
  description: string
  categoryId: string
  cents: number
  dateTime: string
  paid?: boolean
}

export interface FinanceData {
  categories: Category[]
  expenses: Transaction[]
  incomes?: Transaction[]
  receivables?: Transaction[]
  balances: { id: string; cents: number }[]
}

export const emptyFinance: FinanceData = { categories: [], expenses: [], balances: [] }

export interface CategoryRemoval {
  id: string
  replacementId?: string
}

export class CategoryRemovalConflict extends Error {
  constructor() {
    super('As categorias ou os lançamentos mudaram em outro dispositivo. Recarregue a página e tente novamente.')
  }
}

export function categoryUsage(data: FinanceData, id: string) {
  return [data.expenses, data.incomes, data.receivables].reduce((total, items) =>
    total + (items?.filter((item) => item.categoryId === id).length ?? 0), 0)
}

export function removeCategory(data: FinanceData, { id, replacementId }: CategoryRemoval): FinanceData {
  if (!data.categories.some((category) => category.id === id)) return data
  if (categoryUsage(data, id) === 0) {
    return { ...data, categories: data.categories.filter((category) => category.id !== id) }
  }
  if (!replacementId || replacementId === id || !data.categories.some((category) => category.id === replacementId)) {
    throw new CategoryRemovalConflict()
  }
  const move = (items: Transaction[]) => items.map((item) =>
    item.categoryId === id ? { ...item, categoryId: replacementId } : item)
  return {
    ...data,
    categories: data.categories.filter((category) => category.id !== id),
    expenses: move(data.expenses),
    ...(data.incomes && { incomes: move(data.incomes) }),
    ...(data.receivables && { receivables: move(data.receivables) }),
  }
}

export interface DateRange {
  start: string
  end: string
}

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/
const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const maxCents = 99_999_999_999

export function validTransactionDate(value: string) {
  if (!dateTimePattern.test(value)) return false
  const date = new Date(value + ':00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value
}

export function validRange(range: DateRange) {
  return typeof range?.start === 'string' && typeof range.end === 'string' &&
    validTransactionDate(range.start + 'T00:00') && validTransactionDate(range.end + 'T00:00') && range.start <= range.end
}

export function calendarRange(month: string): DateRange {
  const start = month + '-01'
  const end = new Date(start + 'T00:00Z')
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  return { start, end: end.toISOString().slice(0, 10) }
}

export function includesDate(range: DateRange, dateTime: string) {
  const date = dateTime.slice(0, 10)
  return date >= range.start && date <= range.end
}

export function balancePeriodId(range: DateRange) {
  const month = range.start.slice(0, 7)
  const calendar = calendarRange(month)
  return range.start === calendar.start && range.end === calendar.end ? month : range.start + '/' + range.end
}

function validBalancePeriod(id: string) {
  if (monthPattern.test(id)) return true
  const [start, end, extra] = id.split('/')
  return extra === undefined && validRange({ start, end })
}

function validCents(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maxCents
}

export function parseFinance(value: FinanceData) {
  if (!Array.isArray(value?.categories) || !Array.isArray(value.expenses) || !Array.isArray(value.balances) ||
    !value.categories.every((item) => typeof item?.id === 'string' && typeof item.name === 'string') ||
    !value.balances.every((item) => typeof item?.id === 'string' && validBalancePeriod(item.id) && validCents(item.cents))) {
    throw new Error('Dados financeiros inválidos')
  }
  const categories = new Set(value.categories.map((item) => item.id))
  const validTransactions = (items: Transaction[], allowUncategorized = false) => Array.isArray(items) && items.every((item) =>
    typeof item?.id === 'string' && typeof item.description === 'string' &&
    (categories.has(item.categoryId) || (allowUncategorized && item.categoryId === '')) &&
    validCents(item.cents) && item.cents > 0 &&
    typeof item.dateTime === 'string' && validTransactionDate(item.dateTime) &&
    (item.paid === undefined || typeof item.paid === 'boolean'))
  if (!validTransactions(value.expenses) ||
    (value.incomes !== undefined && !validTransactions(value.incomes, true)) ||
    (value.receivables !== undefined && !validTransactions(value.receivables, true))) {
    throw new Error('Lançamentos inválidos')
  }
  return value
}

export function parseMoney(value: string) {
  const [whole, fraction = ''] = value.trim().split(/[.,]/)
  if (!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value.trim())) return null
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

export const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function localDateTime() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function displayTransactionDate(value: string) {
  const [date, time] = value.split('T')
  return displayDate(date) + ' às ' + time
}

export function displayDate(value: string) {
  return value.split('-').reverse().join('/')
}

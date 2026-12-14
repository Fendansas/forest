import { movementVolume } from './stock'
import type { Movement } from './types'
import { round3, todayISO } from './utils'

export type DynamicsGroup = 'day' | 'week' | 'month'

export interface DynamicsBucket {
  start: string
  end: string
  label: string
  inVolume: number
  outVolume: number
  stock: number
}

export interface DynamicsResult {
  buckets: DynamicsBucket[]
  group: DynamicsGroup
}

function isoDate(date: Date): string {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${z(date.getMonth() + 1)}-${z(date.getDate())}`
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return isoDate(new Date(year, month - 1, day + days))
}

function startOfMonth(date: string): string {
  const [year, month] = date.split('-').map(Number)
  return `${year}-${String(month).padStart(2, '0')}-01`
}

function endOfMonth(date: string): string {
  const [year, month] = date.split('-').map(Number)
  const day = new Date(year, month, 0).getDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function nextMonth(date: string): string {
  const [year, month] = date.split('-').map(Number)
  return isoDate(new Date(year, month, 1))
}

function diffDays(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number)
  const [y2, m2, d2] = to.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

function label(date: string, group: DynamicsGroup): string {
  const [year, month, day] = date.split('-').map(Number)
  if (group === 'month') {
    return `${String(month).padStart(2, '0')}.${String(year).slice(2)}`
  }
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}`
}

/**
 * Группирует движения по дням/неделям/месяцам и считает остаток на конец периода.
 * Остаток учитывает все операции до конца периода, включая более ранние.
 */
export function buildDynamics(movements: Movement[], from: string, to: string): DynamicsResult {
  const dates = movements
    .map((movement) => movement.date)
    .filter(Boolean)
    .sort()
  const start = from || dates[0] || todayISO()
  const end = to || dates[dates.length - 1] || todayISO()

  if (!start || !end || start > end) {
    return { buckets: [], group: 'month' }
  }

  const days = diffDays(start, end)
  const group: DynamicsGroup = days <= 14 ? 'day' : days <= 90 ? 'week' : 'month'
  const boundaries: { start: string; end: string }[] = []

  if (group === 'day') {
    for (let date = start; date <= end; date = addDays(date, 1)) {
      boundaries.push({ start: date, end: date })
    }
  } else if (group === 'week') {
    let cursor = start
    while (cursor <= end) {
      const weekEnd = addDays(cursor, 6)
      boundaries.push({ start: cursor, end: weekEnd > end ? end : weekEnd })
      cursor = addDays(weekEnd > end ? end : weekEnd, 1)
    }
  } else {
    let month = startOfMonth(start)
    while (month <= end) {
      const monthEnd = endOfMonth(month)
      boundaries.push({ start: month < start ? start : month, end: monthEnd > end ? end : monthEnd })
      month = nextMonth(month)
    }
  }

  const buckets = boundaries.map((bucket) => {
    let inVolume = 0
    let outVolume = 0
    let stock = 0
    for (const movement of movements) {
      if (movement.date <= bucket.end) {
        stock += movementVolume(movement)
      }
      if (movement.date < bucket.start || movement.date > bucket.end) continue
      if (movement.type === 'in') inVolume += movementVolume(movement)
      else if (movement.type === 'out') outVolume += movementVolume(movement)
    }
    return {
      ...bucket,
      label: label(bucket.start, group),
      inVolume: round3(inVolume),
      outVolume: round3(outVolume),
      stock: round3(stock),
    }
  })

  return { buckets, group }
}

import type { Movement, StockInfo, VolumeLine } from './types'
import { round3 } from './utils'

export interface LineGroup {
  diameter: number
  length: number
  qty: number
  volume: number
}

export function inVolume(m: Movement): number {
  return m.lines?.reduce((sum, line) => sum + line.volume, 0) ?? 0
}

export function inQty(m: Movement): number {
  return m.lines?.reduce((sum, line) => sum + line.qty, 0) ?? 0
}

/** Текущий остаток по набору движений: приход − расход ± корректировки. */
export function stockOf(movements: Movement[]): StockInfo {
  let volume = 0
  let qty = 0
  for (const m of movements) {
    if (m.type === 'in') {
      volume += inVolume(m)
      qty += inQty(m)
    } else if (m.type === 'out') {
      volume -= m.volume
      qty -= m.qty ?? 0
    } else {
      volume += m.volume
      qty += m.qty ?? 0
    }
  }
  return { volume: round3(volume), qty: Math.round(qty) }
}

/** Состав прихода по размерам (диаметр × длина). */
export function lineGroups(movements: Movement[]): LineGroup[] {
  const map = new Map<string, LineGroup>()
  for (const m of movements) {
    if (m.type !== 'in' || !m.lines) continue
    for (const line of m.lines) {
      const key = `${line.diameter}:${line.length}`
      const existing = map.get(key)
      if (existing) {
        existing.qty += line.qty
        existing.volume = round3(existing.volume + line.volume)
      } else {
        map.set(key, {
          diameter: line.diameter,
          length: line.length,
          qty: line.qty,
          volume: line.volume,
        })
      }
    }
  }
  return [...map.values()].sort((a, b) => b.diameter - a.diameter || a.length - b.length)
}

export interface SizeBalance {
  diameter: number
  length: number
  inQty: number
  inVolume: number
  outQty: number
  outVolume: number
  qty: number
  volume: number
}

/** Приход, отгрузка и остаток по размерам (без корректировок инвентаризации). */
export function sizeBalances(movements: Movement[]): SizeBalance[] {
  const map = new Map<string, SizeBalance>()
  for (const movement of movements) {
    if (!movement.lines || (movement.type !== 'in' && movement.type !== 'out')) continue
    const sign = movement.type === 'in' ? 1 : -1
    for (const line of movement.lines) {
      const key = `${line.diameter}:${line.length}`
      const row =
        map.get(key) ??
        {
          diameter: line.diameter,
          length: line.length,
          inQty: 0,
          inVolume: 0,
          outQty: 0,
          outVolume: 0,
          qty: 0,
          volume: 0,
        }
      if (sign > 0) {
        row.inQty += line.qty
        row.inVolume = round3(row.inVolume + line.volume)
      } else {
        row.outQty += line.qty
        row.outVolume = round3(row.outVolume + line.volume)
      }
      row.qty += sign * line.qty
      row.volume = round3(row.volume + sign * line.volume)
      map.set(key, row)
    }
  }
  return [...map.values()].sort((a, b) => b.diameter - a.diameter || a.length - b.length)
}

export function remainingBySize(movements: Movement[]): Map<string, { qty: number; volume: number }> {
  const map = new Map<string, { qty: number; volume: number }>()
  for (const row of sizeBalances(movements)) {
    map.set(`${row.diameter}:${row.length}`, { qty: row.qty, volume: row.volume })
  }
  return map
}

export function movementLabel(type: Movement['type']): string {
  if (type === 'in') return 'Приход'
  if (type === 'out') return 'Отгрузка'
  return 'Инвентаризация'
}

export function movementVolume(m: Movement): number {
  return m.type === 'in' ? round3(inVolume(m)) : m.volume
}

export function movementQty(m: Movement): number {
  return m.type === 'in' ? inQty(m) : (m.qty ?? 0)
}

export function describeLines(lines?: VolumeLine[]): string {
  if (!lines || lines.length === 0) return ''
  return lines
    .map((l) => `Ø${l.diameter}×${l.length} м — ${l.qty} шт.`)
    .join('; ')
}

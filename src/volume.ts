import { VOLUME_LENGTHS, VOLUME_TABLE } from './data/volumeTable'
import { round3 } from './utils'

/** Длины, доступные в интерфейсе (по требованиям — от 1,0 до 6,5 м). */
export const LOG_LENGTHS: number[] = VOLUME_LENGTHS.filter((l) => l >= 1 && l <= 6.5)

export const MIN_DIAMETER = 6
export const MAX_DIAMETER = 120

/**
 * Объём одного бревна по ГОСТ 2708-75, м³.
 * Диаметр — в верхнем отрубе, см; длина — м.
 * Возвращает null, если для такого сочетания нет данных.
 */
export function volumePerLog(diameter: number, length: number): number | null {
  const d = Math.round(diameter)
  if (!Number.isFinite(d) || d < MIN_DIAMETER || d > MAX_DIAMETER) return null

  const index = VOLUME_LENGTHS.indexOf(length as (typeof VOLUME_LENGTHS)[number])
  if (index < 0) return null

  const row = VOLUME_TABLE[d]
  const value = row?.[index]
  return value == null ? null : value
}

/** Объём строки: объём одного бревна × количество, м³ (округление до 0,001). */
export function lineVolume(diameter: number, length: number, qty: number): number | null {
  const one = volumePerLog(diameter, length)
  if (one == null || !Number.isFinite(qty) || qty <= 0) return null
  return round3(one * qty)
}

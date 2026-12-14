import { LOG_LENGTHS } from './volume'

const KEY_QUICK_D = 'forest-quick-diameters'
const KEY_QUICK_L = 'forest-quick-lengths'
const KEY_LAST_D = 'forest-last-diameter'
const KEY_LAST_L = 'forest-last-length'
const KEY_LAST_Q = 'forest-last-qty'
const KEY_LOCK = 'forest-lock-minutes'

export const DEFAULT_QUICK_DIAMETERS = [16, 20, 24, 28, 32]
export const DEFAULT_QUICK_LENGTHS = [4, 5, 6]
export const DEFAULT_LAST_INPUT = { diameter: '24', length: 6, qty: '10' }
export const DEFAULT_LOCK_MINUTES = 5

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Настройка не критична — просто не запомним.
  }
}

export function parseNumberList(input: string): number[] {
  const values = input
    .split(/[,\s;]+/)
    .map((part) => Number(part.replace(',', '.')))
    .filter((value) => Number.isFinite(value))
  return [...new Set(values)]
}

export function getQuickDiameters(): number[] {
  const raw = read(KEY_QUICK_D)
  if (!raw) return DEFAULT_QUICK_DIAMETERS
  const values = parseNumberList(raw)
    .filter((value) => value >= 6 && value <= 120)
    .map((value) => Math.round(value))
  return values.length ? [...new Set(values)] : DEFAULT_QUICK_DIAMETERS
}

export function saveQuickDiameters(values: number[]): void {
  write(KEY_QUICK_D, values.join(','))
}

export function getQuickLengths(): number[] {
  const raw = read(KEY_QUICK_L)
  if (!raw) return DEFAULT_QUICK_LENGTHS
  const values = parseNumberList(raw).filter((value) => LOG_LENGTHS.includes(value))
  return values.length ? [...new Set(values)] : DEFAULT_QUICK_LENGTHS
}

export function saveQuickLengths(values: number[]): void {
  write(KEY_QUICK_L, values.join(','))
}

export interface LastInput {
  diameter: string
  length: number
  qty: string
}

export function getLastInput(): LastInput {
  const diameterRaw = read(KEY_LAST_D)
  const lengthRaw = read(KEY_LAST_L)
  const qtyRaw = read(KEY_LAST_Q)

  const diameterNumber = Number(diameterRaw)
  const diameter =
    diameterRaw !== null && Number.isFinite(diameterNumber) && diameterNumber >= 6 && diameterNumber <= 120
      ? String(Math.round(diameterNumber))
      : DEFAULT_LAST_INPUT.diameter

  const lengthNumber = Number(lengthRaw)
  const length = lengthRaw !== null && LOG_LENGTHS.includes(lengthNumber) ? lengthNumber : DEFAULT_LAST_INPUT.length

  const qtyNumber = Number(qtyRaw)
  const qty =
    qtyRaw !== null && Number.isFinite(qtyNumber) && qtyNumber > 0
      ? String(Math.round(qtyNumber))
      : DEFAULT_LAST_INPUT.qty

  return { diameter, length, qty }
}

export function saveLastInput(input: LastInput): void {
  write(KEY_LAST_D, input.diameter)
  write(KEY_LAST_L, String(input.length))
  write(KEY_LAST_Q, input.qty)
}

/** 0 — не блокировать автоматически. */
export function getLockMinutes(): number {
  const raw = read(KEY_LOCK)
  if (raw === null) return DEFAULT_LOCK_MINUTES
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_LOCK_MINUTES
}

export function saveLockMinutes(minutes: number): void {
  write(KEY_LOCK, String(minutes))
}

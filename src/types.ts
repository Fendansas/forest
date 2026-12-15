export type ID = number

export interface Species {
  id?: ID
  name: string
}

export interface Assortment {
  id?: ID
  name: string
}

export interface Warehouse {
  id?: ID
  name: string
  note?: string
}

export interface Vehicle {
  id?: ID
  name: string
  note?: string
}

export interface Driver {
  id?: ID
  name: string
  phone?: string
}

export interface Stack {
  id?: ID
  number: string
  warehouseId: ID
  speciesId: ID
  assortmentId: ID
  plot?: string
  lesoseka?: string
  note?: string
  createdAt: string
  updatedAt: string
  archived?: boolean
  demo?: boolean
}

export interface VolumeLine {
  diameter: number
  length: number
  qty: number
  volume: number
}

export type MovementType = 'in' | 'out' | 'adjust'

export interface Movement {
  id?: ID
  stackId: ID
  type: MovementType
  date: string
  createdAt: string
  /** Ссылка на общую инвентаризацию склада, если операция создана из неё. */
  sessionId?: ID
  /** Для прихода: строки по размерам. */
  lines?: VolumeLine[]
  /** Для расхода и корректировки: объём (для adjust — со знаком). */
  volume: number
  /** Количество штук (для расхода и корректировки). */
  qty?: number
  counterparty?: string
  vehicle?: string
  driver?: string
  document?: string
  note?: string
  /** Для инвентаризации: учётный остаток до сверки. */
  baseVolume?: number
  /** Для инвентаризации: фактический остаток. */
  actualVolume?: number
  baseQty?: number
  actualQty?: number
}

export interface Photo {
  id?: ID
  stackId: ID
  blob: Blob
  createdAt: string
  caption?: string
}

export type ShipmentPhotoKind = 'vehicle' | 'trailer'

export interface ShipmentPhoto {
  id?: ID
  movementId: ID
  kind: ShipmentPhotoKind
  blob: Blob
  createdAt: string
}

export interface AuditEntry {
  id?: ID
  at: string
  action: string
  stackId?: ID
  text: string
}

export interface Setting {
  key: string
  value: string
}

export interface InventoryItem {
  stackId: ID
  stackNumber: string
  speciesName: string
  assortmentName: string
  bookVolume: number
  actualVolume: number
  diff: number
}

export interface InventorySession {
  id?: ID
  warehouseId: ID
  warehouseName: string
  date: string
  createdAt: string
  note?: string
  items: InventoryItem[]
  totalBook: number
  totalActual: number
  totalDiff: number
}

export type TaskCategory =
  | 'lesoseka'
  | 'planting'
  | 'care'
  | 'protection'
  | 'fire'
  | 'safety'
  | 'documents'
  | 'inventory'
  | 'other'

export type TaskPriority = 'low' | 'normal' | 'high'
export type TaskRepeat = 'none' | 'daily' | 'weekly' | 'monthly'
export type TaskStatus = 'open' | 'done'

export interface Task {
  id?: ID
  title: string
  note?: string
  dueDate: string
  priority: TaskPriority
  category: TaskCategory
  status: TaskStatus
  repeat: TaskRepeat
  stackId?: ID
  lesoseka?: string
  createdAt: string
  updatedAt: string
  completedAt?: string
}

export interface LogCountMarker {
  /** Координаты 0..1 относительно фото. */
  x: number
  y: number
}

export interface LogCount {
  id?: ID
  stackId: ID
  photo: Blob
  markers: LogCountMarker[]
  count: number
  createdAt: string
  note?: string
}

export interface StockInfo {
  volume: number
  qty: number
}

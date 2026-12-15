import Dexie, { type Table } from 'dexie'
import type {
  Assortment,
  AuditEntry,
  Driver,
  InventorySession,
  LogCount,
  Movement,
  Photo,
  Setting,
  ShipmentPhoto,
  Species,
  Stack,
  Task,
  Vehicle,
  Warehouse,
} from './types'

export const DEFAULT_SPECIES = [
  'Сосна',
  'Ель',
  'Берёза',
  'Ольха чёрная',
  'Осина',
  'Дуб',
  'Ясень',
  'Клён',
  'Липа',
  'Граб',
]

export const DEFAULT_ASSORTMENTS = [
  'Пиловочник',
  'Фанкряж',
  'Строительное бревно',
  'Баланс',
  'Дрова',
  'Рудстойка',
  'Шпальник',
  'Прочее',
]

export const DEFAULT_WAREHOUSES = ['Основной склад', 'Верхний склад']

class ForestDB extends Dexie {
  species!: Table<Species, number>
  assortments!: Table<Assortment, number>
  warehouses!: Table<Warehouse, number>
  stacks!: Table<Stack, number>
  movements!: Table<Movement, number>
  photos!: Table<Photo, number>
  shipmentPhotos!: Table<ShipmentPhoto, number>
  audit!: Table<AuditEntry, number>
  settings!: Table<Setting, string>
  inventorySessions!: Table<InventorySession, number>
  tasks!: Table<Task, number>
  logCounts!: Table<LogCount, number>
  vehicles!: Table<Vehicle, number>
  drivers!: Table<Driver, number>

  constructor() {
    super('forest-db')
    this.version(1).stores({
      species: '++id, name',
      assortments: '++id, name',
      warehouses: '++id, name',
      stacks: '++id, number, warehouseId, speciesId, assortmentId, createdAt, archived',
      movements: '++id, stackId, type, date, createdAt',
      photos: '++id, stackId, createdAt',
      audit: '++id, at, stackId, action',
      settings: 'key',
    })
    this.version(2).stores({
      species: '++id, name',
      assortments: '++id, name',
      warehouses: '++id, name',
      stacks: '++id, number, warehouseId, speciesId, assortmentId, createdAt, archived',
      movements: '++id, stackId, type, date, createdAt, sessionId',
      photos: '++id, stackId, createdAt',
      audit: '++id, at, stackId, action',
      settings: 'key',
      inventorySessions: '++id, warehouseId, date, createdAt',
    })
    this.version(3).stores({
      species: '++id, name',
      assortments: '++id, name',
      warehouses: '++id, name',
      stacks: '++id, number, warehouseId, speciesId, assortmentId, createdAt, archived',
      movements: '++id, stackId, type, date, createdAt, sessionId',
      photos: '++id, stackId, createdAt',
      shipmentPhotos: '++id, movementId, kind, createdAt',
      audit: '++id, at, stackId, action',
      settings: 'key',
      inventorySessions: '++id, warehouseId, date, createdAt',
    })
    this.version(4).stores({
      species: '++id, name',
      assortments: '++id, name',
      warehouses: '++id, name',
      stacks: '++id, number, warehouseId, speciesId, assortmentId, createdAt, archived',
      movements: '++id, stackId, type, date, createdAt, sessionId',
      photos: '++id, stackId, createdAt',
      shipmentPhotos: '++id, movementId, kind, createdAt',
      audit: '++id, at, stackId, action',
      settings: 'key',
      inventorySessions: '++id, warehouseId, date, createdAt',
      tasks: '++id, status, dueDate, category, createdAt, completedAt, stackId',
    })
    this.version(5).stores({
      species: '++id, name',
      assortments: '++id, name',
      warehouses: '++id, name',
      stacks: '++id, number, warehouseId, speciesId, assortmentId, createdAt, archived',
      movements: '++id, stackId, type, date, createdAt, sessionId',
      photos: '++id, stackId, createdAt',
      shipmentPhotos: '++id, movementId, kind, createdAt',
      audit: '++id, at, stackId, action',
      settings: 'key',
      inventorySessions: '++id, warehouseId, date, createdAt',
      tasks: '++id, status, dueDate, category, createdAt, completedAt, stackId',
      logCounts: '++id, stackId, createdAt',
    })
    this.version(6).stores({
      species: '++id, name',
      assortments: '++id, name',
      warehouses: '++id, name',
      stacks: '++id, number, warehouseId, speciesId, assortmentId, createdAt, archived',
      movements: '++id, stackId, type, date, createdAt, sessionId',
      photos: '++id, stackId, createdAt',
      shipmentPhotos: '++id, movementId, kind, createdAt',
      audit: '++id, at, stackId, action',
      settings: 'key',
      inventorySessions: '++id, warehouseId, date, createdAt',
      tasks: '++id, status, dueDate, category, createdAt, completedAt, stackId',
      logCounts: '++id, stackId, createdAt',
      vehicles: '++id, name',
      drivers: '++id, name',
    })
  }
}

export const db = new ForestDB()

let seedPromise: Promise<void> | null = null

async function seed(): Promise<void> {
  if ((await db.species.count()) === 0) {
    await db.species.bulkAdd(DEFAULT_SPECIES.map((name) => ({ name })))
  }
  if ((await db.assortments.count()) === 0) {
    await db.assortments.bulkAdd(DEFAULT_ASSORTMENTS.map((name) => ({ name })))
  }
  if ((await db.warehouses.count()) === 0) {
    await db.warehouses.bulkAdd(DEFAULT_WAREHOUSES.map((name) => ({ name })))
  }
}

/** Идемпотентная инициализация справочников (безопасна при двойном вызове). */
export function ensureSeeded(): Promise<void> {
  if (!seedPromise) seedPromise = seed()
  return seedPromise
}

export async function getSetting(key: string): Promise<string | undefined> {
  return (await db.settings.get(key))?.value
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value })
}

export async function removeSetting(key: string): Promise<void> {
  await db.settings.delete(key)
}

export async function addAudit(action: string, text: string, stackId?: number): Promise<void> {
  await db.audit.add({
    at: new Date().toISOString(),
    action,
    stackId,
    text,
  })
}

/** Следующий свободный номер штабеля вида 1, 2, 3… */
export async function suggestStackNumber(): Promise<string> {
  const stacks = await db.stacks.toArray()
  let max = 0
  for (const s of stacks) {
    const n = parseInt(s.number, 10)
    if (Number.isFinite(n) && n > max) max = n
  }
  return String(max + 1)
}

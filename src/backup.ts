import { db, setSetting } from './db'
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
import { blobToDataUrl, dataUrlToBlob, downloadBlob, fileStamp } from './utils'

interface BackupPhoto extends Omit<Photo, 'blob'> {
  blob: string
}

interface BackupShipmentPhoto extends Omit<ShipmentPhoto, 'blob'> {
  blob: string
}

interface BackupLogCount extends Omit<LogCount, 'photo'> {
  photo: string
}

export interface BackupFile {
  app: 'forest'
  version: 1
  exportedAt: string
  species: Species[]
  assortments: Assortment[]
  warehouses: Warehouse[]
  stacks: Stack[]
  movements: Movement[]
  photos: BackupPhoto[]
  shipmentPhotos: BackupShipmentPhoto[]
  audit: AuditEntry[]
  settings: Setting[]
  inventorySessions: InventorySession[]
  tasks: Task[]
  logCounts: BackupLogCount[]
  vehicles?: Vehicle[]
  drivers?: Driver[]
}

export async function exportBackup(): Promise<void> {
  const [
    species,
    assortments,
    warehouses,
    stacks,
    movements,
    photos,
    shipmentPhotos,
    audit,
    settings,
    inventorySessions,
    tasks,
    logCounts,
    vehicles,
    drivers,
  ] = await Promise.all([
    db.species.toArray(),
    db.assortments.toArray(),
    db.warehouses.toArray(),
    db.stacks.toArray(),
    db.movements.toArray(),
    db.photos.toArray(),
    db.shipmentPhotos.toArray(),
    db.audit.toArray(),
    db.settings.toArray(),
    db.inventorySessions.toArray(),
    db.tasks.toArray(),
    db.logCounts.toArray(),
    db.vehicles.toArray(),
    db.drivers.toArray(),
  ])

  const backupPhotos: BackupPhoto[] = []
  for (const photo of photos) {
    backupPhotos.push({
      ...photo,
      blob: await blobToDataUrl(photo.blob),
    })
  }

  const backupShipmentPhotos: BackupShipmentPhoto[] = []
  for (const photo of shipmentPhotos) {
    backupShipmentPhotos.push({
      ...photo,
      blob: await blobToDataUrl(photo.blob),
    })
  }

  const backupLogCounts: BackupLogCount[] = []
  for (const item of logCounts) {
    backupLogCounts.push({
      ...item,
      photo: await blobToDataUrl(item.photo),
    })
  }

  const data: BackupFile = {
    app: 'forest',
    version: 1,
    exportedAt: new Date().toISOString(),
    species,
    assortments,
    warehouses,
    stacks,
    movements,
    photos: backupPhotos,
    shipmentPhotos: backupShipmentPhotos,
    audit,
    inventorySessions,
    tasks,
    settings: settings.filter((setting) => !setting.key.startsWith('logDraft:')),
    logCounts: backupLogCounts,
    vehicles,
    drivers,
  }

  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
  downloadBlob(blob, `lesnoy-sklad-${fileStamp()}.json`)
  try {
    await setSetting('lastBackupAt', new Date().toISOString())
    await setSetting('lastBackupBytes', String(blob.size))
  } catch {
    // Файл уже сохранён; отметка о копии не критична.
  }
}

export async function importBackup(file: File): Promise<void> {
  const text = await file.text()
  let data: BackupFile
  try {
    data = JSON.parse(text) as BackupFile
  } catch {
    throw new Error('Файл не похож на резервную копию: не удалось прочитать JSON.')
  }
  if (data.app !== 'forest' || !Array.isArray(data.stacks) || !Array.isArray(data.species)) {
    throw new Error('Это не файл резервной копии «Лесной склад».')
  }

  const photos: Photo[] = (data.photos ?? []).map((photo) => ({
    ...photo,
    blob: dataUrlToBlob(photo.blob),
    stackId: Number(photo.stackId),
    id: photo.id === undefined ? undefined : Number(photo.id),
  }))

  const shipmentPhotos: ShipmentPhoto[] = (data.shipmentPhotos ?? []).map((photo) => ({
    ...photo,
    blob: dataUrlToBlob(photo.blob),
    movementId: Number(photo.movementId),
    id: photo.id === undefined ? undefined : Number(photo.id),
  }))

  const logCounts: LogCount[] = (data.logCounts ?? []).map((item) => ({
    ...item,
    photo: dataUrlToBlob(item.photo),
    stackId: Number(item.stackId),
    id: item.id === undefined ? undefined : Number(item.id),
  }))

  await db.transaction(
    'rw',
    [
      db.stacks,
      db.movements,
      db.photos,
      db.shipmentPhotos,
      db.audit,
      db.species,
      db.assortments,
      db.warehouses,
      db.settings,
      db.inventorySessions,
      db.tasks,
      db.logCounts,
      db.vehicles,
      db.drivers,
    ],
    async () => {
      await Promise.all([
        db.stacks.clear(),
        db.movements.clear(),
        db.photos.clear(),
        db.shipmentPhotos.clear(),
        db.audit.clear(),
        db.species.clear(),
        db.assortments.clear(),
        db.warehouses.clear(),
        db.settings.clear(),
        db.inventorySessions.clear(),
        db.tasks.clear(),
        db.logCounts.clear(),
        db.vehicles.clear(),
        db.drivers.clear(),
      ])
      await db.species.bulkAdd(data.species ?? [])
      await db.assortments.bulkAdd(data.assortments ?? [])
      await db.warehouses.bulkAdd(data.warehouses ?? [])
      await db.stacks.bulkAdd(data.stacks ?? [])
      await db.movements.bulkAdd(data.movements ?? [])
      if (photos.length) await db.photos.bulkAdd(photos)
      if (shipmentPhotos.length) await db.shipmentPhotos.bulkAdd(shipmentPhotos)
      await db.audit.bulkAdd(data.audit ?? [])
      await db.settings.bulkPut(data.settings ?? [])
      await db.inventorySessions.bulkAdd(data.inventorySessions ?? [])
      await db.tasks.bulkAdd(data.tasks ?? [])
      if (logCounts.length) await db.logCounts.bulkAdd(logCounts)
      await db.vehicles.bulkAdd(data.vehicles ?? [])
      await db.drivers.bulkAdd(data.drivers ?? [])
    },
  )
}

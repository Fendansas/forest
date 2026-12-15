import { db } from './db'

export type CleanupCategory = 'photos' | 'logCounts' | 'shipmentPhotos'

export interface StorageCategory {
  count: number
  bytes: number
}

export interface StorageInfo {
  /** Размер фото, подсчётов и фото отгрузок. */
  dataBytes: number
  /** Оценка браузера: всё приложение и кэш. */
  usage?: number
  quota?: number
  photos: StorageCategory
  logCounts: StorageCategory
  shipmentPhotos: StorageCategory
}

function blobSize(blob: Blob | undefined | null): number {
  return blob?.size ?? 0
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const [photos, logCounts, shipmentPhotos] = await Promise.all([
    db.photos.toArray(),
    db.logCounts.toArray(),
    db.shipmentPhotos.toArray(),
  ])

  const photosInfo: StorageCategory = {
    count: photos.length,
    bytes: photos.reduce((sum, photo) => sum + blobSize(photo.blob), 0),
  }
  const countsInfo: StorageCategory = {
    count: logCounts.length,
    bytes: logCounts.reduce((sum, count) => sum + blobSize(count.photo), 0),
  }
  const shipmentInfo: StorageCategory = {
    count: shipmentPhotos.length,
    bytes: shipmentPhotos.reduce((sum, photo) => sum + blobSize(photo.blob), 0),
  }
  const dataBytes = photosInfo.bytes + countsInfo.bytes + shipmentInfo.bytes

  let usage: number | undefined
  let quota: number | undefined
  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate()
      usage = estimate.usage
      quota = estimate.quota
    }
  } catch {
    // Оценка памяти недоступна — покажем только размер данных.
  }

  return {
    dataBytes,
    usage,
    quota,
    photos: photosInfo,
    logCounts: countsInfo,
    shipmentPhotos: shipmentInfo,
  }
}

/** Дата, раньше которой записи считаются старыми. */
export function monthsAgoISO(months: number): string {
  const date = new Date()
  date.setMonth(date.getMonth() - months)
  return date.toISOString()
}

export async function getOldStats(months: number): Promise<Record<CleanupCategory, StorageCategory>> {
  const cutoff = monthsAgoISO(months)
  const [photos, logCounts, shipmentPhotos] = await Promise.all([
    db.photos.where('createdAt').below(cutoff).toArray(),
    db.logCounts.where('createdAt').below(cutoff).toArray(),
    db.shipmentPhotos.where('createdAt').below(cutoff).toArray(),
  ])
  return {
    photos: {
      count: photos.length,
      bytes: photos.reduce((sum, photo) => sum + blobSize(photo.blob), 0),
    },
    logCounts: {
      count: logCounts.length,
      bytes: logCounts.reduce((sum, count) => sum + blobSize(count.photo), 0),
    },
    shipmentPhotos: {
      count: shipmentPhotos.length,
      bytes: shipmentPhotos.reduce((sum, photo) => sum + blobSize(photo.blob), 0),
    },
  }
}

export async function deleteOld(
  category: CleanupCategory,
  months: number,
): Promise<StorageCategory> {
  const cutoff = monthsAgoISO(months)

  if (category === 'photos') {
    const items = await db.photos.where('createdAt').below(cutoff).toArray()
    const bytes = items.reduce((sum, photo) => sum + blobSize(photo.blob), 0)
    const ids = items.flatMap((photo) => (photo.id === undefined ? [] : [photo.id]))
    if (ids.length) await db.photos.bulkDelete(ids)
    return { count: items.length, bytes }
  }

  if (category === 'logCounts') {
    const items = await db.logCounts.where('createdAt').below(cutoff).toArray()
    const bytes = items.reduce((sum, count) => sum + blobSize(count.photo), 0)
    const ids = items.flatMap((count) => (count.id === undefined ? [] : [count.id]))
    if (ids.length) await db.logCounts.bulkDelete(ids)
    return { count: items.length, bytes }
  }

  const items = await db.shipmentPhotos.where('createdAt').below(cutoff).toArray()
  const bytes = items.reduce((sum, photo) => sum + blobSize(photo.blob), 0)
  const ids = items.flatMap((photo) => (photo.id === undefined ? [] : [photo.id]))
  if (ids.length) await db.shipmentPhotos.bulkDelete(ids)
  return { count: items.length, bytes }
}


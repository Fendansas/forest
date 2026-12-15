import { db } from './db'

export interface StorageInfo {
  /** Размер фото, подсчётов и фото отгрузок. */
  dataBytes: number
  /** Оценка браузера: всё приложение и кэш. */
  usage?: number
  quota?: number
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const [photos, logCounts, shipmentPhotos] = await Promise.all([
    db.photos.toArray(),
    db.logCounts.toArray(),
    db.shipmentPhotos.toArray(),
  ])
  const dataBytes =
    photos.reduce((sum, photo) => sum + (photo.blob?.size ?? 0), 0) +
    logCounts.reduce((sum, count) => sum + (count.photo?.size ?? 0), 0) +
    shipmentPhotos.reduce((sum, photo) => sum + (photo.blob?.size ?? 0), 0)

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

  return { dataBytes, usage, quota }
}

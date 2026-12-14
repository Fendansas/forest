import { db } from './db'
import { blobToDataUrl, downloadBlob, fileStamp } from './utils'

/**
 * Выгружает только подсчёты по фото: изображения + точки.
 * Формат удобен для подготовки обучающего датасета.
 */
export async function exportDataset(): Promise<number> {
  const counts = await db.logCounts.toArray()
  const stacks = await db.stacks.toArray()
  const stackById = new Map(stacks.map((stack) => [stack.id!, stack]))

  const items = []
  for (const count of counts) {
    const stack = stackById.get(count.stackId)
    items.push({
      id: count.id,
      stackId: count.stackId,
      stackNumber: stack?.number,
      stackLesoseka: stack?.lesoseka,
      markers: count.markers,
      count: count.count,
      createdAt: count.createdAt,
      note: count.note,
      photo: await blobToDataUrl(count.photo),
    })
  }

  const data = {
    app: 'forest-dataset',
    version: 1,
    exportedAt: new Date().toISOString(),
    items,
  }
  downloadBlob(
    new Blob([JSON.stringify(data)], { type: 'application/json' }),
    `lesnoy-sklad-dataset-${fileStamp()}.json`,
  )
  return items.length
}

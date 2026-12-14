import { getSetting, removeSetting, setSetting } from './db'
import type { LogCountMarker } from './types'
import { blobToDataUrl, dataUrlToBlob } from './utils'

export interface LogDraft {
  photo: Blob
  markers: LogCountMarker[]
  note: string
  updatedAt?: string
}

const photoKey = (stackId: number) => `logDraft:${stackId}:photo`
const metaKey = (stackId: number) => `logDraft:${stackId}:meta`

export function isLogDraftKey(key: string): boolean {
  return key.startsWith('logDraft:')
}

/** Загружает несохранённый подсчёт для штабеля, если он есть. */
export async function loadLogDraft(stackId: number): Promise<LogDraft | null> {
  const [photoData, metaRaw] = await Promise.all([
    getSetting(photoKey(stackId)),
    getSetting(metaKey(stackId)),
  ])
  if (!photoData) return null

  let markers: LogCountMarker[] = []
  let note = ''
  let updatedAt: string | undefined
  if (metaRaw) {
    try {
      const parsed = JSON.parse(metaRaw) as {
        markers?: LogCountMarker[]
        note?: string
        updatedAt?: string
      }
      if (Array.isArray(parsed.markers)) {
        markers = parsed.markers.filter(
          (marker) =>
            Number.isFinite(marker?.x) &&
            Number.isFinite(marker?.y) &&
            marker.x >= 0 &&
            marker.x <= 1 &&
            marker.y >= 0 &&
            marker.y <= 1,
        )
      }
      if (typeof parsed.note === 'string') note = parsed.note
      if (typeof parsed.updatedAt === 'string') updatedAt = parsed.updatedAt
    } catch {
      // Повреждённый черновик: показываем хотя бы фото.
    }
  }

  return { photo: dataUrlToBlob(photoData), markers, note, updatedAt }
}

/** Сохраняет фото черновика (пишется один раз при выборе снимка). */
export async function saveLogDraftPhoto(stackId: number, photo: Blob): Promise<void> {
  await setSetting(photoKey(stackId), await blobToDataUrl(photo))
}

/** Сохраняет точки и примечание. Вызывается часто, поэтому данные небольшие. */
export async function saveLogDraftMeta(
  stackId: number,
  markers: LogCountMarker[],
  note: string,
): Promise<void> {
  await setSetting(
    metaKey(stackId),
    JSON.stringify({ markers, note, updatedAt: new Date().toISOString() }),
  )
}

export async function clearLogDraft(stackId: number): Promise<void> {
  await Promise.all([removeSetting(photoKey(stackId)), removeSetting(metaKey(stackId))])
}

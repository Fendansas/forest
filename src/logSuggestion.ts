import type { LogCountMarker } from './types'

/** Какая модель сейчас встроена в приложение. Обновлять вместе с ONNX. */
export const MODEL_INFO = {
  photos: 126,
  trainedAt: '2026-12-15',
} as const

const MAX_SIDE = 1024
const MIN_SIDE = 448
const CONF = 0.55
const MIN_AREA = 8
const TIMEOUT_MS = 180_000

type WorkerMessage =
  | { type: 'status'; id: number; status: 'loading' | 'ready' }
  | { type: 'progress'; id: number; done: number; total: number }
  | { type: 'result'; id: number; points: Array<{ x: number; y: number }>; elapsed: number }
  | { type: 'error'; id: number; message: string }

type Pending = {
  id: number
  resolve: (value: { points: LogCountMarker[]; elapsed: number }) => void
  reject: (error: Error) => void
  onProgress?: (done: number, total: number) => void
  onStatus?: (status: 'loading' | 'ready') => void
  timer: number
}

let worker: Worker | null = null
let pending: Pending | null = null
let nextId = 0

function fail(message: string) {
  if (!pending) return
  window.clearTimeout(pending.timer)
  const { reject } = pending
  pending = null
  reject(new Error(message))
}

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./workers/logCount.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data
    if (!pending || message.id !== pending.id) return
    if (message.type === 'status') {
      pending.onStatus?.(message.status)
      return
    }
    if (message.type === 'progress') {
      pending.onProgress?.(message.done, message.total)
      return
    }
    window.clearTimeout(pending.timer)
    const { resolve, reject } = pending
    pending = null
    if (message.type === 'result') {
      resolve({
        points: message.points.map((point) => ({
          x: Math.min(1, Math.max(0, point.x)),
          y: Math.min(1, Math.max(0, point.y)),
        })),
        elapsed: message.elapsed,
      })
    } else {
      reject(new Error(message.message))
    }
  }
  worker.onerror = (event) => {
    fail(event.message || 'Ошибка модуля распознавания.')
    worker?.terminate()
    worker = null
  }
  return worker
}

export function cancelLogSuggestion(): void {
  if (!pending) return
  window.clearTimeout(pending.timer)
  const { reject } = pending
  pending = null
  reject(new Error('cancelled'))
}

/**
 * Готовит фото и запускает локальную модель.
 * Фото не покидает устройство: всё считается в Web Worker.
 */
export async function suggestLogCount(
  photo: Blob,
  options: {
    onProgress?: (done: number, total: number) => void
    onStatus?: (status: 'loading' | 'ready') => void
  } = {},
): Promise<{ points: LogCountMarker[]; elapsed: number }> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' })
  const width = bitmap.width
  const height = bitmap.height
  if (!width || !height) {
    bitmap.close?.()
    throw new Error('Не удалось прочитать фото.')
  }

  const maxSide = Math.max(width, height)
  const minSide = Math.min(width, height)
  const scale = Math.min(MAX_SIDE / maxSide, Math.max(1, MIN_SIDE / minSide))
  const workingWidth = Math.max(1, Math.round(width * scale))
  const workingHeight = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = workingWidth
  canvas.height = workingHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) {
    bitmap.close?.()
    throw new Error('Не удалось подготовить фото.')
  }
  context.drawImage(bitmap, 0, 0, workingWidth, workingHeight)
  bitmap.close?.()
  const imageData = context.getImageData(0, 0, workingWidth, workingHeight)

  const id = ++nextId
  const target = getWorker()
  const promise = new Promise<{ points: LogCountMarker[]; elapsed: number }>((resolve, reject) => {
    pending = {
      id,
      resolve,
      reject,
      onProgress: options.onProgress,
      onStatus: options.onStatus,
      timer: window.setTimeout(() => fail('Модель не ответила за 3 минуты.'), TIMEOUT_MS),
    }
  })

  try {
    target.postMessage(
      {
        id,
        type: 'suggest',
        pixels: imageData.data.buffer,
        width: workingWidth,
        height: workingHeight,
        modelUrl: new URL('models/log-count-heatmap.onnx', document.baseURI).href,
        conf: CONF,
        minArea: MIN_AREA,
      },
      [imageData.data.buffer],
    )
  } catch (error) {
    fail(error instanceof Error ? error.message : 'Не удалось передать фото в модель.')
  }

  return promise
}

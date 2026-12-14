import * as ort from 'onnxruntime-web/wasm'

const STRIDE = 4
const TILE = 448

type Request = {
  id: number
  type: 'suggest'
  pixels: ArrayBuffer
  width: number
  height: number
  modelUrl: string
  conf: number
  minArea: number
}

type Scope = {
  onmessage: ((event: MessageEvent<Request>) => void) | null
  postMessage: (message: unknown) => void
}

const scope = self as unknown as Scope
const post = (message: unknown) => scope.postMessage(message)

let sessionPromise: Promise<ort.InferenceSession> | null = null
let sessionModelUrl = ''

function getSession(modelUrl: string, id: number): Promise<ort.InferenceSession> {
  if (sessionPromise && sessionModelUrl === modelUrl) return sessionPromise
  sessionModelUrl = modelUrl
  ort.env.wasm.numThreads = 1
  ort.env.wasm.simd = true
  ort.env.logLevel = 'error'
  post({ type: 'status', id, status: 'loading' })
  sessionPromise = ort.InferenceSession.create(modelUrl, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  })
    .then((session) => {
      post({ type: 'status', id, status: 'ready' })
      return session
    })
    .catch((error) => {
      sessionPromise = null
      throw error
    })
  return sessionPromise
}

/** Позиции плиток, выровненные по шагу тепловой карты (4 px). */
function tilePositions(size: number, tile: number, stride: number): number[] {
  if (size <= tile) return [0]
  const result: number[] = []
  for (let position = 0; position <= size - tile; position += stride) result.push(position)
  const last = Math.floor((size - tile) / STRIDE) * STRIDE
  if (result[result.length - 1] !== last) result.push(last)
  return result
}

function findComponents(
  heat: Float32Array,
  heatWidth: number,
  heatHeight: number,
  conf: number,
  minArea: number,
  width: number,
  height: number,
): Array<{ x: number; y: number }> {
  const visited = new Uint8Array(heatWidth * heatHeight)
  const stack = new Int32Array(heatWidth * heatHeight)
  const points: Array<{ x: number; y: number }> = []

  for (let start = 0; start < heat.length; start += 1) {
    if (visited[start] || heat[start] <= conf) continue
    let top = 0
    stack[top++] = start
    visited[start] = 1
    let area = 0
    let sumX = 0
    let sumY = 0

    while (top > 0) {
      const index = stack[--top]
      const y = Math.floor(index / heatWidth)
      const x = index - y * heatWidth
      area += 1
      sumX += x
      sumY += y

      if (x > 0) {
        const next = index - 1
        if (!visited[next] && heat[next] > conf) {
          visited[next] = 1
          stack[top++] = next
        }
      }
      if (x + 1 < heatWidth) {
        const next = index + 1
        if (!visited[next] && heat[next] > conf) {
          visited[next] = 1
          stack[top++] = next
        }
      }
      if (y > 0) {
        const next = index - heatWidth
        if (!visited[next] && heat[next] > conf) {
          visited[next] = 1
          stack[top++] = next
        }
      }
      if (y + 1 < heatHeight) {
        const next = index + heatWidth
        if (!visited[next] && heat[next] > conf) {
          visited[next] = 1
          stack[top++] = next
        }
      }
    }

    if (area < minArea) continue
    const centerX = (sumX / area) * STRIDE + STRIDE / 2
    const centerY = (sumY / area) * STRIDE + STRIDE / 2
    points.push({
      x: Math.min(1, Math.max(0, centerX / width)),
      y: Math.min(1, Math.max(0, centerY / height)),
    })
  }
  return points
}

async function suggest(request: Request) {
  const started = performance.now()
  const session = await getSession(request.modelUrl, request.id)
  const { width, height } = request
  const pixels = new Uint8ClampedArray(request.pixels)

  // Планарный RGB в диапазоне 0..1 — как при обучении.
  const rgb = new Float32Array(width * height * 3)
  for (let index = 0; index < width * height; index += 1) {
    rgb[index * 3] = pixels[index * 4] / 255
    rgb[index * 3 + 1] = pixels[index * 4 + 1] / 255
    rgb[index * 3 + 2] = pixels[index * 4 + 2] / 255
  }

  const heatWidth = Math.ceil(width / STRIDE)
  const heatHeight = Math.ceil(height / STRIDE)
  const heat = new Float32Array(heatWidth * heatHeight)

  const xs = tilePositions(width, TILE, 336)
  const ys = tilePositions(height, TILE, 336)
  const total = xs.length * ys.length
  let done = 0

  for (const tileY of ys) {
    for (const tileX of xs) {
      const input = new Float32Array(3 * TILE * TILE)
      const plane = TILE * TILE
      for (let y = 0; y < TILE; y += 1) {
        const sourceY = Math.min(height - 1, tileY + y)
        const sourceRow = sourceY * width * 3
        const targetRow = y * TILE
        for (let x = 0; x < TILE; x += 1) {
          const sourceX = Math.min(width - 1, tileX + x)
          const source = sourceRow + sourceX * 3
          const target = targetRow + x
          input[target] = rgb[source]
          input[plane + target] = rgb[source + 1]
          input[2 * plane + target] = rgb[source + 2]
        }
      }

      const inputTensor = new ort.Tensor('float32', input, [1, 3, TILE, TILE])
      const output = await session.run({ [session.inputNames[0]]: inputTensor })
      const tensor = output[session.outputNames[0]] as ort.Tensor
      const probability = tensor.data as Float32Array
      const outputHeight = tensor.dims[2]
      const outputWidth = tensor.dims[3]
      const heatX = Math.floor(tileX / STRIDE)
      const heatY = Math.floor(tileY / STRIDE)

      for (let y = 0; y < outputHeight; y += 1) {
        const targetY = heatY + y
        if (targetY >= heatHeight) break
        const sourceRow = y * outputWidth
        const targetRow = targetY * heatWidth
        for (let x = 0; x < outputWidth; x += 1) {
          const targetX = heatX + x
          if (targetX >= heatWidth) break
          const value = probability[sourceRow + x]
          const target = targetRow + targetX
          if (value > heat[target]) heat[target] = value
        }
      }

      done += 1
      post({ type: 'progress', id: request.id, done, total })
    }
  }

  const points = findComponents(heat, heatWidth, heatHeight, request.conf, request.minArea, width, height)
  post({ type: 'result', id: request.id, points, elapsed: Math.round(performance.now() - started) })
}

scope.onmessage = (event) => {
  const request = event.data
  if (!request || request.type !== 'suggest') return
  suggest(request).catch((error: unknown) => {
    post({
      type: 'error',
      id: request.id,
      message: error instanceof Error ? error.message : String(error),
    })
  })
}

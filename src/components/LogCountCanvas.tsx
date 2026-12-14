import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { LogCountMarker } from '../types'

const MOVE_LIMIT_PX = 12
const HIT_RADIUS_PX = 16

function vibrate(ms: number) {
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms)
}

export function LogCountCanvas({
  photo,
  markers,
  zoom = 1,
  editable = false,
  onAdd,
  onRemove,
}: {
  photo: Blob
  markers: LogCountMarker[]
  zoom?: number
  editable?: boolean
  onAdd?: (marker: LogCountMarker) => void
  onRemove?: (index: number) => void
}) {
  const [url, setUrl] = useState('')
  const imgRef = useRef<HTMLImageElement>(null)
  const pressRef = useRef<{ startX: number; startY: number; moved: boolean } | null>(null)

  useEffect(() => {
    const next = URL.createObjectURL(photo)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [photo])

  function pointFromEvent(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = imgRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return null
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return null
    return { x, y, width: rect.width, height: rect.height }
  }

  function nearestMarker(point: { x: number; y: number; width: number; height: number }) {
    let best = -1
    let bestDistance = Infinity
    markers.forEach((marker, index) => {
      const distance = Math.hypot((marker.x - point.x) * point.width, (marker.y - point.y) * point.height)
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    })
    return { index: best, distance: bestDistance }
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!editable) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    pressRef.current = { startX: event.clientX, startY: event.clientY, moved: false }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const press = pressRef.current
    if (!press || press.moved) return
    if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) > MOVE_LIMIT_PX) {
      press.moved = true
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const press = pressRef.current
    pressRef.current = null
    if (!press || press.moved) return

    const point = pointFromEvent(event)
    if (!point) return

    const hit = nearestMarker(point)
    if (hit.index >= 0 && hit.distance <= HIT_RADIUS_PX) {
      onRemove?.(hit.index)
      vibrate(20)
      return
    }

    onAdd?.({ x: point.x, y: point.y })
    vibrate(8)
  }

  return (
    <div className="count-canvas-wrap">
      <div
        className="count-canvas"
        style={{ width: `${zoom * 100}%` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          pressRef.current = null
        }}
        onPointerLeave={() => {
          pressRef.current = null
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        {url ? <img ref={imgRef} src={url} alt="Фото штабеля для подсчёта" draggable={false} /> : null}
        {markers.map((marker, index) => (
          <span
            key={`${marker.x.toFixed(4)}:${marker.y.toFixed(4)}:${index}`}
            className={`count-marker${markers.length > 80 ? ' dense' : ''}${
              index === markers.length - 1 ? ' last' : ''
            }`}
            style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }}
          />
        ))}
      </div>
    </div>
  )
}

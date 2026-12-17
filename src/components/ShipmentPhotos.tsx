import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { compressImage } from '../utils'
import type { ShipmentPhoto, ShipmentPhotoKind } from '../types'
import { IconCamera } from './Icons'
import { PhotoImage } from './PhotoImage'
import { Button } from './ui'

const LABELS: Record<ShipmentPhotoKind, string> = {
  vehicle: 'Машина',
  trailer: 'Прицеп',
}

export function ShipmentPhotos({ movementId }: { movementId: number }) {
  const photos = useLiveQuery(
    () => db.shipmentPhotos.where('movementId').equals(movementId).toArray(),
    [movementId],
  ) ?? []
  const [viewer, setViewer] = useState<ShipmentPhoto | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pendingKind = useRef<ShipmentPhotoKind | null>(null)

  const vehicle = photos.find((photo) => photo.kind === 'vehicle')
  const trailer = photos.find((photo) => photo.kind === 'trailer')

  function startAdd(kind: ShipmentPhotoKind) {
    pendingKind.current = kind
    fileRef.current?.click()
  }

  async function handleFile(file: File) {
    const kind = pendingKind.current
    if (!kind) return
    try {
      const blob = await compressImage(file)
      await db.shipmentPhotos.add({
        movementId,
        kind,
        blob,
        createdAt: new Date().toISOString(),
      })
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Не удалось добавить фото')
    } finally {
      pendingKind.current = null
    }
  }

  return (
    <>
      <div className="shipment-photos">
        <span className="shipment-photos-label">Фото:</span>
        {(['vehicle', 'trailer'] as const).map((kind) => {
          const photo = kind === 'vehicle' ? vehicle : trailer
          return (
            <div key={kind} className="shipment-photo-slot">
              {photo ? (
                <button
                  type="button"
                  className="shipment-photo-thumb"
                  onClick={() => setViewer(photo)}
                  aria-label={`Открыть фото: ${LABELS[kind]}`}
                >
                  <PhotoImage
                    blob={photo.blob}
                    cacheKey={`shipmentPhoto:${photo.id}`}
                    alt={LABELS[kind]}
                  />
                  <span>{LABELS[kind]}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="shipment-photo-add"
                  onClick={() => startAdd(kind)}
                  aria-label={`Добавить фото: ${LABELS[kind]}`}
                >
                  <IconCamera size={16} />
                  <span>{LABELS[kind]}</span>
                </button>
              )}
            </div>
          )
        })}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void handleFile(file)
          e.target.value = ''
        }}
      />

      {viewer ? (
        <div className="modal-backdrop" onClick={() => setViewer(null)}>
          <div className="photo-viewer" onClick={(e) => e.stopPropagation()}>
            <PhotoImage
              blob={viewer.blob}
              cacheKey={`shipmentPhoto:${viewer.id}`}
              alt={LABELS[viewer.kind]}
            />
            <div className="photo-viewer-bar">
              <span>{LABELS[viewer.kind]}</span>
              <Button variant="secondary" small onClick={() => setViewer(null)}>
                Закрыть
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { PhotoImage } from '../components/PhotoImage'
import { Button, Card, LinkButton, PageHead } from '../components/ui'
import { db } from '../db'
import type { Photo } from '../types'
import { formatDate, formatDateTime } from '../utils'

export default function StackPhotosPage() {
  const { id } = useParams()
  const stackId = Number(id)
  const stack = useLiveQuery(() => db.stacks.get(stackId), [stackId])
  const photos = useLiveQuery(() => db.photos.where('stackId').equals(stackId).toArray(), [stackId]) ?? []
  const [viewer, setViewer] = useState<Photo | null>(null)
  const [compareOpen, setCompareOpen] = useState(false)
  const [beforeId, setBeforeId] = useState<number | null>(null)
  const [afterId, setAfterId] = useState<number | null>(null)

  const sorted = useMemo(
    () => [...photos].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [photos],
  )
  const groups = useMemo(() => {
    const map = new Map<string, Photo[]>()
    for (const photo of sorted) {
      const key = photo.createdAt.slice(0, 10)
      const list = map.get(key) ?? []
      list.push(photo)
      map.set(key, list)
    }
    return [...map.entries()]
  }, [sorted])

  const beforePhoto = sorted.find((photo) => photo.id === beforeId) ?? sorted[0] ?? null
  const afterPhoto = sorted.find((photo) => photo.id === afterId) ?? sorted[sorted.length - 1] ?? null

  if (stack === undefined) return <div className="page muted">Загрузка…</div>
  if (!stack) {
    return (
      <div className="page">
        <PageHead
          title="Штабель не найден"
          back={
            <LinkButton to="/stacks" variant="ghost" small>
              <IconBack size={22} />
            </LinkButton>
          }
        />
      </div>
    )
  }

  function openCompare() {
    setBeforeId(sorted[0]?.id ?? null)
    setAfterId(sorted[sorted.length - 1]?.id ?? null)
    setCompareOpen(true)
  }

  return (
    <div className="page">
      <PageHead
        title="Лента фото"
        subtitle={`Штабель № ${stack.number}`}
        back={
          <LinkButton to={`/stacks/${stackId}`} variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
        right={
          sorted.length >= 2 ? (
            <Button variant="secondary" small onClick={openCompare}>
              Сравнить
            </Button>
          ) : undefined
        }
      />

      {sorted.length === 0 ? (
        <Card>
          <div className="muted">
            Фотографий пока нет. Добавьте фото в карточке штабеля — они появятся здесь по датам.
          </div>
        </Card>
      ) : (
        <>
          <Card>
            <div className="timeline-summary">
              <div>
                <span className="muted">Всего фото:</span> <strong>{sorted.length}</strong>
              </div>
              <div className="muted">
                Первое: {formatDate(sorted[0].createdAt.slice(0, 10))} · Последнее:{' '}
                {formatDate(sorted[sorted.length - 1].createdAt.slice(0, 10))}
              </div>
              <div className="muted small-note">
                Новые снимки добавляются в карточке штабеля. Нажмите на фото, чтобы открыть его крупно.
              </div>
            </div>
          </Card>

          {compareOpen && beforePhoto && afterPhoto ? (
            <Card className="timeline-compare-card">
              <div className="section-head">
                <h2>Сравнение «до / после»</h2>
                <Button variant="ghost" small onClick={() => setCompareOpen(false)}>
                  Скрыть
                </Button>
              </div>
              <div className="form-stack">
                <label className="field">
                  <span className="field-label">Было</span>
                  <select
                    className="input"
                    value={beforePhoto.id ?? ''}
                    onChange={(e) => setBeforeId(Number(e.target.value))}
                  >
                    {sorted.map((photo) => (
                      <option key={photo.id} value={photo.id}>
                        {formatDateTime(photo.createdAt)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Стало</span>
                  <select
                    className="input"
                    value={afterPhoto.id ?? ''}
                    onChange={(e) => setAfterId(Number(e.target.value))}
                  >
                    {sorted.map((photo) => (
                      <option key={photo.id} value={photo.id}>
                        {formatDateTime(photo.createdAt)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="compare-grid">
                <div className="compare-photo">
                  <div className="compare-label">Было</div>
                  <PhotoImage
                    blob={beforePhoto.blob}
                    cacheKey={`photo:${beforePhoto.id}`}
                    alt={beforePhoto.caption ?? 'Фото до'}
                  />
                  <div className="compare-date">{formatDateTime(beforePhoto.createdAt)}</div>
                </div>
                <div className="compare-photo">
                  <div className="compare-label">Стало</div>
                  <PhotoImage
                    blob={afterPhoto.blob}
                    cacheKey={`photo:${afterPhoto.id}`}
                    alt={afterPhoto.caption ?? 'Фото после'}
                  />
                  <div className="compare-date">{formatDateTime(afterPhoto.createdAt)}</div>
                </div>
              </div>
            </Card>
          ) : null}

          <div className="timeline">
            {groups.map(([date, items]) => (
              <section key={date} className="timeline-day">
                <div className="timeline-date">
                  <span>{formatDate(date)}</span>
                  <span className="muted">{items.length} фото</span>
                </div>
                <div className="timeline-items">
                  {items.map((photo) => (
                    <div key={photo.id} className="timeline-item">
                      <div className="timeline-dot" />
                      <button
                        type="button"
                        className="timeline-photo-btn"
                        onClick={() => setViewer(photo)}
                        aria-label="Открыть фото"
                      >
                        <PhotoImage
                          blob={photo.blob}
                          cacheKey={`photo:${photo.id}`}
                          alt={photo.caption ?? 'Фото штабеля'}
                        />
                      </button>
                      <div className="timeline-meta">
                        <span className="timeline-time">
                          {new Date(photo.createdAt).toLocaleTimeString('ru-RU', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {photo.caption ? <span className="muted">{photo.caption}</span> : null}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      <div className="bottom-space" />

      {viewer ? (
        <div className="modal-backdrop" onClick={() => setViewer(null)}>
          <div className="photo-viewer" onClick={(e) => e.stopPropagation()}>
            <PhotoImage
              blob={viewer.blob}
              cacheKey={`photo:${viewer.id}`}
              alt={viewer.caption ?? 'Фото штабеля'}
            />
            <div className="photo-viewer-bar">
              <span>
                {formatDateTime(viewer.createdAt)}
                {viewer.caption ? ` · ${viewer.caption}` : ''}
              </span>
              <Button variant="secondary" small onClick={() => setViewer(null)}>
                Закрыть
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

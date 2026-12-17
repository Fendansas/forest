import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  IconBack,
  IconCamera,
  IconEdit,
  IconPlus,
  IconPrint,
  IconScale,
  IconTrash,
  IconTruck,
} from '../components/Icons'
import { PhotoImage } from '../components/PhotoImage'
import { ShipmentPhotos } from '../components/ShipmentPhotos'
import { Badge, Button, Card, LinkButton, PageHead } from '../components/ui'
import { addAudit, db } from '../db'
import { describeLines, movementLabel, sizeBalances, stockOf } from '../stock'
import type { Movement, Photo } from '../types'
import { compressImage, fmt, fmtVol, formatDate, formatDateTime, round3 } from '../utils'

function MovementRow({ movement, onDelete }: { movement: Movement; onDelete: () => void }) {
  const tone = movement.type === 'in' ? 'green' : movement.type === 'out' ? 'blue' : 'amber'
  const sign = movement.type === 'adjust' && movement.volume < 0 ? '−' : movement.type === 'adjust' ? '+' : ''
  return (
    <div className="history-row">
      <div className="history-top">
        <Badge tone={tone}>{movementLabel(movement.type)}</Badge>
        <span className="history-date">{formatDate(movement.date)}</span>
        <span className={`history-volume${movement.type === 'adjust' && movement.volume < 0 ? ' negative' : ''}`}>
          {sign}
          {fmtVol(Math.abs(movement.type === 'in' ? (movement.lines ?? []).reduce((s, l) => s + l.volume, 0) : movement.volume))} м³
        </span>
        {movement.type === 'in' && movement.id ? (
          <Link to={`/act/movement/${movement.id}`} className="icon-btn" aria-label="Печать акта прихода">
            <IconPrint size={16} />
          </Link>
        ) : null}
        <button type="button" className="icon-btn danger history-del" onClick={onDelete} aria-label="Удалить операцию">
          <IconTrash size={16} />
        </button>
      </div>
      {movement.type === 'in' && movement.lines?.length ? (
        <div className="history-detail">
          {describeLines(movement.lines)}
          {movement.note ? <div className="muted">{movement.note}</div> : null}
        </div>
      ) : null}
      {movement.type === 'out' ? (
        <div className="history-detail">
          {movement.counterparty ? <div>{movement.counterparty}</div> : null}
          {movement.vehicle ? <div className="muted">Машина: {movement.vehicle}</div> : null}
          {movement.driver ? <div className="muted">Водитель: {movement.driver}</div> : null}
          {movement.document ? <div className="muted">Документ: {movement.document}</div> : null}
          {movement.lines?.length ? <div className="muted">{describeLines(movement.lines)}</div> : null}
          {movement.qty ? <div className="muted">Количество: {fmt(movement.qty, 0)} шт.</div> : null}
          {movement.note ? <div className="muted">{movement.note}</div> : null}
        </div>
      ) : null}
      {movement.type === 'out' && movement.id ? <ShipmentPhotos movementId={movement.id} /> : null}
      {movement.type === 'adjust' ? (
        <div className="history-detail">
          <div>
            Учёт: {fmtVol(movement.baseVolume ?? 0)} м³ → факт: {fmtVol(movement.actualVolume ?? 0)} м³
          </div>
          <div className={movement.volume < 0 ? 'text-red' : 'text-green'}>
            {movement.volume < 0 ? 'Недостача' : movement.volume > 0 ? 'Излишек' : 'Совпадение'}:{' '}
            {fmtVol(Math.abs(movement.volume))} м³
          </div>
          {movement.note ? <div className="muted">{movement.note}</div> : null}
        </div>
      ) : null}
    </div>
  )
}

export default function StackDetail() {
  const { id } = useParams()
  const stackId = Number(id)
  const fileRef = useRef<HTMLInputElement>(null)
  const stack = useLiveQuery(() => db.stacks.get(stackId), [stackId])
  const movements = useLiveQuery(() => db.movements.where('stackId').equals(stackId).toArray(), [stackId]) ?? []
  const photos = useLiveQuery(() => db.photos.where('stackId').equals(stackId).toArray(), [stackId]) ?? []
  const counts = useLiveQuery(() => db.logCounts.where('stackId').equals(stackId).toArray(), [stackId]) ?? []
  const audit = useLiveQuery(() => db.audit.where('stackId').equals(stackId).toArray(), [stackId]) ?? []
  const species = useLiveQuery(() => db.species.toArray(), []) ?? []
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? []
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? []
  const [viewer, setViewer] = useState<Photo | null>(null)
  const [moving, setMoving] = useState(false)
  const [newWarehouse, setNewWarehouse] = useState<number | ''>('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [showAllCounts, setShowAllCounts] = useState(false)

  if (stack === undefined) return <div className="page muted">Загрузка…</div>
  if (!stack) {
    return (
      <div className="page">
        <PageHead title="Штабель не найден" back={<LinkButton to="/stacks" variant="ghost" small><IconBack size={22} /></LinkButton>} />
      </div>
    )
  }

  const stock = stockOf(movements)
  const balances = sizeBalances(movements)
  const sizeVolume = round3(balances.reduce((sum, row) => sum + row.volume, 0))
  const unallocated = round3(stock.volume - sizeVolume)
  const speciesName = species.find((s) => s.id === stack.speciesId)?.name ?? '—'
  const assortmentName = assortments.find((a) => a.id === stack.assortmentId)?.name ?? '—'
  const warehouseName = warehouses.find((w) => w.id === stack.warehouseId)?.name ?? '—'
  const sortedMovements = [...movements].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  const sortedAudit = [...audit].sort((a, b) => b.at.localeCompare(a.at))
  const sortedPhotos = [...photos].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const sortedCounts = [...counts].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  async function addPhoto(file: File) {
    setPhotoBusy(true)
    try {
      const blob = await compressImage(file)
      await db.photos.add({ stackId, blob, createdAt: new Date().toISOString() })
      await addAudit('photo.add', 'Добавлено фото штабеля', stackId)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Не удалось добавить фото')
    } finally {
      setPhotoBusy(false)
    }
  }

  async function deletePhoto(photo: Photo) {
    if (!photo.id) return
    if (!window.confirm('Удалить это фото?')) return
    await db.photos.delete(photo.id)
    await addAudit('photo.delete', 'Удалено фото штабеля', stackId)
    if (viewer?.id === photo.id) setViewer(null)
  }

  async function deleteMovement(movement: Movement) {
    const movementId = movement.id
    if (!movementId) return
    const label = movement.type === 'in' ? 'приход' : movement.type === 'out' ? 'отгрузку' : 'инвентаризацию'
    if (!window.confirm(`Удалить ${label} от ${formatDate(movement.date)}? Остаток будет пересчитан.`)) return
    await db.transaction('rw', db.movements, db.shipmentPhotos, async () => {
      await db.shipmentPhotos.where('movementId').equals(movementId).delete()
      await db.movements.delete(movementId)
    })
    await addAudit('movement.delete', `Удалена операция: ${movementLabel(movement.type)} от ${formatDate(movement.date)}`, stackId)
  }

  async function saveWarehouse() {
    if (!newWarehouse) return
    const name = warehouses.find((w) => w.id === newWarehouse)?.name ?? 'другой склад'
    await db.stacks.update(stackId, { warehouseId: Number(newWarehouse), updatedAt: new Date().toISOString() })
    await addAudit('stack.move', `Штабель перемещён на склад «${name}»`, stackId)
    setMoving(false)
    setNewWarehouse('')
  }

  return (
    <div className="page">
      <PageHead
        title={`Штабель № ${stack.number}`}
        subtitle={`${speciesName} · ${assortmentName}`}
        back={
          <LinkButton to="/stacks" variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
        right={
          <Link to={`/stacks/${stackId}/edit`} className="icon-btn" aria-label="Изменить штабель">
            <IconEdit size={21} />
          </Link>
        }
      />

      <Card className="stack-hero">
        <div className="stack-hero-main">
          <div className="stack-hero-label">Остаток</div>
          <div className={`stack-hero-value${stock.volume < -0.0005 ? ' negative' : ''}`}>
            {fmtVol(stock.volume)} <span>м³</span>
          </div>
          <div className="stack-hero-qty">{stock.qty > 0 ? `${fmt(stock.qty, 0)} шт.` : 'штучный остаток не ведётся'}</div>
        </div>
        <div className="stack-hero-side">
          <Badge tone="green">{warehouseName}</Badge>
          {stack.plot ? <div className="muted">Квартал: {stack.plot}</div> : null}
          {stack.lesoseka ? <div className="muted">Лесосека: {stack.lesoseka}</div> : null}
          <button type="button" className="link-like" onClick={() => { setMoving((v) => !v); setNewWarehouse(stack.warehouseId) }}>
            Переместить на другой склад
          </button>
        </div>
      </Card>

      {moving ? (
        <Card>
          <div className="form-stack">
            <label className="field">
              <span className="field-label">Новый склад</span>
              <select className="input" value={newWarehouse} onChange={(e) => setNewWarehouse(Number(e.target.value))}>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="row-gap">
              <Button onClick={() => void saveWarehouse()}>Переместить</Button>
              <Button variant="ghost" onClick={() => setMoving(false)}>Отмена</Button>
            </div>
          </div>
        </Card>
      ) : null}

      {stack.note ? <Card className="note-card">{stack.note}</Card> : null}

      <div className="action-grid">
        <Link to={`/stacks/${stackId}/add`} className="action-tile">
          <span className="action-icon green"><IconPlus size={22} /></span>
          <span>Приход</span>
          <small>добавить брёвна</small>
        </Link>
        <Link to={`/stacks/${stackId}/ship`} className="action-tile">
          <span className="action-icon blue"><IconTruck size={22} /></span>
          <span>Отгрузка</span>
          <small>списать объём</small>
        </Link>
        <Link to={`/stacks/${stackId}/inventory`} className="action-tile">
          <span className="action-icon amber"><IconScale size={22} /></span>
          <span>Инвентаризация</span>
          <small>сверить факт</small>
        </Link>
        <button type="button" className="action-tile" onClick={() => fileRef.current?.click()}>
          <span className="action-icon gray"><IconCamera size={22} /></span>
          <span>Фото</span>
          <small>{photoBusy ? 'сохранение…' : 'добавить снимок'}</small>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void addPhoto(file)
          e.target.value = ''
        }}
      />

      <section className="section">
        <div className="section-head">
          <h2>Фото штабеля</h2>
          <div className="section-head-right">
            {sortedPhotos.length > 0 ? (
              <Link to={`/stacks/${stackId}/photos`} className="section-link">
                Лента →
              </Link>
            ) : null}
            <span className="muted">{sortedPhotos.length}</span>
          </div>
        </div>
        {sortedPhotos.length === 0 ? (
          <Card>
            <div className="muted">Фотографий пока нет. Сфотографируйте штабель, чтобы видеть, как он выглядел раньше.</div>
          </Card>
        ) : (
          <div className="photo-strip">
            {sortedPhotos.map((photo) => (
              <div key={photo.id} className="photo-thumb">
                <PhotoImage
                  blob={photo.blob}
                  cacheKey={`photo:${photo.id}`}
                  alt={photo.caption ?? 'Фото штабеля'}
                  onClick={() => setViewer(photo)}
                />
                <button type="button" className="photo-del" onClick={() => void deletePhoto(photo)} aria-label="Удалить фото">
                  ×
                </button>
                <div className="photo-date">{formatDate(photo.createdAt.slice(0, 10))}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Подсчёт по фото</h2>
          <span className="muted">{sortedCounts.length}</span>
        </div>
        <Card>
          <div className="form-stack">
            <LinkButton to={`/stacks/${stackId}/count`} variant="secondary" block>
              Посчитать брёвна по фото
            </LinkButton>
            {sortedCounts.length > 0 ? (
              <div className="count-history">
                {sortedCounts
                  .slice(0, showAllCounts ? sortedCounts.length : 5)
                  .map((count) => (
                    <Link key={count.id} to={`/counts/${count.id}`} className="count-history-row">
                      <PhotoImage
                        blob={count.photo}
                        cacheKey={`logCount:${count.id}`}
                        alt="Подсчёт брёвен"
                      />
                      <div className="count-history-main">
                        <strong>{count.count} шт.</strong>
                        <span className="muted">{formatDate(count.createdAt.slice(0, 10))}</span>
                      </div>
                    </Link>
                  ))}
                {sortedCounts.length > 5 ? (
                  <button
                    type="button"
                    className="link-like count-show-all"
                    onClick={() => setShowAllCounts((value) => !value)}
                  >
                    {showAllCounts ? 'Свернуть' : `Показать все (${sortedCounts.length})`}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </Card>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Состав по размерам</h2>
          <span className="muted">{balances.length} размеров</span>
        </div>
        {balances.length === 0 ? (
          <Card>
            <div className="muted">Пока не внесено ни одного бревна.</div>
          </Card>
        ) : (
          <Card className="size-card">
            {balances.map((row) => (
              <div key={`${row.diameter}:${row.length}`} className="size-row">
                <div className="size-title">
                  Ø{row.diameter} × {String(row.length).replace('.', ',')} м
                </div>
                <div className="size-metrics">
                  <div>
                    <span className="muted">Приход</span>
                    <strong>
                      {fmt(row.inQty, 0)} шт · {fmtVol(row.inVolume)} м³
                    </strong>
                  </div>
                  <div>
                    <span className="muted">Отгружено</span>
                    <strong>
                      {fmt(row.outQty, 0)} шт · {fmtVol(row.outVolume)} м³
                    </strong>
                  </div>
                  <div>
                    <span className="muted">Остаток</span>
                    <strong className={row.qty < 0 ? 'text-red' : ''}>
                      {fmt(row.qty, 0)} шт · {fmtVol(row.volume)} м³
                    </strong>
                  </div>
                </div>
              </div>
            ))}
            {Math.abs(unallocated) > 0.0005 ? (
              <div className="size-row size-row-unallocated">
                <div className="size-title">Без разбивки по размерам</div>
                <div className="muted">
                  Не разбито по размерам: {fmtVol(unallocated)} м³ (инвентаризация или старые отгрузки).
                </div>
              </div>
            ) : null}
            <div className="table-note">
              Инвентаризация и старые отгрузки без размеров учтены в общем остатке, но не разбиты по размерам.
            </div>
          </Card>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>История</h2>
          <span className="muted">{sortedMovements.length}</span>
        </div>
        {sortedMovements.length === 0 ? (
          <Card>
            <div className="muted">Операций пока нет.</div>
          </Card>
        ) : (
          <Card className="list-card">
            {sortedMovements.map((movement) => (
              <MovementRow key={movement.id} movement={movement} onDelete={() => void deleteMovement(movement)} />
            ))}
          </Card>
        )}
      </section>

      {sortedAudit.length > 0 ? (
        <details className="audit">
          <summary>Журнал изменений ({sortedAudit.length})</summary>
          <Card className="list-card">
            {sortedAudit.map((entry) => (
              <div key={entry.id} className="audit-row">
                <div>{entry.text}</div>
                <div className="muted">{formatDateTime(entry.at)}</div>
              </div>
            ))}
          </Card>
        </details>
      ) : null}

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
              <span>{viewer.caption ?? formatDate(viewer.createdAt.slice(0, 10))}</span>
              <Button variant="secondary" small onClick={() => setViewer(null)}>Закрыть</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

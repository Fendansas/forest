import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack, IconTrash } from '../components/Icons'
import { LogCountCanvas } from '../components/LogCountCanvas'
import { Card, LinkButton, PageHead } from '../components/ui'
import { db } from '../db'
import { stockOf } from '../stock'
import { fmt, formatDate } from '../utils'

export default function LogCountViewPage() {
  const { id } = useParams()
  const countId = Number(id)
  const navigate = useNavigate()
  const logCount = useLiveQuery(() => db.logCounts.get(countId), [countId])
  const stack = useLiveQuery(
    async () => (logCount ? (await db.stacks.get(logCount.stackId)) ?? null : null),
    [logCount],
  )
  const movements = useLiveQuery(
    async () => (logCount ? db.movements.where('stackId').equals(logCount.stackId).toArray() : []),
    [logCount],
  ) ?? []
  const [zoom, setZoom] = useState(1)

  if (logCount === undefined) return <div className="page muted">Загрузка…</div>
  if (!logCount) {
    return (
      <div className="page">
        <PageHead
          title="Подсчёт не найден"
          back={
            <LinkButton to="/stacks" variant="ghost" small>
              <IconBack size={22} />
            </LinkButton>
          }
        />
      </div>
    )
  }
  if (stack === undefined) return <div className="page muted">Загрузка…</div>

  const stock = stockOf(movements)
  const diff = logCount.count - stock.qty

  async function remove() {
    if (!logCount?.id) return
    if (!window.confirm('Удалить этот подсчёт по фото?')) return
    await db.logCounts.delete(logCount.id)
    navigate(`/stacks/${logCount.stackId}`, { replace: true })
  }

  return (
    <div className="page">
      <PageHead
        title="Подсчёт по фото"
        subtitle={`${stack ? `Штабель № ${stack.number} · ` : ''}${formatDate(logCount.createdAt.slice(0, 10))}`}
        back={
          <LinkButton to={`/stacks/${logCount.stackId}`} variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
        right={
          <button type="button" className="icon-btn danger" onClick={() => void remove()} aria-label="Удалить подсчёт">
            <IconTrash size={20} />
          </button>
        }
      />

      <Card>
        <div className="count-top">
          <div>
            <div className="muted">На фото отмечено</div>
            <div className="count-big">
              {logCount.count} <span>шт.</span>
            </div>
            {stack && stock.qty > 0 ? (
              <div className={`count-compare${diff !== 0 ? ' text-red' : ''}`}>
                В учёте: {fmt(stock.qty, 0)} шт. · разница: {diff > 0 ? '+' : ''}
                {fmt(diff, 0)}
              </div>
            ) : null}
          </div>
        </div>

        <div className="segmented" style={{ maxWidth: 220, margin: '10px 0' }}>
          {[1, 1.5, 2].map((value) => (
            <button
              key={value}
              type="button"
              className={zoom === value ? 'active' : ''}
              onClick={() => setZoom(value)}
            >
              {String(value).replace('.', ',')}x
            </button>
          ))}
        </div>

        <LogCountCanvas photo={logCount.photo} markers={logCount.markers} zoom={zoom} />

        {logCount.note ? <div className="task-note muted">{logCount.note}</div> : null}
      </Card>

      <div className="bottom-space" />
    </div>
  )
}

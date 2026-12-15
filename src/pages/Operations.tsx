import { EMPTY } from '../constants'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { describeLines, movementLabel, movementQty, movementVolume } from '../stock'
import type { MovementType } from '../types'
import { Badge, Button, Card, PageHead } from '../components/ui'
import { exportSheets } from '../exportExcel'
import { fmt, fmtVol, formatDate, fileStamp } from '../utils'

export default function Operations() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? EMPTY
  const species = useLiveQuery(() => db.species.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY

  const [type, setType] = useState<'all' | MovementType>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [query, setQuery] = useState('')

  const stackById = useMemo(() => new Map(stacks.map((s) => [s.id!, s])), [stacks])

  const filtered = movements
    .filter((m) => (type === 'all' ? true : m.type === type))
    .filter((m) => (from ? m.date >= from : true))
    .filter((m) => (to ? m.date <= to : true))
    .filter((m) => {
      const q = query.trim().toLowerCase()
      if (!q) return true
      const stack = stackById.get(m.stackId)
      return [stack?.number, m.counterparty, m.vehicle, m.driver, m.document, m.note]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  async function exportExcel() {
    const rows = filtered.map((m) => {
      const stack = stackById.get(m.stackId)
      return {
        Дата: formatDate(m.date),
        'Штабель': stack ? `№ ${stack.number}` : '',
        Склад: warehouses.find((w) => w.id === stack?.warehouseId)?.name ?? '',
        Порода: species.find((s) => s.id === stack?.speciesId)?.name ?? '',
        Сортимент: assortments.find((a) => a.id === stack?.assortmentId)?.name ?? '',
        Операция: movementLabel(m.type),
        'Размеры': describeLines(m.lines),
        'Объём, м³': movementVolume(m),
        'Кол-во, шт.': movementQty(m) || '',
        'Контрагент': m.counterparty ?? '',
        Машина: m.vehicle ?? '',
        Водитель: m.driver ?? '',
        Документ: m.document ?? '',
        Примечание: m.note ?? '',
      }
    })
    await exportSheets([{ name: 'Движение', rows }], `lesnoy-sklad-dvizhenie-${fileStamp()}.xlsx`)
  }

  return (
    <div className="page">
      <PageHead
        title="Движение"
        subtitle={`${filtered.length} операций`}
        right={
          <Button variant="secondary" small onClick={() => void exportExcel()}>
            Excel
          </Button>
        }
      />

      <div className="filters">
        <input
          className="input"
          value={query}
          placeholder="Поиск: штабель, контрагент, ТТН…"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="filter-row">
          <select className="input" value={type} onChange={(e) => setType(e.target.value as 'all' | MovementType)}>
            <option value="all">Все операции</option>
            <option value="in">Приход</option>
            <option value="out">Отгрузка</option>
            <option value="adjust">Инвентаризация</option>
          </select>
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <div className="muted">Операций не найдено. Измените фильтры или добавьте приход на штабель.</div>
        </Card>
      ) : (
        <Card className="list-card">
          {filtered.map((m) => {
            const stack = stackById.get(m.stackId)
            const tone = m.type === 'in' ? 'green' : m.type === 'out' ? 'blue' : 'amber'
            const volume = movementVolume(m)
            return (
              <Link key={m.id} to={`/stacks/${m.stackId}`} className="op-row">
                <div className="op-main">
                  <div className="op-top">
                    <Badge tone={tone}>{movementLabel(m.type)}</Badge>
                    <span className="muted">{formatDate(m.date)}</span>
                  </div>
                  <div className="op-title">
                    {stack ? `Штабель № ${stack.number}` : 'Штабель удалён'}
                    {m.counterparty ? ` · ${m.counterparty}` : ''}
                  </div>
                  {m.vehicle || m.driver ? (
                    <div className="muted">
                      {m.vehicle ? `Машина: ${m.vehicle}` : ''}
                      {m.vehicle && m.driver ? ' · ' : ''}
                      {m.driver ? `водитель: ${m.driver}` : ''}
                    </div>
                  ) : null}
                  {m.document ? <div className="muted">{m.document}</div> : null}
                  {m.lines?.length ? <div className="muted">{describeLines(m.lines)}</div> : null}
                  {m.note ? <div className="muted">{m.note}</div> : null}
                </div>
                <div className="op-right">
                  <strong className={volume < 0 ? 'text-red' : ''}>
                    {volume > 0 && m.type === 'adjust' ? '+' : ''}
                    {volume < 0 ? '−' : ''}
                    {fmtVol(Math.abs(volume))} м³
                  </strong>
                  {movementQty(m) ? <span className="muted">{fmt(movementQty(m), 0)} шт.</span> : null}
                </div>
              </Link>
            )
          })}
        </Card>
      )}
    </div>
  )
}

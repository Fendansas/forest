import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { Button, Card, Field, LinkButton, PageHead, Stat } from '../components/ui'
import { EMPTY } from '../constants'
import { addAudit, db } from '../db'
import { stockOf } from '../stock'
import type { InventoryItem, InventorySession, Movement } from '../types'
import { fmtVol, formatDate, normalizeNumber, round3, todayISO } from '../utils'

export default function WarehouseInventory() {
  const navigate = useNavigate()
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? EMPTY
  const species = useLiveQuery(() => db.species.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY
  const sessions = useLiveQuery(() => db.inventorySessions.toArray(), []) ?? EMPTY

  const [warehouseId, setWarehouseId] = useState<number | null>(null)
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [actuals, setActuals] = useState<Record<number, string>>({})
  const [showEmpty, setShowEmpty] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const effectiveWarehouseId = warehouseId ?? warehouses[0]?.id ?? null
  const warehouse = warehouses.find((item) => item.id === effectiveWarehouseId) ?? null

  const byStack = useMemo(() => {
    const map = new Map<number, Movement[]>()
    for (const movement of movements) {
      const list = map.get(movement.stackId)
      if (list) list.push(movement)
      else map.set(movement.stackId, [movement])
    }
    return map
  }, [movements])

  const stockByStack = useMemo(() => {
    const map = new Map<number, { volume: number; qty: number }>()
    for (const stack of stacks) {
      if (stack.id === undefined) continue
      map.set(stack.id, stockOf(byStack.get(stack.id) ?? EMPTY))
    }
    return map
  }, [stacks, byStack])

  const filtered = stacks
    .filter((stack) => !stack.archived)
    .filter((stack) => (effectiveWarehouseId ? stack.warehouseId === effectiveWarehouseId : false))
    .filter((stack) => (showEmpty ? true : (stockByStack.get(stack.id!)?.volume ?? 0) > 0.0005))
    .sort((a, b) => a.number.localeCompare(b.number, 'ru', { numeric: true }))

  const rows = filtered.map((stack) => {
    const book = stockByStack.get(stack.id!) ?? { volume: 0, qty: 0 }
    const raw = actuals[stack.id!] ?? ''
    const parsed = raw.trim() === '' ? null : normalizeNumber(raw)
    const actual =
      parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? round3(parsed) : null
    const diff = actual === null ? null : round3(actual - book.volume)
    return { stack, book, actual, diff }
  })

  const counted = rows.filter((row) => row.actual !== null)
  const totalBook = round3(counted.reduce((sum, row) => sum + row.book.volume, 0))
  const totalActual = round3(counted.reduce((sum, row) => sum + (row.actual ?? 0), 0))
  const totalDiff = round3(totalActual - totalBook)
  const shortage = round3(
    counted.filter((row) => (row.diff ?? 0) < 0).reduce((sum, row) => sum + Math.abs(row.diff ?? 0), 0),
  )
  const surplus = round3(
    counted.filter((row) => (row.diff ?? 0) > 0).reduce((sum, row) => sum + (row.diff ?? 0), 0),
  )

  function changeWarehouse(value: number) {
    setWarehouseId(value)
    setActuals({})
    setError('')
  }

  function setActual(stackId: number, value: string) {
    setActuals((prev) => ({ ...prev, [stackId]: value }))
    setError('')
  }

  function fillAll() {
    const next: Record<number, string> = {}
    for (const stack of filtered) {
      next[stack.id!] = String(stockByStack.get(stack.id!)?.volume ?? 0).replace('.', ',')
    }
    setActuals(next)
    setError('')
  }

  function clearAll() {
    setActuals({})
    setError('')
  }

  async function save() {
    if (busy) return
    if (!warehouse) {
      setError('Выберите склад.')
      return
    }
    if (counted.length === 0) {
      setError('Укажите фактический объём хотя бы по одному штабелю.')
      return
    }
    const sign = totalDiff > 0 ? '+' : totalDiff < 0 ? '−' : ''
    const ok = window.confirm(
      `Сохранить инвентаризацию склада «${warehouse.name}»?\nПроверено штабелей: ${counted.length}.\nРазница: ${sign}${fmtVol(Math.abs(totalDiff))} м³.`,
    )
    if (!ok) return

    setBusy(true)
    setError('')
    try {
      const now = new Date().toISOString()
      const items: InventoryItem[] = counted.map(({ stack, book, actual, diff }) => ({
        stackId: stack.id!,
        stackNumber: stack.number,
        speciesName: species.find((item) => item.id === stack.speciesId)?.name ?? '—',
        assortmentName: assortments.find((item) => item.id === stack.assortmentId)?.name ?? '—',
        bookVolume: book.volume,
        actualVolume: actual!,
        diff: diff!,
      }))
      const session: InventorySession = {
        warehouseId: warehouse.id!,
        warehouseName: warehouse.name,
        date,
        createdAt: now,
        note: note.trim() || undefined,
        items,
        totalBook,
        totalActual,
        totalDiff,
      }

      const sessionId = await db.transaction(
        'rw',
        db.inventorySessions,
        db.movements,
        db.stacks,
        async () => {
          const id = await db.inventorySessions.add(session)
          for (const item of items) {
            if (Math.abs(item.diff) < 0.0005) continue
            const stock = stockByStack.get(item.stackId) ?? { volume: 0, qty: 0 }
            await db.movements.add({
              stackId: item.stackId,
              type: 'adjust',
              date,
              createdAt: now,
              volume: item.diff,
              qty: 0,
              baseVolume: item.bookVolume,
              actualVolume: item.actualVolume,
              baseQty: stock.qty,
              actualQty: stock.qty,
              note: `Инвентаризация склада «${warehouse.name}»`,
              sessionId: id,
            })
            await db.stacks.update(item.stackId, { updatedAt: now })
          }
          return id
        },
      )

      await addAudit(
        'inventory.session',
        `Инвентаризация склада «${warehouse.name}»: проверено ${items.length}, разница ${fmtVol(totalDiff)} м³`,
      )
      navigate(`/inventory/sessions/${sessionId}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить инвентаризацию.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHead
        title="Инвентаризация склада"
        subtitle="Сверка фактических остатков"
        back={
          <LinkButton to="/stacks" variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />

      {warehouses.length === 0 ? (
        <Card>
          <div className="muted">Сначала добавьте склад в настройках.</div>
        </Card>
      ) : (
        <>
          <Card>
            <div className="form-stack">
              <label className="field">
                <span className="field-label">Склад</span>
                <select
                  className="input"
                  value={effectiveWarehouseId ?? ''}
                  onChange={(e) => changeWarehouse(Number(e.target.value))}
                >
                  {warehouses.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid-2">
                <Field label="Дата">
                  <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field label="Примечание" hint="необязательно">
                  <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
              </div>

              <div className="row-gap">
                <Button variant="secondary" onClick={fillAll}>
                  Заполнить всё = учёт
                </Button>
                <Button variant="ghost" onClick={clearAll}>
                  Очистить
                </Button>
              </div>

              <label className="check">
                <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />
                <span>Показывать пустые штабели</span>
              </label>

              <div className="field-hint">
                Введите фактический объём. Пустые поля не учитываются при сохранении.
              </div>
            </div>
          </Card>

          <div className="stats-grid">
            <Stat label="Проверено" value={`${counted.length} / ${rows.length}`} />
            <Stat label="Учёт" value={fmtVol(totalBook)} unit="м³" />
            <Stat label="Факт" value={fmtVol(totalActual)} unit="м³" tone="blue" />
            <Stat
              label="Разница"
              value={`${totalDiff > 0 ? '+' : totalDiff < 0 ? '−' : ''}${fmtVol(Math.abs(totalDiff))}`}
              unit="м³"
              tone={totalDiff < 0 ? 'red' : totalDiff > 0 ? 'green' : 'default'}
            />
          </div>
          <div className="muted report-note">
            Недостача: {fmtVol(shortage)} м³ · Излишек: {fmtVol(surplus)} м³
          </div>

          {rows.length === 0 ? (
            <Card>
              <div className="muted">На этом складе нет штабелей для инвентаризации.</div>
            </Card>
          ) : (
            <Card className="list-card">
              {rows.map(({ stack, book, diff }) => (
                <div key={stack.id} className="inventory-row">
                  <div className="inventory-main">
                    <div className="inventory-title">№ {stack.number}</div>
                    <div className="muted">
                      {species.find((item) => item.id === stack.speciesId)?.name ?? '—'} ·{' '}
                      {assortments.find((item) => item.id === stack.assortmentId)?.name ?? '—'}
                    </div>
                    <div className="muted">Учёт: {fmtVol(book.volume)} м³</div>
                  </div>
                  <div className="inventory-input">
                    <input
                      className="input inventory-actual"
                      inputMode="decimal"
                      placeholder="факт"
                      aria-label={`Фактический объём штабеля № ${stack.number}`}
                      value={actuals[stack.id!] ?? ''}
                      onChange={(e) => setActual(stack.id!, e.target.value)}
                    />
                    <span className="muted">м³</span>
                    {diff !== null ? (
                      <span className={diff < 0 ? 'text-red' : diff > 0 ? 'text-green' : 'muted'}>
                        {diff > 0 ? '+' : diff < 0 ? '−' : ''}
                        {fmtVol(Math.abs(diff))} м³
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </Card>
          )}

          {error ? <div className="form-error">{error}</div> : null}

          <Button block disabled={busy || counted.length === 0} onClick={() => void save()}>
            {busy ? 'Сохранение…' : 'Сохранить инвентаризацию'}
          </Button>

          <section className="section">
            <div className="section-head">
              <h2>Прошлые инвентаризации</h2>
              <span className="muted">{sessions.length}</span>
            </div>
            {sessions.length === 0 ? (
              <Card>
                <div className="muted">Пока не было ни одной инвентаризации.</div>
              </Card>
            ) : (
              <Card className="list-card">
                {[...sessions]
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .slice(0, 10)
                  .map((session) => (
                    <Link key={session.id} to={`/inventory/sessions/${session.id}`} className="op-row">
                      <div className="op-main">
                        <div className="op-title">{session.warehouseName}</div>
                        <div className="muted">
                          {formatDate(session.date)} · проверено {session.items.length}
                        </div>
                      </div>
                      <div className="op-right">
                        <strong
                          className={
                            session.totalDiff < 0 ? 'text-red' : session.totalDiff > 0 ? 'text-green' : ''
                          }
                        >
                          {session.totalDiff > 0 ? '+' : session.totalDiff < 0 ? '−' : ''}
                          {fmtVol(Math.abs(session.totalDiff))} м³
                        </strong>
                      </div>
                    </Link>
                  ))}
              </Card>
            )}
          </section>
        </>
      )}

      <div className="bottom-space" />
    </div>
  )
}

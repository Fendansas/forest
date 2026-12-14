import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { Button, Card, Field, LinkButton, PageHead } from '../components/ui'
import { addAudit, db } from '../db'
import { stockOf } from '../stock'
import type { Movement, Stack, StockInfo } from '../types'
import { fmt, fmtVol, normalizeNumber, round3, todayISO } from '../utils'

function InventoryForm({
  stack,
  stackId,
  stock,
}: {
  stack: Stack
  stackId: number
  stock: StockInfo
}) {
  const navigate = useNavigate()
  const [actualVolume, setActualVolume] = useState(() => String(stock.volume).replace('.', ','))
  const [actualQty, setActualQty] = useState(() => (stock.qty > 0 ? String(stock.qty) : ''))
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const parsed = normalizeNumber(actualVolume)
  const parsedQty = actualQty.trim() ? Math.round(normalizeNumber(actualQty)) : 0
  const volumeDiff = Number.isFinite(parsed) ? round3(parsed - stock.volume) : 0
  const qtyDiff = parsedQty - stock.qty

  async function save() {
    if (busy) return
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError('Укажите фактический объём (0 или больше).')
      return
    }
    setBusy(true)
    setError('')
    try {
      const now = new Date().toISOString()
      const movement: Movement = {
        stackId,
        type: 'adjust',
        date,
        createdAt: now,
        volume: round3(parsed - stock.volume),
        qty: qtyDiff,
        baseVolume: stock.volume,
        actualVolume: round3(parsed),
        baseQty: stock.qty,
        actualQty: parsedQty,
        note: note.trim() || undefined,
      }
      await db.movements.add(movement)
      await db.stacks.put({ ...stack, updatedAt: now })
      const diffText =
        movement.volume === 0
          ? 'расхождений нет'
          : movement.volume < 0
            ? `недостача ${fmtVol(Math.abs(movement.volume))} м³`
            : `излишек ${fmtVol(movement.volume)} м³`
      await addAudit('movement.adjust', `Инвентаризация: ${diffText}`, stackId)
      navigate(`/stacks/${stackId}`, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить инвентаризацию.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Card className="stock-banner">
        <div>
          <div className="muted">По учёту</div>
          <div className="stock-banner-value">{fmtVol(stock.volume)} м³</div>
          {stock.qty > 0 ? <div className="muted">{fmt(stock.qty, 0)} шт.</div> : null}
        </div>
      </Card>

      <Card>
        <div className="form-stack">
          <div className="grid-2">
            <Field label="Фактически, м³">
              <input
                className="input input-lg"
                inputMode="decimal"
                value={actualVolume}
                onChange={(e) => setActualVolume(e.target.value)}
              />
            </Field>
            <Field label="Фактически, шт." hint="необязательно">
              <input
                className="input input-lg"
                inputMode="numeric"
                value={actualQty}
                onChange={(e) => setActualQty(e.target.value)}
              />
            </Field>
          </div>

          <div className={`diff-card${volumeDiff < 0 ? ' negative' : volumeDiff > 0 ? ' positive' : ''}`}>
            <div className="diff-label">
              {volumeDiff < 0 ? 'Недостача' : volumeDiff > 0 ? 'Излишек' : 'Расхождений нет'}
            </div>
            <div className="diff-value">
              {volumeDiff > 0 ? '+' : volumeDiff < 0 ? '−' : ''}
              {fmtVol(Math.abs(volumeDiff))} м³
            </div>
            {stock.qty > 0 || parsedQty > 0 ? (
              <div className="muted">
                По штукам: {qtyDiff > 0 ? '+' : ''}
                {fmt(qtyDiff, 0)} шт.
              </div>
            ) : null}
          </div>

          <Field label="Дата">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Примечание" hint="необязательно">
            <textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>

          {error ? <div className="form-error">{error}</div> : null}

          <Button block disabled={busy} onClick={() => void save()}>
            {busy ? 'Сохранение…' : 'Сохранить инвентаризацию'}
          </Button>
        </div>
      </Card>
    </>
  )
}

export default function Inventory() {
  const { id } = useParams()
  const stackId = Number(id)
  const stack = useLiveQuery(() => db.stacks.get(stackId), [stackId])
  const movements = useLiveQuery(() => db.movements.where('stackId').equals(stackId).toArray(), [stackId])

  if (stack === undefined || movements === undefined) {
    return <div className="page muted">Загрузка…</div>
  }

  if (!stack) {
    return (
      <div className="page">
        <PageHead title="Штабель не найден" back={<LinkButton to="/stacks" variant="ghost" small><IconBack size={22} /></LinkButton>} />
      </div>
    )
  }

  return (
    <div className="page">
      <PageHead
        title="Инвентаризация"
        subtitle={`Штабель № ${stack.number}`}
        back={
          <LinkButton to={`/stacks/${stackId}`} variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />
      <InventoryForm stack={stack} stackId={stackId} stock={stockOf(movements)} />
    </div>
  )
}

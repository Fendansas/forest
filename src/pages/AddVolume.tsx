import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { LogLinesEditor } from '../components/LogLinesEditor'
import { Button, Card, Field, LinkButton, PageHead } from '../components/ui'
import { addAudit, db } from '../db'
import type { Movement, VolumeLine } from '../types'
import { fmt, fmtVol, round3, todayISO } from '../utils'

export default function AddVolume() {
  const { id } = useParams()
  const stackId = Number(id)
  const navigate = useNavigate()
  const stack = useLiveQuery(() => db.stacks.get(stackId), [stackId])
  const lastIn = useLiveQuery(async () => {
    const list = await db.movements.where('stackId').equals(stackId).toArray()
    return (
      list
        .filter((movement) => movement.type === 'in' && movement.lines?.length)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
    )
  }, [stackId])

  const [lines, setLines] = useState<VolumeLine[]>([])
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (stack === undefined) return <div className="page muted">Загрузка…</div>
  if (!stack) {
    return (
      <div className="page">
        <PageHead title="Штабель не найден" back={<LinkButton to="/stacks" variant="ghost" small><IconBack size={22} /></LinkButton>} />
      </div>
    )
  }

  const totalVolume = round3(lines.reduce((sum, line) => sum + line.volume, 0))
  const totalQty = lines.reduce((sum, line) => sum + line.qty, 0)

  function repeatLast() {
    if (!lastIn?.lines?.length) return
    if (lines.length > 0 && !window.confirm('Заменить добавленные размеры размерами прошлого прихода?')) return
    setLines(lastIn.lines.map((line) => ({ ...line })))
    setError('')
  }

  async function save() {
    if (busy) return
    if (lines.length === 0) {
      setError('Добавьте хотя бы один размер брёвен.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const now = new Date().toISOString()
      const movement: Movement = {
        stackId,
        type: 'in',
        date,
        createdAt: now,
        lines,
        volume: totalVolume,
        qty: totalQty,
        note: note.trim() || undefined,
      }
      await db.movements.add(movement)
      await db.stacks.update(stackId, { updatedAt: now })
      await addAudit(
        'movement.in',
        `Приход ${fmtVol(totalVolume)} м³ (${fmt(totalQty, 0)} шт.)`,
        stackId,
      )
      navigate(`/stacks/${stackId}`, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить приход.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHead
        title="Приход"
        subtitle={`Штабель № ${stack.number}`}
        back={
          <LinkButton to={`/stacks/${stackId}`} variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />

      <LogLinesEditor
        lines={lines}
        onChange={(next) => {
          setLines(next)
          setError('')
        }}
        externalError={error}
      >
        {lastIn?.lines?.length ? (
          <Button variant="ghost" block onClick={repeatLast}>
            Повторить прошлый приход ({lastIn.lines.length})
          </Button>
        ) : null}
      </LogLinesEditor>

      <Card>
        <div className="form-stack">
          <Field label="Дата">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Примечание" hint="необязательно">
            <textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Button block disabled={busy || lines.length === 0} onClick={() => void save()}>
            {busy ? 'Сохранение…' : 'Сохранить приход'}
          </Button>
        </div>
      </Card>
    </div>
  )
}

import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { LogLinesEditor } from '../components/LogLinesEditor'
import { PhotoPicker } from '../components/PhotoPicker'
import { Button, Card, Field, LinkButton, PageHead } from '../components/ui'
import { addAudit, db } from '../db'
import { remainingBySize, stockOf } from '../stock'
import type { Movement, VolumeLine } from '../types'
import { fmt, fmtVol, round3, todayISO } from '../utils'
import { lineVolume } from '../volume'

export default function Shipment() {
  const { id } = useParams()
  const stackId = Number(id)
  const navigate = useNavigate()
  const stack = useLiveQuery(() => db.stacks.get(stackId), [stackId])
  const movements = useLiveQuery(() => db.movements.where('stackId').equals(stackId).toArray(), [stackId]) ?? []
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), []) ?? []
  const drivers = useLiveQuery(() => db.drivers.toArray(), []) ?? []

  const [lines, setLines] = useState<VolumeLine[]>([])
  const [date, setDate] = useState(todayISO())
  const [counterparty, setCounterparty] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [driver, setDriver] = useState('')
  const [document, setDocument] = useState('')
  const [note, setNote] = useState('')
  const [vehiclePhoto, setVehiclePhoto] = useState<Blob | null>(null)
  const [trailerPhoto, setTrailerPhoto] = useState<Blob | null>(null)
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

  const stock = stockOf(movements)
  const remaining = remainingBySize(movements)
  const totalVolume = round3(lines.reduce((sum, line) => sum + line.volume, 0))
  const totalQty = lines.reduce((sum, line) => sum + line.qty, 0)
  const after = round3(stock.volume - totalVolume)
  const hasRemaining = [...remaining.values()].some((value) => value.qty > 0)

  const available = [...remaining.entries()]
    .map(([key, value]) => {
      const [diameter, length] = key.split(':').map(Number)
      return { diameter, length, qty: value.qty, volume: value.volume }
    })
    .filter(
      (row) =>
        Number.isFinite(row.diameter) && Number.isFinite(row.length) && row.qty > 0,
    )
    .sort((a, b) => b.diameter - a.diameter || a.length - b.length)

  const warnings: { line: VolumeLine; left: { qty: number; volume: number } }[] = []
  for (const line of lines) {
    const left = remaining.get(`${line.diameter}:${line.length}`) ?? { qty: 0, volume: 0 }
    if (line.qty > left.qty) warnings.push({ line, left })
  }

  function fillByRemaining() {
    const next: VolumeLine[] = []
    for (const [key, value] of remaining.entries()) {
      if (value.qty <= 0) continue
      const [diameter, length] = key.split(':').map(Number)
      if (!Number.isFinite(diameter) || !Number.isFinite(length)) continue
      next.push({ diameter, length, qty: value.qty, volume: value.volume })
    }
    next.sort((a, b) => b.diameter - a.diameter || a.length - b.length)
    setLines(next)
    setError('')
  }

  function addSize(diameter: number, length: number, qty: number, mode: 'add' | 'set') {
    const index = lines.findIndex((line) => line.diameter === diameter && line.length === length)
    const currentQty = index >= 0 ? lines[index].qty : 0
    const nextQty = mode === 'add' ? currentQty + qty : qty
    if (nextQty <= 0) return
    const volume = lineVolume(diameter, length, nextQty)
    if (volume == null) return
    if (index >= 0) {
      const copy = [...lines]
      copy[index] = { ...copy[index], qty: nextQty, volume }
      setLines(copy)
    } else {
      setLines([...lines, { diameter, length, qty: nextQty, volume }])
    }
    setError('')
  }

  async function save() {
    if (busy) return
    if (lines.length === 0) {
      setError('Добавьте хотя бы один размер брёвен.')
      return
    }
    if (totalVolume > stock.volume + 0.0005) {
      setError(`Нельзя отгрузить больше остатка (${fmtVol(stock.volume)} м³).`)
      return
    }
    if (warnings.length > 0) {
      const warningText = warnings
        .map(
          ({ line, left }) =>
            `Ø${line.diameter}×${String(line.length).replace('.', ',')}: ${
              left.qty > 0 ? `осталось ${fmt(left.qty, 0)} шт.` : 'по документам не осталось'
            }, отгружаете ${fmt(line.qty, 0)} шт.`,
        )
        .join('\n')
      if (!window.confirm(`По документам не хватает брёвен:\n${warningText}\n\nВсё равно сохранить отгрузку?`)) {
        return
      }
    }

    setBusy(true)
    setError('')
    try {
      const now = new Date().toISOString()
      const movement: Movement = {
        stackId,
        type: 'out',
        date,
        createdAt: now,
        lines,
        volume: totalVolume,
        qty: totalQty,
        counterparty: counterparty.trim() || undefined,
        vehicle: vehicle.trim() || undefined,
        driver: driver.trim() || undefined,
        document: document.trim() || undefined,
        note: note.trim() || undefined,
      }
      await db.transaction('rw', db.movements, db.shipmentPhotos, db.stacks, async () => {
        const movementId = await db.movements.add(movement)
        if (vehiclePhoto) {
          await db.shipmentPhotos.add({
            movementId,
            kind: 'vehicle',
            blob: vehiclePhoto,
            createdAt: now,
          })
        }
        if (trailerPhoto) {
          await db.shipmentPhotos.add({
            movementId,
            kind: 'trailer',
            blob: trailerPhoto,
            createdAt: now,
          })
        }
        await db.stacks.update(stackId, { updatedAt: now })
      })
      await rememberVehicle(vehicle)
      await rememberDriver(driver)
      const photoText = [vehiclePhoto ? 'машина' : '', trailerPhoto ? 'прицеп' : '']
        .filter(Boolean)
        .join(', ')
      await addAudit(
        'movement.out',
        `Отгрузка ${fmtVol(totalVolume)} м³ (${fmt(totalQty, 0)} шт.)${photoText ? `, фото: ${photoText}` : ''}`,
        stackId,
      )
      navigate(`/stacks/${stackId}`, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить отгрузку.')
    } finally {
      setBusy(false)
    }
  }

  async function rememberVehicle(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      const existing = await db.vehicles.toArray()
      if (!existing.some((item) => item.name.trim().toLowerCase() === trimmed.toLowerCase())) {
        await db.vehicles.add({ name: trimmed })
      }
    } catch {
      // Справочник не должен мешать сохранению отгрузки.
    }
  }

  async function rememberDriver(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      const existing = await db.drivers.toArray()
      if (!existing.some((item) => item.name.trim().toLowerCase() === trimmed.toLowerCase())) {
        await db.drivers.add({ name: trimmed })
      }
    } catch {
      // Справочник не должен мешать сохранению отгрузки.
    }
  }

  return (
    <div className="page">
      <PageHead
        title="Отгрузка"
        subtitle={`Штабель № ${stack.number}`}
        back={
          <LinkButton to={`/stacks/${stackId}`} variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />

      <Card className="stock-banner">
        <div>
          <div className="muted">Сейчас на штабеле</div>
          <div className="stock-banner-value">{fmtVol(stock.volume)} м³</div>
          {stock.qty > 0 ? <div className="muted">{fmt(stock.qty, 0)} шт.</div> : null}
        </div>
        <Button variant="secondary" small disabled={!hasRemaining} onClick={fillByRemaining}>
          Заполнить по остаткам
        </Button>
      </Card>

      {stock.volume <= 0.0005 ? (
        <Card>
          <div className="form-error">На штабеле нет остатка для отгрузки.</div>
          <LinkButton to={`/stacks/${stackId}`} variant="secondary" block>← Вернуться к штабелю</LinkButton>
        </Card>
      ) : (
        <>
          <Card>
            <div className="section-head">
              <h2>Доступно на штабеле</h2>
              <span className="muted">{available.length}</span>
            </div>
            {available.length === 0 ? (
              <div className="muted">
                Нет данных по размерам. Введите размеры вручную в калькуляторе ниже.
              </div>
            ) : (
              <div className="available-list">
                {available.map((row) => {
                  const inShipment =
                    lines.find((line) => line.diameter === row.diameter && line.length === row.length)?.qty ?? 0
                  return (
                    <div key={`${row.diameter}:${row.length}`} className="available-row">
                      <div className="available-main">
                        <div className="available-title">
                          Ø{row.diameter} × {String(row.length).replace('.', ',')} м
                        </div>
                        <div className="available-sub">
                          {fmt(row.qty, 0)} шт · {fmtVol(row.volume)} м³
                          {inShipment > 0 ? ` · в отгрузке ${fmt(inShipment, 0)} шт` : ''}
                        </div>
                      </div>
                      <div className="available-actions">
                        <Button
                          variant="secondary"
                          small
                          onClick={() => addSize(row.diameter, row.length, 1, 'add')}
                        >
                          +1
                        </Button>
                        <Button
                          variant="ghost"
                          small
                          onClick={() => addSize(row.diameter, row.length, row.qty, 'set')}
                        >
                          Всё
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="field-hint">
              Остаток по документам. Инвентаризация и старые отгрузки без размеров не разбиты по размерам.
            </div>
          </Card>

          <LogLinesEditor
            lines={lines}
            onChange={(next) => {
              setLines(next)
              setError('')
            }}
            externalError={error}
          />

          {lines.length > 0 ? (
            <Card className="calc-preview">
              <div>
                <span className="muted">Объём отгрузки</span>
                <strong>{fmtVol(totalVolume)} м³</strong>
              </div>
              <div>
                <span className="muted">Остаток после</span>
                <strong className={after < 0 ? 'text-red' : ''}>{fmtVol(after)} м³</strong>
              </div>
            </Card>
          ) : null}

          {warnings.length > 0 ? (
            <Card className="warning-card">
              <div className="warning-title">По документам не хватает брёвен:</div>
              <ul className="warning-list">
                {warnings.map(({ line, left }) => (
                  <li key={`${line.diameter}:${line.length}`}>
                    Ø{line.diameter} × {String(line.length).replace('.', ',')} м:{' '}
                    {left.qty > 0 ? `осталось ${fmt(left.qty, 0)} шт.` : 'по документам не осталось'}, отгружаете{' '}
                    {fmt(line.qty, 0)} шт.
                  </li>
                ))}
              </ul>
              <div className="muted">Можно сохранить — приложение предупредит, но не заблокирует.</div>
            </Card>
          ) : null}

          <Card>
            <div className="form-stack">
              <Field label="Дата">
                <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Покупатель / получатель" hint="необязательно">
                <input className="input" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} />
              </Field>
              <div className="grid-2">
                <Field label="Машина" hint="необязательно">
                  <input
                    className="input"
                    list="vehicle-options"
                    value={vehicle}
                    onChange={(e) => setVehicle(e.target.value)}
                  />
                </Field>
                <Field label="Водитель" hint="необязательно">
                  <input
                    className="input"
                    list="driver-options"
                    value={driver}
                    onChange={(e) => setDriver(e.target.value)}
                  />
                </Field>
              </div>
              <datalist id="vehicle-options">
                {vehicles.map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.note ?? ''}
                  </option>
                ))}
              </datalist>
              <datalist id="driver-options">
                {drivers.map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.phone ?? ''}
                  </option>
                ))}
              </datalist>
              <div className="field-hint">
                Введённые машина и водитель сохранятся в справочник для подсказок.
              </div>
              <Field label="Документ (ТТН)" hint="необязательно">
                <input className="input" value={document} onChange={(e) => setDocument(e.target.value)} />
              </Field>

              <div className="field">
                <span className="field-label">Фото машины и прицепа</span>
                <div className="photo-picker-grid">
                  <PhotoPicker label="Машина" value={vehiclePhoto} onChange={setVehiclePhoto} />
                  <PhotoPicker label="Прицеп" value={trailerPhoto} onChange={setTrailerPhoto} />
                </div>
                <span className="field-hint">Необязательно, но помогает при спорах и сверке.</span>
              </div>

              <Field label="Примечание" hint="необязательно">
                <textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>

              <Button block disabled={busy || lines.length === 0} onClick={() => void save()}>
                {busy ? 'Сохранение…' : 'Сохранить отгрузку'}
              </Button>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

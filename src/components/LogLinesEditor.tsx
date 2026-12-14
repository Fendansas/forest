import { useState } from 'react'
import type { ReactNode } from 'react'
import { IconCheck, IconEdit, IconTrash } from './Icons'
import { Button, Card, Field } from './ui'
import { getLastInput, getQuickDiameters, getQuickLengths, saveLastInput } from '../preferences'
import type { VolumeLine } from '../types'
import { LOG_LENGTHS, lineVolume, volumePerLog } from '../volume'
import { fmt, fmtVol, normalizeNumber, round3 } from '../utils'

export function LogLinesEditor({
  lines,
  onChange,
  children,
  externalError,
}: {
  lines: VolumeLine[]
  onChange: (lines: VolumeLine[]) => void
  children?: ReactNode
  externalError?: string
}) {
  const [initialInput] = useState(getLastInput)
  const [quickDiameters] = useState(getQuickDiameters)
  const [quickLengths] = useState(getQuickLengths)
  const [diameter, setDiameter] = useState(initialInput.diameter)
  const [length, setLength] = useState(initialInput.length)
  const [qty, setQty] = useState(initialInput.qty)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [editQty, setEditQty] = useState('')
  const [editError, setEditError] = useState('')
  const [error, setError] = useState('')

  const d = Math.round(normalizeNumber(diameter))
  const q = Math.round(normalizeNumber(qty))
  const one = Number.isFinite(d) ? volumePerLog(d, length) : null
  const computed = one != null && q > 0 ? lineVolume(d, length, q) : null

  const previewQty = editingIndex != null ? Math.round(normalizeNumber(editQty)) : null
  const previewActive = previewQty != null && Number.isFinite(previewQty) && previewQty > 0
  const totalQty = lines.reduce(
    (sum, line, index) => sum + (index === editingIndex && previewActive ? previewQty! : line.qty),
    0,
  )
  const totalVolume = round3(
    lines.reduce((sum, line, index) => {
      if (index === editingIndex && previewActive) {
        return sum + (lineVolume(line.diameter, line.length, previewQty!) ?? line.volume)
      }
      return sum + line.volume
    }, 0),
  )

  function addLine() {
    if (one == null) {
      setError('Для такого диаметра и длины нет данных в таблице (диаметр 6–120 см, длина 1–6,5 м).')
      return
    }
    if (!Number.isFinite(q) || q <= 0) {
      setError('Количество брёвен должно быть больше нуля.')
      return
    }
    const volume = lineVolume(d, length, q)
    if (volume == null) {
      setError('Не удалось посчитать объём.')
      return
    }
    setError('')
    const existing = lines.findIndex((line) => line.diameter === d && line.length === length)
    if (existing >= 0) {
      const copy = [...lines]
      const old = copy[existing]
      copy[existing] = { ...old, qty: old.qty + q, volume: round3(old.volume + volume) }
      onChange(copy)
    } else {
      onChange([...lines, { diameter: d, length, qty: q, volume }])
    }
    saveLastInput({ diameter: String(d), length, qty: String(q) })
  }

  function startEdit(index: number) {
    const line = lines[index]
    if (!line) return
    setEditingIndex(index)
    setEditQty(String(line.qty))
    setEditError('')
  }

  function cancelEdit() {
    setEditingIndex(null)
    setEditQty('')
    setEditError('')
  }

  function saveEdit(index: number) {
    const line = lines[index]
    if (!line) return
    const newQty = Math.round(normalizeNumber(editQty))
    if (!Number.isFinite(newQty) || newQty <= 0) {
      setEditError('Количество должно быть больше нуля.')
      return
    }
    const volume = lineVolume(line.diameter, line.length, newQty)
    if (volume == null) {
      setEditError('Не удалось посчитать объём.')
      return
    }
    onChange(lines.map((item, i) => (i === index ? { ...item, qty: newQty, volume } : item)))
    saveLastInput({ diameter: String(line.diameter), length: line.length, qty: String(newQty) })
    cancelEdit()
  }

  function removeLine(index: number) {
    onChange(lines.filter((_, i) => i !== index))
    if (editingIndex === index) cancelEdit()
    else if (editingIndex !== null && editingIndex > index) setEditingIndex(editingIndex - 1)
  }

  return (
    <>
      <Card>
        <div className="form-stack">
          <div className="grid-3">
            <Field label="Диаметр, см">
              <input
                className="input input-lg"
                inputMode="numeric"
                value={diameter}
                onChange={(e) => setDiameter(e.target.value)}
              />
            </Field>
            <Field label="Длина, м">
              <select className="input input-lg" value={length} onChange={(e) => setLength(Number(e.target.value))}>
                {LOG_LENGTHS.map((value) => (
                  <option key={value} value={value}>
                    {String(value).replace('.', ',')}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Кол-во, шт.">
              <input
                className="input input-lg"
                inputMode="numeric"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </Field>
          </div>

          <div className="quick-chips">
            <div className="quick-chips-row">
              <span className="quick-chips-label">Ø</span>
              {quickDiameters.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`chip${d === value ? ' active' : ''}`}
                  onClick={() => setDiameter(String(value))}
                >
                  {value}
                </button>
              ))}
            </div>
            <div className="quick-chips-row">
              <span className="quick-chips-label">Длина</span>
              {quickLengths.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`chip${length === value ? ' active' : ''}`}
                  onClick={() => setLength(value)}
                >
                  {String(value).replace('.', ',')}
                </button>
              ))}
            </div>
          </div>

          <div className="calc-preview">
            <div>
              <span className="muted">Одно бревно</span>
              <strong>{one == null ? '—' : `${fmtVol(one)} м³`}</strong>
            </div>
            <div>
              <span className="muted">Строка</span>
              <strong>{computed == null ? '—' : `${fmtVol(computed)} м³`}</strong>
            </div>
          </div>

          <Button variant="secondary" block onClick={addLine}>
            + Добавить размер
          </Button>
          {children}
          <div className="field-hint">Объём считается по ГОСТ 2708-75. Диаметр — в верхнем отрубе.</div>
          {error ? <div className="form-error">{error}</div> : null}
          {externalError ? <div className="form-error">{externalError}</div> : null}
        </div>
      </Card>

      <section className="section">
        <div className="section-head">
          <h2>Добавленные размеры</h2>
          <span className="muted">{lines.length}</span>
        </div>
        {lines.length === 0 ? (
          <Card>
            <div className="muted">Пока пусто. Введите размер и количество, затем нажмите «Добавить размер».</div>
          </Card>
        ) : (
          <Card className="list-card">
            <div className="muted section-note">Ошиблись с количеством — нажмите карандаш, чтобы исправить.</div>
            {lines.map((line, index) => {
              const lineKey = `${line.diameter}:${line.length}`
              if (editingIndex === index) {
                const previewVolume = previewActive
                  ? lineVolume(line.diameter, line.length, previewQty!)
                  : null
                return (
                  <div key={lineKey} className="line-edit">
                    <div className="line-edit-head">
                      <strong>
                        Ø{line.diameter} × {String(line.length).replace('.', ',')} м
                      </strong>
                      <span className="muted">{previewVolume == null ? '—' : `${fmtVol(previewVolume)} м³`}</span>
                    </div>
                    <div className="line-edit-controls">
                      <input
                        className="input line-qty-input"
                        inputMode="numeric"
                        autoFocus
                        value={editQty}
                        aria-label="Количество брёвен"
                        onChange={(e) => {
                          setEditQty(e.target.value)
                          setEditError('')
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            saveEdit(index)
                          }
                          if (e.key === 'Escape') cancelEdit()
                        }}
                      />
                      <span className="muted">шт.</span>
                      <button
                        type="button"
                        className="btn btn-primary btn-icon"
                        onClick={() => saveEdit(index)}
                        aria-label="Сохранить количество"
                      >
                        <IconCheck size={18} />
                      </button>
                      <button type="button" className="btn btn-secondary btn-icon" onClick={cancelEdit} aria-label="Отмена">
                        ×
                      </button>
                    </div>
                    {editError ? <div className="form-error form-error-inline">{editError}</div> : null}
                  </div>
                )
              }
              return (
                <div key={lineKey} className="line-row">
                  <div>
                    <strong>
                      Ø{line.diameter} × {String(line.length).replace('.', ',')} м
                    </strong>
                    <div className="muted">{fmt(line.qty, 0)} шт.</div>
                  </div>
                  <div className="line-row-right">
                    <strong>{fmtVol(line.volume)} м³</strong>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => startEdit(index)}
                      aria-label="Изменить количество"
                    >
                      <IconEdit size={18} />
                    </button>
                    <button type="button" className="icon-btn danger" onClick={() => removeLine(index)} aria-label="Удалить строку">
                      <IconTrash size={18} />
                    </button>
                  </div>
                </div>
              )
            })}
            <div className="line-total">
              <span>Итого</span>
              <strong>
                {fmt(totalQty, 0)} шт. · {fmtVol(totalVolume)} м³
              </strong>
            </div>
          </Card>
        )}
      </section>
    </>
  )
}

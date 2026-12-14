import { useState } from 'react'

export interface Option {
  id: number
  name: string
}

export function SelectWithAdd({
  label,
  value,
  options,
  onChange,
  onAdd,
}: {
  label: string
  value: number | ''
  options: Option[]
  onChange: (id: number) => void
  onAdd: (name: string) => Promise<number>
}) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  async function add() {
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setBusy(true)
    try {
      const id = await onAdd(trimmed)
      onChange(id)
      setName('')
      setAdding(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {adding ? (
        <div className="select-add-row">
          <input
            className="input"
            autoFocus
            value={name}
            placeholder="Название"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void add()
              }
              if (e.key === 'Escape') setAdding(false)
            }}
          />
          <button type="button" className="btn btn-primary btn-icon" disabled={busy} onClick={() => void add()}>
            OK
          </button>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setAdding(false)}>
            ×
          </button>
        </div>
      ) : (
        <div className="select-add-row">
          <select className="input" value={value} onChange={(e) => onChange(Number(e.target.value))}>
            {value === '' ? (
              <option value="" disabled>
                Выберите…
              </option>
            ) : null}
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-secondary btn-icon" onClick={() => setAdding(true)} aria-label={`Добавить: ${label}`}>
            +
          </button>
        </div>
      )}
    </div>
  )
}

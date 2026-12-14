import { useState } from 'react'
import type { ReactNode } from 'react'
import { db } from '../db'
import { useLiveQuery } from 'dexie-react-hooks'
import { Button, Card, Field } from './ui'
import { SelectWithAdd } from './SelectWithAdd'

export interface StackFormValue {
  number: string
  warehouseId: number | ''
  speciesId: number | ''
  assortmentId: number | ''
  plot: string
  lesoseka: string
  note: string
}

export function StackForm({
  initial,
  submitLabel,
  onSubmit,
  extra,
}: {
  initial?: Partial<StackFormValue>
  submitLabel: string
  onSubmit: (value: StackFormValue) => Promise<void>
  extra?: ReactNode
}) {
  const species = useLiveQuery(() => db.species.toArray(), []) ?? []
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? []
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? []

  const [value, setValue] = useState<StackFormValue>({
    number: initial?.number ?? '',
    warehouseId: initial?.warehouseId ?? '',
    speciesId: initial?.speciesId ?? '',
    assortmentId: initial?.assortmentId ?? '',
    plot: initial?.plot ?? '',
    lesoseka: initial?.lesoseka ?? '',
    note: initial?.note ?? '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function patch(part: Partial<StackFormValue>) {
    setValue((prev) => ({ ...prev, ...part }))
  }

  async function submit() {
    if (busy) return
    if (!value.number.trim()) {
      setError('Укажите номер штабеля.')
      return
    }
    if (!value.warehouseId || !value.speciesId || !value.assortmentId) {
      setError('Выберите склад, породу и сортимент.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await onSubmit(value)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить штабель.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form-stack">
      <Card>
        <div className="form-stack">
          <Field label="Номер штабеля">
            <input
              className="input input-lg"
              value={value.number}
              inputMode="text"
              placeholder="Например, 12"
              onChange={(e) => patch({ number: e.target.value })}
            />
          </Field>

          <SelectWithAdd
            label="Склад"
            value={value.warehouseId}
            options={warehouses.filter((w) => w.id !== undefined).map((w) => ({ id: w.id!, name: w.name }))}
            onChange={(id) => patch({ warehouseId: id })}
            onAdd={async (name) => db.warehouses.add({ name })}
          />
          <SelectWithAdd
            label="Порода"
            value={value.speciesId}
            options={species.filter((s) => s.id !== undefined).map((s) => ({ id: s.id!, name: s.name }))}
            onChange={(id) => patch({ speciesId: id })}
            onAdd={async (name) => db.species.add({ name })}
          />
          <SelectWithAdd
            label="Сортимент"
            value={value.assortmentId}
            options={assortments.filter((a) => a.id !== undefined).map((a) => ({ id: a.id!, name: a.name }))}
            onChange={(id) => patch({ assortmentId: id })}
            onAdd={async (name) => db.assortments.add({ name })}
          />

          <div className="grid-2">
            <Field label="Квартал" hint="необязательно">
              <input className="input" value={value.plot} onChange={(e) => patch({ plot: e.target.value })} />
            </Field>
            <Field label="Лесосека / делянка" hint="необязательно">
              <input className="input" value={value.lesoseka} onChange={(e) => patch({ lesoseka: e.target.value })} />
            </Field>
          </div>

          <Field label="Примечание" hint="необязательно">
            <textarea
              className="input textarea"
              rows={2}
              value={value.note}
              onChange={(e) => patch({ note: e.target.value })}
            />
          </Field>

          {error ? <div className="form-error">{error}</div> : null}

          <Button block disabled={busy} onClick={() => void submit()}>
            {busy ? 'Сохранение…' : submitLabel}
          </Button>
        </div>
      </Card>
      {extra}
    </div>
  )
}

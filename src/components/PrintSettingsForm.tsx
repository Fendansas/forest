import { useState } from 'react'
import { Button, Card, Field } from './ui'
import { setSetting } from '../db'

export interface PrintSettingsValue {
  leskhoz: string
  lesnichestvo: string
  master: string
}

export function PrintSettingsForm({ initial }: { initial: PrintSettingsValue }) {
  const [leskhoz, setLeskhoz] = useState(initial.leskhoz)
  const [lesnichestvo, setLesnichestvo] = useState(initial.lesnichestvo)
  const [master, setMaster] = useState(initial.master)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    try {
      await setSetting('print.leskhoz', leskhoz.trim())
      await setSetting('print.lesnichestvo', lesnichestvo.trim())
      await setSetting('print.master', master.trim())
      setMessage('Сохранено.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <div className="form-stack">
        <Field label="Лесхоз" hint="например, Щучинский лесхоз">
          <input className="input" value={leskhoz} onChange={(e) => setLeskhoz(e.target.value)} />
        </Field>
        <Field label="Лесничество" hint="например, Озерское лесничество">
          <input className="input" value={lesnichestvo} onChange={(e) => setLesnichestvo(e.target.value)} />
        </Field>
        <Field label="Мастер леса" hint="ФИО для подписи">
          <input className="input" value={master} onChange={(e) => setMaster(e.target.value)} />
        </Field>
        <Button variant="secondary" block disabled={busy} onClick={() => void save()}>
          {busy ? 'Сохранение…' : 'Сохранить реквизиты'}
        </Button>
        {message ? <div className="muted small-note">{message}</div> : null}
      </div>
    </Card>
  )
}

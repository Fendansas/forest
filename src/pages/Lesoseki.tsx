import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { PrintHeader } from '../components/PrintHeader'
import { Button, Card, Field, LinkButton, PageHead, Stat } from '../components/ui'
import { EMPTY } from '../constants'
import { db } from '../db'
import { exportSheets } from '../exportExcel'
import { usePrintSettings } from '../print'
import { inVolume, stockOf } from '../stock'
import type { Movement } from '../types'
import { fileStamp, fmt, fmtVol, formatDate, plural, round3, todayISO } from '../utils'

function yearStart(): string {
  const d = new Date()
  return `${d.getFullYear()}-01-01`
}

export default function Lesoseki() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const printSettings = usePrintSettings()

  const [from, setFrom] = useState(yearStart())
  const [to, setTo] = useState(todayISO())
  const [generatedAt] = useState(() => new Date().toLocaleString('ru-RU'))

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

  const groups = useMemo(() => {
    const map = new Map<
      string,
      { lesoseka: string; stacks: number; inVolume: number; outVolume: number; stock: number; qty: number }
    >()
    for (const stack of stacks) {
      if (stack.archived) continue
      const key = (stack.lesoseka ?? '').trim()
      const label = key || 'Без лесосеки'
      const group =
        map.get(label) ?? { lesoseka: label, stacks: 0, inVolume: 0, outVolume: 0, stock: 0, qty: 0 }
      group.stacks += 1
      const stock = stockByStack.get(stack.id!) ?? { volume: 0, qty: 0 }
      group.stock += stock.volume
      group.qty += stock.qty
      for (const movement of byStack.get(stack.id!) ?? []) {
        if (from && movement.date < from) continue
        if (to && movement.date > to) continue
        if (movement.type === 'in') group.inVolume += inVolume(movement)
        else if (movement.type === 'out') group.outVolume += movement.volume
      }
      map.set(label, group)
    }
    return [...map.values()].sort((a, b) => a.lesoseka.localeCompare(b.lesoseka, 'ru', { numeric: true }))
  }, [stacks, byStack, stockByStack, from, to])

  const totalIn = round3(groups.reduce((sum, group) => sum + group.inVolume, 0))
  const totalOut = round3(groups.reduce((sum, group) => sum + group.outVolume, 0))
  const totalStock = round3(groups.reduce((sum, group) => sum + group.stock, 0))
  const totalQty = groups.reduce((sum, group) => sum + group.qty, 0)

  const periodLabel =
    from || to
      ? `Период: ${from ? formatDate(from) : 'начало'} — ${to ? formatDate(to) : 'сегодня'}`
      : 'За всё время'

  async function exportExcel() {
    await exportSheets(
      [
        {
          name: 'Лесосеки',
          rows: groups.map((group) => ({
            'Лесосека': group.lesoseka,
            'Штабелей': group.stacks,
            'Заготовлено, м³': round3(group.inVolume),
            'Вывезено, м³': round3(group.outVolume),
            'Остаток, м³': round3(group.stock),
            'Кол-во, шт.': group.qty,
          })),
        },
      ],
      `lesnoy-sklad-lesoseki-${fileStamp()}.xlsx`,
    )
  }

  return (
    <div className="page">
      <div className="no-print">
        <PageHead
          title="Сводка по лесосекам"
          subtitle="Заготовлено, вывезено, осталось"
          back={
            <LinkButton to="/reports" variant="ghost" small className="back-btn" aria-label="Назад">
              <IconBack size={22} />
            </LinkButton>
          }
          right={
            <Button variant="secondary" small onClick={() => window.print()}>
              Печать
            </Button>
          }
        />
      </div>

      <Card className="no-print">
        <div className="form-stack">
          <div className="grid-2">
            <Field label="Период с">
              <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="по">
              <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          <div className="row-gap">
            <Button
              variant="secondary"
              small
              onClick={() => {
                setFrom(yearStart())
                setTo(todayISO())
              }}
            >
              Текущий год
            </Button>
            <Button
              variant="ghost"
              small
              onClick={() => {
                setFrom('')
                setTo('')
              }}
            >
              Весь период
            </Button>
            <Button variant="secondary" small onClick={() => void exportExcel()}>
              Excel
            </Button>
          </div>
        </div>
      </Card>

      <Card className="act-card">
        <PrintHeader settings={printSettings} title="Сводка по лесосекам" subtitle={periodLabel} />

        <div className="stats-grid">
          <Stat label="Заготовлено" value={fmtVol(totalIn)} unit="м³" tone="green" />
          <Stat label="Вывезено" value={fmtVol(totalOut)} unit="м³" tone="amber" />
          <Stat label="Остаток" value={fmtVol(totalStock)} unit="м³" tone="blue" />
          <Stat label="Кол-во" value={fmt(totalQty, 0)} unit="шт." />
        </div>

        <div className="muted report-note">
          Заготовлено и вывезено — за выбранный период; остаток — текущий, с учётом всех операций и инвентаризаций.
        </div>

        {groups.length === 0 ? (
          <div className="muted">Нет данных за выбранный период.</div>
        ) : (
          <div className="lesoseka-list">
            {groups.map((group) => (
              <div key={group.lesoseka} className="lesoseka-card">
                <div className="lesoseka-head">
                  <div>
                    <div className="lesoseka-name">{group.lesoseka}</div>
                    <div className="muted">
                      {group.stacks} {plural(group.stacks, 'штабель', 'штабеля', 'штабелей')}
                    </div>
                  </div>
                  <div className="lesoseka-stock">{fmtVol(group.stock)} м³</div>
                </div>
                <div className="lesoseka-metrics">
                  <div>
                    <span className="muted">Заготовлено</span>
                    <strong>{fmtVol(group.inVolume)} м³</strong>
                  </div>
                  <div>
                    <span className="muted">Вывезено</span>
                    <strong>{fmtVol(group.outVolume)} м³</strong>
                  </div>
                  <div>
                    <span className="muted">Остаток</span>
                    <strong>{fmtVol(group.stock)} м³</strong>
                  </div>
                  <div>
                    <span className="muted">Кол-во</span>
                    <strong>{fmt(group.qty, 0)} шт.</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="act-signatures">
          <div className="signature-line">
            {printSettings.master ? `${printSettings.master} (мастер леса)` : 'Мастер леса'}
          </div>
          <div className="signature-line">Проверил</div>
        </div>

        <div className="print-footer print-only">Сформировано: {generatedAt}</div>
      </Card>

      <div className="bottom-space" />
    </div>
  )
}

import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { PrintHeader } from '../components/PrintHeader'
import { Button, Card, LinkButton, PageHead } from '../components/ui'
import { EMPTY } from '../constants'
import { db } from '../db'
import { usePrintSettings } from '../print'
import { stockOf } from '../stock'
import type { Movement } from '../types'
import { fmt, fmtVol, formatDate, todayISO } from '../utils'

export default function StockActPage() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const species = useLiveQuery(() => db.species.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? EMPTY
  const printSettings = usePrintSettings()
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

  const rows = stacks
    .filter((stack) => !stack.archived)
    .map((stack) => ({
      stack,
      stock: stockOf(byStack.get(stack.id!) ?? EMPTY),
    }))
    .filter((row) => row.stock.volume > 0.0005)
    .sort((a, b) => a.stack.number.localeCompare(b.stack.number, 'ru', { numeric: true }))

  const totalVolume = rows.reduce((sum, row) => sum + row.stock.volume, 0)
  const totalQty = rows.reduce((sum, row) => sum + row.stock.qty, 0)

  return (
    <div className="page">
      <div className="no-print">
        <PageHead
          title="Ведомость остатков"
          subtitle="Печатная форма"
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

      <Card className="act-card">
        <PrintHeader
          settings={printSettings}
          title="Ведомость остатков древесины"
          subtitle={`на ${formatDate(todayISO())}`}
        />

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Штабель / порода / склад</th>
                <th className="num">Кол-во, шт.</th>
                <th className="num">Объём, м³</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ stack, stock }) => (
                <tr key={stack.id}>
                  <td>
                    <div>
                      № {stack.number} · {species.find((item) => item.id === stack.speciesId)?.name ?? '—'}
                    </div>
                    <div className="muted table-sub">
                      {assortments.find((item) => item.id === stack.assortmentId)?.name ?? '—'} ·{' '}
                      {warehouses.find((item) => item.id === stack.warehouseId)?.name ?? '—'}
                    </div>
                  </td>
                  <td className="num">{fmt(stock.qty, 0)}</td>
                  <td className="num">{fmtVol(stock.volume)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="act-totals">
          <div>
            Итого: <strong>{fmt(totalQty, 0)} шт. · {fmtVol(totalVolume)} м³</strong>
          </div>
        </div>

        <div className="act-signatures">
          <div className="signature-line">
            {printSettings.master ? `${printSettings.master} (мастер леса)` : 'Мастер леса'}
          </div>
          <div className="signature-line">Проверил</div>
        </div>

        <div className="print-footer print-only">Сформировано: {generatedAt}</div>
      </Card>

      <div className="no-print muted small-note">
        Для печати или сохранения в PDF нажмите «Печать» и выберите принтер или «Сохранить как PDF».
      </div>

      <div className="bottom-space" />
    </div>
  )
}

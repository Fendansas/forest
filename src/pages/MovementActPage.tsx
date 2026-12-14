import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { PrintHeader } from '../components/PrintHeader'
import { Button, Card, LinkButton, PageHead } from '../components/ui'
import { db } from '../db'
import { usePrintSettings } from '../print'
import { fmt, fmtVol, formatDate, round3 } from '../utils'

export default function MovementActPage() {
  const { id } = useParams()
  const movementId = Number(id)
  const movement = useLiveQuery(() => db.movements.get(movementId), [movementId])
  const stack = useLiveQuery(async () => {
    if (!movement) return null
    return (await db.stacks.get(movement.stackId)) ?? null
  }, [movement])
  const species = useLiveQuery(() => db.species.toArray(), []) ?? []
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? []
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? []
  const printSettings = usePrintSettings()
  const [generatedAt] = useState(() => new Date().toLocaleString('ru-RU'))

  if (movement === undefined) return <div className="page muted">Загрузка…</div>
  if (!movement) {
    return (
      <div className="page">
        <PageHead
          title="Операция не найдена"
          back={
            <LinkButton to="/operations" variant="ghost" small>
              <IconBack size={22} />
            </LinkButton>
          }
        />
      </div>
    )
  }
  if (stack === undefined) return <div className="page muted">Загрузка…</div>

  if (!stack || movement.type !== 'in' || !movement.lines?.length) {
    return (
      <div className="page">
        <PageHead
          title="Акт недоступен"
          back={
            <LinkButton to={`/stacks/${movement.stackId}`} variant="ghost" small>
              <IconBack size={22} />
            </LinkButton>
          }
        />
        <Card>
          <div className="muted">Печатный акт можно сформировать только для прихода с размерами брёвен.</div>
        </Card>
      </div>
    )
  }

  const totalVolume = round3(movement.lines.reduce((sum, line) => sum + line.volume, 0))
  const totalQty = movement.lines.reduce((sum, line) => sum + line.qty, 0)
  const warehouseName = warehouses.find((item) => item.id === stack.warehouseId)?.name ?? '—'
  const speciesName = species.find((item) => item.id === stack.speciesId)?.name ?? '—'
  const assortmentName = assortments.find((item) => item.id === stack.assortmentId)?.name ?? '—'

  return (
    <div className="page">
      <div className="no-print">
        <PageHead
          title="Акт прихода"
          subtitle={`Штабель № ${stack.number} · ${formatDate(movement.date)}`}
          back={
            <LinkButton to={`/stacks/${stack.id}`} variant="ghost" small className="back-btn" aria-label="Назад">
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
          title="Акт приёма древесины"
          subtitle={`Штабель № ${stack.number} · ${formatDate(movement.date)}`}
        />

        <div className="act-meta">
          <div>
            <span className="muted">Склад:</span> {warehouseName}
          </div>
          <div>
            <span className="muted">Порода:</span> {speciesName} · <span className="muted">Сортимент:</span>{' '}
            {assortmentName}
          </div>
          {stack.plot ? (
            <div>
              <span className="muted">Квартал:</span> {stack.plot}
            </div>
          ) : null}
          {stack.lesoseka ? (
            <div>
              <span className="muted">Лесосека:</span> {stack.lesoseka}
            </div>
          ) : null}
          {movement.note ? (
            <div>
              <span className="muted">Примечание:</span> {movement.note}
            </div>
          ) : null}
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Ø, см</th>
                <th>Длина, м</th>
                <th className="num">Кол-во, шт.</th>
                <th className="num">Объём, м³</th>
              </tr>
            </thead>
            <tbody>
              {movement.lines.map((line, index) => (
                <tr key={`${line.diameter}:${line.length}:${index}`}>
                  <td>{line.diameter}</td>
                  <td>{String(line.length).replace('.', ',')}</td>
                  <td className="num">{fmt(line.qty, 0)}</td>
                  <td className="num">{fmtVol(line.volume)}</td>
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
          <div className="signature-line">Сдал / принял</div>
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

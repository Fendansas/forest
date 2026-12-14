import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack } from '../components/Icons'
import { PrintHeader } from '../components/PrintHeader'
import { Button, Card, LinkButton, PageHead } from '../components/ui'
import { db } from '../db'
import { usePrintSettings } from '../print'
import { fmtVol, formatDate } from '../utils'

export default function InventorySessionPage() {
  const { id } = useParams()
  const sessionId = Number(id)
  const session = useLiveQuery(() => db.inventorySessions.get(sessionId), [sessionId])
  const printSettings = usePrintSettings()
  const [generatedAt] = useState(() => new Date().toLocaleString('ru-RU'))

  if (session === undefined) return <div className="page muted">Загрузка…</div>
  if (!session) {
    return (
      <div className="page">
        <PageHead
          title="Акт не найден"
          back={
            <LinkButton to="/inventory" variant="ghost" small>
              <IconBack size={22} />
            </LinkButton>
          }
        />
      </div>
    )
  }

  const shortage = session.items
    .filter((item) => item.diff < 0)
    .reduce((sum, item) => sum + Math.abs(item.diff), 0)
  const surplus = session.items.filter((item) => item.diff > 0).reduce((sum, item) => sum + item.diff, 0)

  return (
    <div className="page">
      <div className="no-print">
        <PageHead
          title="Акт инвентаризации"
          subtitle={`${session.warehouseName} · ${formatDate(session.date)}`}
          back={
            <LinkButton to="/inventory" variant="ghost" small className="back-btn" aria-label="Назад">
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
        <PrintHeader settings={printSettings} title="Акт инвентаризации древесины" />
        <div className="act-meta">
          <div>
            <span className="muted">Склад:</span> {session.warehouseName}
          </div>
          <div>
            <span className="muted">Дата:</span> {formatDate(session.date)}
          </div>
          {session.note ? (
            <div>
              <span className="muted">Примечание:</span> {session.note}
            </div>
          ) : null}
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Штабель / порода</th>
                <th className="num">Учёт → факт, м³</th>
                <th className="num">Разница, м³</th>
              </tr>
            </thead>
            <tbody>
              {session.items.map((item) => (
                <tr key={item.stackId}>
                  <td>
                    <div>№ {item.stackNumber}</div>
                    <div>{item.speciesName}</div>
                    <div className="muted table-sub">{item.assortmentName}</div>
                  </td>
                  <td className="num">
                    {fmtVol(item.bookVolume)} → {fmtVol(item.actualVolume)}
                  </td>
                  <td className={`num${item.diff < 0 ? ' text-red' : item.diff > 0 ? ' text-green' : ''}`}>
                    {item.diff > 0 ? '+' : item.diff < 0 ? '−' : ''}
                    {fmtVol(Math.abs(item.diff))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="act-totals">
          <div>
            Учёт: <strong>{fmtVol(session.totalBook)} м³</strong>
          </div>
          <div>
            Факт: <strong>{fmtVol(session.totalActual)} м³</strong>
          </div>
          <div>
            Разница:{' '}
            <strong>
              {session.totalDiff > 0 ? '+' : session.totalDiff < 0 ? '−' : ''}
              {fmtVol(Math.abs(session.totalDiff))} м³
            </strong>
          </div>
          <div>
            Недостача: <strong>{fmtVol(shortage)} м³</strong> · Излишек:{' '}
            <strong>{fmtVol(surplus)} м³</strong>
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

import { fmt, fmtVol } from '../../utils'

export interface BarRow {
  id: string | number
  label: string
  volume: number
  qty: number
  extra?: string
}

export function StockBars({ rows, emptyText }: { rows: BarRow[]; emptyText: string }) {
  if (rows.length === 0) return <div className="muted">{emptyText}</div>
  const max = Math.max(1, ...rows.map((row) => row.volume))

  return (
    <div className="hb-list">
      {rows.map((row) => (
        <div key={row.id} className="hb-row">
          <div className="hb-head">
            <span>{row.label}</span>
            <span className="hb-value">{fmtVol(row.volume)} м³</span>
          </div>
          <div className="hb-bar">
            <div className="hb-fill" style={{ width: `${Math.max(3, (row.volume / max) * 100)}%` }} />
          </div>
          <div className="hb-sub">
            {fmt(row.qty, 0)} шт.
            {row.extra ? ` · ${row.extra}` : ''}
          </div>
        </div>
      ))}
    </div>
  )
}

import { Link } from 'react-router-dom'
import type { Stack, StockInfo } from '../types'
import { fmt, fmtVol, formatDate } from '../utils'

export default function StackCard({
  stack,
  stock,
  warehouse,
  species,
  assortment,
}: {
  stack: Stack
  stock: StockInfo
  warehouse?: string
  species?: string
  assortment?: string
}) {
  const negative = stock.volume < -0.0005
  return (
    <Link to={`/stacks/${stack.id}`} className="card stack-card">
      <div className="stack-card-top">
        <div className="stack-number">№ {stack.number}</div>
        <div className={`stack-volume${negative ? ' negative' : ''}`}>
          {fmtVol(stock.volume)} <span>м³</span>
        </div>
      </div>
      <div className="stack-meta">
        <span>{species ?? 'Порода'}</span>
        <span className="dot">·</span>
        <span>{assortment ?? 'Сортимент'}</span>
        {warehouse ? (
          <>
            <span className="dot">·</span>
            <span>{warehouse}</span>
          </>
        ) : null}
      </div>
      <div className="stack-sub">
        <span>{stock.qty > 0 ? `${fmt(stock.qty, 0)} шт.` : 'без штучного остатка'}</span>
        {stack.plot ? <span>кв. {stack.plot}</span> : null}
        {stack.lesoseka ? <span>лесосека {stack.lesoseka}</span> : null}
        <span>создан {formatDate(stack.createdAt)}</span>
      </div>
    </Link>
  )
}

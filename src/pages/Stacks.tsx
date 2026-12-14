import { EMPTY } from '../constants'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { stockOf } from '../stock'
import type { Movement, StockInfo } from '../types'
import StackCard from '../components/StackCard'
import { Empty, LinkButton, PageHead } from '../components/ui'

const SORT_KEY = 'forest-stack-sort'
type SortMode = 'new' | 'old'

export default function Stacks() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const species = useLiveQuery(() => db.species.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? EMPTY

  const [query, setQuery] = useState('')
  const [warehouseId, setWarehouseId] = useState<'all' | number>('all')
  const [speciesId, setSpeciesId] = useState<'all' | number>('all')
  const [assortmentId, setAssortmentId] = useState<'all' | number>('all')
  const [showEmpty, setShowEmpty] = useState(true)
  const [sort, setSort] = useState<SortMode>(() => (localStorage.getItem(SORT_KEY) === 'old' ? 'old' : 'new'))

  function changeSort(next: SortMode) {
    setSort(next)
    localStorage.setItem(SORT_KEY, next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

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
    const map = new Map<number, StockInfo>()
    for (const stack of stacks) {
      if (stack.id === undefined) continue
      map.set(stack.id, stockOf(byStack.get(stack.id) ?? EMPTY))
    }
    return map
  }, [stacks, byStack])

  const filtered = stacks
    .filter((s) => !s.archived)
    .filter((s) => (warehouseId === 'all' ? true : s.warehouseId === warehouseId))
    .filter((s) => (speciesId === 'all' ? true : s.speciesId === speciesId))
    .filter((s) => (assortmentId === 'all' ? true : s.assortmentId === assortmentId))
    .filter((s) => {
      if (!showEmpty && (stockByStack.get(s.id!)?.volume ?? 0) <= 0.0005) return false
      const q = query.trim().toLowerCase()
      if (!q) return true
      return [s.number, s.plot, s.lesoseka, s.note]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
    })
    .sort((a, b) => {
      const byDate = (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
      if (byDate !== 0) return sort === 'new' ? -byDate : byDate
      return b.number.localeCompare(a.number, 'ru', { numeric: true })
    })

  return (
    <div className="page">
      <PageHead
        title="Штабели"
        subtitle={`${filtered.length} из ${stacks.length}`}
        right={
          <LinkButton to="/inventory" variant="secondary" small>
            Инвентаризация
          </LinkButton>
        }
      />

      <div className="filters">
        <input
          className="input"
          value={query}
          placeholder="Поиск: номер, квартал, лесосека…"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="filter-row">
          <select
            className="input"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          >
            <option value="all">Все склады</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={speciesId}
            onChange={(e) => setSpeciesId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          >
            <option value="all">Все породы</option>
            {species.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={assortmentId}
            onChange={(e) => setAssortmentId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          >
            <option value="all">Все сортименты</option>
            {assortments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="segmented" role="group" aria-label="Сортировка штабелей">
          <button
            type="button"
            className={sort === 'new' ? 'active' : ''}
            aria-pressed={sort === 'new'}
            onClick={() => changeSort('new')}
          >
            Сначала новые
          </button>
          <button
            type="button"
            className={sort === 'old' ? 'active' : ''}
            aria-pressed={sort === 'old'}
            onClick={() => changeSort('old')}
          >
            Сначала старые
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />
          <span>Показывать пустые штабели</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <Empty
          icon="🌲"
          title="Штабелей нет"
          text="Создайте первый штабель — или измените фильтры."
          action={<LinkButton to="/stacks/new">Создать штабель</LinkButton>}
        />
      ) : (
        <div className="stack-list">
          {filtered.map((stack) => (
            <StackCard
              key={stack.id}
              stack={stack}
              stock={stockByStack.get(stack.id!) ?? { volume: 0, qty: 0 }}
              warehouse={warehouses.find((w) => w.id === stack.warehouseId)?.name}
              species={species.find((s) => s.id === stack.speciesId)?.name}
              assortment={assortments.find((a) => a.id === stack.assortmentId)?.name}
            />
          ))}
        </div>
      )}

      <div className="fab-wrap">
        <Link to="/stacks/new" className="fab" aria-label="Новый штабель">
          +
        </Link>
      </div>
    </div>
  )
}

import { EMPTY } from '../constants'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getSetting } from '../db'
import { stockOf } from '../stock'
import { addDays, isOverdue, isToday } from '../tasks'
import type { Movement, StockInfo } from '../types'
import StackCard from '../components/StackCard'
import { Card, Empty, LinkButton } from '../components/ui'
import { fmt, fmtVol, formatDate, plural, todayISO } from '../utils'

export default function Home() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const species = useLiveQuery(() => db.species.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? EMPTY
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? EMPTY
  const demo = useLiveQuery(() => getSetting('demoData'), [])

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

  const active = stacks.filter((s) => !s.archived)
  const total = active.reduce((sum, s) => sum + (stockByStack.get(s.id!)?.volume ?? 0), 0)
  const positions = active.filter((s) => (stockByStack.get(s.id!)?.volume ?? 0) > 0.0005).length

  const speciesName = (id: number) => species.find((s) => s.id === id)?.name
  const assortmentName = (id: number) => assortments.find((a) => a.id === id)?.name
  const warehouseName = (id: number) => warehouses.find((w) => w.id === id)?.name

  const byAssortment = assortments
    .map((assortment) => {
      let volume = 0
      let qty = 0
      for (const stack of active) {
        if (stack.assortmentId !== assortment.id) continue
        const stock = stockByStack.get(stack.id!)
        if (!stock) continue
        volume += stock.volume
        qty += stock.qty
      }
      return { id: assortment.id!, name: assortment.name, volume, qty }
    })
    .filter((row) => row.volume > 0.0005)
    .sort((a, b) => b.volume - a.volume)

  const maxAssortment = byAssortment[0]?.volume ?? 1

  const recentStacks = active
    .map((stack) => ({ stack, stock: stockByStack.get(stack.id!) ?? { volume: 0, qty: 0 } }))
    .sort((a, b) => (b.stack.createdAt ?? '').localeCompare(a.stack.createdAt ?? ''))
    .slice(0, 5)

  const today = todayISO()
  const openTasks = tasks.filter((task) => task.status === 'open')
  const overdueCount = openTasks.filter((task) => isOverdue(task, today)).length
  const todayCount = openTasks.filter((task) => isToday(task, today)).length
  const weekEnd = addDays(today, 7)
  const upcomingCount = openTasks.filter(
    (task) => task.dueDate && task.dueDate > today && task.dueDate <= weekEnd,
  ).length
  const topTasks = openTasks
    .filter((task) => task.dueDate && task.dueDate <= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3)

  return (
    <div className="page">
      <section className="hero">
        <div className="hero-label">Всего на складах</div>
        <div className="hero-value">
          {fmtVol(total)}
          <span>м³</span>
        </div>
        <div className="hero-meta">
          {active.length} {plural(active.length, 'штабель', 'штабеля', 'штабелей')} · {positions}{' '}
          {plural(positions, 'позиция', 'позиции', 'позиций')} с остатком
        </div>
        <div className="hero-actions">
          <LinkButton to="/stacks/new" className="hero-button">
            + Новый штабель
          </LinkButton>
          <LinkButton to="/inventory" className="hero-button hero-button-secondary">
            Инвентаризация
          </LinkButton>
        </div>
      </section>

      {demo === '1' ? (
        <Card className="demo-banner">
          <div>
            <strong>Это демо-данные.</strong> Попробуйте всё, а затем очистите их в настройках.
          </div>
          <Link to="/settings" className="demo-link">
            Настройки →
          </Link>
        </Card>
      ) : null}

      <Card className="home-tasks">
        <div className="section-head">
          <h2>Задачи</h2>
          <Link to="/tasks" className="section-link">
            Все →
          </Link>
        </div>
        <div className="home-task-counts">
          <span className={overdueCount ? 'text-red' : 'muted'}>Просрочено: {overdueCount}</span>
          <span>Сегодня: {todayCount}</span>
          <span className="muted">На неделю: {upcomingCount}</span>
        </div>
        {topTasks.length > 0 ? (
          <div className="home-task-list">
            {topTasks.map((task) => (
              <Link key={task.id} to="/tasks" className="home-task-row">
                <span className={`task-priority priority-${task.priority}`} />
                <span className="home-task-title">{task.title}</span>
                <span className={isOverdue(task, today) ? 'text-red' : 'muted'}>
                  {formatDate(task.dueDate)}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="muted">На сегодня задач нет.</div>
        )}
      </Card>

      <section className="section">
        <div className="section-head">
          <h2>Остатки по сортиментам</h2>
          <span className="muted">{byAssortment.length}</span>
        </div>
        {byAssortment.length === 0 ? (
          <Card>
            <div className="muted">Пока нет остатков. Добавьте первый штабель.</div>
          </Card>
        ) : (
          <Card>
            <div className="bars">
              {byAssortment.map((row) => (
                <div key={row.id} className="bar-row">
                  <div className="bar-head">
                    <span>{row.name}</span>
                    <span className="bar-value">{fmtVol(row.volume)} м³</span>
                  </div>
                  <div className="bar">
                    <div className="bar-fill" style={{ width: `${Math.max(3, (row.volume / maxAssortment) * 100)}%` }} />
                  </div>
                  <div className="bar-sub">{fmt(row.qty, 0)} шт.</div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Последние штабели</h2>
          <Link to="/stacks" className="section-link">
            Все →
          </Link>
        </div>
        {recentStacks.length === 0 ? (
          <Empty
            icon="🌲"
            title="Пока пусто"
            text="Создайте первый штабель — он сразу появится здесь."
            action={<LinkButton to="/stacks/new">Создать штабель</LinkButton>}
          />
        ) : (
          <div className="stack-list">
            {recentStacks.map(({ stack, stock }) => (
              <StackCard
                key={stack.id}
                stack={stack}
                stock={stock}
                warehouse={warehouseName(stack.warehouseId)}
                species={speciesName(stack.speciesId)}
                assortment={assortmentName(stack.assortmentId)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

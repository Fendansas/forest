import { EMPTY } from '../constants'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { exportBackup } from '../backup'
import { db, getSetting } from '../db'
import { getStorageInfo, type StorageInfo } from '../storage'
import { stockOf } from '../stock'
import { addDays, isOverdue, isToday } from '../tasks'
import { getFieldMode } from '../theme'
import type { InventorySession, Movement, StockInfo } from '../types'
import StackCard from '../components/StackCard'
import { Button, Card, Empty, LinkButton } from '../components/ui'
import { fmt, fmtVol, formatBytes, formatDate, formatDateTime, plural, todayISO } from '../utils'

type AttentionIssue = {
  key: string
  tone: 'warn' | 'danger'
  title: string
  detail: string
  to?: string
  backup?: boolean
}

export default function Home() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const species = useLiveQuery(() => db.species.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? EMPTY
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? EMPTY
  const inventorySessions = useLiveQuery(() => db.inventorySessions.toArray(), []) ?? EMPTY
  const demo = useLiveQuery(() => getSetting('demoData'), [])
  const lastBackupAt = useLiveQuery(() => getSetting('lastBackupAt'), [])
  const reminderRaw = useLiveQuery(() => getSetting('backupReminderDays'), [])
  const [storage, setStorage] = useState<StorageInfo | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [backupError, setBackupError] = useState('')
  const fieldMode = getFieldMode()

  useEffect(() => {
    let alive = true
    void getStorageInfo()
      .then((info) => {
        if (alive) setStorage(info)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  async function handleBackup() {
    if (backupBusy) return
    setBackupBusy(true)
    setBackupError('')
    try {
      await exportBackup()
    } catch (e) {
      setBackupError(e instanceof Error ? e.message : 'Не удалось сохранить копию.')
    } finally {
      setBackupBusy(false)
    }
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

  const reminderDays = reminderRaw === undefined ? 7 : Number(reminderRaw) || 0
  const backupTime = lastBackupAt ? new Date(lastBackupAt).getTime() : 0
  const backupDays = backupTime ? Math.max(0, Math.floor((Date.now() - backupTime) / 86_400_000)) : null
  const backupDue = reminderDays > 0 && (backupDays === null || backupDays >= reminderDays)
  const okDetail =
    backupDays === null
      ? reminderDays === 0
        ? 'Проверки пройдены. Напоминание о копии отключено.'
        : 'Проверки пройдены.'
      : backupDays === 0
        ? 'Копия сделана сегодня.'
        : `Копия сделана ${backupDays} дн. назад.`

  const inventoryCutoff = addDays(today, -180)
  const latestInventory = new Map<number, InventorySession>()
  for (const session of inventorySessions) {
    if (session.date < inventoryCutoff) continue
    const current = latestInventory.get(session.warehouseId)
    if (!current || session.createdAt > current.createdAt) latestInventory.set(session.warehouseId, session)
  }
  const inventoryDiffs = [...latestInventory.values()].filter((session) => Math.abs(session.totalDiff) > 0.001)
  const inventoryDiffTotal = inventoryDiffs.reduce((sum, session) => sum + session.totalDiff, 0)
  const latestDiff = [...inventoryDiffs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  const negativeCount = active.filter((stack) => (stockByStack.get(stack.id!)?.volume ?? 0) < -0.001).length
  const storageTight = Boolean(
    storage?.usage != null && storage.quota && storage.usage / storage.quota > 0.85,
  )

  const issues: AttentionIssue[] = []
  if (backupDue) {
    issues.push({
      key: 'backup',
      tone: backupDays === null || backupDays >= reminderDays * 2 ? 'danger' : 'warn',
      title:
        backupDays === null
          ? 'Резервная копия ещё не делалась'
          : `Резервная копия не делалась ${backupDays} дн.`,
      detail: lastBackupAt
        ? `Последняя копия: ${formatDateTime(lastBackupAt)}`
        : 'Данные хранятся только в этом телефоне.',
      backup: true,
    })
  }
  if (overdueCount > 0) {
    issues.push({
      key: 'tasks',
      tone: 'danger',
      title: `Просрочено задач: ${overdueCount}`,
      detail: 'Сроки уже прошли',
      to: '/tasks',
    })
  }
  if (inventoryDiffs.length > 0) {
    issues.push({
      key: 'inventory',
      tone: 'warn',
      title: `Расхождения по инвентаризации: ${inventoryDiffs.length}`,
      detail:
        inventoryDiffs.length === 1 && latestDiff
          ? `${formatDate(latestDiff.date)} · разница ${inventoryDiffTotal > 0 ? '+' : ''}${fmtVol(inventoryDiffTotal)} м³`
          : `Общая разница ${inventoryDiffTotal > 0 ? '+' : ''}${fmtVol(inventoryDiffTotal)} м³`,
      to: '/inventory',
    })
  }
  if (negativeCount > 0) {
    issues.push({
      key: 'negative',
      tone: 'danger',
      title: `Отрицательный остаток: ${negativeCount}`,
      detail: 'Проверьте операции по штабелю',
      to: '/stacks',
    })
  }
  if (storageTight && storage?.usage != null && storage.quota) {
    issues.push({
      key: 'storage',
      tone: 'warn',
      title: 'Память почти заполнена',
      detail: `Занято ${formatBytes(storage.usage)} из ${formatBytes(storage.quota)}`,
      to: '/settings',
    })
  }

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

      {fieldMode ? (
        <div className="quick-grid">
          <Link to="/stacks" className="quick-tile">
            Штабели
          </Link>
          <Link to="/operations" className="quick-tile">
            Движение
          </Link>
          <Link to="/tasks" className="quick-tile">
            Задачи
          </Link>
          <Link to="/inventory" className="quick-tile">
            Инвентаризация
          </Link>
        </div>
      ) : null}

      <Card className="attention-card">
        <div className="section-head">
          <h2>Требует внимания</h2>
          {issues.length > 0 ? (
            <span className="attention-count">{issues.length}</span>
          ) : (
            <span className="attention-ok">✓</span>
          )}
        </div>
        {issues.length === 0 ? (
          <div className="attention-row">
            <span className="attention-dot ok" />
            <div className="attention-row-main">
              <div className="attention-row-title">Всё в порядке</div>
              <div className="attention-row-detail">{okDetail}</div>
            </div>
          </div>
        ) : (
          issues.map((issue) => (
            <div key={issue.key} className="attention-row">
              <span className={`attention-dot ${issue.tone}`} />
              <div className="attention-row-main">
                <div className="attention-row-title">{issue.title}</div>
                <div className="attention-row-detail">{issue.detail}</div>
              </div>
              {issue.backup ? (
                <Button
                  variant="secondary"
                  small
                  disabled={backupBusy}
                  onClick={() => void handleBackup()}
                  aria-label="Сохранить резервную копию"
                >
                  {backupBusy ? '…' : 'Сохранить'}
                </Button>
              ) : issue.to ? (
                <Link to={issue.to} className="attention-link">
                  Открыть
                </Link>
              ) : null}
            </div>
          ))
        )}
        {backupError ? <div className="form-error">{backupError}</div> : null}
      </Card>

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

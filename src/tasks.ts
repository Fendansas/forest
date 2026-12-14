import type { Task, TaskCategory, TaskPriority, TaskRepeat } from './types'
import { todayISO } from './utils'

export const TASK_CATEGORIES: { value: TaskCategory; label: string }[] = [
  { value: 'lesoseka', label: 'Лесосека' },
  { value: 'planting', label: 'Лесовосстановление' },
  { value: 'care', label: 'Уход за лесом' },
  { value: 'protection', label: 'Лесозащита' },
  { value: 'fire', label: 'Пожарная безопасность' },
  { value: 'safety', label: 'Охрана труда' },
  { value: 'documents', label: 'Документы' },
  { value: 'inventory', label: 'Инвентаризация' },
  { value: 'other', label: 'Другое' },
]

export const TASK_PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Низкий' },
  { value: 'normal', label: 'Обычный' },
  { value: 'high', label: 'Высокий' },
]

export const TASK_REPEATS: { value: TaskRepeat; label: string }[] = [
  { value: 'none', label: 'Не повторять' },
  { value: 'daily', label: 'Ежедневно' },
  { value: 'weekly', label: 'Еженедельно' },
  { value: 'monthly', label: 'Ежемесячно' },
]

export function taskCategoryLabel(category: TaskCategory): string {
  return TASK_CATEGORIES.find((item) => item.value === category)?.label ?? 'Другое'
}

export function taskPriorityLabel(priority: TaskPriority): string {
  return TASK_PRIORITIES.find((item) => item.value === priority)?.label ?? 'Обычный'
}

export function taskRepeatLabel(repeat: TaskRepeat): string {
  return TASK_REPEATS.find((item) => item.value === repeat)?.label ?? 'Не повторять'
}

function isoDate(date: Date): string {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${z(date.getMonth() + 1)}-${z(date.getDate())}`
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return isoDate(new Date(year, month - 1, day + days))
}

export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const targetMonth = month - 1 + months
  const lastDay = new Date(year, targetMonth + 1, 0).getDate()
  return isoDate(new Date(year, targetMonth, Math.min(day, lastDay)))
}

/** Следующая дата повтора: всегда в будущем относительно from. */
export function nextTaskDate(
  dueDate: string,
  repeat: TaskRepeat,
  from = todayISO(),
): string | null {
  if (repeat === 'none') return null
  let next = dueDate || from
  do {
    if (repeat === 'daily') next = addDays(next, 1)
    else if (repeat === 'weekly') next = addDays(next, 7)
    else next = addMonths(next, 1)
  } while (next <= from)
  return next
}

export function isOverdue(task: Task, today = todayISO()): boolean {
  return task.status === 'open' && Boolean(task.dueDate) && task.dueDate < today
}

export function isToday(task: Task, today = todayISO()): boolean {
  return task.status === 'open' && task.dueDate === today
}

export function isTomorrow(task: Task, today = todayISO()): boolean {
  return task.status === 'open' && task.dueDate === addDays(today, 1)
}

/** Просроченные + сегодняшние — для счётчика на вкладке. */
export function taskBadgeCount(tasks: Task[], today = todayISO()): number {
  return tasks.filter(
    (task) => task.status === 'open' && Boolean(task.dueDate) && task.dueDate <= today,
  ).length
}

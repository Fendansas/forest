import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconCheck, IconEdit, IconTrash } from '../components/Icons'
import { PrintHeader } from '../components/PrintHeader'
import { TaskForm, type TaskDraft } from '../components/TaskForm'
import { Button, Card, Empty, PageHead } from '../components/ui'
import { db } from '../db'
import { exportSheets } from '../exportExcel'
import { usePrintSettings } from '../print'
import {
  addDays,
  isOverdue,
  isToday,
  isTomorrow,
  nextTaskDate,
  taskCategoryLabel,
  taskPriorityLabel,
  taskRepeatLabel,
  TASK_CATEGORIES,
} from '../tasks'
import type { Stack, Task, TaskCategory } from '../types'
import { fileStamp, formatDate, todayISO } from '../utils'

function TaskRow({
  task,
  stacks,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: Task
  stacks: Stack[]
  onToggle: (task: Task) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}) {
  const stack = stacks.find((item) => item.id === task.stackId)
  return (
    <div className={`task-row${task.status === 'done' ? ' task-done' : ''}`}>
      <button
        type="button"
        className={`task-check${task.status === 'done' ? ' done' : ''}`}
        onClick={() => onToggle(task)}
        aria-label={task.status === 'done' ? 'Вернуть задачу' : 'Выполнить задачу'}
      >
        {task.status === 'done' ? <IconCheck size={15} /> : null}
      </button>
      <div className="task-main">
        <div className="task-title">{task.title}</div>
        <div className="task-meta">
          <span className={`task-priority priority-${task.priority}`}>{taskPriorityLabel(task.priority)}</span>
          <span className="task-category">{taskCategoryLabel(task.category)}</span>
          {task.dueDate ? (
            <span className={isOverdue(task) ? 'text-red' : ''}>{formatDate(task.dueDate)}</span>
          ) : (
            <span className="muted">без срока</span>
          )}
          {task.repeat !== 'none' ? <span className="muted">{taskRepeatLabel(task.repeat)}</span> : null}
          {stack ? (
            <Link to={`/stacks/${stack.id}`} className="task-link">
              штабель № {stack.number}
            </Link>
          ) : null}
          {task.lesoseka ? <span className="muted">лесосека {task.lesoseka}</span> : null}
        </div>
        {task.note ? <div className="task-note muted">{task.note}</div> : null}
      </div>
      <div className="task-actions no-print">
        <button type="button" className="icon-btn" onClick={() => onEdit(task)} aria-label="Изменить задачу">
          <IconEdit size={17} />
        </button>
        <button type="button" className="icon-btn danger" onClick={() => onDelete(task)} aria-label="Удалить задачу">
          <IconTrash size={17} />
        </button>
      </div>
    </div>
  )
}

export default function Tasks() {
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? []
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? []
  const printSettings = usePrintSettings()
  const today = todayISO()

  const [mode, setMode] = useState<'active' | 'done' | 'all'>('active')
  const [category, setCategory] = useState<'all' | TaskCategory>('all')
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)

  const filtered = tasks
    .filter((task) =>
      mode === 'all' ? true : mode === 'done' ? task.status === 'done' : task.status === 'open',
    )
    .filter((task) => (category === 'all' ? true : task.category === category))
    .filter((task) => {
      const q = query.trim().toLowerCase()
      if (!q) return true
      return [task.title, task.note, task.lesoseka]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1
      if (!a.dueDate && !b.dueDate) return b.createdAt.localeCompare(a.createdAt)
      if (!a.dueDate) return 1
      if (!b.dueDate) return -1
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate)
      return b.createdAt.localeCompare(a.createdAt)
    })

  const openTasks = filtered.filter((task) => task.status === 'open')
  const groups = [
    {
      key: 'overdue',
      title: 'Просрочено',
      tone: 'red',
      tasks: openTasks.filter((task) => isOverdue(task, today)),
    },
    {
      key: 'today',
      title: 'Сегодня',
      tone: 'green',
      tasks: openTasks.filter((task) => isToday(task, today)),
    },
    {
      key: 'tomorrow',
      title: 'Завтра',
      tone: '',
      tasks: openTasks.filter((task) => isTomorrow(task, today)),
    },
    {
      key: 'later',
      title: 'Позже',
      tone: '',
      tasks: openTasks.filter((task) => task.dueDate && task.dueDate > addDays(today, 1)),
    },
    {
      key: 'nodate',
      title: 'Без срока',
      tone: '',
      tasks: openTasks.filter((task) => !task.dueDate),
    },
  ].filter((group) => group.tasks.length > 0)

  const doneTasks = filtered.filter((task) => task.status === 'done')

  function openNew() {
    setEditing(null)
    setFormOpen(true)
  }

  function openEdit(task: Task) {
    setEditing(task)
    setFormOpen(true)
  }

  async function saveTask(draft: TaskDraft) {
    const now = new Date().toISOString()
    if (editing?.id) {
      await db.tasks.update(editing.id, { ...draft, updatedAt: now })
    } else {
      await db.tasks.add({ ...draft, status: 'open', createdAt: now, updatedAt: now })
    }
    setFormOpen(false)
    setEditing(null)
  }

  async function toggleTask(task: Task) {
    const id = task.id
    if (!id) return
    const now = new Date().toISOString()
    if (task.status === 'open') {
      const nextDate = nextTaskDate(task.dueDate, task.repeat, today)
      await db.transaction('rw', db.tasks, async () => {
        await db.tasks.update(id, { status: 'done', completedAt: now, updatedAt: now })
        if (nextDate) {
          await db.tasks.add({
            title: task.title,
            note: task.note,
            dueDate: nextDate,
            priority: task.priority,
            category: task.category,
            status: 'open',
            repeat: task.repeat,
            stackId: task.stackId,
            lesoseka: task.lesoseka,
            createdAt: now,
            updatedAt: now,
          })
        }
      })
    } else {
      await db.tasks.update(id, { status: 'open', completedAt: undefined, updatedAt: now })
    }
  }

  async function deleteTask(task: Task) {
    if (!task.id) return
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return
    await db.tasks.delete(task.id)
  }

  async function exportExcel() {
    await exportSheets(
      [
        {
          name: 'Задачи',
          rows: filtered.map((task) => ({
            'Название': task.title,
            'Срок': task.dueDate ? formatDate(task.dueDate) : '',
            'Приоритет': taskPriorityLabel(task.priority),
            'Категория': taskCategoryLabel(task.category),
            'Повтор': taskRepeatLabel(task.repeat),
            'Статус': task.status === 'done' ? 'Выполнена' : 'Открыта',
            'Штабель': task.stackId
              ? `№ ${stacks.find((stack) => stack.id === task.stackId)?.number ?? ''}`
              : '',
            'Лесосека': task.lesoseka ?? '',
            'Заметка': task.note ?? '',
          })),
        },
      ],
      `lesnoy-sklad-zadachi-${fileStamp()}.xlsx`,
    )
  }

  const printSubtitle = `${
    mode === 'done' ? 'Выполненные задачи' : mode === 'all' ? 'Все задачи' : 'Активные задачи'
  } · ${formatDate(today)}`

  return (
    <div className="page">
      <div className="no-print">
        <PageHead
          title="Задачи"
          subtitle={`Открытых: ${tasks.filter((task) => task.status === 'open').length}`}
          right={
            <Button variant="secondary" small onClick={openNew}>
              + Задача
            </Button>
          }
        />
      </div>

      <div className="print-only">
        <PrintHeader settings={printSettings} title="Список задач" subtitle={printSubtitle} />
      </div>

      {formOpen ? (
        <div className="no-print">
          <TaskForm
            initial={editing}
            stacks={stacks}
            onSave={saveTask}
            onCancel={() => {
              setFormOpen(false)
              setEditing(null)
            }}
          />
        </div>
      ) : null}

      <div className="no-print form-stack">
        <div className="segmented">
          <button type="button" className={mode === 'active' ? 'active' : ''} onClick={() => setMode('active')}>
            Активные
          </button>
          <button type="button" className={mode === 'done' ? 'active' : ''} onClick={() => setMode('done')}>
            Выполненные
          </button>
          <button type="button" className={mode === 'all' ? 'active' : ''} onClick={() => setMode('all')}>
            Все
          </button>
        </div>

        <input
          className="input"
          value={query}
          placeholder="Поиск по задачам…"
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className="filter-row">
          <select
            className="input"
            value={category}
            onChange={(e) => setCategory(e.target.value === 'all' ? 'all' : (e.target.value as TaskCategory))}
          >
            <option value="all">Все категории</option>
            {TASK_CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <Button variant="secondary" small onClick={() => window.print()}>
            Печать
          </Button>
          <Button variant="secondary" small onClick={() => void exportExcel()}>
            Excel
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Empty
          icon="📋"
          title="Задач нет"
          text="Добавьте задачу: проверка штабеля, закрытие лесосеки, посадка, документы."
          action={<Button onClick={openNew}>Добавить задачу</Button>}
        />
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.key} className="section task-group">
              <div className="section-head">
                <h2 className={group.tone === 'red' ? 'text-red' : ''}>{group.title}</h2>
                <span className="muted">{group.tasks.length}</span>
              </div>
              <Card className="list-card">
                {group.tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    stacks={stacks}
                    onToggle={(item) => void toggleTask(item)}
                    onEdit={openEdit}
                    onDelete={(item) => void deleteTask(item)}
                  />
                ))}
              </Card>
            </section>
          ))}

          {doneTasks.length > 0 ? (
            <section className="section task-group">
              <div className="section-head">
                <h2>Выполненные</h2>
                <span className="muted">{doneTasks.length}</span>
              </div>
              <Card className="list-card">
                {doneTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    stacks={stacks}
                    onToggle={(item) => void toggleTask(item)}
                    onEdit={openEdit}
                    onDelete={(item) => void deleteTask(item)}
                  />
                ))}
              </Card>
            </section>
          ) : null}
        </>
      )}

      <div className="bottom-space" />
    </div>
  )
}

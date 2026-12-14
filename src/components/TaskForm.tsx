import { useState } from 'react'
import type { Stack, Task, TaskCategory, TaskPriority, TaskRepeat } from '../types'
import { TASK_CATEGORIES, TASK_PRIORITIES, TASK_REPEATS } from '../tasks'
import { Button, Card, Field } from './ui'

export interface TaskDraft {
  title: string
  note?: string
  dueDate: string
  priority: TaskPriority
  category: TaskCategory
  repeat: TaskRepeat
  stackId?: number
  lesoseka?: string
}

export function TaskForm({
  initial,
  stacks,
  onSave,
  onCancel,
}: {
  initial?: Task | null
  stacks: Stack[]
  onSave: (draft: TaskDraft) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '')
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? 'normal')
  const [category, setCategory] = useState<TaskCategory>(initial?.category ?? 'lesoseka')
  const [repeat, setRepeat] = useState<TaskRepeat>(initial?.repeat ?? 'none')
  const [stackId, setStackId] = useState<number | ''>(initial?.stackId ?? '')
  const [lesoseka, setLesoseka] = useState(initial?.lesoseka ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const lesosekaOptions = [...new Set(stacks.map((stack) => stack.lesoseka).filter(Boolean))] as string[]

  function changeStack(value: number | '') {
    setStackId(value)
    if (value !== '') {
      const stack = stacks.find((item) => item.id === value)
      if (stack?.lesoseka && !lesoseka) setLesoseka(stack.lesoseka)
    }
  }

  async function submit() {
    if (busy) return
    if (!title.trim()) {
      setError('Укажите название задачи.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave({
        title: title.trim(),
        note: note.trim() || undefined,
        dueDate,
        priority,
        category,
        repeat,
        stackId: stackId === '' ? undefined : Number(stackId),
        lesoseka: lesoseka.trim() || undefined,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить задачу.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <div className="form-stack">
        <Field label="Название задачи">
          <input
            className="input input-lg"
            value={title}
            placeholder="Например, проверить штабель № 5"
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <div className="grid-2">
          <Field label="Срок" hint="можно без срока">
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
          <Field label="Приоритет">
            <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              {TASK_PRIORITIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid-2">
          <Field label="Категория">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as TaskCategory)}>
              {TASK_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Повтор">
            <select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as TaskRepeat)}>
              {TASK_REPEATS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid-2">
          <Field label="Штабель" hint="необязательно">
            <select
              className="input"
              value={stackId}
              onChange={(e) => changeStack(e.target.value === '' ? '' : Number(e.target.value))}
            >
              <option value="">Без привязки</option>
              {stacks
                .filter((stack) => !stack.archived)
                .map((stack) => (
                  <option key={stack.id} value={stack.id}>
                    № {stack.number}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Лесосека" hint="необязательно">
            <input
              className="input"
              list="task-lesoseka-options"
              value={lesoseka}
              onChange={(e) => setLesoseka(e.target.value)}
              placeholder="например, 12/1"
            />
            <datalist id="task-lesoseka-options">
              {lesosekaOptions.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          </Field>
        </div>

        <Field label="Заметка" hint="необязательно">
          <textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>

        {error ? <div className="form-error">{error}</div> : null}

        <div className="row-gap">
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? 'Сохранение…' : initial ? 'Сохранить изменения' : 'Добавить задачу'}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Отмена
          </Button>
        </div>
      </div>
    </Card>
  )
}

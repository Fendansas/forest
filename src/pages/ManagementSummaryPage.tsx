import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { EMPTY } from '../constants'
import { IconBack } from '../components/Icons'
import { PhotoImage } from '../components/PhotoImage'
import { PrintHeader } from '../components/PrintHeader'
import { Button, Card, LinkButton, PageHead, Stat } from '../components/ui'
import { db } from '../db'
import { buildSheetsFile, exportSheets, type SheetData } from '../exportExcel'
import { usePrintSettings } from '../print'
import { inQty, movementQty, movementVolume, stockOf } from '../stock'
import { isOverdue, taskCategoryLabel } from '../tasks'
import type { Movement, StockInfo } from '../types'
import { fmt, fmtVol, formatDate, formatDateTime, round3, todayISO } from '../utils'

function isoDate(date: Date): string {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${z(date.getMonth() + 1)}-${z(date.getDate())}`
}

function monthRange(offset: number): { from: string; to: string } {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const end =
    offset === 0
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
      : new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)
  return { from: isoDate(start), to: isoDate(end) }
}

function quarterRange(): { from: string; to: string } {
  const now = new Date()
  const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3
  return {
    from: isoDate(new Date(now.getFullYear(), quarterStartMonth, 1)),
    to: todayISO(),
  }
}

function yearRange(): { from: string; to: string } {
  return { from: `${new Date().getFullYear()}-01-01`, to: todayISO() }
}

const PRESETS: Array<{ label: string; get: () => { from: string; to: string } }> = [
  { label: 'Этот месяц', get: () => monthRange(0) },
  { label: 'Прошлый месяц', get: () => monthRange(-1) },
  { label: 'Квартал', get: () => quarterRange() },
  { label: 'Год', get: () => yearRange() },
]

function signedVolume(value: number): string {
  const abs = fmtVol(Math.abs(round3(value)))
  if (value > 0.0005) return `+${abs}`
  if (value < -0.0005) return `−${abs}`
  return '0'
}

export default function ManagementSummaryPage() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? EMPTY
  const inventorySessions = useLiveQuery(() => db.inventorySessions.toArray(), []) ?? EMPTY
  const photos = useLiveQuery(() => db.photos.toArray(), []) ?? EMPTY
  const logCounts = useLiveQuery(() => db.logCounts.toArray(), []) ?? EMPTY
  const printSettings = usePrintSettings()

  const [from, setFrom] = useState(() => monthRange(0).from)
  const [to, setTo] = useState(() => todayISO())
  const [generatedAt] = useState(() => new Date().toLocaleString('ru-RU'))
  const [busy, setBusy] = useState(false)
  const [shareMessage, setShareMessage] = useState('')

  const today = todayISO()
  const stackById = useMemo(() => new Map(stacks.map((stack) => [stack.id!, stack])), [stacks])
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

  const active = stacks.filter((stack) => !stack.archived)
  const totalStock = round3(
    active.reduce((sum, stack) => sum + (stockByStack.get(stack.id!)?.volume ?? 0), 0),
  )
  const totalQty = active.reduce((sum, stack) => sum + (stockByStack.get(stack.id!)?.qty ?? 0), 0)

  const periodMovements = movements
    .filter((movement) => movement.date >= from && movement.date <= to)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
    )

  let inVolumeTotal = 0
  let outVolumeTotal = 0
  let adjustVolumeTotal = 0
  let inQtySum = 0
  let outQtySum = 0
  for (const movement of periodMovements) {
    if (movement.type === 'in') {
      inVolumeTotal += movementVolume(movement)
      inQtySum += inQty(movement)
    } else if (movement.type === 'out') {
      outVolumeTotal += movementVolume(movement)
      outQtySum += movementQty(movement)
    } else {
      adjustVolumeTotal += movement.volume
    }
  }
  inVolumeTotal = round3(inVolumeTotal)
  outVolumeTotal = round3(outVolumeTotal)
  adjustVolumeTotal = round3(adjustVolumeTotal)

  const adjustments = periodMovements.filter((movement) => movement.type === 'adjust')
  const shortage = round3(
    adjustments
      .filter((movement) => movement.volume < 0)
      .reduce((sum, movement) => sum + Math.abs(movement.volume), 0),
  )
  const surplus = round3(
    adjustments
      .filter((movement) => movement.volume > 0)
      .reduce((sum, movement) => sum + movement.volume, 0),
  )

  const byAssortment = assortments
    .map((assortment) => {
      let inV = 0
      let outV = 0
      let stockV = 0
      let qty = 0
      for (const movement of periodMovements) {
        const stack = stackById.get(movement.stackId)
        if (!stack || stack.assortmentId !== assortment.id) continue
        if (movement.type === 'in') inV += movementVolume(movement)
        else if (movement.type === 'out') outV += movementVolume(movement)
      }
      for (const stack of active) {
        if (stack.assortmentId !== assortment.id) continue
        const stock = stockByStack.get(stack.id!)
        if (!stock) continue
        stockV += stock.volume
        qty += stock.qty
      }
      return {
        id: assortment.id!,
        name: assortment.name,
        inVolume: round3(inV),
        outVolume: round3(outV),
        stockVolume: round3(stockV),
        qty,
      }
    })
    .filter(
      (row) =>
        row.inVolume > 0.0005 || row.outVolume > 0.0005 || row.stockVolume > 0.0005,
    )
    .sort((a, b) => b.stockVolume - a.stockVolume || b.inVolume - a.inVolume)

  const byLesoseka = (() => {
    const map = new Map<
      string,
      {
        name: string
        stackIds: Set<number>
        inVolume: number
        outVolume: number
        stockVolume: number
        qty: number
      }
    >()
    const getGroup = (rawName: string | undefined) => {
      const name = (rawName ?? '').trim() || 'Без лесосеки'
      let group = map.get(name)
      if (!group) {
        group = {
          name,
          stackIds: new Set<number>(),
          inVolume: 0,
          outVolume: 0,
          stockVolume: 0,
          qty: 0,
        }
        map.set(name, group)
      }
      return group
    }
    for (const stack of active) {
      const group = getGroup(stack.lesoseka)
      group.stackIds.add(stack.id!)
      const stock = stockByStack.get(stack.id!)
      if (stock) {
        group.stockVolume += stock.volume
        group.qty += stock.qty
      }
    }
    for (const movement of periodMovements) {
      const stack = stackById.get(movement.stackId)
      if (!stack) continue
      const group = getGroup(stack.lesoseka)
      if (movement.type === 'in') group.inVolume += movementVolume(movement)
      else if (movement.type === 'out') group.outVolume += movementVolume(movement)
    }
    return [...map.values()]
      .map((group) => ({
        name: group.name,
        stacks: group.stackIds.size,
        inVolume: round3(group.inVolume),
        outVolume: round3(group.outVolume),
        stockVolume: round3(group.stockVolume),
        qty: group.qty,
      }))
      .filter(
        (row) =>
          row.inVolume > 0.0005 ||
          row.outVolume > 0.0005 ||
          row.stockVolume > 0.0005,
      )
      .sort((a, b) => b.stockVolume - a.stockVolume || b.inVolume - a.inVolume)
  })()

  const periodSessions = inventorySessions
    .filter((session) => session.date >= from && session.date <= to)
    .sort((a, b) => b.date.localeCompare(a.date))

  const periodDoneTasks = tasks
    .filter(
      (task) =>
        task.status === 'done' &&
        Boolean(task.completedAt) &&
        task.completedAt!.slice(0, 10) >= from &&
        task.completedAt!.slice(0, 10) <= to,
    )
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const openTasks = tasks.filter((task) => task.status === 'open')
  const overdueOpen = openTasks
    .filter((task) => isOverdue(task, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))

  const periodPhotos = photos
    .filter(
      (photo) =>
        photo.createdAt.slice(0, 10) >= from && photo.createdAt.slice(0, 10) <= to,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const periodCounts = logCounts.filter(
    (count) => count.createdAt.slice(0, 10) >= from && count.createdAt.slice(0, 10) <= to,
  )
  const stacksWithPhotos = new Set(periodPhotos.map((photo) => photo.stackId)).size
  const photoPreview = periodPhotos.slice(0, 4)

  const periodLabel = `${formatDate(from)} — ${formatDate(to)}`
  const stackNumber = (id: number) => stackById.get(id)?.number ?? '—'

  function buildSheets(): SheetData[] {
    const summaryRows = [
      { Показатель: 'Период', Значение: periodLabel },
      { Показатель: 'Заготовлено, м³', Значение: inVolumeTotal },
      { Показатель: 'Заготовлено, шт.', Значение: inQtySum },
      { Показатель: 'Вывезено, м³', Значение: outVolumeTotal },
      { Показатель: 'Вывезено, шт.', Значение: outQtySum },
      { Показатель: 'Остаток сейчас, м³', Значение: totalStock },
      { Показатель: 'Остаток сейчас, шт.', Значение: totalQty },
      { Показатель: 'Корректировки, м³', Значение: adjustVolumeTotal },
      { Показатель: 'Недостача, м³', Значение: shortage },
      { Показатель: 'Излишек, м³', Значение: surplus },
      { Показатель: 'Инвентаризаций складов за период', Значение: periodSessions.length },
      { Показатель: 'Задач выполнено за период', Значение: periodDoneTasks.length },
      { Показатель: 'Просрочено задач сейчас', Значение: overdueOpen.length },
      { Показатель: 'Открытых задач', Значение: openTasks.length },
      { Показатель: 'Фото добавлено за период', Значение: periodPhotos.length },
      { Показатель: 'Подсчётов по фото за период', Значение: periodCounts.length },
    ]
    const assortmentRows = byAssortment.map((row) => ({
      Сортимент: row.name,
      'Приход, м³': row.inVolume,
      'Вывезено, м³': row.outVolume,
      'Остаток, м³': row.stockVolume,
      'Остаток, шт.': row.qty,
    }))
    const lesosekaRows = byLesoseka.map((row) => ({
      Лесосека: row.name,
      Штабелей: row.stacks,
      'Приход, м³': row.inVolume,
      'Вывезено, м³': row.outVolume,
      'Остаток, м³': row.stockVolume,
      'Остаток, шт.': row.qty,
    }))
    const discrepancyRows: Record<string, string | number>[] = []
    for (const session of periodSessions) {
      discrepancyRows.push({
        Тип: 'Инвентаризация склада',
        Дата: formatDate(session.date),
        Объект: session.warehouseName,
        'Учёт, м³': round3(session.totalBook),
        'Факт, м³': round3(session.totalActual),
        'Разница, м³': round3(session.totalDiff),
        Примечание: session.note ?? '',
      })
    }
    for (const movement of adjustments) {
      discrepancyRows.push({
        Тип: 'Корректировка штабеля',
        Дата: formatDate(movement.date),
        Объект: `Штабель № ${stackNumber(movement.stackId)}`,
        'Учёт, м³': movement.baseVolume ?? '',
        'Факт, м³': movement.actualVolume ?? '',
        'Разница, м³': round3(movement.volume),
        Примечание: movement.note ?? '',
      })
    }
    const taskRows = [
      ...periodDoneTasks.map((task) => ({
        Статус: 'Выполнено',
        Задача: task.title,
        Категория: taskCategoryLabel(task.category),
        Срок: formatDate(task.dueDate),
        Выполнено: task.completedAt ? formatDate(task.completedAt.slice(0, 10)) : '',
      })),
      ...overdueOpen.map((task) => ({
        Статус: 'Просрочено',
        Задача: task.title,
        Категория: taskCategoryLabel(task.category),
        Срок: formatDate(task.dueDate),
        Выполнено: '',
      })),
    ]
    return [
      { name: 'Сводка', rows: summaryRows },
      { name: 'По сортиментам', rows: assortmentRows },
      { name: 'По лесосекам', rows: lesosekaRows },
      { name: 'Расхождения', rows: discrepancyRows },
      { name: 'Задачи', rows: taskRows },
    ]
  }

  const summaryText = [
    `Сводка за ${periodLabel}`,
    `Заготовлено: ${fmtVol(inVolumeTotal)} м³ (${fmt(inQtySum, 0)} шт.)`,
    `Вывезено: ${fmtVol(outVolumeTotal)} м³ (${fmt(outQtySum, 0)} шт.)`,
    `Остаток сейчас: ${fmtVol(totalStock)} м³ (${fmt(totalQty, 0)} шт.)`,
    `Корректировки: ${signedVolume(adjustVolumeTotal)} м³ (недостача ${fmtVol(shortage)} м³, излишек ${fmtVol(surplus)} м³)`,
    `Задач выполнено: ${periodDoneTasks.length}, просрочено сейчас: ${overdueOpen.length}`,
    `Фото за период: ${periodPhotos.length}, подсчётов по фото: ${periodCounts.length}`,
  ].join('\n')

  async function exportExcel() {
    if (busy) return
    setBusy(true)
    setShareMessage('')
    try {
      await exportSheets(buildSheets(), `lesnoy-sklad-svodka-${from}_${to}.xlsx`)
    } catch {
      setShareMessage('Не удалось сохранить Excel.')
    } finally {
      setBusy(false)
    }
  }

  async function shareSummary() {
    if (busy) return
    setBusy(true)
    setShareMessage('')
    try {
      const filename = `lesnoy-sklad-svodka-${from}_${to}.xlsx`
      const file = await buildSheetsFile(buildSheets(), filename)
      const title = `Сводка за ${periodLabel}`
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text: summaryText })
      } else if (navigator.share) {
        await navigator.share({ title, text: summaryText })
      } else {
        await navigator.clipboard.writeText(summaryText)
        setShareMessage(
          'Текст сводки скопирован в буфер обмена — вставьте его в Telegram или письмо.',
        )
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) {
        setShareMessage(
          'Не удалось открыть отправку. Используйте «Печать / PDF» или «Скачать Excel».',
        )
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <div className="no-print">
        <PageHead
          title="Сводка для руководства"
          subtitle="Отчёт за период"
          back={
            <LinkButton to="/reports" variant="ghost" small className="back-btn" aria-label="Назад">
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

      <Card className="period-card no-print">
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Период с</span>
            <input
              className="input"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">по</span>
            <input
              className="input"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        <div className="row-gap" style={{ marginTop: 10 }}>
          {PRESETS.map((preset) => (
            <Button
              key={preset.label}
              variant="secondary"
              small
              onClick={() => {
                const range = preset.get()
                setFrom(range.from)
                setTo(range.to)
              }}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </Card>

      <Card className="no-print">
        <div className="form-stack">
          <Button block onClick={() => window.print()}>
            Печать / PDF
          </Button>
          <Button variant="secondary" block disabled={busy} onClick={() => void exportExcel()}>
            Скачать Excel
          </Button>
          <Button variant="secondary" block disabled={busy} onClick={() => void shareSummary()}>
            Поделиться
          </Button>
        </div>
        {shareMessage ? <div className="muted small-note">{shareMessage}</div> : null}
        <div className="muted small-note">
          Для PDF выберите «Печать / PDF» → «Сохранить как PDF». Для отправки в Telegram или на
          почту — «Поделиться».
        </div>
      </Card>

      <Card className="act-card summary-card">
        <PrintHeader
          settings={printSettings}
          title="Сводка о работе"
          subtitle={`за период ${formatDate(from)} — ${formatDate(to)}`}
        />
        <div className="act-meta">
          {printSettings.master ? (
            <div>
              <span className="muted">Мастер леса:</span> {printSettings.master}
            </div>
          ) : null}
          <div>
            <span className="muted">Сформировано:</span> {generatedAt}
          </div>
        </div>

        <div className="stats-grid">
          <Stat label="Заготовлено" value={fmtVol(inVolumeTotal)} unit="м³" tone="green" />
          <Stat label="Вывезено" value={fmtVol(outVolumeTotal)} unit="м³" tone="blue" />
          <Stat label="Остаток сейчас" value={fmtVol(totalStock)} unit="м³" tone="amber" />
          <Stat
            label="Корректировки"
            value={signedVolume(adjustVolumeTotal)}
            unit="м³"
            tone={adjustVolumeTotal < -0.0005 ? 'red' : 'default'}
          />
        </div>
        <div className="summary-note">
          Заготовлено: {fmt(inQtySum, 0)} шт. · Вывезено: {fmt(outQtySum, 0)} шт. · Остаток:{' '}
          {fmt(totalQty, 0)} шт.
          {shortage > 0.0005 || surplus > 0.0005
            ? ` · Недостача: ${fmtVol(shortage)} м³ · Излишек: ${fmtVol(surplus)} м³`
            : ''}
        </div>

        <section className="summary-section">
          <h2 className="summary-h2">По сортиментам</h2>
          {byAssortment.length === 0 ? (
            <div className="muted">Нет данных за период.</div>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Сортимент</th>
                    <th className="num">Приход, м³</th>
                    <th className="num">Вывезено, м³</th>
                    <th className="num">Остаток, м³</th>
                  </tr>
                </thead>
                <tbody>
                  {byAssortment.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td className="num">{fmtVol(row.inVolume)}</td>
                      <td className="num">{fmtVol(row.outVolume)}</td>
                      <td className="num">{fmtVol(row.stockVolume)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Итого</td>
                    <td className="num">{fmtVol(inVolumeTotal)}</td>
                    <td className="num">{fmtVol(outVolumeTotal)}</td>
                    <td className="num">{fmtVol(totalStock)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        <section className="summary-section">
          <h2 className="summary-h2">По лесосекам</h2>
          {byLesoseka.length === 0 ? (
            <div className="muted">Нет данных за период.</div>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Лесосека</th>
                    <th className="num">Штабелей</th>
                    <th className="num">Приход, м³</th>
                    <th className="num">Вывезено, м³</th>
                    <th className="num">Остаток, м³</th>
                  </tr>
                </thead>
                <tbody>
                  {byLesoseka.map((row) => (
                    <tr key={row.name}>
                      <td>{row.name}</td>
                      <td className="num">{row.stacks}</td>
                      <td className="num">{fmtVol(row.inVolume)}</td>
                      <td className="num">{fmtVol(row.outVolume)}</td>
                      <td className="num">{fmtVol(row.stockVolume)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Итого</td>
                    <td className="num">—</td>
                    <td className="num">{fmtVol(inVolumeTotal)}</td>
                    <td className="num">{fmtVol(outVolumeTotal)}</td>
                    <td className="num">{fmtVol(totalStock)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        <section className="summary-section">
          <h2 className="summary-h2">Инвентаризации и расхождения</h2>
          {periodSessions.length === 0 && adjustments.length === 0 ? (
            <div className="muted">За период инвентаризаций и корректировок не было.</div>
          ) : (
            <>
              {periodSessions.length > 0 ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Дата</th>
                        <th>Склад</th>
                        <th className="num">Учёт, м³</th>
                        <th className="num">Факт, м³</th>
                        <th className="num">Разница, м³</th>
                      </tr>
                    </thead>
                    <tbody>
                      {periodSessions.map((session) => (
                        <tr key={session.id}>
                          <td>{formatDate(session.date)}</td>
                          <td>{session.warehouseName}</td>
                          <td className="num">{fmtVol(session.totalBook)}</td>
                          <td className="num">{fmtVol(session.totalActual)}</td>
                          <td
                            className={`num${
                              Math.abs(session.totalDiff) > 0.0005 && session.totalDiff < 0
                                ? ' text-red'
                                : ''
                            }`}
                          >
                            {signedVolume(session.totalDiff)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {adjustments.length > 0 ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Дата</th>
                        <th>Штабель</th>
                        <th className="num">Учёт → факт, м³</th>
                        <th className="num">Разница, м³</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adjustments.slice(0, 10).map((movement) => (
                        <tr key={movement.id}>
                          <td>{formatDate(movement.date)}</td>
                          <td>№ {stackNumber(movement.stackId)}</td>
                          <td className="num">
                            {fmtVol(movement.baseVolume ?? 0)} → {fmtVol(movement.actualVolume ?? 0)}
                          </td>
                          <td
                            className={`num${
                              movement.volume < 0 ? ' text-red' : ''
                            }`}
                          >
                            {signedVolume(movement.volume)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              <div className="summary-note">
                Недостача по корректировкам: {fmtVol(shortage)} м³ · Излишек: {fmtVol(surplus)} м³
              </div>
            </>
          )}
        </section>

        <section className="summary-section">
          <h2 className="summary-h2">Задачи</h2>
          <div className="summary-note">
            Выполнено за период: {periodDoneTasks.length} · Просрочено сейчас:{' '}
            {overdueOpen.length} · Открыто: {openTasks.length}
          </div>
          {periodDoneTasks.length > 0 ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Выполнено</th>
                    <th>Задача</th>
                    <th>Срок</th>
                  </tr>
                </thead>
                <tbody>
                  {periodDoneTasks.slice(0, 8).map((task) => (
                    <tr key={task.id}>
                      <td>
                        {task.completedAt ? formatDate(task.completedAt.slice(0, 10)) : '—'}
                      </td>
                      <td>{task.title}</td>
                      <td>{formatDate(task.dueDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {overdueOpen.length > 0 ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Просрочено</th>
                    <th>Задача</th>
                    <th>Категория</th>
                  </tr>
                </thead>
                <tbody>
                  {overdueOpen.slice(0, 8).map((task) => (
                    <tr key={task.id}>
                      <td className="text-red">{formatDate(task.dueDate)}</td>
                      <td>{task.title}</td>
                      <td>{taskCategoryLabel(task.category)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {periodDoneTasks.length === 0 && overdueOpen.length === 0 ? (
            <div className="muted">Задач за период нет, просроченных нет.</div>
          ) : null}
        </section>

        <section className="summary-section">
          <h2 className="summary-h2">Фотофиксация</h2>
          <div className="summary-note">
            Добавлено фото за период: {periodPhotos.length} · Подсчётов по фото: {periodCounts.length}{' '}
            · Штабелей с новыми фото: {stacksWithPhotos}
          </div>
          {photoPreview.length > 0 ? (
            <div className="summary-photo-grid">
              {photoPreview.map((photo) => {
                const stack = stackById.get(photo.stackId)
                return (
                  <div key={photo.id} className="summary-photo-card">
                    <PhotoImage
                      blob={photo.blob}
                      cacheKey={`photo:${photo.id}`}
                      alt={photo.caption ?? 'Фото штабеля'}
                    />
                    <div className="summary-photo-caption">
                      {stack ? `Штабель № ${stack.number} · ` : ''}
                      {formatDateTime(photo.createdAt)}
                      {photo.caption ? ` · ${photo.caption}` : ''}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="muted">За период фото не добавлялись.</div>
          )}
        </section>

        <div className="act-signatures">
          <div className="signature-line">
            {printSettings.master ? `${printSettings.master} (мастер леса)` : 'Мастер леса'}
          </div>
          <div className="signature-line">Ознакомлен</div>
        </div>
        <div className="print-footer print-only">
          Сформировано: {generatedAt}. Данные хранятся на устройстве пользователя.
        </div>
      </Card>

      <div className="no-print muted small-note">
        Сводка не заменяет официальный учёт в ЕГАИС и 1С.
      </div>
      <div className="bottom-space" />
    </div>
  )
}

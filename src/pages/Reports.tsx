import { EMPTY } from '../constants'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { buildDynamics } from '../charts'
import { DynamicsChart } from '../components/charts/DynamicsChart'
import { StockBars } from '../components/charts/StockBars'
import { describeLines, movementQty, movementVolume, stockOf } from '../stock'
import type { Movement, StockInfo } from '../types'
import { Button, Card, Empty, LinkButton, PageHead, Stat } from '../components/ui'
import { exportSheets } from '../exportExcel'
import { fmt, fmtVol, formatDate, fileStamp, todayISO } from '../utils'

function monthStart(): string {
  const d = new Date()
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-01`
}

export default function Reports() {
  const stacks = useLiveQuery(() => db.stacks.toArray(), []) ?? EMPTY
  const movements = useLiveQuery(() => db.movements.toArray(), []) ?? EMPTY
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? EMPTY
  const species = useLiveQuery(() => db.species.toArray(), []) ?? EMPTY
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? EMPTY

  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(todayISO())
  const [generatedAt] = useState(() => new Date().toLocaleString('ru-RU'))
  const [stockView, setStockView] = useState<'assortment' | 'species'>('assortment')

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
  const speciesName = (id: number) => species.find((s) => s.id === id)?.name ?? '—'
  const assortmentName = (id: number) => assortments.find((a) => a.id === id)?.name ?? '—'
  const warehouseName = (id: number) => warehouses.find((w) => w.id === id)?.name ?? '—'

  const totalStock = active.reduce((sum, s) => sum + (stockByStack.get(s.id!)?.volume ?? 0), 0)
  const totalQty = active.reduce((sum, s) => sum + (stockByStack.get(s.id!)?.qty ?? 0), 0)

  function groupStock(key: 'speciesId' | 'assortmentId' | 'warehouseId', name: (id: number) => string) {
    const map = new Map<number, { volume: number; qty: number; count: number }>()
    for (const stack of active) {
      const stock = stockByStack.get(stack.id!)
      if (!stock || stock.volume <= 0.0005) continue
      const id = stack[key]
      const row = map.get(id) ?? { volume: 0, qty: 0, count: 0 }
      row.volume += stock.volume
      row.qty += stock.qty
      row.count += 1
      map.set(id, row)
    }
    return [...map.entries()]
      .map(([id, value]) => ({ id, name: name(id), ...value }))
      .sort((a, b) => b.volume - a.volume)
  }

  const bySpecies = groupStock('speciesId', speciesName)
  const byAssortment = groupStock('assortmentId', assortmentName)
  const byWarehouse = groupStock('warehouseId', warehouseName)

  const stackRows = active
    .map((stack) => ({ stack, stock: stockByStack.get(stack.id!) ?? { volume: 0, qty: 0 } }))
    .filter((row) => row.stock.volume > 0.0005)
    .sort((a, b) => b.stock.volume - a.stock.volume)

  const periodMovements = movements
    .filter((m) => m.date >= from && m.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))

  let inVolume = 0
  let outVolume = 0
  let adjustVolume = 0
  for (const m of periodMovements) {
    if (m.type === 'in') inVolume += movementVolume(m)
    else if (m.type === 'out') outVolume += m.volume
    else adjustVolume += m.volume
  }

  const adjustments = periodMovements.filter((m) => m.type === 'adjust')
  const shortage = adjustments
    .filter((m) => m.volume < 0)
    .reduce((sum, m) => sum + Math.abs(m.volume), 0)
  const surplus = adjustments
    .filter((m) => m.volume > 0)
    .reduce((sum, m) => sum + m.volume, 0)
  const stackNumber = (id: number) => stacks.find((s) => s.id === id)?.number ?? '—'

  const dynamics = buildDynamics(movements, from, to)
  const warehouseFlow = new Map<number, { inVolume: number; outVolume: number }>()
  for (const movement of periodMovements) {
    const stack = stacks.find((item) => item.id === movement.stackId)
    if (!stack) continue
    const flow = warehouseFlow.get(stack.warehouseId) ?? { inVolume: 0, outVolume: 0 }
    if (movement.type === 'in') flow.inVolume += movementVolume(movement)
    else if (movement.type === 'out') flow.outVolume += movementVolume(movement)
    warehouseFlow.set(stack.warehouseId, flow)
  }
  const warehouseBars = warehouses
    .map((warehouse) => {
      const stock = byWarehouse.find((row) => row.id === warehouse.id)
      const flow = warehouseFlow.get(warehouse.id!) ?? { inVolume: 0, outVolume: 0 }
      return {
        id: warehouse.id!,
        label: warehouse.name,
        volume: stock?.volume ?? 0,
        qty: stock?.qty ?? 0,
        extra: `приход ${fmtVol(flow.inVolume)} · отгрузка ${fmtVol(flow.outVolume)} м³ за период`,
        hasFlow: flow.inVolume > 0.0005 || flow.outVolume > 0.0005,
      }
    })
    .filter((row) => row.volume > 0.0005 || row.hasFlow)
  const assortmentBars = byAssortment.map((row) => ({
    id: row.id,
    label: row.name,
    volume: row.volume,
    qty: row.qty,
    extra: `${row.count} штаб.`,
  }))
  const speciesBars = bySpecies.map((row) => ({
    id: row.id,
    label: row.name,
    volume: row.volume,
    qty: row.qty,
    extra: `${row.count} штаб.`,
  }))

  async function exportStock() {
    const stackSheet = stackRows.map(({ stack, stock }) => ({
      'Штабель': `№ ${stack.number}`,
      Склад: warehouseName(stack.warehouseId),
      Порода: speciesName(stack.speciesId),
      Сортимент: assortmentName(stack.assortmentId),
      'Квартал': stack.plot ?? '',
      'Лесосека': stack.lesoseka ?? '',
      'Кол-во, шт.': stock.qty,
      'Объём, м³': stock.volume,
    }))
    const groupSheet = (rows: { name: string; count: number; volume: number; qty: number }[]) =>
      rows.map((row) => ({
        Позиция: row.name,
        'Штабелей': row.count,
        'Кол-во, шт.': row.qty,
        'Объём, м³': row.volume,
      }))
    await exportSheets(
      [
        { name: 'Остатки по штабелям', rows: stackSheet },
        { name: 'По сортиментам', rows: groupSheet(byAssortment) },
        { name: 'По породам', rows: groupSheet(bySpecies) },
        { name: 'По складам', rows: groupSheet(byWarehouse) },
      ],
      `lesnoy-sklad-ostatki-${fileStamp()}.xlsx`,
    )
  }

  async function exportMovement() {
    const rows = periodMovements.map((m) => {
      const stack = stacks.find((s) => s.id === m.stackId)
      return {
        Дата: formatDate(m.date),
        'Штабель': stack ? `№ ${stack.number}` : '',
        Склад: stack ? warehouseName(stack.warehouseId) : '',
        Порода: stack ? speciesName(stack.speciesId) : '',
        Сортимент: stack ? assortmentName(stack.assortmentId) : '',
        Операция: m.type === 'in' ? 'Приход' : m.type === 'out' ? 'Отгрузка' : 'Инвентаризация',
        'Размеры': describeLines(m.lines),
        'Объём, м³': movementVolume(m),
        'Кол-во, шт.': movementQty(m) || '',
        'Контрагент': m.counterparty ?? '',
        Машина: m.vehicle ?? '',
        Водитель: m.driver ?? '',
        Документ: m.document ?? '',
        Примечание: m.note ?? '',
      }
    })
    const adjustmentRows = adjustments.map((m) => ({
      Дата: formatDate(m.date),
      'Штабель': `№ ${stackNumber(m.stackId)}`,
      'Учёт, м³': m.baseVolume ?? '',
      'Факт, м³': m.actualVolume ?? '',
      'Разница, м³': movementVolume(m),
      Примечание: m.note ?? '',
    }))
    await exportSheets(
      [
        { name: 'Движение за период', rows },
        { name: 'Расхождения', rows: adjustmentRows },
      ],
      `lesnoy-sklad-dvizhenie-${from}_${to}.xlsx`,
    )
  }

  return (
    <div className="page print-report">
      <PageHead
        title="Отчёты"
        subtitle="Остатки и движение"
        right={
          <Button variant="secondary" small onClick={() => window.print()}>
            Печать
          </Button>
        }
      />

      <Card className="no-print">
        <div className="setting-title">Сводка для руководства</div>
        <p className="muted">
          Готовый отчёт за период: объёмы, лесосеки, расхождения, задачи и фото. Можно распечатать,
          сохранить в PDF/Excel или отправить.
        </p>
        <LinkButton to="/summary" block>
          Открыть сводку
        </LinkButton>
      </Card>

      <Card className="period-card no-print">
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Период с</span>
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">по</span>
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      </Card>

      <div className="report-title print-only">
        <h1>Лесной склад — отчёт</h1>
        <div>Период: {formatDate(from)} — {formatDate(to)}</div>
      </div>

      <div className="stats-grid">
        <Stat label="Остаток сейчас" value={fmtVol(totalStock)} unit="м³" tone="green" />
        <Stat label="Приход за период" value={fmtVol(inVolume)} unit="м³" tone="blue" />
        <Stat label="Отгрузка за период" value={fmtVol(outVolume)} unit="м³" tone="amber" />
        <Stat
          label="Корректировка"
          value={`${adjustVolume > 0 ? '+' : adjustVolume < 0 ? '−' : ''}${fmtVol(Math.abs(adjustVolume))}`}
          unit="м³"
          tone={adjustVolume < 0 ? 'red' : 'default'}
        />
      </div>

      <div className="muted report-note">
        Всего на складах: {fmtVol(totalStock)} м³{totalQty > 0 ? `, ${fmt(totalQty, 0)} шт.` : ''}. Операций за период:{' '}
        {periodMovements.length}.
      </div>

      <section className="section reports-dynamics">
        <div className="section-head">
          <h2>Динамика</h2>
          <span className="muted">
            {dynamics.group === 'day' ? 'по дням' : dynamics.group === 'week' ? 'по неделям' : 'по месяцам'}
          </span>
        </div>
        <Card>
          <DynamicsChart buckets={dynamics.buckets} />
        </Card>
      </section>

      <div className="reports-stock-grid">
        <section className="section">
          <div className="section-head">
            <h2>Остатки по складам</h2>
            <span className="muted">{warehouseBars.length}</span>
          </div>
          <Card>
            <StockBars rows={warehouseBars} emptyText="Нет остатков" />
          </Card>
        </section>

        <section className="section">
          <div className="section-head">
            <h2>Остатки по сортиментам и породам</h2>
          </div>
          <Card>
            <div className="segmented no-print" style={{ marginBottom: 12, maxWidth: 260 }}>
              <button
                type="button"
                className={stockView === 'assortment' ? 'active' : ''}
                onClick={() => setStockView('assortment')}
              >
                Сортименты
              </button>
              <button
                type="button"
                className={stockView === 'species' ? 'active' : ''}
                onClick={() => setStockView('species')}
              >
                Породы
              </button>
            </div>
            <StockBars
              rows={stockView === 'assortment' ? assortmentBars : speciesBars}
              emptyText="Нет остатков"
            />
          </Card>
        </section>
      </div>

      <Card className="no-print">
        <div className="form-stack">
          <LinkButton to="/lesoseki" variant="secondary" block>
            Сводка по лесосекам
          </LinkButton>
          <LinkButton to="/act/stock" variant="secondary" block>
            Ведомость остатков (печать)
          </LinkButton>
        </div>
      </Card>

      <section className="section">
        <div className="section-head">
          <h2>Расхождения</h2>
          <span className="muted">{adjustments.length}</span>
        </div>
        {adjustments.length === 0 ? (
          <Card>
            <div className="muted">За выбранный период инвентаризаций не было.</div>
          </Card>
        ) : (
          <Card className="table-card">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Штабель</th>
                    <th className="num">Учёт → факт, м³</th>
                    <th className="num">Разница, м³</th>
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div>№ {stackNumber(m.stackId)}</div>
                        <div className="muted table-sub">{formatDate(m.date)}</div>
                      </td>
                      <td className="num">
                        {fmtVol(m.baseVolume ?? 0)} → {fmtVol(m.actualVolume ?? 0)}
                      </td>
                      <td className={`num${m.volume < 0 ? ' text-red' : ''}`}>
                        {m.volume > 0 ? '+' : m.volume < 0 ? '−' : ''}
                        {fmtVol(Math.abs(m.volume))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-note">
              Недостача: {fmtVol(shortage)} м³ · Излишек: {fmtVol(surplus)} м³
            </div>
          </Card>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Остатки по сортиментам</h2>
          <span className="muted">{byAssortment.length}</span>
        </div>
        {byAssortment.length === 0 ? (
          <Card><div className="muted">Нет остатков.</div></Card>
        ) : (
          <Card className="table-card">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Сортимент</th><th className="num">Объём, м³</th></tr>
                </thead>
                <tbody>
                  {byAssortment.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div>{row.name}</div>
                        <div className="muted table-sub">
                          {row.count} {row.count === 1 ? 'штабель' : 'штабеля'} · {fmt(row.qty, 0)} шт.
                        </div>
                      </td>
                      <td className="num">{fmtVol(row.volume)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td>Итого</td><td className="num">{fmtVol(totalStock)}</td></tr>
                </tfoot>
              </table>
            </div>
          </Card>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Остатки по породам</h2>
          <span className="muted">{bySpecies.length}</span>
        </div>
        {bySpecies.length === 0 ? (
          <Card><div className="muted">Нет остатков.</div></Card>
        ) : (
          <Card className="table-card">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Порода</th><th className="num">Штабелей</th><th className="num">Объём, м³</th></tr>
                </thead>
                <tbody>
                  {bySpecies.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td className="num">{row.count}</td>
                      <td className="num">{fmtVol(row.volume)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Остатки по складам</h2>
          <span className="muted">{byWarehouse.length}</span>
        </div>
        {byWarehouse.length === 0 ? (
          <Card><div className="muted">Нет остатков.</div></Card>
        ) : (
          <Card className="table-card">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Склад</th><th className="num">Штабелей</th><th className="num">Объём, м³</th></tr>
                </thead>
                <tbody>
                  {byWarehouse.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td className="num">{row.count}</td>
                      <td className="num">{fmtVol(row.volume)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Остатки по штабелям</h2>
          <span className="muted">{stackRows.length}</span>
        </div>
        {stackRows.length === 0 ? (
          <Empty icon="📊" title="Нет остатков" text="Добавьте приход на штабели, чтобы увидеть отчёт." />
        ) : (
          <Card className="table-card">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Штабель</th><th>Порода / сортимент</th><th className="num">Кол-во</th><th className="num">Объём, м³</th></tr>
                </thead>
                <tbody>
                  {stackRows.map(({ stack, stock }) => (
                    <tr key={stack.id}>
                      <td>№ {stack.number}</td>
                      <td>
                        <div>{speciesName(stack.speciesId)}</div>
                        <div className="muted table-sub">{assortmentName(stack.assortmentId)}</div>
                      </td>
                      <td className="num">{fmt(stock.qty, 0)}</td>
                      <td className="num">{fmtVol(stock.volume)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </section>

      <Card className="no-print">
        <div className="form-stack">
          <Button block onClick={() => void exportStock()}>Excel: остатки</Button>
          <Button variant="secondary" block onClick={() => void exportMovement()}>Excel: движение за период</Button>
        </div>
      </Card>

      <div className="print-footer print-only">
        Сформировано: {generatedAt}. Данные хранятся на устройстве пользователя.
      </div>

      <div className="bottom-space" />
    </div>
  )
}

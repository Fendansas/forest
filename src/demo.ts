import {
  addAudit,
  db,
  DEFAULT_ASSORTMENTS,
  DEFAULT_SPECIES,
  DEFAULT_WAREHOUSES,
  ensureSeeded,
  setSetting,
} from './db'
import type { Movement, Stack, VolumeLine } from './types'
import { lineVolume } from './volume'
import { round3 } from './utils'

function localDate(d: Date): string {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`
}

function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return localDate(d)
}

function daysAgoIso(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString()
}

function line(diameter: number, length: number, qty: number): VolumeLine {
  return { diameter, length, qty, volume: lineVolume(diameter, length, qty) ?? 0 }
}

function total(lines: VolumeLine[]): number {
  return round3(lines.reduce((sum, l) => sum + l.volume, 0))
}

function totalQty(lines: VolumeLine[]): number {
  return lines.reduce((sum, l) => sum + l.qty, 0)
}

function makeDemoPhoto(title: string, caption: string, sky: [string, string]): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = 1000
  canvas.height = 750
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, 0, 520)
  gradient.addColorStop(0, sky[0])
  gradient.addColorStop(1, sky[1])
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1000, 750)

  // земля
  ctx.fillStyle = '#5c6b45'
  ctx.fillRect(0, 540, 1000, 210)
  ctx.fillStyle = '#4a5738'
  ctx.fillRect(0, 600, 1000, 150)

  // штабель брёвен
  const tones = ['#a9744f', '#b9855c', '#8f5f3c', '#c08f63']
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const x = 170 + col * 105 + (row % 2) * 52
      const y = 500 - row * 68
      const r = 36
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = tones[(row + col) % tones.length]
      ctx.fill()
      ctx.lineWidth = 4
      ctx.strokeStyle = '#6b4429'
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, r * 0.55, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(107,68,41,0.55)'
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }

  ctx.fillStyle = 'rgba(0,0,0,0.45)'
  ctx.fillRect(0, 0, 1000, 92)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px system-ui, sans-serif'
  ctx.fillText(title, 32, 58)
  ctx.font = '24px system-ui, sans-serif'
  ctx.fillStyle = '#e8f0e2'
  ctx.fillText(caption, 32, 700)

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Не удалось создать демо-фото'))), 'image/jpeg', 0.8)
  })
}

export async function seedDemo(): Promise<void> {
  await ensureSeeded()
  const [species, assortments, warehouses] = await Promise.all([
    db.species.toArray(),
    db.assortments.toArray(),
    db.warehouses.toArray(),
  ])

  const speciesId = (name: string) => (species.find((s) => s.name === name) ?? species[0]).id!
  const assortmentId = (name: string) => (assortments.find((a) => a.name === name) ?? assortments[0]).id!
  const warehouseId = (name: string) => (warehouses.find((w) => w.name === name) ?? warehouses[0]).id!

  const now = new Date().toISOString()

  const stack1: Stack = {
    number: 'Д-1',
    warehouseId: warehouseId('Основной склад'),
    speciesId: speciesId('Сосна'),
    assortmentId: assortmentId('Пиловочник'),
    plot: '12',
    lesoseka: '12/1',
    note: 'Демо-штабель у дороги',
    createdAt: daysAgoIso(12),
    updatedAt: now,
    demo: true,
  }
  const stack2: Stack = {
    number: 'Д-2',
    warehouseId: warehouseId('Верхний склад'),
    speciesId: speciesId('Ель'),
    assortmentId: assortmentId('Баланс'),
    plot: '14',
    lesoseka: '14/2',
    note: 'Демо-штабель на верхнем складе',
    createdAt: daysAgoIso(9),
    updatedAt: now,
    demo: true,
  }
  const stack3: Stack = {
    number: 'Д-3',
    warehouseId: warehouseId('Основной склад'),
    speciesId: speciesId('Берёза'),
    assortmentId: assortmentId('Дрова'),
    plot: '15',
    note: 'Демо-штабель дров',
    createdAt: daysAgoIso(6),
    updatedAt: now,
    demo: true,
  }
  const stack4: Stack = {
    number: 'Д-4',
    warehouseId: warehouseId('Основной склад'),
    speciesId: speciesId('Ольха чёрная'),
    assortmentId: assortmentId('Фанкряж'),
    plot: '16',
    lesoseka: '16/1',
    note: 'Демо-штабель фанкряжа',
    createdAt: daysAgoIso(3),
    updatedAt: now,
    demo: true,
  }

  const id1 = await db.stacks.add(stack1)
  const id2 = await db.stacks.add(stack2)
  const id3 = await db.stacks.add(stack3)
  const id4 = await db.stacks.add(stack4)

  const in1 = [line(24, 6, 40), line(20, 6, 60), line(28, 4, 25)]
  const in2 = [line(16, 4, 120), line(18, 4, 80)]
  const in3 = [line(30, 3, 50), line(26, 3, 40)]
  const in4 = [line(40, 6, 15), line(36, 6, 20)]

  const movements: Movement[] = [
    {
      stackId: id1,
      type: 'in',
      date: daysAgo(11),
      createdAt: daysAgoIso(11),
      lines: in1,
      volume: total(in1),
      qty: totalQty(in1),
      note: 'Привезли с делянки 12/1',
    },
    {
      stackId: id1,
      type: 'out',
      date: daysAgo(4),
      createdAt: daysAgoIso(4),
      volume: 10.5,
      qty: 30,
      counterparty: 'ЧУП «Лес-Трейд»',
      vehicle: 'АА 1234-5',
      document: 'ТТН № 001',
      note: 'Демо-отгрузка',
    },
    {
      stackId: id2,
      type: 'in',
      date: daysAgo(8),
      createdAt: daysAgoIso(8),
      lines: in2,
      volume: total(in2),
      qty: totalQty(in2),
      note: 'Баланс с делянки 14/2',
    },
    {
      stackId: id3,
      type: 'in',
      date: daysAgo(5),
      createdAt: daysAgoIso(5),
      lines: in3,
      volume: total(in3),
      qty: totalQty(in3),
      note: 'Дрова для местных нужд',
    },
    {
      stackId: id4,
      type: 'in',
      date: daysAgo(2),
      createdAt: daysAgoIso(2),
      lines: in4,
      volume: total(in4),
      qty: totalQty(in4),
      note: 'Фанкряж, делянка 16/1',
    },
  ]

  const in1Total = total(in1)
  const out1 = 10.5
  const book1 = round3(in1Total - out1)
  movements.push({
    stackId: id1,
    type: 'adjust',
    date: daysAgo(1),
    createdAt: daysAgoIso(1),
    volume: -0.5,
    qty: -2,
    baseVolume: book1,
    actualVolume: round3(book1 - 0.5),
    baseQty: totalQty(in1) - 30,
    actualQty: totalQty(in1) - 30 - 2,
    note: 'Плановая инвентаризация: небольшое расхождение',
  })

  for (const m of movements) {
    await db.movements.add(m)
  }

  await addAudit('stack.create', 'Создан демо-штабель Д-1', id1)
  await addAudit('stack.create', 'Создан демо-штабель Д-2', id2)
  await addAudit('stack.create', 'Создан демо-штабель Д-3', id3)
  await addAudit('stack.create', 'Создан демо-штабель Д-4', id4)
  await addAudit('movement.out', 'Демо-отгрузка 10,5 м³', id1)
  await addAudit('movement.adjust', 'Демо-инвентаризация: −0,5 м³', id1)

  try {
    const photo1 = await makeDemoPhoto('Штабель Д-1', 'Сосна · пиловочник · 03.12', ['#9dc3e6', '#dbe9f5'])
    const photo2 = await makeDemoPhoto('Штабель Д-1', 'Вид сбоку после отгрузки', ['#c9d6b8', '#e8eedd'])
    const photo3 = await makeDemoPhoto('Штабель Д-2', 'Ель · баланс · верхний склад', ['#b8c9d9', '#e6edf3'])
    await db.photos.add({ stackId: id1, blob: photo1, createdAt: daysAgoIso(11), caption: 'После выкладки' })
    await db.photos.add({ stackId: id1, blob: photo2, createdAt: daysAgoIso(4), caption: 'После отгрузки' })
    await db.photos.add({ stackId: id2, blob: photo3, createdAt: daysAgoIso(8), caption: 'Общий вид' })
  } catch (error) {
    console.warn('Не удалось создать демо-фото', error)
  }

  await setSetting('demoData', '1')
}

export async function clearDemo(): Promise<void> {
  const demoStacks = await db.stacks.filter((s) => Boolean(s.demo)).toArray()
  const ids = demoStacks.map((s) => s.id!).filter(Boolean)
  const demoSessions = await db.inventorySessions
    .filter((session) => session.items.some((item) => ids.includes(item.stackId)))
    .toArray()
  const sessionIds = demoSessions.map((session) => session.id!).filter(Boolean)
  const demoMovements = ids.length ? await db.movements.where('stackId').anyOf(ids).toArray() : []
  const movementIds = demoMovements.map((movement) => movement.id!).filter(Boolean)
  const draftKeys = ids.length
    ? (await db.settings.toArray())
        .filter((setting) => ids.some((id) => setting.key.startsWith(`logDraft:${id}:`)))
        .map((setting) => setting.key)
    : []
  await db.transaction(
    'rw',
    [
      db.stacks,
      db.movements,
      db.photos,
      db.shipmentPhotos,
      db.audit,
      db.settings,
      db.inventorySessions,
      db.tasks,
      db.logCounts,
      db.vehicles,
      db.drivers,
    ],
    async () => {
      for (const id of ids) {
        await db.movements.where('stackId').equals(id).delete()
        await db.photos.where('stackId').equals(id).delete()
        await db.audit.where('stackId').equals(id).delete()
      }
      if (movementIds.length) {
        await db.shipmentPhotos.where('movementId').anyOf(movementIds).delete()
      }
      if (ids.length) {
        await db.tasks.where('stackId').anyOf(ids).delete()
        await db.logCounts.where('stackId').anyOf(ids).delete()
      }
      if (draftKeys.length) await db.settings.bulkDelete(draftKeys)
      if (ids.length) await db.stacks.bulkDelete(ids)
      if (sessionIds.length) await db.inventorySessions.bulkDelete(sessionIds)
      await db.settings.put({ key: 'demoData', value: '0' })
    },
  )
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.stacks,
      db.movements,
      db.photos,
      db.shipmentPhotos,
      db.audit,
      db.species,
      db.assortments,
      db.warehouses,
      db.settings,
      db.inventorySessions,
      db.tasks,
      db.logCounts,
      db.vehicles,
      db.drivers,
    ],
    async () => {
      await Promise.all([
        db.stacks.clear(),
        db.movements.clear(),
        db.photos.clear(),
        db.shipmentPhotos.clear(),
        db.audit.clear(),
        db.species.clear(),
        db.assortments.clear(),
        db.warehouses.clear(),
        db.settings.clear(),
        db.inventorySessions.clear(),
        db.tasks.clear(),
        db.logCounts.clear(),
        db.vehicles.clear(),
        db.drivers.clear(),
      ])
      await db.species.bulkAdd(DEFAULT_SPECIES.map((name) => ({ name })))
      await db.assortments.bulkAdd(DEFAULT_ASSORTMENTS.map((name) => ({ name })))
      await db.warehouses.bulkAdd(DEFAULT_WAREHOUSES.map((name) => ({ name })))
      await db.settings.put({ key: 'firstRunDone', value: '1' })
      await db.settings.put({ key: 'demoData', value: '0' })
    },
  )
}

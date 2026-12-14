import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack, IconTrash } from '../components/Icons'
import { StackForm } from '../components/StackForm'
import { Button, Card, LinkButton, PageHead } from '../components/ui'
import { addAudit, db } from '../db'
import { clearLogDraft } from '../logDraft'
import type { Stack } from '../types'

export default function StackEdit() {
  const { id } = useParams()
  const stackId = Number(id)
  const navigate = useNavigate()
  const stack = useLiveQuery(() => db.stacks.get(stackId), [stackId])

  if (stack === undefined) return <div className="page muted">Загрузка…</div>
  if (!stack) {
    return (
      <div className="page">
        <PageHead title="Штабель не найден" back={<LinkButton to="/stacks" variant="ghost" small><IconBack size={22} /></LinkButton>} />
      </div>
    )
  }

  async function submit(value: {
    number: string
    warehouseId: number | ''
    speciesId: number | ''
    assortmentId: number | ''
    plot: string
    lesoseka: string
    note: string
  }) {
    const updated: Stack = {
      ...stack!,
      number: value.number.trim(),
      warehouseId: Number(value.warehouseId),
      speciesId: Number(value.speciesId),
      assortmentId: Number(value.assortmentId),
      plot: value.plot.trim() || undefined,
      lesoseka: value.lesoseka.trim() || undefined,
      note: value.note.trim() || undefined,
      updatedAt: new Date().toISOString(),
    }
    await db.stacks.put(updated)
    await addAudit('stack.update', `Изменён штабель № ${updated.number}`, stackId)
    navigate(`/stacks/${stackId}`, { replace: true })
  }

  async function remove() {
    if (!stack) return
    const ok = window.confirm(
      `Удалить штабель № ${stack.number}? Все движения и фото этого штабеля будут удалены.`,
    )
    if (!ok) return
    const movementIds = (await db.movements.where('stackId').equals(stackId).toArray())
      .map((movement) => movement.id!)
      .filter(Boolean)
    await db.transaction(
      'rw',
      [db.stacks, db.movements, db.photos, db.shipmentPhotos, db.logCounts, db.audit],
      async () => {
        if (movementIds.length) {
          await db.shipmentPhotos.where('movementId').anyOf(movementIds).delete()
        }
        await db.movements.where('stackId').equals(stackId).delete()
        await db.photos.where('stackId').equals(stackId).delete()
        await db.logCounts.where('stackId').equals(stackId).delete()
        await db.audit.where('stackId').equals(stackId).delete()
        await db.stacks.delete(stackId)
      },
    )
    await addAudit('stack.delete', `Удалён штабель № ${stack.number}`)
    await clearLogDraft(stackId).catch(() => undefined)
    navigate('/stacks', { replace: true })
  }

  return (
    <div className="page">
      <PageHead
        title="Изменить штабель"
        subtitle={`№ ${stack.number}`}
        back={
          <LinkButton to={`/stacks/${stackId}`} variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />
      <StackForm
        initial={{
          number: stack.number,
          warehouseId: stack.warehouseId,
          speciesId: stack.speciesId,
          assortmentId: stack.assortmentId,
          plot: stack.plot ?? '',
          lesoseka: stack.lesoseka ?? '',
          note: stack.note ?? '',
        }}
        submitLabel="Сохранить изменения"
        onSubmit={submit}
        extra={
          <Card className="danger-zone">
            <div className="danger-title">Опасная зона</div>
            <p className="muted">Удаление штабеля нельзя отменить. Сначала сделайте резервную копию, если нужно.</p>
            <Button variant="danger" block onClick={() => void remove()}>
              <IconTrash size={18} /> Удалить штабель
            </Button>
          </Card>
        }
      />
    </div>
  )
}

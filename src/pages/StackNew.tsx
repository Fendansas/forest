import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconBack } from '../components/Icons'
import { StackForm } from '../components/StackForm'
import { LinkButton, PageHead } from '../components/ui'
import { addAudit, db, suggestStackNumber } from '../db'
import type { Stack } from '../types'

export default function StackNew() {
  const navigate = useNavigate()
  const [number, setNumber] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    suggestStackNumber().then((value) => {
      if (mounted) setNumber(value)
    })
    return () => {
      mounted = false
    }
  }, [])

  async function submit(value: {
    number: string
    warehouseId: number | ''
    speciesId: number | ''
    assortmentId: number | ''
    plot: string
    lesoseka: string
    note: string
  }) {
    const now = new Date().toISOString()
    const stack: Stack = {
      number: value.number.trim(),
      warehouseId: Number(value.warehouseId),
      speciesId: Number(value.speciesId),
      assortmentId: Number(value.assortmentId),
      plot: value.plot.trim() || undefined,
      lesoseka: value.lesoseka.trim() || undefined,
      note: value.note.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    }
    const id = await db.stacks.add(stack)
    await addAudit('stack.create', `Создан штабель № ${stack.number}`, id)
    navigate(`/stacks/${id}`, { replace: true })
  }

  return (
    <div className="page">
      <PageHead
        title="Новый штабель"
        back={
          <LinkButton to="/stacks" variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />
      {number === null ? (
        <div className="muted">Загрузка…</div>
      ) : (
        <StackForm
          initial={{ number }}
          submitLabel="Создать штабель"
          onSubmit={submit}
        />
      )}
    </div>
  )
}

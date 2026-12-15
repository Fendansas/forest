import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconBack } from '../components/Icons'
import { Button, Card, LinkButton, PageHead } from '../components/ui'
import { addAudit } from '../db'
import {
  deleteOld,
  getOldStats,
  getStorageInfo,
  type CleanupCategory,
  type StorageCategory,
  type StorageInfo,
} from '../storage'
import { formatBytes } from '../utils'

const AGE_OPTIONS = [
  { months: 3, name: '3 месяца', older: '3 месяцев' },
  { months: 6, name: '6 месяцев', older: '6 месяцев' },
  { months: 12, name: '1 год', older: '1 года' },
  { months: 24, name: '2 года', older: '2 лет' },
]

const CATEGORIES: Array<{ key: CleanupCategory; title: string; note: string }> = [
  {
    key: 'photos',
    title: 'Фото штабелей',
    note: 'Снимки в карточках штабелей. Сами штабели, движения и остатки не удаляются.',
  },
  {
    key: 'logCounts',
    title: 'Подсчёты по фото',
    note: 'Фото, точки и запись подсчёта. На остатки не влияют, но исчезнут из истории и датасета для обучения.',
  },
  {
    key: 'shipmentPhotos',
    title: 'Фото отгрузок',
    note: 'Снимки машин и прицепов. Отгрузки и документы остаются.',
  },
]

type OldStats = Record<CleanupCategory, StorageCategory>

export default function StoragePage() {
  const [months, setMonths] = useState(12)
  const [info, setInfo] = useState<StorageInfo | null>(null)
  const [oldStats, setOldStats] = useState<OldStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<CleanupCategory | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    void Promise.all([getStorageInfo(), getOldStats(months)])
      .then(([nextInfo, nextOld]) => {
        if (!alive) return
        setInfo(nextInfo)
        setOldStats(nextOld)
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'Не удалось посчитать память.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [months, version])

  const age = AGE_OPTIONS.find((option) => option.months === months) ?? AGE_OPTIONS[2]

  async function handleDelete(category: CleanupCategory) {
    const stats = oldStats?.[category]
    if (!stats || stats.count === 0 || busy) return
    const title = CATEGORIES.find((item) => item.key === category)?.title ?? ''
    const extra =
      category === 'logCounts' ? ' Они исчезнут из истории и из датасета для обучения.' : ''
    const ok = window.confirm(
      `Удалить старые записи «${title}»: ${stats.count} шт. старше ${age.older}?` +
        `${extra}\nБудет освобождено около ${formatBytes(stats.bytes)}.\n\nЭто действие нельзя отменить.`,
    )
    if (!ok) return
    setBusy(category)
    setMessage('')
    setError('')
    try {
      const result = await deleteOld(category, months)
      await addAudit(
        'storage.cleanup',
        `Удалено старых записей: ${title} — ${result.count} шт. старше ${age.older} (${formatBytes(result.bytes)})`,
      )
      setMessage(
        `Удалено: ${title} — ${result.count} шт. Освобождено ${formatBytes(result.bytes)}.`,
      )
      setVersion((value) => value + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось удалить старые записи.')
    } finally {
      setBusy(null)
    }
  }

  const usagePercent =
    info?.usage != null && info.quota ? Math.min(100, Math.max(1, (info.usage / info.quota) * 100)) : 0

  return (
    <div className="page">
      <PageHead
        title="Память"
        subtitle="Фото и старые записи"
        back={
          <LinkButton to="/settings" variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />

      <Card>
        <div className="storage-summary">
          <div className="muted">Ваши данные</div>
          <div className="storage-big">{info ? formatBytes(info.dataBytes) : '…'}</div>
          {info?.usage != null && info.quota ? (
            <>
              <div className="muted">
                Занято приложением: {formatBytes(info.usage)} из {formatBytes(info.quota)}
              </div>
              <div className="storage-bar" aria-hidden="true">
                <div style={{ width: `${usagePercent}%` }} />
              </div>
            </>
          ) : null}
          <div className="cleanup-note">
            Оценка браузера включает кэш приложения и модель подсчёта — около 17 МБ.
          </div>
        </div>
      </Card>

      {message ? (
        <div className="suggest-note">
          <span>{message}</span>
        </div>
      ) : null}
      {error ? <div className="form-error">{error}</div> : null}

      <Card>
        <div className="setting-title">Удалить старые записи</div>
        <p className="muted">
          Выберите срок. Удаляются только фото и записи старше него. Штабели, операции, остатки,
          инвентаризации и документы остаются.
        </p>
        <label className="field-label" htmlFor="storage-age">Удалять старше</label>
        <select
          id="storage-age"
          className="input backup-reminder"
          value={months}
          onChange={(e) => {
            setMessage('')
            setMonths(Number(e.target.value))
          }}
        >
          {AGE_OPTIONS.map((option) => (
            <option key={option.months} value={option.months}>
              {option.name}
            </option>
          ))}
        </select>

        {CATEGORIES.map((category) => {
          const total = info?.[category.key]
          const old = oldStats?.[category.key]
          return (
            <div key={category.key} className="cleanup-row">
              <div className="cleanup-title">{category.title}</div>
              <div className="cleanup-meta">{category.note}</div>
              {total ? (
                <div className="cleanup-meta">
                  Всего: {total.count} шт. · {formatBytes(total.bytes)}
                </div>
              ) : null}
              <div className="cleanup-actions">
                <span className="cleanup-old">
                  {old
                    ? old.count > 0
                      ? `Старше срока: ${old.count} шт. · ${formatBytes(old.bytes)}`
                      : 'Старых записей нет'
                    : loading
                      ? 'Считаю…'
                      : '—'}
                </span>
                <Button
                  variant="danger"
                  small
                  disabled={!old || old.count === 0 || busy !== null}
                  onClick={() => void handleDelete(category.key)}
                >
                  {busy === category.key ? 'Удаляю…' : 'Удалить старые'}
                </Button>
              </div>
            </div>
          )
        })}
      </Card>

      <div className="muted small-note">
        Удалённые фото нельзя вернуть, если не сделана резервная копия.{' '}
        <Link to="/settings" className="section-link">
          Резервные копии →
        </Link>
      </div>

      <div className="bottom-space" />
    </div>
  )
}

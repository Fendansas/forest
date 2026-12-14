import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { IconBack, IconCamera, IconSparkles } from '../components/Icons'
import { LogCountCanvas } from '../components/LogCountCanvas'
import { Button, Card, Field, LinkButton, PageHead } from '../components/ui'
import { addAudit, db } from '../db'
import { clearLogDraft, loadLogDraft, saveLogDraftMeta, saveLogDraftPhoto } from '../logDraft'
import { suggestLogCount, cancelLogSuggestion } from '../logSuggestion'
import { stockOf } from '../stock'
import type { LogCountMarker } from '../types'
import { compressImage, fmt } from '../utils'

export default function LogCountPage() {
  const { id } = useParams()
  const stackId = Number(id)
  const navigate = useNavigate()
  const stack = useLiveQuery(() => db.stacks.get(stackId), [stackId])
  const movements = useLiveQuery(() => db.movements.where('stackId').equals(stackId).toArray(), [stackId]) ?? []

  const fileRef = useRef<HTMLInputElement>(null)
  const startedRef = useRef(false)
  const savedRef = useRef(false)
  const suggestRunRef = useRef(0)
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [markers, setMarkers] = useState<LogCountMarker[]>([])
  const [zoom, setZoom] = useState(1)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [restored, setRestored] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [suggestStatus, setSuggestStatus] = useState<'loading' | 'ready'>('loading')
  const [suggestProgress, setSuggestProgress] = useState({ done: 0, total: 0 })
  const [suggestNote, setSuggestNote] = useState('')
  const [suggestError, setSuggestError] = useState('')
  const [suggestUndo, setSuggestUndo] = useState<LogCountMarker[] | null>(null)

  // Восстанавливаем несохранённый подсчёт, если пользователь случайно вышел.
  useEffect(() => {
    let alive = true
    void loadLogDraft(stackId)
      .then((draft) => {
        if (!alive || !draft || startedRef.current) return
        setPhoto(draft.photo)
        setMarkers(draft.markers)
        setNote(draft.note)
        setRestored(true)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [stackId])

  // Автосохранение точек и примечания.
  useEffect(() => {
    if (!photo) return
    const timer = window.setTimeout(() => {
      if (savedRef.current) return
      void saveLogDraftMeta(stackId, markers, note).catch(() => undefined)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [photo, markers, note, stackId])

  // Если ушли со страницы, результат запущенной подсказки уже не нужен.
  useEffect(() => {
    return () => {
      suggestRunRef.current += 1
      cancelLogSuggestion()
    }
  }, [])

  if (stack === undefined) return <div className="page muted">Загрузка…</div>
  if (!stack) {
    return (
      <div className="page">
        <PageHead
          title="Штабель не найден"
          back={
            <LinkButton to="/stacks" variant="ghost" small>
              <IconBack size={22} />
            </LinkButton>
          }
        />
      </div>
    )
  }

  const stock = stockOf(movements)
  const count = markers.length
  const diff = count - stock.qty

  function chooseNewPhoto() {
    if (markers.length > 0 && !window.confirm('Текущий подсчёт не сохранён. Заменить фото и сбросить разметку?')) {
      return
    }
    fileRef.current?.click()
  }

  async function handleFile(file: File) {
    startedRef.current = true
    savedRef.current = false
    setRestored(false)
    setBusy(true)
    setError('')
    try {
      const blob = await compressImage(file, 1600, 0.85)
      setPhoto(blob)
      setMarkers([])
      setZoom(1)
      await saveLogDraftPhoto(stackId, blob).catch(() => undefined)
      void saveLogDraftMeta(stackId, [], note).catch(() => undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось обработать фото.')
    } finally {
      setBusy(false)
    }
  }

  function discardDraft() {
    if (!window.confirm('Очистить черновик и начать заново?')) return
    void clearLogDraft(stackId)
    setPhoto(null)
    setMarkers([])
    setNote('')
    setZoom(1)
    setRestored(false)
    setError('')
    setSuggestUndo(null)
    setSuggestNote('')
    setSuggestError('')
  }

  function clearSuggestionState() {
    setSuggestUndo(null)
    setSuggestNote('')
    setSuggestError('')
  }

  function addMarker(marker: LogCountMarker) {
    setMarkers((previous) => [...previous, marker])
    clearSuggestionState()
  }

  function removeMarker(index: number) {
    setMarkers((previous) => previous.filter((_, current) => current !== index))
    clearSuggestionState()
  }

  function undoLastMarker() {
    setMarkers((previous) => previous.slice(0, -1))
    clearSuggestionState()
  }

  function resetMarkers() {
    if (markers.length > 5 && !window.confirm(`Сбросить все точки (${markers.length})?`)) {
      return
    }
    setMarkers([])
    clearSuggestionState()
  }

  function removeSuggestedPoints() {
    if (!suggestUndo) return
    setMarkers(suggestUndo)
    setSuggestUndo(null)
    setSuggestNote('')
    setSuggestError('')
  }

  async function suggest() {
    if (!photo || busy || suggesting) return
    if (markers.length > 0 && !window.confirm('Заменить текущие точки найденными моделью?')) {
      return
    }
    const previous = markers
    const run = ++suggestRunRef.current
    setSuggesting(true)
    setSuggestStatus('loading')
    setSuggestProgress({ done: 0, total: 0 })
    setSuggestUndo(null)
    setSuggestNote('')
    setSuggestError('')
    try {
      const result = await suggestLogCount(photo, {
        onStatus: (status) => {
          if (run === suggestRunRef.current) setSuggestStatus(status)
        },
        onProgress: (done, total) => {
          if (run === suggestRunRef.current) setSuggestProgress({ done, total })
        },
      })
      if (run !== suggestRunRef.current) return
      setMarkers(result.points)
      setSuggestUndo(previous)
      if (result.points.length > 0) {
        setSuggestNote(
          `Найдено ${result.points.length} за ${(result.elapsed / 1000).toFixed(1)} с. Проверьте точки: лишние уберите повторным нажатием, пропущенные добавьте.`,
        )
        if (navigator.vibrate) navigator.vibrate(15)
      } else {
        setSuggestNote('Модель не нашла брёвен. Поставьте точки вручную.')
      }
    } catch (e) {
      if (run !== suggestRunRef.current) return
      console.warn('log count suggestion failed', e)
      setSuggestError('Не удалось получить подсказку. Точки можно поставить вручную.')
      setSuggestUndo(previous)
    } finally {
      if (run === suggestRunRef.current) setSuggesting(false)
    }
  }

  async function save() {
    if (!photo || busy) return
    if (markers.length === 0) {
      setError('Нажмите хотя бы на один торец.')
      return
    }
    savedRef.current = true
    setBusy(true)
    setError('')
    try {
      const now = new Date().toISOString()
      await db.logCounts.add({
        stackId,
        photo,
        markers,
        count: markers.length,
        createdAt: now,
        note: note.trim() || undefined,
      })
      await addAudit('logCount.save', `Подсчёт по фото: ${markers.length} шт.`, stackId)
      await clearLogDraft(stackId).catch(() => undefined)
      navigate(`/stacks/${stackId}`, { replace: true })
    } catch (e) {
      savedRef.current = false
      setError(e instanceof Error ? e.message : 'Не удалось сохранить подсчёт.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHead
        title="Подсчёт брёвен"
        subtitle={`Штабель № ${stack.number}`}
        back={
          <LinkButton to={`/stacks/${stackId}`} variant="ghost" small className="back-btn" aria-label="Назад">
            <IconBack size={22} />
          </LinkButton>
        }
      />

      {restored ? (
        <div className="draft-banner">
          <span>Восстановлен несохранённый подсчёт.</span>
          <button type="button" className="link-like" onClick={discardDraft} disabled={suggesting}>
            Начать заново
          </button>
        </div>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void handleFile(file)
          e.target.value = ''
        }}
      />

      {!photo ? (
        <Card>
          <div className="form-stack">
            <div className="muted">
              Сфотографируйте торец штабеля прямо, чтобы все брёвна были видны. Потом нажимайте на каждый
              торец — приложение посчитает.
            </div>
            <Button block disabled={busy} onClick={() => fileRef.current?.click()}>
              <IconCamera size={18} /> {busy ? 'Обработка…' : 'Сфотографировать или выбрать фото'}
            </Button>
            {error ? <div className="form-error">{error}</div> : null}
          </div>
        </Card>
      ) : (
        <>
          <Card>
            <div className="count-top">
              <div>
                <div className="muted">На фото отмечено</div>
                <div className="count-big">
                  {count} <span>шт.</span>
                </div>
                {stock.qty > 0 ? (
                  <div className={`count-compare${diff !== 0 ? ' text-red' : ''}`}>
                    В учёте: {fmt(stock.qty, 0)} шт. · разница: {diff > 0 ? '+' : ''}
                    {fmt(diff, 0)}
                  </div>
                ) : null}
              </div>
              <Button variant="ghost" small onClick={chooseNewPhoto} disabled={suggesting}>
                Другое фото
              </Button>
            </div>

            <div className="segmented" style={{ maxWidth: 280, margin: '10px 0' }}>
              {[1, 1.5, 2, 3].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={zoom === value ? 'active' : ''}
                  onClick={() => setZoom(value)}
                >
                  {String(value).replace('.', ',')}x
                </button>
              ))}
            </div>

            <Button variant="secondary" block disabled={busy || suggesting} onClick={() => void suggest()}>
              <IconSparkles size={18} />{' '}
              {suggesting
                ? suggestStatus === 'loading'
                  ? 'Загружаю модель…'
                  : suggestProgress.total > 0
                    ? `Ищу брёвна… ${suggestProgress.done}/${suggestProgress.total}`
                    : 'Ищу брёвна…'
                : 'Подсказать автоматически'}
            </Button>
            <div className="field-hint suggest-hint">
              Модель работает на телефоне, фото никуда не отправляется. Это подсказка — проверьте точки перед
              сохранением.
            </div>
            {suggestError ? <div className="form-error">{suggestError}</div> : null}

            {suggestNote ? (
              <div className="suggest-note">
                <span>{suggestNote}</span>
                {suggestUndo ? (
                  <button type="button" className="link-like" onClick={removeSuggestedPoints}>
                    Убрать подсказку
                  </button>
                ) : null}
              </div>
            ) : null}

            <LogCountCanvas
              photo={photo}
              markers={markers}
              zoom={zoom}
              editable={!suggesting}
              onAdd={addMarker}
              onRemove={removeMarker}
            />

            <div className="count-actions">
              <Button
                variant="secondary"
                small
                disabled={markers.length === 0 || suggesting}
                onClick={undoLastMarker}
              >
                Отменить последний
              </Button>
              <Button
                variant="ghost"
                small
                disabled={markers.length === 0 || suggesting}
                onClick={resetMarkers}
              >
                Сбросить
              </Button>
            </div>

            <div className="field-hint">
              Нажмите на торец, чтобы поставить точку. Повторное нажатие на точку удаляет её. Подсчёт
              автоматически сохраняется как черновик.
            </div>
          </Card>

          <Card>
            <div className="form-stack">
              <Field label="Примечание" hint="необязательно">
                <textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              {error ? <div className="form-error">{error}</div> : null}
              <Button block disabled={busy || suggesting || markers.length === 0} onClick={() => void save()}>
                {busy ? 'Сохранение…' : 'Сохранить подсчёт'}
              </Button>
            </div>
          </Card>
        </>
      )}

      <div className="bottom-space" />
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Button, Card, PageHead } from '../components/ui'
import { PrintSettingsForm } from '../components/PrintSettingsForm'
import { IconDownload, IconTrash, IconUpload } from '../components/Icons'
import { db, getSetting, removeSetting, setSetting } from '../db'
import { exportBackup, importBackup } from '../backup'
import { exportDataset } from '../dataset'
import { clearAllData, clearDemo, seedDemo } from '../demo'
import {
  getLockMinutes,
  getQuickDiameters,
  getQuickLengths,
  parseNumberList,
  saveLockMinutes,
  saveQuickDiameters,
  saveQuickLengths,
} from '../preferences'
import { APP_VERSION, BUILD_SHA, BUILD_TIME } from '../buildInfo'
import { MODEL_INFO } from '../logSuggestion'
import { getFieldMode, getTheme, saveFieldMode, saveTheme, type ThemeMode } from '../theme'
import { getStorageInfo, type StorageInfo } from '../storage'
import { formatBytes, formatDate, formatDateTime } from '../utils'
import { LOG_LENGTHS } from '../volume'

function CatalogList<T extends { id?: number; name: string }>({
  title,
  hint,
  items,
  add,
  rename,
  remove,
  getExtra,
  extraLabel,
  extraPlaceholder,
}: {
  title: string
  hint?: string
  items: T[]
  add: (name: string, extra?: string) => Promise<unknown>
  rename: (id: number, name: string, extra?: string) => Promise<unknown>
  remove: (id: number, name: string) => Promise<void>
  getExtra?: (item: T) => string | undefined
  extraLabel?: string
  extraPlaceholder?: string
}) {
  const [name, setName] = useState('')
  const [extra, setExtra] = useState('')
  const [busy, setBusy] = useState(false)
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'ru'))

  async function addItem() {
    const trimmed = name.trim()
    if (!trimmed || busy) return
    if (items.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())) {
      window.alert('Такое название уже есть.')
      return
    }
    setBusy(true)
    try {
      await add(trimmed, extra.trim() || undefined)
      setName('')
      setExtra('')
    } finally {
      setBusy(false)
    }
  }

  async function edit(item: T) {
    if (item.id === undefined) return
    const next = window.prompt('Новое название', item.name)
    if (next === null) return
    const trimmed = next.trim()
    if (!trimmed) return
    let nextExtra: string | undefined
    if (extraLabel) {
      const prompted = window.prompt(extraLabel, getExtra?.(item) ?? '')
      if (prompted === null) return
      nextExtra = prompted.trim() || undefined
    }
    if (trimmed === item.name && nextExtra === (getExtra?.(item) ?? undefined)) return
    await rename(item.id, trimmed, nextExtra)
  }

  async function del(item: T) {
    if (item.id === undefined) return
    if (!window.confirm(`Удалить «${item.name}»?`)) return
    try {
      await remove(item.id, item.name)
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'Не удалось удалить.')
    }
  }

  return (
    <Card>
      <div className="catalog-title">{title}</div>
      {hint ? <div className="muted catalog-hint">{hint}</div> : null}
      <div className="catalog-list">
        {sorted.map((item) => {
          const itemExtra = getExtra?.(item)
          return (
            <div key={item.id} className="catalog-row">
              <button type="button" className="catalog-name" onClick={() => void edit(item)}>
                <span>{item.name}</span>
                {itemExtra ? <span className="catalog-extra">{itemExtra}</span> : null}
              </button>
              <button
                type="button"
                className="icon-btn danger"
                onClick={() => void del(item)}
                aria-label={`Удалить ${item.name}`}
              >
                <IconTrash size={17} />
              </button>
            </div>
          )
        })}
      </div>
      {extraLabel ? (
        <div className="catalog-add">
          <input
            className="input"
            value={name}
            placeholder="Добавить название"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void addItem()
              }
            }}
          />
          <input
            className="input"
            value={extra}
            placeholder={extraPlaceholder ?? extraLabel}
            onChange={(e) => setExtra(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void addItem()
              }
            }}
          />
          <Button variant="secondary" onClick={() => void addItem()} disabled={busy}>
            Добавить
          </Button>
        </div>
      ) : (
        <div className="select-add-row">
          <input
            className="input"
            value={name}
            placeholder="Добавить название"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void addItem()
              }
            }}
          />
          <Button variant="secondary" onClick={() => void addItem()} disabled={busy}>
            Добавить
          </Button>
        </div>
      )}
    </Card>
  )
}

export default function Settings() {
  const navigate = useNavigate()
  const species = useLiveQuery(() => db.species.toArray(), []) ?? []
  const assortments = useLiveQuery(() => db.assortments.toArray(), []) ?? []
  const warehouses = useLiveQuery(() => db.warehouses.toArray(), []) ?? []
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), []) ?? []
  const drivers = useLiveQuery(() => db.drivers.toArray(), []) ?? []
  const stacksCount = useLiveQuery(() => db.stacks.count(), []) ?? 0
  const photosCount = useLiveQuery(() => db.photos.count(), []) ?? 0
  const logCountsCount = useLiveQuery(() => db.logCounts.count(), []) ?? 0
  const demo = useLiveQuery(() => getSetting('demoData'), [])
  const pin = useLiveQuery(async () => (await db.settings.get('pin'))?.value ?? null, [])
  const printSettings = useLiveQuery(async () => ({
    leskhoz: (await getSetting('print.leskhoz')) ?? '',
    lesnichestvo: (await getSetting('print.lesnichestvo')) ?? '',
    master: (await getSetting('print.master')) ?? '',
  }), [])

  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const [pinMode, setPinMode] = useState<'set' | 'change' | null>(null)
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [pinError, setPinError] = useState('')

  const [themeMode, setThemeMode] = useState<ThemeMode>(getTheme)
  const [fieldMode, setFieldMode] = useState(getFieldMode)
  const [quickDiameters, setQuickDiameters] = useState(() => getQuickDiameters().join(', '))
  const [quickLengths, setQuickLengths] = useState<number[]>(getQuickLengths)
  const [lockMinutes, setLockMinutes] = useState(() => getLockMinutes())
  const [storage, setStorage] = useState<StorageInfo | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateStatus, setUpdateStatus] = useState('')
  const [updateTone, setUpdateTone] = useState<'muted' | 'ok' | 'warn' | 'error'>('muted')
  const lastBackupAt = useLiveQuery(() => getSetting('lastBackupAt'), [])
  const lastBackupBytes = useLiveQuery(() => getSetting('lastBackupBytes'), [])
  const reminderRaw = useLiveQuery(() => getSetting('backupReminderDays'), [])
  const reminderDays = reminderRaw === undefined ? 7 : Number(reminderRaw) || 0

  useEffect(() => {
    let alive = true
    void getStorageInfo()
      .then((info) => {
        if (alive) setStorage(info)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [stacksCount, photosCount, logCountsCount])

  function changeTheme(mode: ThemeMode) {
    saveTheme(mode)
    setThemeMode(mode)
  }

  function changeFieldMode(enabled: boolean) {
    saveFieldMode(enabled)
    setFieldMode(enabled)
  }

  async function changeReminderDays(value: number) {
    await setSetting('backupReminderDays', String(value))
  }

  async function checkUpdates() {
    if (checkingUpdate) return
    if (!navigator.onLine) {
      setUpdateTone('error')
      setUpdateStatus('Нет подключения к интернету. Проверьте обновление, когда появится сеть.')
      return
    }
    if (!('serviceWorker' in navigator)) {
      setUpdateTone('error')
      setUpdateStatus('В этом браузере проверка обновлений недоступна.')
      return
    }
    setCheckingUpdate(true)
    setUpdateTone('muted')
    setUpdateStatus('Проверяю обновление…')
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration) {
        setUpdateTone('warn')
        setUpdateStatus('Служба обновлений ещё не готова. Закройте и откройте приложение заново.')
        return
      }
      let reloaded = false
      const reload = () => {
        if (reloaded) return
        reloaded = true
        window.location.reload()
      }
      navigator.serviceWorker.addEventListener('controllerchange', reload)
      await registration.update()
      await new Promise((resolve) => window.setTimeout(resolve, 1500))
      if (registration.installing || registration.waiting) {
        setUpdateTone('ok')
        setUpdateStatus('Найдена новая версия. Обновляем приложение…')
        window.setTimeout(reload, 2500)
      } else {
        navigator.serviceWorker.removeEventListener('controllerchange', reload)
        setUpdateTone('ok')
        setUpdateStatus('У вас последняя версия.')
      }
    } catch (error) {
      console.warn('update check failed', error)
      setUpdateTone('error')
      setUpdateStatus('Не удалось проверить обновление. Проверьте интернет и попробуйте ещё раз.')
    } finally {
      setCheckingUpdate(false)
    }
  }

  function changeLockMinutes(value: number) {
    saveLockMinutes(value)
    setLockMinutes(value)
  }

  function saveQuickSizes() {
    const diameters = [
      ...new Set(
        parseNumberList(quickDiameters)
          .filter((value) => value >= 6 && value <= 120)
          .map((value) => Math.round(value)),
      ),
    ].sort((a, b) => a - b)
    const lengths = [...new Set(quickLengths)].sort((a, b) => a - b)
    if (diameters.length === 0 || lengths.length === 0) {
      setMessage('Укажите хотя бы один диаметр (6–120 см) и одну длину.')
      return
    }
    saveQuickDiameters(diameters)
    saveQuickLengths(lengths)
    setQuickDiameters(diameters.join(', '))
    setMessage('Быстрые размеры сохранены.')
  }

  async function usedMessage(table: 'speciesId' | 'assortmentId' | 'warehouseId', id: number): Promise<void> {
    const count = await db.stacks.where(table).equals(id).count()
    if (count > 0) {
      throw new Error(`Нельзя удалить: используется в ${count} штабел(ях). Сначала измените эти штабели.`)
    }
  }

  async function savePin() {
    if (!/^\d{4}$/.test(pin1)) {
      setPinError('PIN — ровно 4 цифры.')
      return
    }
    if (pin1 !== pin2) {
      setPinError('Коды не совпадают.')
      return
    }
    await setSetting('pin', pin1)
    sessionStorage.setItem('forest-unlocked', '1')
    setPinMode(null)
    setPin1('')
    setPin2('')
    setPinError('')
    setMessage('PIN-код установлен.')
  }

  async function removePin() {
    if (!window.confirm('Удалить PIN-код? Приложение будет открываться без кода.')) return
    await removeSetting('pin')
    setPinMode(null)
    setMessage('PIN-код удалён.')
  }

  async function doExport() {
    setBusy(true)
    setMessage('')
    try {
      await exportBackup()
      setMessage('Резервная копия сохранена в файл.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Не удалось сохранить копию.')
    } finally {
      setBusy(false)
    }
  }

  async function doDatasetExport() {
    setBusy(true)
    setMessage('')
    try {
      const count = await exportDataset()
      setMessage(
        count > 0
          ? `Датасет сохранён: ${count} фото с разметкой.`
          : 'Пока нет сохранённых подсчётов по фото.',
      )
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Не удалось выгрузить датасет.')
    } finally {
      setBusy(false)
    }
  }

  async function doImport(file: File) {
    if (!window.confirm('Заменить все текущие данные данными из резервной копии?')) return
    setBusy(true)
    setMessage('')
    try {
      await importBackup(file)
      setMessage('Данные восстановлены из резервной копии.')
      navigate('/')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Не удалось восстановить данные.')
    } finally {
      setBusy(false)
    }
  }

  async function loadDemo() {
    if (!window.confirm('Добавить демонстрационные штабели? Они помогут потренироваться, потом их можно удалить.')) return
    setBusy(true)
    try {
      await clearDemo()
      await seedDemo()
      setMessage('Демо-данные добавлены.')
    } finally {
      setBusy(false)
    }
  }

  async function removeDemo() {
    if (!window.confirm('Удалить все демонстрационные штабели и их операции?')) return
    setBusy(true)
    try {
      await clearDemo()
      setMessage('Демо-данные удалены.')
    } finally {
      setBusy(false)
    }
  }

  async function wipeAll() {
    const first = window.confirm('Удалить ВСЕ данные: штабели, операции, фото, справочники?')
    if (!first) return
    const second = window.confirm('Точно удалить всё? Без резервной копии восстановить будет нельзя.')
    if (!second) return
    setBusy(true)
    try {
      await clearAllData()
      setMessage('Все данные удалены. Справочники сброшены к стандартным.')
      navigate('/')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHead title="Настройки" subtitle="Справочники, ввод, оформление, PIN" />

      {message ? <div className="notice">{message}</div> : null}

      <section className="section">
        <div className="section-head"><h2>Нормы и законодательство</h2></div>
        <Card>
          <div className="setting-title">Справочник мастера леса</div>
          <p className="muted">
            Краткие выжимки по Лесному кодексу, рубкам, учёту древесины, ГОСТам, пожарной безопасности, охране
            труда, таксам и лесовосстановлению. Работает офлайн.
          </p>
          <Button block onClick={() => navigate('/norms')}>
            Открыть нормы
          </Button>
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>Справочники</h2></div>
        <div className="muted section-note">Нажмите на название, чтобы переименовать. Корзина — удалить (если не используется).</div>
        <CatalogList
          title="Породы"
          items={species}
          add={(name) => db.species.add({ name })}
          rename={(id, name) => db.species.update(id, { name })}
          remove={async (id, name) => {
            await usedMessage('speciesId', id)
            await db.species.delete(id)
            void name
          }}
        />
        <CatalogList
          title="Сортименты"
          items={assortments}
          add={(name) => db.assortments.add({ name })}
          rename={(id, name) => db.assortments.update(id, { name })}
          remove={async (id) => {
            await usedMessage('assortmentId', id)
            await db.assortments.delete(id)
          }}
        />
        <CatalogList
          title="Склады"
          items={warehouses}
          add={(name) => db.warehouses.add({ name })}
          rename={(id, name) => db.warehouses.update(id, { name })}
          remove={async (id) => {
            await usedMessage('warehouseId', id)
            await db.warehouses.delete(id)
          }}
        />
        <CatalogList
          title="Машины"
          hint="Подсказки при отгрузке. Новые машины запоминаются автоматически."
          items={vehicles}
          add={(name, note) => db.vehicles.add({ name, note })}
          rename={(id, name, note) => db.vehicles.update(id, { name, note })}
          remove={async (id) => {
            await db.vehicles.delete(id)
          }}
          getExtra={(item) => item.note}
          extraLabel="Примечание"
          extraPlaceholder="например, 10 м³ или номер"
        />
        <CatalogList
          title="Водители"
          hint="Подсказки при отгрузке. Новые водители запоминаются автоматически."
          items={drivers}
          add={(name, phone) => db.drivers.add({ name, phone })}
          rename={(id, name, phone) => db.drivers.update(id, { name, phone })}
          remove={async (id) => {
            await db.drivers.delete(id)
          }}
          getExtra={(item) => item.phone}
          extraLabel="Телефон"
          extraPlaceholder="+375 ..."
        />
      </section>

      <section className="section">
        <div className="section-head"><h2>Оформление</h2></div>
        <Card>
          <label className="check-row">
            <input
              type="checkbox"
              checked={fieldMode}
              onChange={(e) => changeFieldMode(e.target.checked)}
            />
            <span>
              <span className="setting-title">Полевой режим</span>
              <span className="field-hint check-hint">
                Контрастная тема «Солнце» и крупные кнопки для работы на улице.
              </span>
            </span>
          </label>

          <div className="setting-title" style={{ marginTop: 14 }}>Тема</div>
          <div className="segmented" style={{ marginTop: 10 }}>
            <button
              type="button"
              disabled={fieldMode}
              className={!fieldMode && themeMode === 'light' ? 'active' : ''}
              onClick={() => changeTheme('light')}
            >
              Светлая
            </button>
            <button
              type="button"
              disabled={fieldMode}
              className={!fieldMode && themeMode === 'dark' ? 'active' : ''}
              onClick={() => changeTheme('dark')}
            >
              Тёмная
            </button>
            <button
              type="button"
              disabled={fieldMode}
              className={fieldMode || themeMode === 'sun' ? 'active' : ''}
              onClick={() => changeTheme('sun')}
            >
              Солнце
            </button>
            <button
              type="button"
              disabled={fieldMode}
              className={!fieldMode && themeMode === 'system' ? 'active' : ''}
              onClick={() => changeTheme('system')}
            >
              Система
            </button>
          </div>
          {fieldMode ? (
            <div className="muted small-note">
              В полевом режиме используется тема «Солнце». Выключите его, чтобы выбрать другую тему.
            </div>
          ) : null}
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>Печатные акты</h2></div>
        <div className="muted section-note">Эти данные появятся в шапке актов и ведомостей.</div>
        {printSettings ? (
          <PrintSettingsForm initial={printSettings} />
        ) : (
          <Card>
            <div className="muted">Загрузка…</div>
          </Card>
        )}
      </section>

      <section className="section">
        <div className="section-head"><h2>Быстрый ввод</h2></div>
        <Card>
          <div className="muted section-note">Кнопки, которые показываются в форме прихода.</div>
          <div className="form-stack">
            <label className="field">
              <span className="field-label">Быстрые диаметры, см</span>
              <input
                className="input"
                value={quickDiameters}
                onChange={(e) => setQuickDiameters(e.target.value)}
              />
              <span className="field-hint">Через запятую, например: 16, 20, 24, 28, 32</span>
            </label>
            <div className="field">
              <span className="field-label">Быстрые длины, м</span>
              <div className="chips">
                {LOG_LENGTHS.map((value) => {
                  const active = quickLengths.includes(value)
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`chip${active ? ' active' : ''}`}
                      onClick={() =>
                        setQuickLengths((prev) =>
                          active
                            ? prev.filter((item) => item !== value)
                            : [...prev, value].sort((a, b) => a - b),
                        )
                      }
                    >
                      {String(value).replace('.', ',')}
                    </button>
                  )
                })}
              </div>
              <span className="field-hint">Нажмите, чтобы включить или выключить длину.</span>
            </div>
            <Button variant="secondary" block onClick={saveQuickSizes}>
              Сохранить быстрые размеры
            </Button>
          </div>
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>PIN-код</h2></div>
        <Card>
          <div className="setting-row">
            <div>
              <div className="setting-title">{pin ? 'PIN установлен' : 'PIN не установлен'}</div>
              <div className="muted">4 цифры для входа в приложение</div>
            </div>
            <div className="row-gap">
              {pin ? (
                <>
                  <Button variant="secondary" small onClick={() => { setPinMode('change'); setPin1(''); setPin2(''); setPinError('') }}>
                    Изменить
                  </Button>
                  <Button variant="ghost" small onClick={() => void removePin()}>
                    Удалить
                  </Button>
                </>
              ) : (
                <Button small onClick={() => { setPinMode('set'); setPin1(''); setPin2(''); setPinError('') }}>
                  Установить
                </Button>
              )}
            </div>
          </div>

          {pinMode ? (
            <div className="pin-form">
              <label className="field">
                <span className="field-label">Новый PIN (4 цифры)</span>
                <input
                  className="input input-lg"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin1}
                  onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </label>
              <label className="field">
                <span className="field-label">Повторите PIN</span>
                <input
                  className="input input-lg"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin2}
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </label>
              {pinError ? <div className="form-error">{pinError}</div> : null}
              <div className="row-gap">
                <Button onClick={() => void savePin()}>Сохранить PIN</Button>
                <Button variant="ghost" onClick={() => setPinMode(null)}>Отмена</Button>
              </div>
            </div>
          ) : null}

          <div className="setting-row setting-row-separated">
            <div>
              <div className="setting-title">Автоблокировка</div>
              <div className="muted">
                {pin ? 'Через сколько минут бездействия блокировать' : 'Сначала установите PIN'}
              </div>
            </div>
            <select
              className="input input-compact"
              value={lockMinutes}
              disabled={!pin}
              onChange={(e) => changeLockMinutes(Number(e.target.value))}
            >
              <option value={1}>1 мин</option>
              <option value={5}>5 мин</option>
              <option value={15}>15 мин</option>
              <option value={0}>Никогда</option>
            </select>
          </div>
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>Резервные копии</h2></div>
        <Card>
          <div className="setting-title">Данные хранятся только в этом телефоне</div>
          <p className="muted">
            Регулярно сохраняйте копию и отправляйте себе в мессенджер или на почту. Копия содержит штабели, операции,
            инвентаризации, подсчёты по фото, фото, справочники и настройки.
          </p>
          <div className="backup-status">
            <span className="muted">Последняя копия:</span>{' '}
            <strong>{lastBackupAt ? formatDateTime(lastBackupAt) : 'ещё не делалась'}</strong>
            {lastBackupAt && lastBackupBytes ? (
              <span className="muted"> · {formatBytes(Number(lastBackupBytes))}</span>
            ) : null}
          </div>
          <label className="field-label" htmlFor="backup-reminder">Напоминать о копии</label>
          <select
            id="backup-reminder"
            className="input backup-reminder"
            value={reminderDays}
            onChange={(e) => void changeReminderDays(Number(e.target.value))}
          >
            <option value={7}>Раз в 7 дней</option>
            <option value={14}>Раз в 14 дней</option>
            <option value={30}>Раз в 30 дней</option>
            <option value={0}>Не напоминать</option>
          </select>
          <div className="form-stack">
            <Button block disabled={busy} onClick={() => void doExport()}>
              <IconDownload size={18} /> Сохранить копию в файл
            </Button>
            <Button variant="secondary" block disabled={busy} onClick={() => fileRef.current?.click()}>
              <IconUpload size={18} /> Восстановить из копии
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void doImport(file)
                e.target.value = ''
              }}
            />
          </div>
          <div className="muted small-note">
            Сейчас: {stacksCount} штабелей, {photosCount} фото.
            {storage ? (
              <>
                {' '}· Ваши данные: {formatBytes(storage.dataBytes)}.
                {storage.usage != null && storage.quota
                  ? ` Занято приложением: ${formatBytes(storage.usage)} из ${formatBytes(storage.quota)}.`
                  : ''}
              </>
            ) : null}
          </div>
          <Button variant="secondary" block onClick={() => navigate('/storage')}>
            Память и старые фото
          </Button>
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>Датасет для обучения</h2></div>
        <Card>
          <div className="setting-title">Подсчёты по фото</div>
          <p className="muted">
            В файл попадут фотографии и координаты отмеченных брёвен. Он пригодится для обучения локальной
            модели.
          </p>
          <Button block disabled={busy || logCountsCount === 0} onClick={() => void doDatasetExport()}>
            Выгрузить датасет ({logCountsCount})
          </Button>
          {logCountsCount === 0 ? (
            <div className="muted small-note">Пока нет сохранённых подсчётов по фото.</div>
          ) : null}
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>Демо-данные</h2></div>
        <Card>
          <p className="muted">
            Демонстрационные штабели помогут освоиться. Их можно удалить в любой момент — реальные данные это не
            затронет.
          </p>
          <div className="form-stack">
            <Button variant="secondary" block disabled={busy} onClick={() => void loadDemo()}>
              Загрузить демо-данные
            </Button>
            {demo === '1' ? (
              <Button variant="ghost" block disabled={busy} onClick={() => void removeDemo()}>
                Удалить демо-данные
              </Button>
            ) : null}
          </div>
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>Установка на телефон</h2></div>
        <Card>
          <p className="muted">
            Откройте приложение в Chrome на Android, нажмите меню (⋮) и выберите «Установить приложение» или «Добавить
            на главный экран». После этого оно работает офлайн.
          </p>
        </Card>
      </section>

      <section className="section">
        <div className="section-head"><h2>О программе</h2></div>
        <Card>
          <div className="setting-title">Лесной склад · версия {APP_VERSION}</div>
          <div className="about-info">
            <div>
              <span className="muted">Сборка:</span> {formatDateTime(BUILD_TIME)} · {BUILD_SHA}
            </div>
            <div>
              <span className="muted">Модель подсчёта:</span> {MODEL_INFO.photos} фото ·{' '}
              {formatDate(MODEL_INFO.trainedAt)}
            </div>
          </div>
          <p className="muted">
            Офлайн-учёт штабелей древесины. Объёмы — по ГОСТ 2708-75. Все данные остаются на устройстве. Официальный
            учёт ведётся в ЕГАИС и 1С; это приложение помогает держать собственный контроль и историю.
          </p>
          <div className="update-block">
            <div className="setting-title">Обновление приложения</div>
            <p className="muted">
              При открытии с интернетом приложение обновляется само. Здесь можно проверить вручную.
            </p>
            <Button variant="secondary" block disabled={checkingUpdate} onClick={() => void checkUpdates()}>
              {checkingUpdate ? 'Проверяю…' : 'Проверить обновление'}
            </Button>
            {updateStatus ? <div className={`update-status ${updateTone}`}>{updateStatus}</div> : null}
            <div className="muted small-note">
              Если обновление вышло только что, проверка может увидеть его через несколько минут.
            </div>
          </div>
          <div className="danger-zone">
            <div className="danger-title">Очистить все данные</div>
            <Button variant="danger" block disabled={busy} onClick={() => void wipeAll()}>
              <IconTrash size={18} /> Удалить всё
            </Button>
          </div>
        </Card>
      </section>

      <div className="bottom-space" />
    </div>
  )
}

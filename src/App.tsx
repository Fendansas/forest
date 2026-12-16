import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, ensureSeeded, getSetting, setSetting } from './db'
import { seedDemo } from './demo'
import { getLockMinutes } from './preferences'
import Layout from './components/Layout'
import Lock from './pages/Lock'
import Home from './pages/Home'
import Stacks from './pages/Stacks'
import StackNew from './pages/StackNew'
import StackEdit from './pages/StackEdit'
import StackDetail from './pages/StackDetail'
import StackPhotosPage from './pages/StackPhotosPage'
import AddVolume from './pages/AddVolume'
import Shipment from './pages/Shipment'
import Inventory from './pages/Inventory'
import Operations from './pages/Operations'
import Reports from './pages/Reports'
import ManagementSummaryPage from './pages/ManagementSummaryPage'
import NormsPage from './pages/NormsPage'
import Settings from './pages/Settings'
import StoragePage from './pages/Storage'
import WarehouseInventory from './pages/WarehouseInventory'
import InventorySessionPage from './pages/InventorySessionPage'
import Lesoseki from './pages/Lesoseki'
import MovementActPage from './pages/MovementActPage'
import StockActPage from './pages/StockActPage'
import Tasks from './pages/Tasks'
import LogCountPage from './pages/LogCountPage'
import LogCountViewPage from './pages/LogCountViewPage'

const UNLOCK_KEY = 'forest-unlocked'

let appBoot: Promise<void> | null = null

function bootApp(): Promise<void> {
  if (!appBoot) {
    appBoot = (async () => {
      await ensureSeeded()
      if ((await db.stacks.count()) === 0 && (await getSetting('firstRunDone')) === undefined) {
        await seedDemo()
        await setSetting('firstRunDone', '1')
      }
    })()
  }
  return appBoot
}

export default function App() {
  const [ready, setReady] = useState(false)
  const [unlocked, setUnlocked] = useState(() => sessionStorage.getItem(UNLOCK_KEY) === '1')

  const pinQuery = useLiveQuery(async () => {
    const value = (await db.settings.get('pin'))?.value ?? null
    return { value }
  }, [])

  const pin = pinQuery?.value ?? null
  const isUnlocked = unlocked || sessionStorage.getItem(UNLOCK_KEY) === '1'

  useEffect(() => {
    if (!pin || !isUnlocked) return
    const initialMinutes = getLockMinutes()
    let lastActivity = Date.now()
    const reset = () => {
      lastActivity = Date.now()
    }
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    for (const event of events) window.addEventListener(event, reset, { passive: true })

    const lockIfIdle = () => {
      const minutes = getLockMinutes()
      if (minutes <= 0) return
      if (Date.now() - lastActivity >= minutes * 60_000) {
        sessionStorage.removeItem(UNLOCK_KEY)
        setUnlocked(false)
      }
    }
    const interval = initialMinutes > 0 ? Math.min(15000, Math.max(1000, initialMinutes * 30_000)) : 15000
    const timer = window.setInterval(lockIfIdle, interval)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') lockIfIdle()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      for (const event of events) window.removeEventListener(event, reset)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [pin, isUnlocked])

  useEffect(() => {
    let mounted = true
    bootApp()
      .catch((error) => {
        console.error('Не удалось подготовить приложение', error)
      })
      .finally(() => {
        if (mounted) setReady(true)
      })
    return () => {
      mounted = false
    }
  }, [])

  if (!ready || pinQuery === undefined) {
    return (
      <div className="boot">
        <div className="boot-logo">🌲</div>
        <div>Лесной склад</div>
        <div className="boot-hint">Загрузка…</div>
      </div>
    )
  }

  if (pin && !isUnlocked) {
    return (
      <Lock
        pin={pin}
        onUnlock={() => {
          sessionStorage.setItem(UNLOCK_KEY, '1')
          setUnlocked(true)
        }}
      />
    )
  }

  return (
    <HashRouter>
      <Routes>
        <Route
          element={
            <Layout
              hasPin={Boolean(pin)}
              onLock={() => {
                sessionStorage.removeItem(UNLOCK_KEY)
                setUnlocked(false)
              }}
            />
          }
        >
          <Route path="/" element={<Home />} />
          <Route path="/stacks" element={<Stacks />} />
          <Route path="/stacks/new" element={<StackNew />} />
          <Route path="/stacks/:id" element={<StackDetail />} />
          <Route path="/stacks/:id/edit" element={<StackEdit />} />
          <Route path="/stacks/:id/add" element={<AddVolume />} />
          <Route path="/stacks/:id/ship" element={<Shipment />} />
          <Route path="/stacks/:id/inventory" element={<Inventory />} />
          <Route path="/stacks/:id/count" element={<LogCountPage />} />
          <Route path="/stacks/:id/photos" element={<StackPhotosPage />} />
          <Route path="/counts/:id" element={<LogCountViewPage />} />
          <Route path="/operations" element={<Operations />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/summary" element={<ManagementSummaryPage />} />
          <Route path="/norms" element={<NormsPage />} />
          <Route path="/inventory" element={<WarehouseInventory />} />
          <Route path="/inventory/sessions/:id" element={<InventorySessionPage />} />
          <Route path="/lesoseki" element={<Lesoseki />} />
          <Route path="/act/movement/:id" element={<MovementActPage />} />
          <Route path="/act/stock" element={<StockActPage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/storage" element={<StoragePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}

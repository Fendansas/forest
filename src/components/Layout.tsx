import type { ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { taskBadgeCount } from '../tasks'
import { todayISO } from '../utils'
import {
  IconChart,
  IconHome,
  IconLock,
  IconSettings,
  IconStack,
  IconSwap,
  IconTasks,
} from './Icons'

const tabs = [
  { to: '/', label: 'Главная', icon: IconHome, end: true },
  { to: '/stacks', label: 'Штабели', icon: IconStack, end: false },
  { to: '/tasks', label: 'Задачи', icon: IconTasks, end: false },
  { to: '/operations', label: 'Движение', icon: IconSwap, end: false },
  { to: '/reports', label: 'Отчёты', icon: IconChart, end: false },
]

function HeaderButton({
  onClick,
  to,
  label,
  children,
}: {
  onClick?: () => void
  to?: string
  label: string
  children: ReactNode
}) {
  const className = 'icon-btn'
  if (to) {
    return (
      <NavLink to={to} className={className} aria-label={label} title={label}>
        {children}
      </NavLink>
    )
  }
  return (
    <button type="button" className={className} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  )
}

export default function Layout({ hasPin, onLock }: { hasPin: boolean; onLock: () => void }) {
  const location = useLocation()
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? []
  const badge = taskBadgeCount(tasks, todayISO())
  const wide = location.pathname === '/reports'

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">🌲</span>
          <span className="brand-name">Лесной склад</span>
        </div>
        <div className="header-actions">
          {hasPin ? (
            <HeaderButton onClick={onLock} label="Заблокировать">
              <IconLock size={21} />
            </HeaderButton>
          ) : null}
          <HeaderButton to="/settings" label="Настройки">
            <IconSettings size={21} />
          </HeaderButton>
        </div>
      </header>

      <main className={`app-main${wide ? ' app-main-wide' : ''}`}>
        <Outlet />
      </main>

      <nav className="bottom-nav">
        {tabs.map((tab) => {
          const Icon = tab.icon
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}
            >
              <span className="nav-icon">
                <Icon size={22} />
                {tab.to === '/tasks' && badge > 0 ? (
                  <span className="nav-badge">{badge > 9 ? '9+' : badge}</span>
                ) : null}
              </span>
              <span>{tab.label}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}

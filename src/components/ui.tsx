import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Card({
  children,
  className = '',
  onClick,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
}) {
  if (onClick) {
    return (
      <button type="button" className={`card card-clickable ${className}`} onClick={onClick}>
        {children}
      </button>
    )
  }
  return <div className={`card ${className}`}>{children}</div>
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  block?: boolean
  small?: boolean
}

export function Button({
  variant = 'primary',
  block = false,
  small = false,
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn btn-${variant}${block ? ' btn-block' : ''}${small ? ' btn-sm' : ''}${className ? ` ${className}` : ''}`}
      {...props}
    />
  )
}

export function LinkButton({
  to,
  children,
  variant = 'primary',
  block = false,
  small = false,
  className = '',
}: {
  to: string
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  block?: boolean
  small?: boolean
  className?: string
}) {
  return (
    <Link
      to={to}
      className={`btn btn-${variant}${block ? ' btn-block' : ''}${small ? ' btn-sm' : ''}${className ? ` ${className}` : ''}`}
    >
      {children}
    </Link>
  )
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  )
}

export function Badge({
  children,
  tone = 'gray',
}: {
  children: ReactNode
  tone?: 'green' | 'blue' | 'red' | 'amber' | 'gray'
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

export function Empty({
  icon = '📦',
  title,
  text,
  action,
}: {
  icon?: string
  title: string
  text?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      {text ? <div className="empty-text">{text}</div> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  )
}

export function Stat({
  label,
  value,
  unit,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  unit?: string
  tone?: 'default' | 'green' | 'blue' | 'red' | 'amber'
}) {
  return (
    <div className={`stat stat-${tone}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">
        {value}
        {unit ? <span className="stat-unit">{unit}</span> : null}
      </div>
    </div>
  )
}

export function PageHead({
  title,
  subtitle,
  back,
  right,
}: {
  title: string
  subtitle?: string
  back?: ReactNode
  right?: ReactNode
}) {
  return (
    <div className="page-head">
      <div className="page-head-left">
        {back}
        <div>
          <h1 className="page-title">{title}</h1>
          {subtitle ? <div className="page-subtitle">{subtitle}</div> : null}
        </div>
      </div>
      {right ? <div className="page-head-right">{right}</div> : null}
    </div>
  )
}

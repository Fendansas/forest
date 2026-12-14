import type { PrintSettings } from '../print'

export function PrintHeader({
  settings,
  title,
  subtitle,
}: {
  settings: PrintSettings
  title: string
  subtitle?: string
}) {
  return (
    <div className="print-header">
      {settings.leskhoz ? <div className="print-org">{settings.leskhoz}</div> : null}
      {settings.lesnichestvo ? <div className="print-org">{settings.lesnichestvo}</div> : null}
      <h1 className="act-title">{title}</h1>
      {subtitle ? <div className="act-subtitle">{subtitle}</div> : null}
    </div>
  )
}

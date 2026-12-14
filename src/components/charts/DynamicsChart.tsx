import type { DynamicsBucket } from '../../charts'
import { fmt } from '../../utils'

const WIDTH_MIN = 320
const HEIGHT = 170
const LEFT = 38
const RIGHT = 8
const TOP = 12
const BOTTOM = 28

function geometry(bucketCount: number) {
  const width = Math.max(bucketCount * 22, WIDTH_MIN)
  const plotWidth = width - LEFT - RIGHT
  const plotHeight = HEIGHT - TOP - BOTTOM
  const groupWidth = bucketCount > 0 ? plotWidth / bucketCount : plotWidth
  const barWidth = Math.max(2, Math.min(14, groupWidth * 0.28))
  const labelStep = Math.max(1, Math.ceil(bucketCount / 8))
  return { width, plotWidth, plotHeight, groupWidth, barWidth, labelStep }
}

function yLabel(value: number, max: number): string {
  return fmt(value, max < 10 ? 1 : 0)
}

function FlowChart({ buckets }: { buckets: DynamicsBucket[] }) {
  const { width, plotWidth, plotHeight, groupWidth, barWidth, labelStep } = geometry(buckets.length)
  const max = Math.max(1, ...buckets.map((bucket) => Math.max(bucket.inVolume, bucket.outVolume)))
  const y = (value: number) => TOP + plotHeight - (value / max) * plotHeight
  const ticks = [0, max / 2, max]

  return (
    <div className="chart-scroll">
      <svg
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="chart-svg"
        role="img"
        aria-label="Приход и отгрузка по периодам"
      >
        {ticks.map((tick, index) => (
          <g key={index}>
            <line x1={LEFT} y1={y(tick)} x2={LEFT + plotWidth} y2={y(tick)} className="chart-grid" />
            <text x={LEFT - 5} y={y(tick) + 3} textAnchor="end" className="chart-axis-text">
              {yLabel(tick, max)}
            </text>
          </g>
        ))}
        {buckets.map((bucket, index) => {
          const center = LEFT + groupWidth * index + groupWidth / 2
          const inHeight = (bucket.inVolume / max) * plotHeight
          const outHeight = (bucket.outVolume / max) * plotHeight
          return (
            <g key={bucket.start}>
              <rect
                x={center - barWidth - 1}
                y={TOP + plotHeight - inHeight}
                width={barWidth}
                height={Math.max(0, inHeight)}
                rx={2}
                className="chart-bar-in"
              />
              <rect
                x={center + 1}
                y={TOP + plotHeight - outHeight}
                width={barWidth}
                height={Math.max(0, outHeight)}
                rx={2}
                className="chart-bar-out"
              />
              {index % labelStep === 0 ? (
                <text x={center} y={HEIGHT - 8} textAnchor="middle" className="chart-axis-text">
                  {bucket.label}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function StockChart({ buckets }: { buckets: DynamicsBucket[] }) {
  const { width, plotWidth, plotHeight, groupWidth, labelStep } = geometry(buckets.length)
  const max = Math.max(1, ...buckets.map((bucket) => Math.max(0, bucket.stock)))
  const y = (value: number) => TOP + plotHeight - (value / max) * plotHeight
  const ticks = [0, max / 2, max]
  const points = buckets.map((bucket, index) => ({
    x: LEFT + groupWidth * index + groupWidth / 2,
    y: y(bucket.stock),
  }))
  const bottom = TOP + plotHeight
  const linePoints = points.map((point) => `${point.x},${point.y}`).join(' ')
  const areaPath =
    points.length > 0
      ? `M ${points[0].x} ${bottom} L ${points.map((point) => `${point.x} ${point.y}`).join(' L ')} L ${
          points[points.length - 1].x
        } ${bottom} Z`
      : ''

  return (
    <div className="chart-scroll">
      <svg
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="chart-svg"
        role="img"
        aria-label="Остаток на конец периода"
      >
        {ticks.map((tick, index) => (
          <g key={index}>
            <line x1={LEFT} y1={y(tick)} x2={LEFT + plotWidth} y2={y(tick)} className="chart-grid" />
            <text x={LEFT - 5} y={y(tick) + 3} textAnchor="end" className="chart-axis-text">
              {yLabel(tick, max)}
            </text>
          </g>
        ))}
        {areaPath ? <path d={areaPath} className="chart-area" /> : null}
        {points.length > 1 ? <polyline points={linePoints} className="chart-line" /> : null}
        {points.map((point, index) => (
          <circle key={buckets[index].start} cx={point.x} cy={point.y} r={3} className="chart-point" />
        ))}
        {buckets.map((bucket, index) =>
          index % labelStep === 0 ? (
            <text
              key={bucket.start}
              x={LEFT + groupWidth * index + groupWidth / 2}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="chart-axis-text"
            >
              {bucket.label}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  )
}

export function DynamicsChart({ buckets }: { buckets: DynamicsBucket[] }) {
  const hasData = buckets.some(
    (bucket) =>
      bucket.inVolume > 0.0005 ||
      bucket.outVolume > 0.0005 ||
      Math.abs(bucket.stock) > 0.0005,
  )
  if (!hasData) return <div className="muted">Нет данных за период.</div>

  return (
    <div className="chart-stack">
      <div className="chart-subtitle">Приход и отгрузка, м³</div>
      <div className="chart-legend">
        <span className="chart-legend-item">
          <span className="chart-dot in" /> Приход
        </span>
        <span className="chart-legend-item">
          <span className="chart-dot out" /> Отгрузка
        </span>
      </div>
      <FlowChart buckets={buckets} />
      <div className="chart-subtitle chart-subtitle-gap">Остаток на конец периода, м³</div>
      <div className="chart-legend">
        <span className="chart-legend-item">
          <span className="chart-dot stock" /> Остаток
        </span>
      </div>
      <StockChart buckets={buckets} />
    </div>
  )
}

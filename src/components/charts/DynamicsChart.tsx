import { useEffect, useRef, useState } from 'react'
import type { DynamicsBucket } from '../../charts'
import { fmt } from '../../utils'

interface ChartGeometry {
  width: number
  height: number
  left: number
  right: number
  top: number
  bottom: number
  plotWidth: number
  plotHeight: number
  groupWidth: number
  barWidth: number
  labelStep: number
  fontSize: number
  dotRadius: number
}

function geometry(bucketCount: number, availableWidth: number): ChartGeometry {
  const containerWidth = Math.max(Math.round(availableWidth) || 320, 320)
  const compact = containerWidth < 520
  const medium = !compact && containerWidth < 760
  const width = Math.max(containerWidth, bucketCount * 22)
  const height = compact ? 170 : medium ? 200 : 230
  const left = compact ? 38 : medium ? 44 : 50
  const right = compact ? 10 : 16
  const top = compact ? 12 : 16
  const bottom = compact ? 28 : 34
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const groupWidth = bucketCount > 0 ? plotWidth / bucketCount : plotWidth
  const barWidth = Math.max(3, Math.min(compact ? 14 : 28, groupWidth * 0.28))
  const maxLabels = Math.max(4, Math.floor(plotWidth / (compact ? 38 : 52)))
  const labelStep = Math.max(1, Math.ceil(bucketCount / maxLabels))
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    plotWidth,
    plotHeight,
    groupWidth,
    barWidth,
    labelStep,
    fontSize: compact ? 9 : medium ? 10 : 11,
    dotRadius: compact ? 3 : 4,
  }
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      const next = Math.round(element.getBoundingClientRect().width)
      setWidth((previous) => (previous === next ? previous : next))
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { ref, width }
}

function yLabel(value: number, max: number): string {
  return fmt(value, max < 10 ? 1 : 0)
}

function FlowChart({ buckets, availableWidth }: { buckets: DynamicsBucket[]; availableWidth: number }) {
  const { width, height, left, top, plotWidth, plotHeight, groupWidth, barWidth, labelStep, fontSize } =
    geometry(buckets.length, availableWidth)
  const max = Math.max(1, ...buckets.map((bucket) => Math.max(bucket.inVolume, bucket.outVolume)))
  const y = (value: number) => top + plotHeight - (value / max) * plotHeight
  const ticks = [0, max / 2, max]

  return (
    <div className="chart-scroll">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="chart-svg"
        style={{ fontSize }}
        role="img"
        aria-label="Приход и отгрузка по периодам"
      >
        {ticks.map((tick, index) => (
          <g key={index}>
            <line x1={left} y1={y(tick)} x2={left + plotWidth} y2={y(tick)} className="chart-grid" />
            <text x={left - 6} y={y(tick) + 4} textAnchor="end" className="chart-axis-text">
              {yLabel(tick, max)}
            </text>
          </g>
        ))}
        {buckets.map((bucket, index) => {
          const center = left + groupWidth * index + groupWidth / 2
          const inHeight = (bucket.inVolume / max) * plotHeight
          const outHeight = (bucket.outVolume / max) * plotHeight
          return (
            <g key={bucket.start}>
              <rect
                x={center - barWidth - 1}
                y={top + plotHeight - inHeight}
                width={barWidth}
                height={Math.max(0, inHeight)}
                rx={barWidth >= 10 ? 3 : 2}
                className="chart-bar-in"
              />
              <rect
                x={center + 1}
                y={top + plotHeight - outHeight}
                width={barWidth}
                height={Math.max(0, outHeight)}
                rx={barWidth >= 10 ? 3 : 2}
                className="chart-bar-out"
              />
              {index % labelStep === 0 ? (
                <text x={center} y={height - 8} textAnchor="middle" className="chart-axis-text">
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

function StockChart({ buckets, availableWidth }: { buckets: DynamicsBucket[]; availableWidth: number }) {
  const { width, height, left, top, plotWidth, plotHeight, groupWidth, labelStep, fontSize, dotRadius } =
    geometry(buckets.length, availableWidth)
  const max = Math.max(1, ...buckets.map((bucket) => Math.max(0, bucket.stock)))
  const y = (value: number) => top + plotHeight - (value / max) * plotHeight
  const ticks = [0, max / 2, max]
  const points = buckets.map((bucket, index) => ({
    x: left + groupWidth * index + groupWidth / 2,
    y: y(bucket.stock),
  }))
  const bottom = top + plotHeight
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
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="chart-svg"
        style={{ fontSize }}
        role="img"
        aria-label="Остаток на конец периода"
      >
        {ticks.map((tick, index) => (
          <g key={index}>
            <line x1={left} y1={y(tick)} x2={left + plotWidth} y2={y(tick)} className="chart-grid" />
            <text x={left - 6} y={y(tick) + 4} textAnchor="end" className="chart-axis-text">
              {yLabel(tick, max)}
            </text>
          </g>
        ))}
        {areaPath ? <path d={areaPath} className="chart-area" /> : null}
        {points.length > 1 ? <polyline points={linePoints} className="chart-line" /> : null}
        {points.map((point, index) => (
          <circle
            key={buckets[index].start}
            cx={point.x}
            cy={point.y}
            r={dotRadius}
            className="chart-point"
          />
        ))}
        {buckets.map((bucket, index) =>
          index % labelStep === 0 ? (
            <text
              key={bucket.start}
              x={left + groupWidth * index + groupWidth / 2}
              y={height - 8}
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
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const hasData = buckets.some(
    (bucket) =>
      bucket.inVolume > 0.0005 ||
      bucket.outVolume > 0.0005 ||
      Math.abs(bucket.stock) > 0.0005,
  )
  if (!hasData) {
    return (
      <div className="chart-stack" ref={ref}>
        <div className="muted">Нет данных за период.</div>
      </div>
    )
  }

  return (
    <div className="chart-stack" ref={ref}>
      <div className="chart-subtitle">Приход и отгрузка, м³</div>
      <div className="chart-legend">
        <span className="chart-legend-item">
          <span className="chart-dot in" /> Приход
        </span>
        <span className="chart-legend-item">
          <span className="chart-dot out" /> Отгрузка
        </span>
      </div>
      <FlowChart buckets={buckets} availableWidth={width} />
      <div className="chart-subtitle chart-subtitle-gap">Остаток на конец периода, м³</div>
      <div className="chart-legend">
        <span className="chart-legend-item">
          <span className="chart-dot stock" /> Остаток
        </span>
      </div>
      <StockChart buckets={buckets} availableWidth={width} />
    </div>
  )
}

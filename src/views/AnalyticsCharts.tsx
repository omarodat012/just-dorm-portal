import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type ChartRow = { label: string; count: number; tone?: string }

export function ChartPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel report-chart">
      <div className="panel-heading">
        <h3>{title}</h3>
      </div>
      {children}
    </section>
  )
}

export function Bars({
  title,
  rows,
  format,
  stacked = false,
}: {
  title: string
  rows: ChartRow[]
  format: (value: number) => string
  stacked?: boolean
}) {
  const { t, i18n } = useTranslation()
  const [selection, setSelection] = useState<string>()
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  const maximum = Math.max(1, ...rows.map((row) => row.count))
  const current = rows.find((row) => row.label === selection)
  let offset = 0
  const segments = rows.map((row) => {
    const width = total ? (row.count / total) * 100 : 0
    const segment = { ...row, offset, width }
    offset += width
    return segment
  })
  return (
    <ChartPanel title={title}>
      {rows.length > 0 ? (
        <>
          {stacked && (
            <svg className="report-stack" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
              {segments.map((row) => (
                <rect key={row.label} data-tone={row.tone} x={row.offset} width={row.width} height={10} />
              ))}
            </svg>
          )}
          <ul className="analytics-bars">
            {rows.map((row) => (
              <li key={row.label}>
                <button
                  type="button"
                  className="report-bar"
                  aria-pressed={selection === row.label}
                  onMouseEnter={() => setSelection(row.label)}
                  onFocus={() => setSelection(row.label)}
                  onClick={() => setSelection(row.label)}
                >
                  <span>
                    <i className="report-swatch" data-tone={row.tone} />
                    {row.label}
                  </span>
                  <strong>{format(row.count)}</strong>
                  {!stacked && (
                    <svg
                      className="chart-track"
                      viewBox="0 0 100 8"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <rect data-tone={row.tone} width={(row.count / maximum) * 100} height={8} />
                    </svg>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <p className="report-chart-detail">
            {current
              ? t('reports.chartShare', {
                  label: current.label,
                  value: format(current.count),
                  percent: Math.round(total ? (current.count / total) * 100 : 0).toLocaleString(
                    i18n.language,
                  ),
                })
              : t('reports.chartHint')}
          </p>
        </>
      ) : (
        <p className="panel-message">{t('reports.noData')}</p>
      )}
    </ChartPanel>
  )
}

export function VolumeChart({
  groups,
  series,
  monthly,
}: {
  groups: Array<{ start: string; end: string; values: number[] }>
  series: string[]
  monthly: boolean
}) {
  const { t, i18n } = useTranslation()
  const [selected, select] = useState('')
  const number = new Intl.NumberFormat(i18n.language)
  const date = new Intl.DateTimeFormat(i18n.language, {
    month: 'short',
    ...(monthly ? { year: '2-digit' } : { day: 'numeric' }),
    timeZone: 'UTC',
  })
  const maximum = Math.max(1, ...groups.flatMap((group) => group.values))
  const active = groups.find((group) => group.start === selected) ?? groups.at(-1)
  const colors = ['bronze', 'teal', 'blue']
  const interval = (group: NonNullable<typeof active>) =>
    group.start === group.end
      ? date.format(new Date(group.start))
      : date.formatRange(new Date(group.start), new Date(group.end))
  const values = (group: NonNullable<typeof active>) =>
    series.map((name, index) => name + ' · ' + number.format(group.values[index])).join(' / ')
  return (
    <ChartPanel title={t('reports.trend')}>
      {active ? (
        <>
          <ul className="trend-legend">
            {series.map((name, index) => (
              <li key={name}>
                <i className="report-swatch" data-tone={colors[index]} />
                {name}
              </li>
            ))}
          </ul>
          <div className="trend-scroll" role="region" aria-label={t('reports.trend')} tabIndex={0}>
            <div
              className="trend-groups"
              style={{ gridTemplateColumns: 'repeat(' + groups.length + ', minmax(42px, 1fr))' }}
            >
              {groups.map((group) => (
                <button
                  className="trend-group"
                  key={group.start}
                  aria-pressed={active.start === group.start}
                  aria-label={interval(group) + ' · ' + values(group)}
                  onFocus={() => select(group.start)}
                  onMouseEnter={() => select(group.start)}
                  onClick={() => select(group.start)}
                >
                  <span className="trend-columns" aria-hidden="true">
                    {group.values.map((count, index) => (
                      <svg key={colors[index]} viewBox="0 0 12 100" preserveAspectRatio="none">
                        <rect
                          data-tone={colors[index]}
                          y={100 - (count / maximum) * 100}
                          width={12}
                          height={(count / maximum) * 100}
                        />
                      </svg>
                    ))}
                  </span>
                  <small>{date.format(new Date(group.start))}</small>
                </button>
              ))}
            </div>
          </div>
          <p className="report-chart-detail trend-detail">
            <strong>{interval(active)}</strong>
            <span>{values(active)}</span>
          </p>
        </>
      ) : (
        <p className="panel-message">{t('reports.noData')}</p>
      )}
    </ChartPanel>
  )
}

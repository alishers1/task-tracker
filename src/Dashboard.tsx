import { useMemo, useState } from 'react'
import type { Column, Task } from './types'
import { Icon, plural } from './ui'

type Preset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom'
const PRESETS: { value: Preset; label: string }[] = [
  { value: 'all', label: 'Всё время' },
  { value: 'today', label: 'Сегодня' },
  { value: '7d', label: 'Последние 7 дней' },
  { value: '30d', label: 'Последние 30 дней' },
  { value: 'month', label: 'Этот месяц' },
  { value: 'custom', label: 'Свой период' },
]

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const toInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Границы периода [from, to) в локальном времени; null — без ограничения */
function range(preset: Preset, from: string, to: string): [Date | null, Date | null] {
  const today = startOfDay(new Date())
  const tomorrow = new Date(today.getTime() + 86400000)
  switch (preset) {
    case 'today': return [today, tomorrow]
    case '7d': return [new Date(today.getTime() - 6 * 86400000), tomorrow]
    case '30d': return [new Date(today.getTime() - 29 * 86400000), tomorrow]
    case 'month': return [new Date(today.getFullYear(), today.getMonth(), 1), tomorrow]
    case 'custom': {
      const f = from ? new Date(from + 'T00:00:00') : null
      const t = to ? new Date(new Date(to + 'T00:00:00').getTime() + 86400000) : null
      return [f, t]
    }
    default: return [null, null]
  }
}

const LS_KEY = 'task-tracker-dashboard-open'

export function Dashboard({ columns, tasks }: { columns: Column[]; tasks: Task[] }) {
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(LS_KEY)
      if (saved !== null) return saved === '1'
    } catch { /* ignore */ }
    // на телефоне по умолчанию свёрнут, на ноутбуке — открыт
    return window.innerWidth > 700
  })
  const [preset, setPreset] = useState<Preset>('all')
  const [from, setFrom] = useState(() => toInput(new Date(Date.now() - 6 * 86400000)))
  const [to, setTo] = useState(() => toInput(new Date()))

  const toggle = () => {
    setOpen((o) => {
      try { localStorage.setItem(LS_KEY, o ? '0' : '1') } catch { /* ignore */ }
      return !o
    })
  }

  const { rows, total, overdue, max } = useMemo(() => {
    const [f, t] = range(preset, from, to)
    const counts: Record<string, number> = {}
    let total = 0
    for (const task of tasks) {
      const d = new Date(task.created_at)
      if (f && d < f) continue
      if (t && d >= t) continue
      counts[task.column_id] = (counts[task.column_id] ?? 0) + 1
      total++
    }
    const rows = columns.map((c) => ({ column: c, count: counts[c.id] ?? 0 }))
    const doneIds = new Set(columns.filter((c) => c.is_done).map((c) => c.id))
    const now = Date.now()
    const overdue = tasks.filter((x) => x.deadline && !doneIds.has(x.column_id) && new Date(x.deadline).getTime() < now).length
    return { rows, total, overdue, max: Math.max(1, ...rows.map((r) => r.count)) }
  }, [columns, tasks, preset, from, to])

  if (!open) {
    return (
      <button className="dash-collapsed" onClick={toggle} title="Показать дашборд">
        <span className="dash-collapsed-icon">{Icon.chart}</span>
        <span className="dash-collapsed-text">Дашборд</span>
      </button>
    )
  }

  return (
    <aside className="dashboard">
      <div className="dash-head">
        <span className="dash-title">{Icon.chart}Дашборд</span>
        <button className="icon-btn" onClick={toggle} aria-label="Скрыть дашборд" title="Скрыть">{Icon.close}</button>
      </div>

      <label className="field">
        <span>Период (по дате создания)</span>
        <select value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
          {PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </label>
      {preset === 'custom' && (
        <div className="dash-dates">
          <label className="field"><span>С</span>
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field"><span>По</span>
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
      )}

      <div className="dash-total">
        <span className="dash-total-num">{total}</span>
        <span className="muted">{plural(total, 'задача', 'задачи', 'задач')} за период</span>
      </div>

      {overdue > 0 && (
        <div className="dash-overdue">{Icon.clock}Просрочено сейчас: <b>{overdue}</b></div>
      )}
      <div className="dash-rows">
        {rows.map(({ column, count }) => (
          <div key={column.id} className="dash-row">
            <div className="dash-row-head">
              <span className="dot" style={{ background: column.color }} />
              <span className="dash-name" title={column.name}>{column.name}</span>
              <span className="dash-count">{count}</span>
              <span className="dash-pct muted">{total ? Math.round((count / total) * 100) : 0}%</span>
            </div>
            <div className="dash-bar">
              <div className="dash-bar-fill" style={{ width: (count / max) * 100 + '%', background: column.color }} />
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="muted small">В проекте нет колонок</div>}
      </div>
    </aside>
  )
}
